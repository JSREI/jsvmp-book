/**
 * 实验一：保护流水线（D3.js）
 *
 * 一条源码在 JSVMP 里要经历四个形态：源码 → AST → 自定义指令 → 编码字节，最后由 VM 执行。
 * 画布上的方块不是装饰：每一个就是那一个 token / AST 节点 / 指令 / 字节组本身。
 *
 * 两种看法：
 *   1. 流水线：四条传送带，一道光带扫过时各阶段同步推进，点击方块看它"在别的形态下长什么样"。
 *   2. 级间对应：同一列的位置 = 同一族样本，用连线量出"哪条指令还记得源码、哪条已经不可读了"。
 *
 * 全程真实数据：AST 来自 acorn，指令来自我们的编译器，字节来自编码器。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Panel, Slider, CodeView, Metric, Legend, Segmented } from '../components/ui';
import { runPipeline, type PipelineStats, type StageSample, type Stage } from '../vm/animate';

const SOURCE_CHOICES = [
  { label: '算术', code: 'let a = 10;\nlet b = a * 2 + 3;\nconsole.log(b);' },
  { label: '分支', code: 'let a = 3, b = 9;\nlet max = a > b ? a : b;\nconsole.log(max);' },
  { label: '循环', code: 'let s = 0;\nfor (let i = 0; i < 4; i++) {\n  s += i;\n}\nconsole.log(s);' },
  { label: '递归', code: 'function f(n) {\n  if (n <= 1) return 1;\n  return n * f(n - 1);\n}\nconsole.log(f(4));' },
];

export const STAGE_META: Record<Stage, { label: string; en: string; color: string }> = {
  source: { label: '源码', en: 'SOURCE', color: '#8ea3bf' },
  ast: { label: '语法树', en: 'AST', color: '#a78bfa' },
  isa: { label: '指令', en: 'INSTRUCTION', color: '#ffb86b' },
  bytes: { label: '字节', en: 'BYTECODE', color: '#ff6fb5' },
};
const STAGES: Stage[] = ['source', 'ast', 'isa', 'bytes'];

/**
 * 同一族：指令与字节组共用指令下标；源码 token 与 AST 节点共用源码区间。
 * 跨阶段（如 AST 节点 ↔ 指令）用"指令的源码映射落在该区间内"判断。
 */
function sameFamily(a: StageSample, b: StageSample): boolean {
  if (a.index !== undefined && b.index !== undefined) return a.index === b.index;
  if (a.stage === 'source' || a.stage === 'ast') {
    if (b.stage === 'source' || b.stage === 'ast') {
      return !!a.origin && !!b.origin && a.origin.start === b.origin.start && a.origin.end === b.origin.end;
    }
  }
  // 一个样本的源码区间包含另一个样本的起点：程序结构包含子结构
  if (a.origin && b.origin && (a.stage === 'source' || a.stage === 'ast')) {
    return b.origin.start >= a.origin.start && b.origin.start < Math.max(a.origin.end, a.origin.start + 1);
  }
  return false;
}

export default function PipelineLab({ embedded = false }: { embedded?: boolean }) {
  const [sourceIdx, setSourceIdx] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(true);
  const [view, setView] = useState<'belt' | 'matrix'>('belt');
  const [selected, setSelected] = useState<StageSample | null>(null);
  const source = SOURCE_CHOICES[sourceIdx].code;
  const stats = useMemo(() => runPipeline(source), [source]);

  const select = useCallback(
    (s: StageSample | null) => {
      setSelected((cur) => (cur && s && sameFamily(cur, s) && cur.text === s.text ? null : s));
    },
    [],
  );

  const metrics = [
    { label: '源码 token', value: stats.counts.source, accent: '#8ea3bf' },
    { label: 'AST 节点', value: stats.counts.ast, accent: '#a78bfa' },
    { label: '指令条数', value: stats.instructions, accent: '#ffb86b' },
    { label: '字节数', value: stats.bytes, accent: '#ff6fb5' },
    { label: '寄存器槽', value: stats.registers, accent: '#60a5fa' },
    { label: '执行步数', value: stats.steps, accent: '#46e0d0' },
  ];

  return (
    <div className={embedded ? 'lab pipeline-lab is-embedded' : 'lab pipeline-lab'}>
      <div className="lab-main">
        <Panel
          title={view === 'belt' ? '保护流水线' : '级间对应'}
          hint={view === 'belt' ? '一道光带扫过，四个阶段同步呈现' : '同一列 = 同一族；连线越多，说明这一段的可追溯性越强'}
          accent="#46e0d0"
          right={
            <div className="pipeline-panel-tools">
              <Segmented
                options={[{ value: 'belt', label: '流水线' }, { value: 'matrix', label: '级间对应' }]}
                value={view}
                onChange={(v) => setView(v as 'belt' | 'matrix')}
                accent="#46e0d0"
              />
              {view === 'belt' && (
                <button className="btn btn-icon" onClick={() => setRunning((v) => !v)} title={running ? '暂停' : '继续'}>
                  {running ? '⏸' : '▶'}
                </button>
              )}
            </div>
          }
        >
          {view === 'belt' ? (
            <BeltView
              stats={stats}
              progress={progress}
              running={running}
              speed={speed}
              selected={selected}
              onSelect={select}
              onProgress={setProgress}
            />
          ) : (
            <MatrixView stats={stats} selected={selected} onSelect={select} />
          )}
          <div className="pipeline-controls">
            <div className="miniseg">
              {SOURCE_CHOICES.map((c, i) => (
                <button
                  key={c.label}
                  className={`uiseg-btn ${i === sourceIdx ? 'is-active' : ''}`}
                  onClick={() => {
                    setSourceIdx(i);
                    setSelected(null);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
            {view === 'belt' && (
              <Slider
                label="推进"
                value={Number(progress.toFixed(2))}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => {
                  setRunning(false);
                  setProgress(v);
                }}
                accent="#46e0d0"
              />
            )}
            {view === 'belt' && <Slider label="流速" value={speed} min={0.2} max={2.4} step={0.1} onChange={setSpeed} unit="×" />}
          </div>
          <Legend items={STAGES.map((k) => ({ color: STAGE_META[k].color, label: `${STAGE_META[k].label} · ${STAGE_META[k].en}` }))} />
        </Panel>

        <div className="metric-row">
          {metrics.map((m) => (
            <Metric key={m.label} label={m.label} value={m.value} accent={m.accent} />
          ))}
        </div>
      </div>

      <div className="lab-side">
        <Panel title="源程序" hint="变换的起点" accent="#a78bfa">
          <CodeView code={source} title="input.js" maxHeight={embedded ? 140 : 190} accent="#a78bfa" />
        </Panel>
        <Panel
          title={selected ? `样本 · ${STAGE_META[selected.stage].label}` : '样本详情'}
          hint={selected ? '同一个族的样本会同时点亮' : '点画布上的任意方块'}
          accent="#46e0d0"
        >
          {selected ? <SampleDetail sample={selected} source={source} stats={stats} /> : <SampleEmpty />}
        </Panel>
        <Panel title="VM 执行输出" hint="真实运行结果" accent="#46e0d0">
          <div className="console-box mono">
            {stats.error ? (
              <span className="console-err">{stats.error}</span>
            ) : stats.output.length ? (
              stats.output.map((l, i) => (
                <div key={i} className="console-line">
                  <span className="console-prompt">›</span>
                  {l}
                </div>
              ))
            ) : (
              <span className="console-dim">（无输出）</span>
            )}
          </div>
        </Panel>
        <Panel title="解剖" accent="#ff6fb5">
          <div className="kv-list">
            <KV k="平均字节/指令" v={(stats.bytes / Math.max(1, stats.instructions)).toFixed(2)} />
            <KV k="AST 节点/指令" v={(stats.counts.ast / Math.max(1, stats.instructions)).toFixed(2)} />
            <KV k="token/指令" v={(stats.counts.source / Math.max(1, stats.instructions)).toFixed(2)} />
            <KV k="执行步数" v={String(stats.steps)} />
          </div>
        </Panel>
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

function SampleEmpty() {
  return (
    <div className="pipeline-empty">
      <p>四条带子上从上到下依次是：源码 token、AST 节点、VM 指令、编码字节。</p>
      <p>点任意方块，这里会列出它在各形态下的"分身"，并把源码里对应的那一段高亮出来。</p>
    </div>
  );
}

/** 同一族在四个阶段的样子；指令若有源码映射，其源码区间也标出来 */
function SampleDetail({ sample, source, stats }: { sample: StageSample; source: string; stats: PipelineStats }) {
  const family = useMemo(() => {
    const out: Record<Stage, StageSample[]> = { source: [], ast: [], isa: [], bytes: [] };
    const origin = sample.origin;
    for (const s of stats.samples) {
      if (sameFamily(s, sample)) {
        out[s.stage].push(s);
      } else if (origin && s.origin && s.stage === 'isa' && s.origin.start >= origin.start && s.origin.start <= origin.end) {
        out.isa.push(s);
      }
    }
    return out;
  }, [sample, stats]);

  const origin = sample.origin;

  return (
    <div className="pipeline-detail">
      <div className="pipeline-detail-text mono">{sample.text}</div>
      {origin && (
        <div className="pipeline-detail-src mono">
          <span className="pipeline-detail-src-label">
            源码 [{origin.start}, {origin.end})
          </span>
          <span className="pipeline-detail-src-window">
            {source.slice(Math.max(0, origin.start - 16), origin.start)}
            <mark>{source.slice(origin.start, origin.end)}</mark>
            {source.slice(origin.end, origin.end + 16)}
          </span>
        </div>
      )}
      <div className="pipeline-detail-family">
        {STAGES.map((stage) => (
          <div key={stage} className="pipeline-family-row" style={{ ['--stage' as string]: STAGE_META[stage].color }}>
            <span className="pipeline-family-stage">{STAGE_META[stage].label}</span>
            <span className="pipeline-family-items mono">
              {family[stage].length ? (
                family[stage].slice(0, 2).map((s, i) => (
                  <span key={i} className="pipeline-family-chip">
                    {s.stage === 'bytes' ? '' : ''}
                    {s.text.length > 44 ? s.text.slice(0, 43) + '…' : s.text}
                  </span>
                ))
              ) : (
                <span className="pipeline-family-none">— 无对应 —</span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const W = 960;
const H = 400;
const PAD = 96;
const ROW = H / 4;

interface BeltCell {
  sample: StageSample;
  x: number;
  w: number;
}

/** 按"体量"把每个阶段的样本横向均分，保证互不重叠 */
function layoutBelts(stats: PipelineStats): BeltCell[][] {
  return STAGES.map((stage) => {
    const list = stats.samples.filter((s) => s.stage === stage);
    const weights = list.map((s) => Math.max(1, Math.sqrt(s.weight)));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    return list.map((s, i) => {
      const before = acc / total;
      acc += weights[i];
      const after = acc / total;
      const w = Math.min(150, Math.max(14, (after - before) * (W - PAD * 2) - 4));
      return { sample: s, x: PAD + (W - PAD * 2) * ((before + after) / 2), w };
    });
  });
}

function yOf(stageIdx: number): number {
  return ROW * stageIdx + ROW / 2;
}

function BeltView({
  stats,
  progress,
  running,
  speed,
  selected,
  onSelect,
  onProgress,
}: {
  stats: PipelineStats;
  progress: number;
  running: boolean;
  speed: number;
  selected: StageSample | null;
  onSelect: (s: StageSample | null) => void;
  onProgress: (v: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const belts = useMemo(() => layoutBelts(stats), [stats]);
  const latest = useRef({ running, speed, progress, selected, onSelect, onProgress });
  latest.current = { running, speed, progress, selected, onSelect, onProgress };

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const defs = svg.append('defs');
    const sweepGrad = defs.append('linearGradient').attr('id', 'pl-sweep').attr('x1', 0).attr('x2', 1);
    sweepGrad.append('stop').attr('offset', '0%').attr('stop-color', '#46e0d0').attr('stop-opacity', 0);
    sweepGrad.append('stop').attr('offset', '50%').attr('stop-color', '#46e0d0').attr('stop-opacity', 0.3);
    sweepGrad.append('stop').attr('offset', '100%').attr('stop-color', '#46e0d0').attr('stop-opacity', 0);

    // 轨道
    STAGES.forEach((stage, r) => {
      const meta = STAGE_META[stage];
      const y = yOf(r);
      svg.append('rect').attr('class', 'pl-track').attr('x', PAD - 36).attr('y', y - 24).attr('width', W - PAD * 2 + 72).attr('height', 48)
        .attr('rx', 12).attr('fill', '#070e19').attr('stroke', '#16243a');
      svg.append('text').attr('x', 16).attr('y', y - 5).attr('fill', meta.color)
        .attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 10).attr('letter-spacing', '0.16em').text(meta.en);
      svg.append('text').attr('x', 16).attr('y', y + 13).attr('fill', '#93a6c0').attr('font-size', 12).text(meta.label);
      svg.append('text').attr('x', W - 14).attr('y', y + 4).attr('text-anchor', 'end')
        .attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 9).attr('fill', '#5d7391')
        .text(`${stats.counts[stage]}`);
    });

    // 相邻阶段之间的对应连线
    const links = svg.append('g').attr('opacity', 0.55);
    const link = (ax: number, ay: number, bx: number, by: number, color: string) => {
      links.append('path')
        .attr('d', `M${ax},${ay} C${ax},${ay + 18} ${bx},${by - 18} ${bx},${by}`)
        .attr('stroke', color).attr('stroke-width', 1).attr('fill', 'none');
    };
    const spanKey = (s: StageSample) => (s.origin ? `${s.origin.start}:${s.origin.end}` : null);
    const bySpan = new Map<string, number>();
    belts[0].forEach((c) => {
      const k = spanKey(c.sample);
      if (k && !bySpan.has(k)) bySpan.set(k, c.x);
    });
    belts[1].forEach((c) => {
      const k = spanKey(c.sample);
      const x = k ? bySpan.get(k) : undefined;
      if (x !== undefined) link(x, yOf(0) + 24, c.x, yOf(1) - 24, '#a78bfa');
    });
    // AST → 指令：找出源码区间落在这个 AST 节点里的指令，取最近的一条连线
    belts[1].forEach((c) => {
      const o = c.sample.origin;
      if (!o) return;
      const isa = belts[2].filter((x) => {
        const io = x.sample.origin;
        return io && io.start >= o.start && io.start <= o.end;
      });
      isa.slice(0, 2).forEach((x) => link(c.x, yOf(1) + 24, x.x, yOf(2) - 24, '#ffb86b'));
    });
    belts[3].forEach((c) => {
      const src = belts[2][c.sample.index ?? -1];
      if (src) link(src.x, yOf(2) + 24, c.x, yOf(3) - 24, '#ff6fb5');
    });

    // 方块
    const cellSel = svg.append('g').selectAll<SVGGElement, BeltCell>('g').data(belts.flat()).enter().append('g')
      .attr('transform', (d) => `translate(${d.x},${yOf(STAGES.indexOf(d.sample.stage))})`)
      .style('cursor', 'pointer')
      .on('click', (_, d) => latest.current.onSelect(d.sample));

    cellSel.append('rect').attr('class', 'pl-cell-bg')
      .attr('x', (d) => -d.w / 2).attr('y', -9).attr('width', (d) => d.w).attr('height', 18).attr('rx', 4)
      .attr('fill', '#0b1526')
      .attr('stroke', (d) => STAGE_META[d.sample.stage].color).attr('stroke-opacity', 0.45);
    cellSel.append('text').attr('class', 'pl-cell-text')
      .attr('text-anchor', 'middle').attr('y', 3.2)
      .attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 7.5)
      .attr('fill', (d) => STAGE_META[d.sample.stage].color)
      .text((d) => truncate(d.sample.text, d.w));
    cellSel.append('rect').attr('class', 'pl-cell-ring')
      .attr('x', (d) => -d.w / 2 - 3).attr('y', -12).attr('width', (d) => d.w + 6).attr('height', 24).attr('rx', 6)
      .attr('fill', 'none').attr('stroke', (d) => STAGE_META[d.sample.stage].color).attr('stroke-width', 1.4).attr('opacity', 0);

    // 光带 + 轨道边框引用（让"当前正在被处理的那一段"更明显）
    const trackRects = svg.selectAll<SVGRectElement, unknown>('rect.pl-track');
    const sweep = svg.append('rect').attr('y', 6).attr('height', H - 12).attr('width', 60).attr('fill', 'url(#pl-sweep)').attr('rx', 8);

    const bgRects = cellSel.selectAll<SVGRectElement, BeltCell>('rect.pl-cell-bg');
    const rings = cellSel.selectAll<SVGRectElement, BeltCell>('rect.pl-cell-ring');
    const texts = cellSel.selectAll<SVGTextElement, BeltCell>('text.pl-cell-text');

    let raf = 0;
    let t = progress;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = latest.current;
      if (st.running) {
        t = (t + dt * st.speed * 0.18) % 1;
      } else {
        t = st.progress;
      }
      const sweepX = PAD - 36 + t * (W - PAD * 2 + 72 - 60);
      sweep.attr('x', sweepX);
      // 当前光带所在的阶段高亮：把"推进"这件事直接画在轨道上
      trackRects.attr('stroke', (_, i) => (Math.abs(sweepX - (PAD - 30)) < W / 4 ? '#46e0d0' : '#16243a'))
        .attr('stroke-opacity', (_, i) => (i === Math.min(3, Math.floor(t * 4)) ? 0.9 : 0.4));
      const sel = st.selected;
      bgRects.attr('fill', (d) => (sel && sameFamily(sel, d.sample) ? '#13263c' : '#0b1526'))
        .attr('stroke-opacity', (d) => (sel ? (sameFamily(sel, d.sample) ? 1 : 0.16) : 0.45));
      rings.attr('opacity', (d) => (sel && sameFamily(sel, d.sample) ? 1 : 0));
      texts.attr('opacity', (d) => (sel ? (sameFamily(sel, d.sample) ? 1 : 0.35) : 0.95));
      if (st.running) latest.current.onProgress(t);
    };
    raf = requestAnimationFrame(loop);

    return () => cancelAnimationFrame(raf);
  }, [belts, stats.counts]);

  return (
    <div className="pipeline-canvas-wrap">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="pipeline-canvas" aria-label="保护流水线动画" />
    </div>
  );
}

const MW = 960;
const MH = 400;

/**
 * 级间对应矩阵：四条等宽横带，同一列 = 同一族。
 * 用连线把相邻阶段中"仍有可追溯关系"的样本连起来；
 * 没有连线的方块，就是"在这一步变成了不可读的数字"。
 */
function MatrixView({ stats, selected, onSelect }: { stats: PipelineStats; selected: StageSample | null; onSelect: (s: StageSample | null) => void }) {
  const PADM = 110;
  const ROWM = MH / 4;
  const colW = (MW - PADM - 30) / Math.max(...STAGES.map((s) => stats.counts[s]), 1);

  const visible = useMemo(() => {
    return STAGES.find((s) => stats.counts[s] > 0) ?? 'source';
  }, [stats]);

  return (
    <div className="pipeline-matrix-wrap">
      <svg viewBox={`0 0 ${MW} ${MH}`} className="pipeline-canvas" aria-label="级间对应矩阵">
        <defs>
          <marker id="mx-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="#46e0d0" opacity="0.7" />
          </marker>
        </defs>
        {STAGES.map((stage, r) => {
          const meta = STAGE_META[stage];
          const y = ROWM * r + ROWM / 2;
          const list = stats.samples.filter((s) => s.stage === stage);
          return (
            <g key={stage}>
              <text x={12} y={y - 4} fill={meta.color} fontFamily="JetBrains Mono, monospace" fontSize={10} letterSpacing="0.14em">{meta.en}</text>
              <text x={12} y={y + 12} fill="#93a6c0" fontSize={12}>{meta.label}</text>
              <line x1={PADM - 6} x2={MW - 20} y1={y} y2={y} stroke="#16243a" strokeDasharray="2 5" />
              {list.map((s, i) => {
                const x = PADM + colW * (i + 0.5);
                const active = selected ? sameFamily(selected, s) : false;
                return (
                  <g key={i} transform={`translate(${x},${y})`} style={{ cursor: 'pointer' }} onClick={() => onSelect(active && selected?.text === s.text ? null : s)}>
                    <rect x={-colW / 2 + 1} y={-7} width={colW - 2} height={14} rx={3}
                      fill={active ? '#13263c' : '#0b1526'} stroke={meta.color} strokeOpacity={active ? 1 : 0.4} />
                    {(active || colW > 16) && (
                      <text textAnchor="middle" y={3.2} fontFamily="JetBrains Mono, monospace" fontSize={6.5} fill={meta.color} opacity={active ? 1 : 0.6}>
                        {truncate(s.text, colW)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
        {/* 相邻阶段连线：源码↔AST（同区间）、AST↔指令（源码区间包含）、指令↔字节（同下标） */}
        {(() => {
          const xOf = (s: StageSample) => {
            const list = stats.samples.filter((x) => x.stage === s.stage);
            return PADM + colW * (list.indexOf(s) + 0.5);
          };
          const paths: JSX.Element[] = [];
          let key = 0;
          const push = (ax: number, ay: number, bx: number, by: number, color: string) => {
            paths.push(
              <path key={key++} d={`M${ax},${ay + 8} C${ax},${ay + 22} ${bx},${by - 22} ${bx},${by - 8}`}
                stroke={color} strokeOpacity={0.28} strokeWidth={0.8} fill="none" />,
            );
          };
          const bySpan = new Map<string, StageSample>();
          stats.samples.filter((s) => s.stage === 'source').forEach((s) => {
            if (s.origin) bySpan.set(`${s.origin.start}:${s.origin.end}`, s);
          });
          stats.samples.filter((s) => s.stage === 'ast').forEach((s) => {
            if (!s.origin) return;
            const src = bySpan.get(`${s.origin.start}:${s.origin.end}`);
            if (src) push(xOf(src), ROWM * 0.5, xOf(s), ROWM * 1.5, '#a78bfa');
          });
          stats.samples.filter((s) => s.stage === 'isa').forEach((s) => {
            if (!s.origin) return;
            const asts = stats.samples.filter((a) => a.stage === 'ast' && a.origin && a.origin.start === s.origin!.start);
            asts.slice(0, 1).forEach((a) => push(xOf(a), ROWM * 1.5, xOf(s), ROWM * 2.5, '#ffb86b'));
          });
          stats.samples.filter((s) => s.stage === 'bytes').forEach((s) => {
            const isa = stats.samples.find((a) => a.stage === 'isa' && a.index === s.index);
            if (isa) push(xOf(isa), ROWM * 2.5, xOf(s), ROWM * 3.5, '#ff6fb5');
          });
          return <g>{paths}</g>;
        })()}
        <text x={PADM} y={MH - 8} fill="#5d7391" fontFamily="JetBrains Mono, monospace" fontSize={9}>
          连线 = 仍有可追溯对应；空白 = 这一步之后信息已不可读
        </text>
        <text x={MW - 14} y={MH - 8} textAnchor="end" fill="#5d7391" fontFamily="JetBrains Mono, monospace" fontSize={9}>
          {visible && `${stats.counts[visible]} 个起点`}
        </text>
      </svg>
    </div>
  );
}

function truncate(text: string, width: number): string {
  const maxChars = Math.max(2, Math.floor((width - 6) / 4.6));
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > maxChars ? flat.slice(0, Math.max(1, maxChars - 1)) + '…' : flat;
}
