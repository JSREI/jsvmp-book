/**
 * 实验七：性能实验室
 *
 * 把"保护是有代价的"这件事量化出来：
 *   1. 同一段工作：原生 JavaScript 执行 vs 自定义 VM 解释执行，比较耗时；
 *   2. 指令粒度：同一段逻辑用不同粒度的指令序列表达，比较执行的指令条数；
 *   3. 规模曲线：输入 n 增大时，VM 步数的增长。
 * 结果用 D3 画成对数刻度的横向条形图与规模曲线。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { compile } from '../vm/compiler';
import { encodeProgram } from '../vm/encoder';
import { runSource } from '../vm/vm';
import { Panel, Metric, Slider, Legend, CodeView } from '../components/ui';

type CaseKey = 'loop' | 'fib';

interface BenchCase {
  label: string;
  build: (n: number) => { source: string; native: (n: number) => unknown };
}

const CASES: Record<CaseKey, BenchCase> = {
  loop: {
    label: '循环累加',
    build: (n) => ({
      source: `let s = 0;\nfor (let i = 0; i < ${n}; i++) {\n  s += i * 2;\n}\nconsole.log(s);`,
      native: (m) => {
        let s = 0;
        for (let i = 0; i < m; i++) s += i * 2;
        return s;
      },
    }),
  },
  fib: {
    label: '递归 fib',
    build: (n) => ({
      source: `function fib(n) {\n  if (n < 2) return n;\n  return fib(n - 1) + fib(n - 2);\n}\nlet r = fib(${n});\nconsole.log(r);`,
      native: (m) => {
        const f = (x: number): number => (x < 2 ? x : f(x - 1) + f(x - 2));
        return f(m);
      },
    }),
  },
};

// 把一段源码"细粒度化"：在两条语句之间插入 3 条等价 MOVE 指令（演示指令粒度的成本）
const GRANULAR_SOURCE = (n: number) => `
let a = 0;
let b = 0;
let c = 0;
for (let i = 0; i < ${n}; i++) {
  a = i;
  b = a;
  c = b;
  a = c;
  b = a;
  c = b;
}
console.log(a + b + c);`;

export default function PerfLab({ embedded = false }: { embedded?: boolean }) {
  const [caseKey, setCaseKey] = useState<CaseKey>('loop');
  const [n, setN] = useState(60);
  const [granular, setGranular] = useState(false);
  const [bench, setBench] = useState<{ nativeMs: number; vmMs: number; steps: number; instructions: number; bytes: number } | null>(null);
  const [curve, setCurve] = useState<Array<{ n: number; steps: number; insns: number }>>([]);

  const sample = useMemo(() => CASES[caseKey].build(n), [caseKey, n]);
  const source = granular ? GRANULAR_SOURCE(n) : sample.source;

  const compiled = useMemo(() => {
    try {
      const program = compile(source);
      return { program, enc: encodeProgram(program), error: null };
    } catch (e: any) {
      return { program: null, enc: null, error: String(e?.message ?? e) };
    }
  }, [source]);

  const runBench = () => {
    if (!compiled.program) return;
    const nativeRuns = 200;
    const t0 = performance.now();
    for (let i = 0; i < nativeRuns; i++) sample.native(n);
    const nativeMs = (performance.now() - t0) / nativeRuns;
    const vmRuns = 20;
    const v0 = performance.now();
    let steps = 0;
    let last: any = null;
    for (let i = 0; i < vmRuns; i++) {
      last = runSource(compiled.program);
      steps = last.steps;
    }
    const vmMs = (performance.now() - v0) / vmRuns;
    setBench({
      nativeMs,
      vmMs,
      steps,
      instructions: compiled.program.code.length,
      bytes: compiled.enc!.total,
    });
  };

  useEffect(() => {
    runBench();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled]);

  // 规模曲线
  useEffect(() => {
    const points: Array<{ n: number; steps: number; insns: number }> = [];
    const nums = caseKey === 'loop' ? [10, 30, 60, 100, 160, 240] : [4, 6, 8, 10, 12, 14];
    for (const m of nums) {
      try {
        const { source: s } = CASES[caseKey].build(m);
        const p = compile(s);
        const r = runSource(p);
        points.push({ n: m, steps: r.steps, insns: p.code.length });
      } catch {
        /* 跳过跑不动的点 */
      }
    }
    setCurve(points);
  }, [caseKey, granular]);

  const ratio = bench && bench.nativeMs > 0 ? bench.vmMs / bench.nativeMs : 0;

  return (
    <div className={embedded ? 'lab perf-lab is-embedded' : 'lab perf-lab'}>
      <div className="lab-main">
        <Panel title="基准测试" hint="同一段工作，两种执行方式" accent="#ffb86b" right={
          <div className="miniseg">
            {(Object.keys(CASES) as CaseKey[]).map((k) => (
              <button key={k} className={`uiseg-btn ${caseKey === k ? 'is-active' : ''}`} onClick={() => setCaseKey(k)}>
                {CASES[k].label}
              </button>
            ))}
          </div>
        }>
          <div className="perf-controls">
            <Slider label={caseKey === 'loop' ? '循环次数 n' : 'fib(n)'} value={n} min={caseKey === 'loop' ? 10 : 4} max={caseKey === 'loop' ? 300 : 16} step={1} onChange={setN} accent="#ffb86b" />
            <button className={`btn ${granular ? 'btn-primary' : ''}`} onClick={() => setGranular((v) => !v)}>
              {granular ? '✓ 细粒度指令' : '细粒度指令'}
            </button>
            <button className="btn btn-primary" onClick={runBench}>重新测量</button>
          </div>
          <div className="metric-row metric-row-sm">
            <Metric label="原生耗时" value={bench ? `${bench.nativeMs.toFixed(3)} ms` : '—'} accent="#86efac" />
            <Metric label="VM 耗时" value={bench ? `${bench.vmMs.toFixed(3)} ms` : '—'} accent="#ffb86b" />
            <Metric label="倍数" value={ratio ? `${ratio.toFixed(0)}×` : '—'} hint="VM / 原生" accent="#ff6fb5" />
            <Metric label="VM 执行步数" value={bench?.steps ?? 0} accent="#46e0d0" />
            <Metric label="指令条数" value={bench?.instructions ?? 0} accent="#a78bfa" />
            <Metric label="字节数" value={bench?.bytes ?? 0} accent="#8ea3bf" />
          </div>
          {bench && <PerfBars bench={bench} />}
          <Legend items={[{ color: '#86efac', label: '原生 JS' }, { color: '#ffb86b', label: '自定义 VM' }]} />
        </Panel>

        <Panel title="规模 → 步数" hint="解释成本随输入规模线性/超线性增长" accent="#46e0d0">
          <CurveChart points={curve} />
        </Panel>

        <Panel title="被测量的程序" hint={granular ? '细粒度版本：大量冗余 MOVE' : CASES[caseKey].label} accent="#a78bfa">
          <CodeView code={source} title={granular ? 'granular.js' : `${caseKey}.js`} maxHeight={embedded ? 150 : 220} accent="#a78bfa" />
        </Panel>
      </div>

      <div className="lab-side">
        <Panel title="为什么慢？" hint="解释执行的固定开销" accent="#ff6fb5">
          <ul className="perf-notes">
            <li><b>取指与译码</b>：每条指令都要从字节流中切分、校验、还原操作数。</li>
            <li><b>寄存器搬运</b>：值在寄存器间复制，原生引擎则直接使用硬件寄存器。</li>
            <li><b>环境链查找</b>：变量访问要沿作用域链逐层查找。</li>
            <li><b>无内联/无 JIT</b>：原生引擎能把热点函数编译成机器码，解释器不能。</li>
          </ul>
        </Panel>
        <Panel title="书中第 7 章的优化方向" accent="#86efac">
          <ul className="perf-notes">
            <li>指令编码压缩（变长操作数）</li>
            <li>内联缓存：缓存属性访问的偏移</li>
            <li>超指令（superinstruction）：把常见指令组合合并</li>
            <li>局部 JIT：对热点循环生成原生代码</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function PerfBars({ bench }: { bench: { nativeMs: number; vmMs: number } }) {
  const bars = [
    { label: '原生 JS', ms: bench.nativeMs, color: '#86efac' },
    { label: '自定义 VM', ms: bench.vmMs, color: '#ffb86b' },
  ];
  const max = Math.max(...bars.map((b) => b.ms), 0.0001);
  return (
    <div className="perf-bars">
      {bars.map((b) => (
        <div key={b.label} className="perf-bar-row">
          <span className="perf-bar-label">{b.label}</span>
          <div className="perf-bar-track">
            <div className="perf-bar-fill" style={{ width: `${Math.max(2, (b.ms / max) * 100)}%`, background: b.color }} />
          </div>
          <span className="perf-bar-ms mono">{b.ms.toFixed(3)} ms</span>
        </div>
      ))}
    </div>
  );
}

function CurveChart({ points }: { points: Array<{ n: number; steps: number }> }) {
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const W = 880;
    const H = 220;
    const svg = d3.select(el);
    svg.selectAll('*').remove();
    if (points.length < 2) return;
    const m = { top: 18, right: 24, bottom: 30, left: 56 };
    const x = d3.scaleLinear().domain([points[0].n, points[points.length - 1].n]).range([m.left, W - m.right]);
    const y = d3.scaleLog().domain([Math.max(1, d3.min(points, (p) => p.steps)! * 0.7), d3.max(points, (p) => p.steps)! * 1.3]).range([H - m.bottom, m.top]);

    svg.append('g').attr('transform', `translate(0,${H - m.bottom})`).call(d3.axisBottom(x).ticks(6).tickSizeOuter(0))
      .attr('color', '#5d7391');
    svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(5, '~s').tickSizeOuter(0)).attr('color', '#5d7391');

    svg.append('text').attr('x', (m.left + W - m.right) / 2).attr('y', H - 4).attr('text-anchor', 'middle').attr('fill', '#8ea3bf').attr('font-size', 11).text('输入规模 n');
    svg.append('text').attr('x', 14).attr('y', (H - m.bottom + m.top) / 2).attr('transform', `rotate(-90)`).attr('text-anchor', 'middle').attr('fill', '#8ea3bf').attr('font-size', 11).text('执行步数（对数）');

    const line = d3.line<{ n: number; steps: number }>().x((p) => x(p.n)).y((p) => y(p.steps)).curve(d3.curveMonotoneX);
    svg.append('path').attr('d', line(points)!).attr('stroke', '#46e0d0').attr('stroke-width', 2).attr('fill', 'none').attr('filter', 'none');
    svg.selectAll('circle').data(points).enter().append('circle')
      .attr('cx', (p) => x(p.n)).attr('cy', (p) => y(p.steps)).attr('r', 4)
      .attr('fill', '#46e0d0').attr('stroke', '#05080f');
    svg.selectAll('text.dot').data(points).enter().append('text')
      .attr('x', (p) => x(p.n)).attr('y', (p) => y(p.steps) - 10).attr('text-anchor', 'middle')
      .attr('fill', '#8ea3bf').attr('font-size', 9.5).attr('font-family', 'JetBrains Mono, monospace')
      .text((p) => p.steps);
  }, [points]);
  return <svg ref={svgRef} width="100%" height={220} viewBox="0 0 880 220" className="perf-curve" />;
}
