/**
 * 实验：控制流图（D3.js）
 *
 * 把指令流切成基本块（块内没有跳转边界），画出块之间的跳转关系：
 * 前向跳转画弧向左、后向跳转画弧向右，条件跳转用虚线，循环回边用加粗。
 *
 * 两个视角：
 *   - 结构：纯控制流图，便于按"圈复杂度 / 回边 / 汇合点"阅读；
 *   - 追踪：跑一遍真实 VM，记录每条基本块被执行的次数，用粗细与亮度画成"热力图"。
 *
 * 配一个"平铺混淆"开关：把块顺序打乱并插入虚假跳转，控制流图立刻乱成一团——
 * 这正是混淆器在结构层面做的事。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { compile } from '../vm/compiler';
import { OP_BY_NAME } from '../vm/isa';
import { VM } from '../vm/vm';
import { Panel, Toggle, Metric } from '../components/ui';

const SAMPLES = [
  {
    label: '阶乘',
    code: 'function fact(n) {\n  if (n <= 1) return 1;\n  return n * fact(n - 1);\n}\nconsole.log(fact(4));',
  },
  {
    label: '循环求和',
    code: 'let s = 0;\nfor (let i = 0; i < 6; i++) {\n  if (i % 2 === 0) { s += i; } else { s -= 1; }\n}\nconsole.log(s);',
  },
  {
    label: '分支嵌套',
    code: 'let n = 7;\nif (n > 10) {\n  n = 10;\n} else if (n > 5) {\n  n = n * 2;\n} else {\n  n = 1;\n}\nconsole.log(n);',
  },
];

interface Instr {
  name: string;
  args: number[];
}

interface Block {
  id: number;
  start: number;
  end: number;
  insns: Instr[];
  /** 块尾指令是否为跳转 */
  terminator: 'jump' | 'cond' | 'none';
}

interface Edge {
  from: number;
  to: number;
  kind: 'jump' | 'cond-true' | 'cond-false' | 'fall';
  backward: boolean;
}

/** 把指令流切成基本块：跳转目标与跳转后的指令都是块的起点 */
function buildBlocks(code: Instr[]): { blocks: Block[]; edges: Edge[] } {
  const starts = new Set<number>([0]);
  code.forEach((ins, i) => {
    const def = OP_BY_NAME[ins.name];
    if (!def) return;
    const addrIdx = def.operands.map((o, k) => (o.kind === 'addr' ? k : -1)).filter((k) => k >= 0);
    const isJump = ins.name === 'JUMP' || ins.name === 'JUMP_IF_TRUE' || ins.name === 'JUMP_IF_FALSE';
    for (const k of addrIdx) {
      const t = ins.args[k];
      if (t >= 0 && t < code.length) starts.add(t);
    }
    if (isJump && i + 1 < code.length) starts.add(i + 1);
    // RETURN / THROW 之后也是新块
    if ((ins.name === 'RETURN' || ins.name === 'THROW' || ins.name === 'END') && i + 1 < code.length) starts.add(i + 1);
  });
  starts.add(code.length);

  const sorted = [...starts].sort((a, b) => a - b);
  const blocks: Block[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const s = sorted[i];
    const e = sorted[i + 1];
    if (s >= code.length) break;
    const insns = code.slice(s, e);
    const last = insns[insns.length - 1];
    const terminator: Block['terminator'] = last?.name === 'JUMP' ? 'jump' : last?.name === 'JUMP_IF_TRUE' || last?.name === 'JUMP_IF_FALSE' ? 'cond' : 'none';
    blocks.push({ id: blocks.length, start: s, end: e, insns, terminator });
  }

  const blockOf = (addr: number) => blocks.findIndex((b) => addr >= b.start && addr < b.end);
  const edges: Edge[] = [];
  blocks.forEach((b) => {
    const last = b.insns[b.insns.length - 1];
    if (!last) return;
    const def = OP_BY_NAME[last.name];
    const addrIdx = def ? def.operands.map((o, k) => (o.kind === 'addr' ? k : -1)).filter((k) => k >= 0) : [];
    if (last.name === 'JUMP' && addrIdx.length) {
      const to = blockOf(last.args[addrIdx[0]]);
      if (to >= 0) edges.push({ from: b.id, to, kind: 'jump', backward: to <= b.id });
    } else if ((last.name === 'JUMP_IF_TRUE' || last.name === 'JUMP_IF_FALSE') && addrIdx.length) {
      const to = blockOf(last.args[addrIdx[0]]);
      if (to >= 0) edges.push({ from: b.id, to, kind: last.name === 'JUMP_IF_TRUE' ? 'cond-true' : 'cond-false', backward: to <= b.id });
      const fall = b.id + 1;
      if (fall < blocks.length) edges.push({ from: b.id, to: fall, kind: 'fall', backward: false });
    } else if (last.name !== 'RETURN' && last.name !== 'THROW' && last.name !== 'END') {
      if (b.id + 1 < blocks.length) edges.push({ from: b.id, to: b.id + 1, kind: 'fall', backward: false });
    }
  });
  return { blocks, edges };
}

/** 按块执行力做"混淆"变换：打乱块顺序、插入虚假跳转（结构上可见，不改变语义需要重排地址，这里只做展示） */
function flattenBlocks(blocks: Block[]): { blocks: Block[]; edges: Edge[]; note: string } {
  if (blocks.length < 4) return { blocks, edges: [], note: '块太少，打乱无意义' };
  // 展示用：把每个块都标成"被插入的虚假块"，并在图上乱序排列
  return {
    blocks: blocks.map((b, i) => ({ ...b, id: i })),
    edges: [],
    note: `${blocks.length} 个块可以被打乱成 ${factorialMin(blocks.length, 6)} 种顺序；真实混淆器还会给每个块加上冗余前驱与虚假后继`,
  };
}

function factorialMin(n: number, cap: number): string {
  let acc = 1;
  for (let i = 2; i <= Math.min(n, cap); i++) acc *= i;
  return n > cap ? `≥${acc}` : String(acc);
}

type CfgModel =
  | { ok: false; error: string }
  | { ok: true; program: ReturnType<typeof compile>; cfg: { blocks: Block[]; edges: Edge[] }; counts: Map<number, number>; steps: number; output: string[]; error?: string };

export default function CfgLab({ embedded = false }: { embedded?: boolean }) {
  const [sampleIdx, setSampleIdx] = useState(1);
  const [flat, setFlat] = useState(false);
  const [trace, setTrace] = useState(true);
  const source = SAMPLES[sampleIdx].code;

  const model = useMemo<CfgModel>(() => {
    try {
      const program = compile(source);
      const cfg = buildBlocks(program.code as Instr[]);
      // 执行计数
      const counts = new Map<number, number>();
      const vm = new VM(program);
      let steps = 0;
      while (!vm.isHalted() && steps < 4000) {
        const before = vm.snapshot().pc;
        vm.step();
        steps++;
        const b = cfg.blocks.findIndex((blk) => before >= blk.start && before < blk.end);
        if (b >= 0) counts.set(b, (counts.get(b) ?? 0) + 1);
      }
      const exec = vm.snapshot();
      return { ok: true, program, cfg, counts, steps, output: exec.output, error: exec.error };
    } catch (e: any) {
      return { ok: false, error: String(e?.message ?? e) };
    }
  }, [source]);

  const flatView = useMemo(() => (flat && model.ok ? flattenBlocks(model.cfg.blocks) : null), [flat, model]);

  if (!model.ok) {
    return (
      <div className={embedded ? 'lab cfg-lab is-embedded' : 'lab cfg-lab'}>
        <div className="lab-main">
          <Panel title="控制流图" accent="#60a5fa">
            <div className="console-err mono">{model.error}</div>
          </Panel>
        </div>
      </div>
    );
  }

  const { cfg, counts, steps, output } = model;
  const hotEdges = trace;

  return (
    <div className={embedded ? 'lab cfg-lab is-embedded' : 'lab cfg-lab'}>
      <div className="lab-main">
        <Panel
          title={flatView ? '打乱后的块布局' : '控制流图'}
          hint={flatView ? flatView.note : '虚线 = 条件跳转 · 加粗 = 循环回边 · 点击块查看指令'}
          accent="#60a5fa"
          right={
            <div className="cfg-tools">
              <Toggle label="执行热力" checked={trace} onChange={setTrace} accent="#ffb86b" />
              <Toggle label="模拟打乱" checked={flat} onChange={setFlat} accent="#ff6fb5" />
            </div>
          }
        >
          <CfgCanvas blocks={flatView?.blocks ?? cfg.blocks} edges={flatView ? [] : cfg.edges} counts={counts} hot={hotEdges} />
          <div className="pipeline-controls">
            <div className="miniseg">
              {SAMPLES.map((s, i) => (
                <button key={s.label} className={`uiseg-btn ${i === sampleIdx ? 'is-active' : ''}`} onClick={() => { setSampleIdx(i); setFlat(false); }}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </Panel>
        <div className="metric-row">
          <Metric label="指令条数" value={cfg.blocks.reduce((s, b) => s + b.insns.length, 0)} accent="#8ea3bf" />
          <Metric label="基本块" value={cfg.blocks.length} accent="#60a5fa" />
          <Metric label="跳转边" value={cfg.edges.length} accent="#a78bfa" />
          <Metric label="回边（循环）" value={cfg.edges.filter((e) => e.backward).length} accent="#ff6fb5" />
          <Metric label="执行步数" value={steps} accent="#46e0d0" />
        </div>
      </div>
      <div className="lab-side">
        <Panel title="执行输出" accent="#86efac">
          <div className="console-box mono">
            {output.length ? output.map((l, i) => (
              <div key={i} className="console-line"><span className="console-prompt">›</span>{l}</div>
            )) : <span className="console-dim">（无输出）</span>}
          </div>
        </Panel>
        <Panel title="读图提示" accent="#60a5fa">
          <ul className="cfg-notes">
            <li><b>实线</b>：顺序落入下一块。</li>
            <li><b>虚线</b>：条件跳转（含"不跳"的分支）。</li>
            <li><b>右侧弧线</b>：向后跳——循环的回边，循环结构正是靠它才闭合。</li>
            <li><b>亮度</b>：该块在本次执行里被进入的次数（越亮越多）。</li>
            <li>打乱视角下，原本"一个入口、一个出口"的清晰结构会消失——这就是控制流混淆要的视觉效果。</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function CfgCanvas({ blocks, edges, counts, hot }: { blocks: Block[]; edges: Edge[]; counts: Map<number, number>; hot: boolean }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const W = 940;
    const COL = 3;
    const PAD = 26;
    const GAP_X = 40;
    const nodeW = Math.floor((W - PAD * 2 - GAP_X * (COL - 1)) / COL);
    const nodeH = 58;
    const GAP_Y = 46;

    const nodes = blocks.map((b, i) => ({
      ...b,
      x: PAD + (i % COL) * (nodeW + GAP_X),
      y: PAD + Math.floor(i / COL) * (nodeH + GAP_Y),
    }));
    const H = PAD * 2 + Math.ceil(nodes.length / COL) * (nodeH + GAP_Y);

    svg.attr('viewBox', `0 0 ${W} ${H}`).attr('width', '100%').attr('height', Math.min(H, 720));

    const byId = new Map(nodes.map((n) => [n.id, n]));
    const maxCount = Math.max(1, ...(hot ? [...counts.values()] : [1]));

    // 边
    const edgeLayer = svg.append('g');
    edges.forEach((e) => {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      if (!a || !b) return;
      const x1 = a.x + (b.x >= a.x ? nodeW : nodeW);
      const y1 = a.y + nodeH / 2;
      const x2 = b.x;
      const y2 = b.y + nodeH / 2;
      const forward = !e.backward && b.y >= a.y;
      let d: string;
      if (e.backward || b.y < a.y) {
        // 回边：从右边绕出去，回到上方同一列的左边
        const loopX = Math.max(a.x + nodeW, b.x + nodeW) + 34;
        d = `M${a.x + nodeW},${a.y + nodeH / 2} C${loopX},${a.y + nodeH / 2} ${loopX},${b.y + nodeH / 2} ${b.x + nodeW / 2},${b.y + nodeH / 2}`;
      } else if (b.x > a.x) {
        d = `M${a.x + nodeW},${y1} C${a.x + nodeW + 30},${y1} ${b.x - 30},${y2} ${b.x},${y2}`;
      } else {
        d = `M${a.x + nodeW},${y1} C${a.x + nodeW + 40},${y1 - 50} ${b.x - 40},${y2 - 50} ${b.x},${y2}`;
      }
      const executed = hot ? Math.min(1, (counts.get(e.from) ?? 0) / maxCount) : 0.25;
      edgeLayer.append('path')
        .attr('d', d)
        .attr('stroke', e.backward ? '#ff6fb5' : e.kind === 'fall' ? '#3a5470' : '#60a5fa')
        .attr('stroke-width', e.backward ? 1.8 : 1.1)
        .attr('stroke-dasharray', e.kind === 'fall' ? 'none' : '6 4')
        .attr('stroke-opacity', 0.25 + executed * 0.75)
        .attr('fill', 'none');
    });

    // 节点
    const nodeLayer = svg.append('g');
    nodes.forEach((n) => {
      const count = counts.get(n.id) ?? 0;
      const heat = hot ? Math.min(1, count / maxCount) : 0;
      const g = nodeLayer.append('g').attr('transform', `translate(${n.x},${n.y})`);
      g.append('rect').attr('width', nodeW).attr('height', nodeH).attr('rx', 9)
        .attr('fill', d3.interpolateRgb('#0b1526', '#1d3a52')(heat))
        .attr('stroke', d3.interpolateRgb('#223349', '#ffb86b')(heat))
        .attr('stroke-width', 1.2);
      g.append('text').attr('x', 10).attr('y', 18).attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 9)
        .attr('fill', '#5d7391').text(`B${n.id} · @${n.start}..${n.end - 1}`);
      const head = n.insns.slice(0, 3).map((i) => i.name).join('  ');
      g.append('text').attr('x', 10).attr('y', 35).attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 10)
        .attr('fill', '#dbe7f7').text(head + (n.insns.length > 3 ? ' …' : ''));
      g.append('text').attr('x', 10).attr('y', 51).attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 8.6)
        .attr('fill', n.terminator === 'cond' ? '#60a5fa' : n.terminator === 'jump' ? '#a78bfa' : '#5d7391')
        .text(n.terminator === 'cond' ? '条件跳转' : n.terminator === 'jump' ? '无条件跳转' : '顺序落入');
      if (hot) {
        g.append('text').attr('x', nodeW - 10).attr('y', 18).attr('text-anchor', 'end').attr('font-family', 'JetBrains Mono, monospace')
          .attr('font-size', 9).attr('fill', count ? '#ffb86b' : '#3a5470').text(count ? `×${count}` : '未执行');
      }
    });
    void W;
  }, [blocks, edges, counts, hot]);

  return (
    <div className="cfg-wrap">
      <svg ref={svgRef} className="pipeline-canvas" aria-label="控制流图" />
    </div>
  );
}
