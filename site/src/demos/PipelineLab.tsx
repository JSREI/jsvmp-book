/**
 * 实验一：保护流水线（D3.js）
 *
 * 一条源码在 JSVMP 里要经历五个形态：源码 → AST → 自定义指令 → 编码字节 → VM 执行。
 * 用 D3 画一条持续的"粒子流"：源码的 token 各自带着相位从左侧出发，
 * 每穿过一座站点就换形、换色、压缩，最后被 VM 吃掉并吐出执行结果。
 *
 * 全程真实数据：AST 来自 acorn，指令来自我们的编译器，字节来自编码器。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { parse } from 'acorn';
import { Panel, Slider, Toggle, CodeView, Metric, Legend } from '../components/ui';
import { compile } from '../vm/compiler';
import { encodeProgram } from '../vm/encoder';
import { runSource } from '../vm/vm';

const SOURCE_CHOICES = [
  { label: '算术', code: 'let a = 10;\nlet b = a * 2 + 3;\nconsole.log(b);' },
  { label: '分支', code: 'let a = 3, b = 9;\nlet max = a > b ? a : b;\nconsole.log(max);' },
  { label: '递归', code: 'function f(n) {\n  if (n <= 1) return 1;\n  return n * f(n - 1);\n}\nconsole.log(f(6));' },
];

interface Station {
  key: string;
  label: string;
  en: string;
  color: string;
}

const STATIONS: Station[] = [
  { key: 'source', label: '源码', en: 'SOURCE', color: '#8ea3bf' },
  { key: 'ast', label: '语法树', en: 'AST', color: '#a78bfa' },
  { key: 'isa', label: '指令', en: 'INSTRUCTION', color: '#ffb86b' },
  { key: 'bytes', label: '字节', en: 'BYTECODE', color: '#ff6fb5' },
  { key: 'vm', label: 'VM', en: 'EXECUTION', color: '#46e0d0' },
];

function countNodes(source: string): number {
  try {
    let n = 0;
    const walk = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node.type === 'string') n++;
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'range') continue;
        walk(node[k]);
      }
    };
    walk(parse(source, { ecmaVersion: 2022 }));
    return n;
  } catch {
    return 0;
  }
}

export default function PipelineLab({ embedded = false }: { embedded?: boolean }) {
  const [sourceIdx, setSourceIdx] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [showStats, setShowStats] = useState(true);
  const [running, setRunning] = useState(true);
  const source = SOURCE_CHOICES[sourceIdx].code;

  const analysis = useMemo(() => {
    const program = compile(source);
    const enc = encodeProgram(program);
    const exec = runSource(program);
    return {
      astNodes: countNodes(source),
      instructions: program.code.length,
      bytes: enc.total,
      registers: program.registers,
      steps: exec.steps,
      output: exec.output,
      error: exec.error,
    };
  }, [source]);

  const stageCounts = [
    { label: '源码字符', value: source.length },
    { label: 'AST 节点', value: analysis.astNodes },
    { label: '指令条数', value: analysis.instructions },
    { label: '字节数', value: analysis.bytes },
    { label: '执行步数', value: analysis.steps },
  ];

  return (
    <div className={embedded ? 'lab pipeline-lab is-embedded' : 'lab pipeline-lab'}>
      <div className="lab-main">
        <Panel
          title="源码 → 受保护字节码"
          hint="粒子在每一站被重新塑形"
          accent="#46e0d0"
          right={<button className="btn btn-icon" onClick={() => setRunning((v) => !v)} title={running ? '暂停' : '继续'}>{running ? '⏸' : '▶'}</button>}
        >
          <PipelineCanvas source={source} speed={speed} running={running} onResume={() => setRunning(true)} />
          <div className="pipeline-controls">
            <div className="miniseg">
              {SOURCE_CHOICES.map((c, i) => (
                <button key={c.label} className={`uiseg-btn ${i === sourceIdx ? 'is-active' : ''}`} onClick={() => setSourceIdx(i)}>
                  {c.label}
                </button>
              ))}
            </div>
            <Slider label="流速" value={speed} min={0.4} max={2.4} step={0.1} onChange={setSpeed} unit="×" />
            <Toggle label="显示指标" checked={showStats} onChange={setShowStats} />
          </div>
          <Legend items={STATIONS.map((s) => ({ color: s.color, label: `${s.label} · ${s.en}` }))} />
        </Panel>

        {showStats && (
          <div className="metric-row">
            {stageCounts.map((s, i) => (
              <Metric key={s.label} label={s.label} value={s.value} accent={STATIONS[i]?.color} />
            ))}
          </div>
        )}
      </div>

      <div className="lab-side">
        <Panel title="源程序" hint="变换的起点" accent="#a78bfa">
          <CodeView code={source} title="input.js" maxHeight={embedded ? 150 : 200} accent="#a78bfa" />
        </Panel>
        <Panel title="VM 执行输出" hint="真实运行结果" accent="#46e0d0">
          <div className="console-box mono">
            {analysis.error ? (
              <span className="console-err">{analysis.error}</span>
            ) : analysis.output.length ? (
              analysis.output.map((l, i) => (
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
            <KV k="寄存器槽" v={String(analysis.registers)} />
            <KV k="平均字节/指令" v={(analysis.bytes / Math.max(1, analysis.instructions)).toFixed(2)} />
            <KV k="执行步数" v={String(analysis.steps)} />
            <KV k="压缩比" v={`${(analysis.instructions / Math.max(1, analysis.astNodes)).toFixed(2)} 指令/节点`} />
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

function PipelineCanvas({ source, speed, running, onResume }: { source: string; speed: number; running: boolean; onResume: () => void }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const W = 940;
    const H = 330;
    const PAD = 62;
    const Y = 168;
    const N = STATIONS.length;
    const gx = (i: number) => PAD + (i * (W - PAD * 2)) / (N - 1);

    const defs = svg.append('defs');
    const glow = defs.append('filter').attr('id', 'pl-glow');
    glow.append('feGaussianBlur').attr('stdDeviation', '2.6').attr('result', 'b');
    const merge = glow.append('feMerge');
    ['b', 'SourceGraphic'].forEach((src) => merge.append('feMergeNode').attr('in', src));

    const beam = defs.append('linearGradient').attr('id', 'pl-beam').attr('x1', 0).attr('x2', 1).attr('gradientUnits', 'objectBoundingBox');
    STATIONS.forEach((s, i) => {
      beam.append('stop').attr('offset', `${(i / (N - 1)) * 100}%`).attr('stop-color', s.color).attr('stop-opacity', 0.42);
    });

    // 轨道
    svg.append('line')
      .attr('x1', PAD).attr('x2', W - PAD).attr('y1', Y).attr('y2', Y)
      .attr('stroke', 'url(#pl-beam)').attr('stroke-width', 1.3);

    // 站点
    const stG = svg.append('g');
    const stationsSel = stG.selectAll('station').data(STATIONS).enter().append('g')
      .attr('transform', (_, i) => `translate(${gx(i)},${Y})`);

    stationsSel.append('circle').attr('r', 34).attr('fill', 'none').attr('stroke', (d) => d.color).attr('stroke-opacity', 0.16);
    stationsSel.append('circle').attr('r', 20).attr('fill', (d) => d3.color(d.color)!.copy({ opacity: 0.12 })!.toString()).attr('stroke', (d) => d.color).attr('stroke-opacity', 0.6).attr('stroke-width', 1.1);
    stationsSel.append('circle').attr('r', 4.5).attr('fill', (d) => d.color).attr('filter', 'url(#pl-glow)');
    stationsSel.append('text').attr('y', 56).attr('text-anchor', 'middle').attr('fill', (d) => d.color)
      .attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 9.5).attr('letter-spacing', '0.14em').text((d) => d.en);
    stationsSel.append('text').attr('y', 72).attr('text-anchor', 'middle').attr('fill', (d) => d.color)
      .attr('font-size', 12.5).attr('opacity', 0.8).text((d) => d.label);

    const rings = stationsSel.append('circle').attr('r', 20).attr('fill', 'none').attr('stroke', (d) => d.color).attr('stroke-width', 1.8).attr('opacity', 0);

    // 粒子：每个 token 有独立相位，持续从左流向右
    const tokens = tokenize(source).slice(0, 30);
    const parts = svg.append('g').selectAll('p').data(tokens).enter().append('g').attr('class', 'pl-part');
    parts.append('rect').attr('x', -13).attr('y', -6).attr('width', 26).attr('height', 12).attr('rx', 3.2)
      .attr('fill', '#0c1728').attr('stroke', '#46e0d0').attr('stroke-opacity', 0.3);
    parts.append('text').attr('text-anchor', 'middle').attr('y', 2.6)
      .attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 7).attr('fill', '#9fb4d0').text((d) => d);

    const lane = (i: number) => ((i % 3) - 1) * 16 + Math.sin(i * 2.1) * 6;

    // 每站的形态
    const FORMS = [
      { scale: 1.9, jitter: 2.4, color: '#8ea3bf', spread: 1 },
      { scale: 1.7, jitter: 3.6, color: '#a78bfa', spread: 0.74 },
      { scale: 1.45, jitter: 1.6, color: '#ffb86b', spread: 0.5 },
      { scale: 0.95, jitter: 0.8, color: '#ff6fb5', spread: 0.24 },
      { scale: 1.1, jitter: 0, color: '#46e0d0', spread: 0 },
    ];

    const cycle = 0.22; // 每秒走过轨道比例
    let raf = 0;
    let paused = !running;
    const t0 = d3.now();

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (paused) return;
      const elapsed = (d3.now() - t0) / 1000;

      // 每个粒子一个相位；整体在 0..1 上循环
      parts.attr('transform', (_, i) => {
        const p = ((elapsed * speed * cycle + i * 0.034) % 1);
        const raw = p * (N - 1);
        const from = Math.min(N - 1, Math.floor(raw));
        const to = Math.min(N - 1, from + 1);
        const phase = ease(raw - from);
        const x = gx(from) + (gx(to) - gx(from)) * phase;
        const f = FORMS[from];
        const g = FORMS[to];
        const scale = f.scale + (g.scale - f.scale) * phase;
        const spread = f.spread + (g.spread - f.spread) * phase;
        const jx = Math.sin(elapsed * 2.6 + i * 1.3) * (f.jitter * (1 - phase) + g.jitter * phase);
        const jy = Math.cos(elapsed * 1.9 + i * 0.9) * (f.jitter * 0.7 * (1 - phase) + g.jitter * 0.7 * phase);
        const ly = lane(i) * spread;
        const opacity = 1 - Math.max(0, (p - 0.93) / 0.07); // 抵达 VM 后淡出
        return `translate(${x + jx},${Y + ly + jy}) scale(${Math.max(0.001, scale)})`;
      });
      parts.attr('opacity', (_, i) => {
        const p = ((elapsed * speed * cycle + i * 0.034) % 1);
        return p > 0.93 ? Math.max(0, 1 - (p - 0.93) / 0.07) : 1;
      });
      parts.select('rect').attr('stroke', (_, i) => {
        const p = ((elapsed * speed * cycle + i * 0.034) % 1);
        return FORMS[Math.min(N - 1, Math.round(p * (N - 1)))].color;
      }).attr('stroke-opacity', 0.55);
      parts.select('text').attr('fill', (_, i) => {
        const p = ((elapsed * speed * cycle + i * 0.034) % 1);
        return FORMS[Math.min(N - 1, Math.round(p * (N - 1)))].color;
      });

      // 站点环：每当有粒子接近就亮起
      rings.attr('opacity', (_, i) => {
        const near = Math.max(...tokens.map((_, k) => {
          const p = ((elapsed * speed * cycle + k * 0.034) % 1) * (N - 1);
          return Math.exp(-Math.pow(p - i, 2) * 6);
        }));
        return near * 0.85;
      }).attr('r', 20);

      stationsSel.selectAll('text').attr('opacity', (d: any, i: number) => {
        const p = Math.max(...tokens.map((_, k) => Math.exp(-Math.pow(((elapsed * speed * cycle + k * 0.034) % 1) * (N - 1) - i, 2) * 6)));
        return 0.55 + p * 0.45;
      });
    };
    raf = requestAnimationFrame(tick);
    paused = !running;

    return () => cancelAnimationFrame(raf);
  }, [source, speed, running]);

  return (
    <div className="pipeline-canvas-wrap">
      <svg ref={svgRef} viewBox="0 0 940 330" preserveAspectRatio="xMidYMid meet" className="pipeline-canvas" aria-label="保护流水线动画" />
      {!running && (
        <button className="pipeline-play" onClick={onResume} aria-label="继续播放">
          ▶
        </button>
      )}
    </div>
  );
}

function ease(t: number) {
  return t * t * (3 - 2 * t);
}

function tokenize(source: string): string[] {
  const pieces = source
    .replace(/\/\/.*$/gm, ' ')
    .split(/\s+|[(){}\[\];,.]+|\+\+|--|==|=>|[+\-*/<>!?=&|:]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return pieces.length ? pieces.slice(0, 30) : ['∅'];
}
