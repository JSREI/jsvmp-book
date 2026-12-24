/**
 * 实验二：AST 改写沙盒（第 2 章 · 代码分析 → 第 4 章 · 转换）
 *
 * "分析"只是起点；JSVMP 真正的工作是系统性地改写 AST。这个实验把三种改写摊开：
 *
 *   1. 函数内联：`a + b` → `add(a, b)`，被替换的子树在原文里亮起来，并对比改写前后指令流；
 *   2. 提升 / TDZ：var 被提到作用域顶部，let/const 保留原位并标出"声明前不可访问"；
 *   3. 作用域与遮蔽：同一个名字在多层环境里被重新绑定，画出"就近优先"的查找路径。
 *
 * 左栏源码 + 命中区间，中栏改写视图，右栏指令流对照。
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { parse } from 'acorn';
import { compile } from '../vm/compiler';
import { disasmText, runSource } from '../vm/vm';
import { Panel, Segmented, CodeView, Metric } from '../components/ui';

type Mode = 'inline' | 'hoist' | 'scope';

const SAMPLES: Record<Mode, Array<{ label: string; code: string; note: string }>> = {
  inline: [
    {
      label: '算术替换',
      note: '把 a + b 换成 add(a, b)：常见做法是让运算走 VM 提供的函数，而不是引擎的内联优化路径。',
      code: 'function add(x, y) { return x + y; }\nlet a = 3, b = 4;\nlet sum = a + b;\nconsole.log(sum);',
    },
    {
      label: '连续替换',
      note: '同一表达式里每一处乘法都被包一层，观察指令流怎样随子树数量线性增长。',
      code: 'function mul(x, y) { return x * y; }\nlet m = 2, n = 5;\nlet r = (m * n) + (m * n);\nconsole.log(r);',
    },
  ],
  hoist: [
    {
      label: 'var 提升',
      note: 'var 声明被提到函数顶部（初值 undefined）；let / const 留在原位，声明之前访问会抛错（TDZ）。',
      code: 'function f() {\n  console.log(a);\n  var a = 5;\n  console.log(b);\n  let b = 7;\n  return a + b;\n}\nconsole.log(f());',
    },
    {
      label: '块级作用域',
      note: 'let / const 被块边界关住；块外的同名标识符不受影响。',
      code: 'let x = 1;\n{\n  let x = 2;\n  console.log(x);\n}\nconsole.log(x);',
    },
  ],
  scope: [
    {
      label: '三层遮蔽',
      note: '同一个名字在三层作用域里各有一份绑定：查找总是"就近优先"，内层一命中，外层就看不见了。',
      code: 'let v = "global";\nfunction outer() {\n  let v = "outer";\n  function inner() {\n    let v = "inner";\n    return v;\n  }\n  return inner();\n}\nconsole.log(outer());',
    },
    {
      label: '闭包捕获',
      note: '内层函数引用了外层变量：调用时环境链要跨过函数边界，指回创建它的那一层。',
      code: 'function make(base) {\n  let count = 0;\n  function step() {\n    count += 1;\n    return base + count;\n  }\n  return step;\n}\nconst inc = make(10);\nconsole.log(inc());\nconsole.log(inc());',
    },
  ],
};

interface Mark {
  start: number;
  end: number;
  label: string;
}

interface Report {
  after: string;
  marks: Mark[];
  count: number;
  error?: string;
}

const AST_SKIP = new Set(['type', 'start', 'end', 'loc', 'range', 'raw', 'value', 'name', 'operator']);

/** 内联改写：把二元运算包成同名的 VM 函数调用 */
function inlineRewrite(code: string): Report {
  let ast: any;
  try {
    ast = parse(code, { ecmaVersion: 2022, ranges: true });
  } catch (e: any) {
    return { after: code, marks: [], count: 0, error: e.message };
  }
  const src = (n: any) => code.slice(n.start, n.end);
  const marks: Mark[] = [];
  const FN: Record<string, string> = { '+': 'add', '*': 'mul', '-': 'sub' };
  const isOp = (n: any) => n?.type === 'BinaryExpression' && FN[n.operator] !== undefined && n.left?.type !== 'BinaryExpression';
  const visit = (node: any, depth = 0, inFunction = false) => {
    if (!node || typeof node !== 'object' || depth > 300) return;
    if (Array.isArray(node)) {
      node.forEach((n) => visit(n, depth + 1, inFunction));
      return;
    }
    if (typeof node.type !== 'string') return;
    // 函数体内不替换：把 add 自己的函数体也改写成 add(...) 会变成无限递归。
    // 真实产品里靠"白名单 + 语义等价"避免这类自噬，这里用最直白的规则说明它。
    if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
      visit(node.body, depth + 1, true);
      return;
    }
    if (isOp(node) && !inFunction) {
      const fn = FN[node.operator];
      const replacement = `${fn}(${src(node.left)}, ${src(node.right)})`;
      marks.push({ start: node.start, end: node.end, label: `${src(node)} → ${fn}(…)` });
      // 子树整体替换：不再继续向下走
      node.__replacement = replacement;
      return;
    }
    for (const key of Object.keys(node)) {
      if (AST_SKIP.has(key)) continue;
      visit(node[key], depth + 1, inFunction);
    }
  };
  visit(ast);
  if (!marks.length) return { after: code, marks, count: 0 };

  // 用区间收集出的替换，拼成新源码
  const sorted = [...marks].sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const m of sorted) {
    if (m.start < cursor) continue;
    const node = findNode(ast, m.start);
    const text = node?.__replacement ?? code.slice(m.start, m.end);
    out += code.slice(cursor, m.start) + text;
    cursor = m.end;
  }
  out += code.slice(cursor);
  return { after: out, marks, count: sorted.length };
}

/** 在树中找起点等于 start 且带 __replacement 的节点（递归深度有上限，防止宿主对象环） */
function findNode(node: any, start: number, depth = 0): any {
  if (!node || typeof node !== 'object' || depth > 200) return null;
  if (node.start === start && node.__replacement) return node;
  for (const key of Object.keys(node)) {
    if (AST_SKIP.has(key)) continue;
    const child = node[key];
    if (Array.isArray(child)) {
      for (const c of child) {
        const hit = findNode(c, start, depth + 1);
        if (hit) return hit;
      }
    } else if (child && typeof child === 'object') {
      const hit = findNode(child, start, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

/** 提升视图：把 var 提到作用域顶部，并统计 TDZ 声明数量 */
function hoistReport(code: string): Report & { hoisted: string[]; tdz: string[] } {
  let ast: any;
  try {
    ast = parse(code, { ecmaVersion: 2022, ranges: true });
  } catch (e: any) {
    return { after: code, marks: [], count: 0, error: e.message, hoisted: [], tdz: [] };
  }
  const marks: Mark[] = [];
  const hoisted: string[] = [];
  const tdz: string[] = [];
  const visit = (node: any, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 300) return;
    if (Array.isArray(node)) {
      node.forEach((n) => visit(n, depth + 1));
      return;
    }
    if (typeof node.type !== 'string') return;
    if (node.type === 'VariableDeclaration') {
      node.declarations.forEach((d: any) => {
        const name = d.id?.name ?? '?';
        if (node.kind === 'var') {
          hoisted.push(name);
          marks.push({ start: node.start, end: node.end, label: `var ${name} 提升到作用域顶部` });
        } else {
          tdz.push(`${node.kind} ${name}`);
          marks.push({ start: node.start, end: node.end, label: `${node.kind} ${name}：声明前处于 TDZ` });
        }
      });
    }
    if (node.type === 'FunctionDeclaration' && node.id) {
      marks.push({ start: node.start, end: node.end, label: `function ${node.id.name} 整体提升` });
    }
    for (const key of Object.keys(node)) {
      if (AST_SKIP.has(key)) continue;
      visit(node[key], depth + 1);
    }
  };
  visit(ast);
  const after = hoisted.length
    ? `// 作用域顶部（隐式插入）
${hoisted.map((h) => `var ${h}; // 提升：此刻值为 undefined`).join('\n')}

// 原始语句
${code}`
    : `// 本段没有 var 声明\n${code}`;
  return { after, marks, count: hoisted.length + tdz.length, hoisted, tdz };
}

interface ScopeLevel {
  label: string;
  kind: 'global' | 'function' | 'block';
  depth: number;
}

interface Binding {
  name: string;
  depth: number;
  kind: 'param' | 'var' | 'let';
}

/** 教学版作用域分析：全局 / 函数 / 显式块各一层 */
function analyzeScopes(code: string): { levels: ScopeLevel[]; bindings: Binding[]; refs: Array<{ name: string; depth: number }> } {
  const levels: ScopeLevel[] = [{ label: 'global', kind: 'global', depth: 0 }];
  const bindings: Binding[] = [];
  const refs: Array<{ name: string; depth: number }> = [];
  try {
    const ast: any = parse(code, { ecmaVersion: 2022 });
    let depth = 0;
    const visit = (node: any, depth0 = 0) => {
      if (!node || typeof node !== 'object' || depth0 > 300) return;
      if (Array.isArray(node)) {
        node.forEach((n) => visit(n, depth0 + 1));
        return;
      }
      if (typeof node.type !== 'string') return;
      if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
        depth++;
        levels.push({ label: node.id?.name ?? '<anonymous>', kind: 'function', depth });
        node.params?.forEach((p: any) => p.type === 'Identifier' && bindings.push({ name: p.name, depth, kind: 'param' }));
        visit(node.body);
        depth--;
        return;
      }
      if (node.type === 'BlockStatement' && depth > 0) {
        depth++;
        levels.push({ label: `block #${levels.length}`, kind: 'block', depth });
        node.body?.forEach(visit);
        depth--;
        return;
      }
      if (node.type === 'VariableDeclaration') {
        node.declarations.forEach((d: any) => {
          if (d.id.type === 'Identifier') bindings.push({ name: d.id.name, depth: node.kind === 'var' ? Math.max(1, depth) : depth, kind: node.kind === 'var' ? 'var' : 'let' });
        });
      }
      if (node.type === 'Identifier') {
        refs.push({ name: node.name, depth });
        return;
      }
      for (const key of Object.keys(node)) {
        if (AST_SKIP.has(key)) continue;
        visit(node[key], depth0 + 1);
      }
    };
    visit(ast);
  } catch {
    /* 解析失败时只保留全局层 */
  }
  return { levels, bindings, refs };
}

export default function RewriteLab({ embedded = false }: { embedded?: boolean }) {
  const [mode, setMode] = useState<Mode>('inline');
  const [sampleIdx, setSampleIdx] = useState(0);
  const [enabled, setEnabled] = useState(true);

  const list = SAMPLES[mode];
  const sample = list[Math.min(sampleIdx, list.length - 1)];
  const inline = useMemo(() => inlineRewrite(sample.code), [sample.code]);
  const hoist = useMemo(() => hoistReport(sample.code), [sample.code]);
  const scopes = useMemo(() => analyzeScopes(sample.code), [sample.code]);

  const report: Report = mode === 'inline' ? inline : mode === 'hoist' ? hoist : { after: '', marks: [], count: scopes.bindings.length };
  const programSource = mode === 'scope' || !enabled ? sample.code : mode === 'hoist' ? sample.code : inline.after;

  const compiled = useMemo(() => {
    try {
      const program = compile(programSource);
      const out = runSource(program);
      return { program, disasm: disasmText(program), out: { ...out, text: out.output.join(' / ') }, error: null as string | null };
    } catch (e: any) {
      return { program: null, disasm: [] as string[], out: null, error: String(e?.message ?? e) };
    }
  }, [programSource]);

  const baseline = useMemo(() => {
    try {
      const p = compile(sample.code);
      return { n: p.code.length, out: runSource(p).output.join(' / ') as string };
    } catch {
      return null;
    }
  }, [sample.code]);

  return (
    <div className={embedded ? 'lab rewrite-lab is-embedded' : 'lab rewrite-lab'}>
      <div className="lab-main">
        <Panel
          title="源码 · 命中位置"
          hint={sample.note}
          accent="#a78bfa"
          right={
            <Segmented
              options={[
                { value: 'inline', label: '内联' },
                { value: 'hoist', label: '提升' },
                { value: 'scope', label: '作用域' },
              ]}
              value={mode}
              onChange={(v) => {
                setMode(v as Mode);
                setSampleIdx(0);
              }}
              accent="#a78bfa"
            />
          }
        >
          <HighlightedSource code={sample.code} marks={report.marks} />
          <div className="rewrite-samples">
            {list.map((s, i) => (
              <button key={s.label} className={`uiseg-btn ${i === sampleIdx ? 'is-active' : ''}`} onClick={() => setSampleIdx(i)}>
                {s.label}
              </button>
            ))}
            {mode === 'inline' && (
              <button className={`uiseg-btn ${enabled ? 'is-active' : ''}`} onClick={() => setEnabled((v) => !v)}>
                {enabled ? '看改写后' : '看原文'}
              </button>
            )}
          </div>
        </Panel>

        <Panel
          title={mode === 'scope' ? '环境链舞台' : mode === 'inline' ? '改写结果' : '提升后的等效结构'}
          hint={mode === 'scope' ? '同一名字的同色方块，构成一条遮蔽链' : mode === 'inline' ? '被包进函数调用的子树已经不再是单一指令' : 'var 被提到作用域顶部'}
          accent="#ffb86b"
        >
          {mode === 'scope' ? (
            <ScopeStage scopes={scopes} />
          ) : (
            <CodeView code={report.after} title={mode === 'inline' ? 'rewritten.js' : 'hoisted.js'} maxHeight={embedded ? 190 : 250} accent="#ffb86b" />
          )}
        </Panel>

        <div className="metric-row">
          <Metric label="命中" value={report.count} accent="#a78bfa" />
          <Metric label="原文指令" value={baseline?.n ?? '—'} accent="#8ea3bf" />
          <Metric label="当前指令" value={compiled.program?.code.length ?? '—'} accent="#ffb86b" />
          <Metric label="输出" value={compiled.out?.text ?? '—'} accent="#46e0d0" />
        </div>
      </div>

      <div className="lab-side">
        <Panel title="当前指令流" hint="改写会改变指令流，甚至改变输出" accent="#ff6fb5">
          {compiled.error ? (
            <div className="console-err mono">{compiled.error}</div>
          ) : (
            <div className="vm-disasm mono">
              {compiled.disasm.slice(0, 36).map((line, i) => (
                <div key={i} className="vm-disasm-row">
                  <span className="vm-disasm-idx">{String(i).padStart(2, '0')}</span>
                  <span className="vm-disasm-text">{line.replace(/^\s*\d+\s+/, '')}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="这一课在 JSVMP 里的位置" accent="#46e0d0">
          <div className="rewrite-notes">
            {NOTES[mode].map((t, i) => (
              <p key={i}>{t}</p>
            ))}
            <p className="rewrite-verdict">
              原文输出 <b>{baseline?.out || '—'}</b> · 当前输出 <b>{compiled.out?.text || '—'}</b>
              {baseline && compiled.out && baseline.out !== compiled.out.text ? '（改写改变了语义！）' : '（语义保持一致）'}
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}

const NOTES: Record<Mode, string[]> = {
  inline: [
    '把引擎可以直接执行的运算，换成 VM 提供的函数：语义还在，但执行路径转进了解释器。',
    '难点是求值顺序与短路语义：a 先求、b 后求，&& / || 不能被展开成普通函数调用。',
    '被改写的子树保留源码区间，才能在讲解时指回原文。',
  ],
  hoist: [
    '提升把"声明"与"出现位置"解耦：VM 必须先知道每个名字属于哪一层，才能建环境记录。',
    'var 只在函数作用域内提升、初值 undefined；let / const 在声明到达前处于 TDZ，访问即抛错。',
    '同名 var 在多个块里重复声明，最终只有一份绑定——这正是混淆器制造"影子变量"的入口。',
  ],
  scope: [
    '环境链就是 VM 的作用域栈：查找从最内层向外，命中即止。',
    '闭包一被创建就记住当时的整条环境链，调用时以它为父，于是内层函数看得见外层局部变量。',
    'JSVMP 的 CREATE_CLOSURE 与 ENTER_SCOPE 指令，就是为这两件事建数据结构。',
  ],
};

/**
 * 源码 + 命中区间。
 * 早先这里把 renderMarks 的返回值直接放进 <pre>：React 会把它当成数组里的子元素重新协调，
 * 而在服务端渲染下这个过程会退化成极慢的逐子节点比较。改成 memo 组件、一次性拼出 <mark>。
 */
function HighlightedSource({ code, marks }: { code: string; marks: Mark[] }) {
  const nodes = useMemo(() => {
    if (!marks.length) return [code] as const;
    const sorted = [...marks].sort((a, b) => a.start - b.start);
    const merged: Mark[] = [];
    for (const m of sorted) {
      const last = merged[merged.length - 1];
      if (last && m.start < last.end) continue;
      merged.push(m);
    }
    const out: React.ReactNode[] = [];
    let cursor = 0;
    for (const m of merged) {
      if (m.start > cursor) out.push(code.slice(cursor, m.start));
      out.push(
        React.createElement('mark', { key: `m${m.start}`, className: 'rewrite-mark', title: m.label }, code.slice(m.start, m.end)),
      );
      cursor = m.end;
    }
    if (cursor < code.length) out.push(code.slice(cursor));
    return out;
  }, [code, marks]);
  return <pre className="rewrite-source mono">{nodes}</pre>;
}

/** 环境链舞台：D3 画出若干层作用域，并把同名绑定用同色、连线串成遮蔽链 */
function ScopeStage({ scopes }: { scopes: ReturnType<typeof analyzeScopes> }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const levels = scopes.levels;
    const W = 860;
    const COL_W = (W - 120) / Math.max(1, levels.length);
    const boxW = Math.max(96, COL_W - 28);
    const rowH = 26;
    const maxBindings = Math.max(1, ...levels.map((l) => scopes.bindings.filter((b) => b.depth === l.depth).length));
    const H = 150 + maxBindings * rowH;

    svg.attr('viewBox', `0 0 ${W} ${H}`).attr('width', '100%').attr('height', H);

    const names = [...new Set(scopes.bindings.map((b) => b.name))];
    const color = d3.scaleOrdinal<string, string>().domain(names).range(['#46e0d0', '#ff6fb5', '#ffb86b', '#a78bfa', '#86efac', '#60a5fa', '#f472b6']);

    const boxX = (depth: number) => 60 + COL_W * depth + (COL_W - 28) / 2;
    const BOX_Y = 52;

    // 层框
    levels.forEach((level) => {
      const cx = boxX(level.depth);
      svg.append('rect')
        .attr('x', cx - boxW / 2).attr('y', BOX_Y).attr('width', boxW).attr('height', 52)
        .attr('rx', 10).attr('fill', '#0a1322').attr('stroke', level.kind === 'global' ? '#2a3a52' : '#1b2940');
      svg.append('text').attr('x', cx - boxW / 2 + 10).attr('y', BOX_Y + 17).attr('fill', '#5d7391')
        .attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 8.6).attr('letter-spacing', '0.14em')
        .text(level.kind.toUpperCase());
      svg.append('text').attr('x', cx - boxW / 2 + 10).attr('y', BOX_Y + 37).attr('fill', '#dbe7f7')
        .attr('font-size', 12).text(level.label);
    });

    // 绑定方块
    levels.forEach((level) => {
      const list = scopes.bindings.filter((b) => b.depth === level.depth);
      const cx = boxX(level.depth);
      list.forEach((b, i) => {
        const y = BOX_Y + 64 + i * rowH;
        const w = Math.max(70, b.name.length * 8 + 26);
        const g = svg.append('g').attr('transform', `translate(${cx},${y})`);
        g.append('rect').attr('x', -w / 2).attr('y', 0).attr('width', w).attr('height', 20).attr('rx', 4)
          .attr('fill', color(b.name)).attr('fill-opacity', 0.13).attr('stroke', color(b.name)).attr('stroke-opacity', 0.65);
        g.append('text').attr('y', 13.6).attr('text-anchor', 'middle').attr('font-family', 'JetBrains Mono, monospace')
          .attr('font-size', 9.6).attr('fill', color(b.name)).text(b.name);
        g.append('text').attr('x', w / 2 + 6).attr('y', 13.6).attr('font-size', 8).attr('fill', '#5d7391')
          .attr('font-family', 'JetBrains Mono, monospace').text(b.kind === 'param' ? 'arg' : b.kind === 'var' ? 'var' : 'let');
      });
    });

    // 遮蔽链：相邻层同名绑定用同色细线相连
    scopes.bindings.forEach((outer) => {
      const inner = scopes.bindings.find((b) => b.name === outer.name && b.depth === outer.depth + 1);
      if (!inner) return;
      const iOuter = scopes.bindings.filter((b) => b.depth === outer.depth).indexOf(outer);
      const iInner = scopes.bindings.filter((b) => b.depth === inner.depth).indexOf(inner);
      const x1 = boxX(outer.depth) + 22;
      const x2 = boxX(inner.depth) - 22;
      const y1 = BOX_Y + 64 + iOuter * rowH + 10;
      const y2 = BOX_Y + 64 + iInner * rowH + 10;
      svg.append('path')
        .attr('d', `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`)
        .attr('stroke', color(outer.name)).attr('stroke-opacity', 0.55).attr('stroke-width', 1.3).attr('fill', 'none')
        .attr('stroke-dasharray', '5 4');
      svg.append('text').attr('x', (x1 + x2) / 2).attr('y', (y1 + y2) / 2 - 5).attr('text-anchor', 'middle')
        .attr('font-size', 8).attr('font-family', 'JetBrains Mono, monospace').attr('fill', color(outer.name)).attr('opacity', 0.8)
        .text('遮蔽');
    });

    // 查找路径说明
    svg.append('text').attr('x', 60).attr('y', H - 18).attr('fill', '#5d7391')
      .attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 9)
      .text('查找顺序：内层 → 外层 → 全局，命中即止；同色方块是同一个名字的不同绑定');
  }, [scopes]);

  return (
    <div className="rewrite-stage-wrap">
      <svg ref={svgRef} className="pipeline-canvas" aria-label="环境链舞台" />
      {scopes.bindings.length === 0 && <div className="console-dim">（这段源码没有可展示的绑定）</div>}
    </div>
  );
}
