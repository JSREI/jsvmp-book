/**
 * 实验二：AST 探查器
 *
 * 左侧是可编辑的真实 JavaScript 源码，右侧是 acorn 实时解析出的抽象语法树。
 * 悬停/点击树节点，源码中对应区间被高亮；点击 ▾ 折叠子树。
 *
 * 布局自实现：按深度分行、按叶子顺序分列，父节点居中于子节点之上。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { parse } from 'acorn';
import { Panel } from '../components/ui';

const SAMPLES: Array<{ label: string; code: string }> = [
  { label: '函数声明', code: 'function add(a, b) {\n  return a + b;\n}\n' },
  { label: '条件分支', code: 'if (score >= 60) {\n  getUser(score);\n} else {\n  fail();\n}\n' },
  {
    label: '类与静态方法',
    code: 'class Token {\n  constructor(name) {\n    this.name = name;\n  }\n  static of(n) {\n    return new Token(n);\n  }\n}\n',
  },
  { label: '闭包 + 循环', code: 'const fns = [];\nfor (let i = 0; i < 3; i++) {\n  fns.push(() => i * 2);\n}\n' },
];

const NODE_COLORS: Record<string, string> = {
  Program: '#46e0d0',
  FunctionDeclaration: '#a78bfa',
  FunctionExpression: '#a78bfa',
  ArrowFunctionExpression: '#a78bfa',
  BlockStatement: '#60a5fa',
  ReturnStatement: '#60a5fa',
  ExpressionStatement: '#60a5fa',
  IfStatement: '#60a5fa',
  ConditionalExpression: '#60a5fa',
  VariableDeclaration: '#86efac',
  VariableDeclarator: '#86efac',
  CallExpression: '#ffb86b',
  MemberExpression: '#ffb86b',
  BinaryExpression: '#ff6fb5',
  LogicalExpression: '#ff6fb5',
  AssignmentExpression: '#ff6fb5',
  UpdateExpression: '#ff6fb5',
  Identifier: '#8ea3bf',
  Literal: '#ffb86b',
  TemplateLiteral: '#ffb86b',
  ClassDeclaration: '#a78bfa',
  ClassBody: '#60a5fa',
  MethodDefinition: '#a78bfa',
  Property: '#86efac',
  ObjectExpression: '#86efac',
  ArrayExpression: '#86efac',
};

interface AstNode {
  id: number;
  type: string;
  label: string;
  start: number;
  end: number;
  depth: number;
  width: number;
  children: AstNode[];
}

function buildAst(node: any, depth = 0, counter = { id: 0 }): AstNode | null {
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return null;
  const id = counter.id++;
  let label = node.type as string;
  if (node.type === 'Identifier') label = `Identifier "${node.name}"`;
  else if (node.type === 'Literal') {
    const raw = JSON.stringify(node.value);
    label = `Literal ${raw.length > 16 ? raw.slice(0, 16) + '…' : raw}`;
  } else if (node.type === 'BinaryExpression' || node.type === 'LogicalExpression') label = `${node.type} "${node.operator}"`;
  else if (node.type === 'MemberExpression') label = node.computed ? 'MemberExpression [ ]' : 'MemberExpression .';
  else if (node.type === 'CallExpression') label = 'CallExpression ( )';
  else if (node.type === 'VariableDeclaration') label = `${node.kind} 声明`;
  else if (node.id?.name) label = `${node.type} ${node.id.name}`;

  const children: AstNode[] = [];
  const skip = new Set(['type', 'start', 'end', 'loc', 'range', 'raw']);
  for (const key of Object.keys(node)) {
    if (skip.has(key)) continue;
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) {
        const n = buildAst(item, depth + 1, counter);
        if (n) children.push(n);
      }
    } else if (child && typeof child === 'object' && typeof child.type === 'string') {
      const n = buildAst(child, depth + 1, counter);
      if (n) children.push(n);
    }
  }
  const raw = JSON.stringify(node.value);
  void raw;
  return { id, type: node.type, label, start: node.start ?? 0, end: node.end ?? 0, depth, width: 0, children };
}

function walk(node: AstNode, fn: (n: AstNode) => void) {
  fn(node);
  node.children.forEach((c) => walk(c, fn));
}

function countTypes(root: AstNode): Array<{ type: string; count: number }> {
  const map = new Map<string, number>();
  walk(root, (n) => map.set(n.type, (map.get(n.type) ?? 0) + 1));
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([type, count]) => ({ type, count }));
}

/** 自顶向下布局：depth 决定行，叶子顺序决定列，父节点居中于子节点之上 */
function layoutTree(root: AstNode): { nodes: Array<{ node: AstNode; x: number; y: number }>; width: number; height: number } {
  const nodes: Array<{ node: AstNode; x: number; y: number }> = [];
  const ROW = 42;
  const COL = 176;
  let leaf = 0;
  let maxDepth = 0;
  const visit = (n: AstNode): number => {
    maxDepth = Math.max(maxDepth, n.depth);
    n.width = Math.max(92, n.label.length * 7.6 + 24);
    const y = n.depth * ROW + 24;
    if (n.children.length === 0) {
      const x = leaf * COL;
      leaf++;
      nodes.push({ node: n, x, y });
      return x;
    }
    const childXs = n.children.map(visit);
    const x = (childXs[0] + childXs[childXs.length - 1]) / 2;
    nodes.push({ node: n, x, y });
    return x;
  };
  visit(root);
  return { nodes, width: Math.max(300, leaf * COL + 60), height: (maxDepth + 1) * ROW + 64 };
}

export default function AstLab({ embedded = false }: { embedded?: boolean }) {
  const [code, setCode] = useState(SAMPLES[0].code);
  const [selected, setSelected] = useState<AstNode | null>(null);
  const [hovered, setHovered] = useState<AstNode | null>(null);

  const parsed = useMemo(() => {
    try {
      const ast = parse(code, { ecmaVersion: 2022, locations: true });
      return { root: buildAst(ast), error: null as string | null };
    } catch (e: any) {
      return { root: null, error: `${e.message}${e.loc ? `（第 ${e.loc.line} 行）` : ''}` as string };
    }
  }, [code]);

  const types = parsed.root ? countTypes(parsed.root) : [];
  const active = hovered ?? selected;

  return (
    <div className={embedded ? 'lab ast-lab is-embedded' : 'lab ast-lab'}>
      <div className="lab-main ast-editor-col">
        <Panel title="源码" hint="可编辑，实时解析" right={<span className="chip mono">{code.length} 字符</span>} accent="#a78bfa">
          <div className="ast-textarea-wrap">
            <textarea
              className="ast-textarea mono"
              spellCheck={false}
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setSelected(null);
              }}
            />
            {active && <SourceHighlight code={code} start={active.start} end={active.end} />}
          </div>
          <div className="ast-samples">
            {SAMPLES.map((s) => (
              <button
                key={s.label}
                className="uiseg-btn"
                onClick={() => {
                  setCode(s.code);
                  setSelected(null);
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="节点类型分布" accent="#ffb86b">
          {parsed.error ? (
            <span className="console-err mono">{parsed.error}</span>
          ) : (
            <div className="ast-types">
              {types.map((t) => (
                <div key={t.type} className="ast-type">
                  <span className="ast-type-dot" style={{ background: NODE_COLORS[t.type] ?? '#8ea3bf' }} />
                  <span className="ast-type-name mono">{t.type}</span>
                  <span className="ast-type-count mono">{t.count}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="lab-side ast-tree-col">
        <Panel
          title="抽象语法树"
          hint={parsed.error ? '解析失败' : '悬停节点高亮源码区间'}
          right={<span className="chip mono mono-dim">{active ? `[${active.start}, ${active.end})` : '—'}</span>}
          accent="#a78bfa"
        >
          {parsed.error ? (
            <div className="console-err mono ast-error">{parsed.error}</div>
          ) : (
            <AstTree root={parsed.root!} active={active} onHover={setHovered} onSelect={setSelected} embedded={embedded} />
          )}
        </Panel>
        {active && (
          <Panel title="选中节点" accent="#46e0d0">
            <div className="kv-list">
              <KV k="类型" v={active.type} />
              <KV k="源码" v={code.slice(active.start, active.end).replace(/\s+/g, ' ').slice(0, 70) || '∅'} />
              <KV k="区间" v={`${active.start} – ${active.end}`} />
              <KV k="子节点" v={String(active.children.length)} />
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="kv-row">
      <span className="kv-k">{k}</span>
      <span className="kv-v mono">{v}</span>
    </div>
  );
}

/** 源码高亮层：与 textarea 字体/内边距一致，叠在底层 */
function SourceHighlight({ code, start, end }: { code: string; start: number; end: number }) {
  return (
    <div className="ast-highlight mono" aria-hidden>
      <pre className="ast-hl-pre">
        <span className="hl-dim">{code.slice(0, start)}</span>
        <mark className="hl-mark">{code.slice(start, end) || ' '}</mark>
        <span className="hl-rest">{code.slice(end)}</span>
      </pre>
    </div>
  );
}

function AstTree({
  root,
  active,
  onHover,
  onSelect,
  embedded,
}: {
  root: AstNode;
  active: AstNode | null;
  onHover: (n: AstNode | null) => void;
  onSelect: (n: AstNode) => void;
  embedded?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());

  const visibleRoot = useMemo(() => {
    const clone = (n: AstNode): AstNode => ({
      ...n,
      children: collapsed.has(n.id) ? [] : n.children.map(clone),
    });
    return clone(root);
  }, [root, collapsed]);

  const layout = useMemo(() => layoutTree(visibleRoot), [visibleRoot]);

  const childCountOf = useMemo(() => {
    const map = new Map<number, number>();
    walk(root, (n) => map.set(n.id, n.children.length));
    return map;
  }, [root]);

  // 让活动节点进入视口
  useEffect(() => {
    if (!active || !scrollRef.current) return;
    const item = layout.nodes.find((n) => n.node.id === active.id);
    if (!item) return;
    const el = scrollRef.current;
    const box = { x: item.x, y: item.y };
    if (box.y < el.scrollTop || box.y + 30 > el.scrollTop + el.clientHeight) {
      el.scrollTo({ top: Math.max(0, box.y - el.clientHeight / 2), behavior: 'smooth' });
    }
    if (box.x + 200 < el.scrollLeft || box.x > el.scrollLeft + el.clientWidth - 220) {
      el.scrollTo({ left: Math.max(0, box.x - el.clientWidth / 2), behavior: 'smooth' });
    }
  }, [active, layout]);

  return (
    <div className="ast-tree-wrap">
      <div className="ast-tree-scroll" ref={scrollRef} style={{ maxHeight: embedded ? 320 : 470 }}>
        <svg width={layout.width} height={layout.height} viewBox={`0 0 ${layout.width} ${layout.height}`} className="ast-tree-svg">
          {/* 连线（先画） */}
          {layout.nodes.map(({ node, x, y }) => {
            const kids = layout.nodes.filter((m) => node.children.includes(m.node));
            return kids.map((k) => {
              const x1 = x + node.width / 2;
              const y1 = y + 20;
              const x2 = k.x + k.node.width / 2;
              const y2 = k.y;
              const midY = (y1 + y2) / 2;
              return (
                <path
                  key={`${node.id}-${k.node.id}`}
                  d={`M${x1},${y1} C${x1},${midY} ${x2},${midY} ${x2},${y2}`}
                  stroke={NODE_COLORS[k.node.type] ?? '#8ea3bf'}
                  strokeOpacity={active && (active.id === k.node.id || active.id === node.id) ? 0.85 : 0.22}
                  strokeWidth={1}
                  fill="none"
                />
              );
            });
          })}
          {/* 节点 */}
          {layout.nodes.map(({ node, x, y }) => {
            const color = NODE_COLORS[node.type] ?? '#8ea3bf';
            const isActive = active?.id === node.id;
            const childCount = childCountOf.get(node.id) ?? 0;
            return (
              <g
                key={node.id}
                transform={`translate(${x},${y})`}
                className="ast-node"
                onMouseEnter={() => onHover(node)}
                onMouseLeave={() => onHover(null)}
                onClick={() => onSelect(node)}
              >
                <rect
                  x={0}
                  y={0}
                  width={node.width}
                  height={20}
                  rx={5}
                  fill={isActive ? color : '#0c1626'}
                  fillOpacity={isActive ? 0.24 : 1}
                  stroke={isActive ? color : '#1b2940'}
                  strokeWidth={isActive ? 1.4 : 1}
                />
                <circle cx={8} cy={10} r={3} fill={color} />
                <text x={16} y={13.5} fontFamily="JetBrains Mono, monospace" fontSize={10.2} fill={isActive ? '#ffffff' : '#c3d2e6'}>
                  {node.label}
                </text>
                {childCount > 0 && (
                  <g
                    transform={`translate(${node.width / 2 - 10}, 22)`}
                    className="ast-fold"
                    onMouseEnter={() => onHover(null)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCollapsed((prev) => {
                        const next = new Set(prev);
                        if (next.has(node.id)) next.delete(node.id);
                        else next.add(node.id);
                        return next;
                      });
                    }}
                  >
                    <rect x={0} y={0} width={20} height={13} rx={3} fill="#0c1626" stroke="#1b2940" />
                    <text x={10} y={9.5} textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize={8} fill="#5d7391">
                      {collapsed.has(node.id) ? `+${childCount}` : '–'}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="ast-tree-hint">自上而下为层级 · 节点下方的 – / + 可折叠子树 · 点击节点查看源码</div>
    </div>
  );
}
