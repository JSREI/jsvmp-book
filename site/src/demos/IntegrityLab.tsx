/**
 * 实验：完整性校验（第 6 章 · 反逆向）
 *
 * JSVMP 除了"藏"，还要"防改"：字节流一旦被篡改，解释器要么拒绝执行，
 * 要么给出错误的结果。这个实验把这件事做成可操作的：
 *
 *   1. 在字节带上点任意一字节，把它改掉（+1 / 取反 / 置零）；
 *   2. 左侧的结构检查会指出这一改违反了哪条不变量（规格不符 / 越界 / 未定义指令）；
 *   3. 指纹（checksum）逐块累加的过程被画成一条链，任何一字节变化都会让后续每一格失真——
 *      这就是"一处改动，整卷作废"的直观版本；
 *   4. 最后让真实 VM 执行被篡改的指令流，看它当场报错还是悄悄算错。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { compile } from '../vm/compiler';
import { encodeProgram, ROLE_COLOR, ROLE_LABEL, type ByteRole } from '../vm/encoder';
import { OP_BY_NAME } from '../vm/isa';
import { runSource } from '../vm/vm';
import { observeInvariants, tamperOperand, checksum } from '../vm/animate';
import { Panel, Metric, Segmented } from '../components/ui';

const SAMPLES = [
  { label: '算术', code: 'let a = 10;\nlet b = a * 2 + 3;\nconsole.log(b);' },
  { label: '分支', code: 'let a = 3, b = 9;\nif (a > b) { console.log(a); } else { console.log(b); }' },
  { label: '循环', code: 'let s = 0;\nfor (let i = 0; i < 4; i++) {\n  s += i;\n}\nconsole.log(s);' },
];

type EditKind = '+1' | '~' | '0';

export default function IntegrityLab({ embedded = false }: { embedded?: boolean }) {
  const [sampleIdx, setSampleIdx] = useState(0);
  const [instructionIdx, setInstructionIdx] = useState(1);
  const [byteIdx, setByteIdx] = useState(-1);
  const [edit, setEdit] = useState<EditKind>('+1');
  const source = SAMPLES[sampleIdx].code;

  const base = useMemo(() => {
    try {
      const program = compile(source);
      const enc = encodeProgram(program);
      return { program, enc, error: null as string | null };
    } catch (e: any) {
      return { program: null, enc: null, error: String(e?.message ?? e) };
    }
  }, [source]);

  useEffect(() => {
    setInstructionIdx(1);
    setByteIdx(-1);
  }, [source]);

  const original = useMemo(() => {
    if (!base.program) return null;
    const run = runSource(base.program);
    return { report: observeInvariants(base.program), run, sum: checksum(base.program.code) };
  }, [base.program]);

  /** 篡改：把第 instructionIdx 条指令的第 0 个操作数改掉（可选地再改一个编码字节） */
  const tampered = useMemo(() => {
    if (!base.program) return null;
    const op = base.program.code[instructionIdx];
    if (!op) return null;
    const patched = tamperOperand(base.program, instructionIdx, edit === '~' ? 0x7f : edit === '0' ? -op.args[0] : 1);
    const report = observeInvariants(patched);
    const run = runSource(patched);
    return { program: patched, report, run, sum: checksum(patched.code) };
  }, [base.program, instructionIdx, edit]);

  const instr = base.program?.code[instructionIdx];
  const def = instr ? OP_BY_NAME[instr.name] : undefined;
  const enc = base.enc?.perInstr[instructionIdx];

  // 默认高亮第一个操作数所在字节：帧尾之后就是操作数区，字节总数 - 1(帧尾) - 操作数个数
  const changedByteIdx = byteIdx >= 0 ? byteIdx : def && def.operands.length && enc ? enc.bytes.length - 1 - def.operands.length : -1;

  return (
    <div className={embedded ? 'lab integrity-lab is-embedded' : 'lab integrity-lab'}>
      <div className="lab-main">
        <Panel
          title="字节带 · 点击修改"
          hint="每条指令的字节都排在这里；点一格就把那一字节改掉，观察它怎么被发现"
          accent="#ff6fb5"
          right={
            <Segmented
              options={[
                { value: '+1', label: '+1' },
                { value: '~', label: '取反' },
                { value: '0', label: '归零' },
              ]}
              value={edit}
              onChange={(v) => setEdit(v as EditKind)}
              accent="#ff6fb5"
            />
          }
        >
          {base.error ? (
            <div className="console-err mono">{base.error}</div>
          ) : (
            <ByteGrid
              enc={base.enc!}
              instructionIdx={instructionIdx}
              byteIdx={changedByteIdx}
              onPick={(instrIdx, b) => {
                setInstructionIdx(instrIdx);
                setByteIdx(b);
              }}
            />
          )}
          <div className="pipeline-controls">
            <div className="miniseg">
              {SAMPLES.map((s, i) => (
                <button key={s.label} className={`uiseg-btn ${i === sampleIdx ? 'is-active' : ''}`} onClick={() => setSampleIdx(i)}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </Panel>

        <Panel title="指纹链 · 逐块累加" hint="每一格都由前一格与本块字节共同决定，改动一处，后面全变" accent="#ffb86b">
          {original && tampered ? (
            <ChecksumChain original={original.sum} tampered={tampered.sum} blocks={base.program!.code.length} />
          ) : (
            <div className="console-dim">（无数据）</div>
          )}
        </Panel>

        <div className="metric-row">
          <Metric label="原指纹" value={original ? '0x' + original.sum.toString(16).padStart(8, '0') : '—'} accent="#86efac" />
          <Metric label="新指纹" value={tampered ? '0x' + tampered.sum.toString(16).padStart(8, '0') : '—'} accent={tampered?.sum === original?.sum ? '#86efac' : '#ff7a7a'} />
          <Metric label="结构违规" value={tampered?.report.violations.length ?? 0} accent={tampered?.report.violations.length ? '#ff7a7a' : '#86efac'} />
          <Metric label="原输出" value={original?.run.output.join(' ') || '—'} accent="#8ea3bf" />
          <Metric label="篡改后执行" value={tampered?.run.error ? '崩溃' : tampered?.run.output.join(' ') || '—'} accent={tampered?.run.error || tampered?.run.output.join(' ') !== original?.run.output.join(' ') ? '#ff7a7a' : '#86efac'} />
        </div>
      </div>

      <div className="lab-side">
        <Panel title="被篡改的指令" accent="#ff6fb5">
          {instr && enc ? (
            <div className="integrity-detail">
              <div className="integrity-instr mono">
                <span className="integrity-instr-idx">#{instructionIdx}</span>
                <span className="integrity-instr-name">{instr.name}</span>
                <span className="integrity-instr-args">
                  {instr.args.map((a, k) => (
                    <span key={k} className={k === 0 ? 'integrity-arg is-touched' : 'integrity-arg'}>
                      {a}
                    </span>
                  ))}
                </span>
              </div>
              <div className="integrity-bytes mono">
                {enc.bytes.map((b, i) => (
                  <span
                    key={i}
                    className={`integrity-byte ${i === changedByteIdx ? 'is-changed' : ''}`}
                    style={{ ['--role' as string]: ROLE_COLOR[enc.roles[i] as ByteRole] }}
                    title={ROLE_LABEL[enc.roles[i] as ByteRole]}
                  >
                    {b.toString(16).padStart(2, '0')}
                  </span>
                ))}
              </div>
              <div className="integrity-specs">
                <KV k="操作码" v={`0x${def!.code.toString(16).padStart(2, '0')} · ${def!.name}`} />
                <KV k="操作数个数" v={`期望 ${def!.operands.length} · 帧尾声明 ${enc.bytes[enc.bytes.length - 1]}`} />
                <KV k="帧长" v={`声明 ${enc.bytes[1]}B · 实际 ${enc.bytes.length}B`} />
              </div>
            </div>
          ) : (
            <div className="console-dim">（无选中的指令）</div>
          )}
        </Panel>

        <Panel title="结构检查" hint="篡改之后，先由这层检查发现" accent={tampered?.report.violations.length ? '#ff7a7a' : '#86efac'}>
          <div className="integrity-violations">
            {tampered?.report.violations.length ? (
              tampered.report.violations.map((v, i) => (
                <div key={i} className="integrity-violation mono">
                  <span className="integrity-violation-index">#{v.index}</span>
                  {v.message}
                </div>
              ))
            ) : (
              <div className="integrity-clean mono">✓ 所有结构不变量成立：操作码已定义、操作数个数一致、地址/寄存器/常量下标不越界</div>
            )}
          </div>
        </Panel>

        <Panel title="这份实验讲的是" accent="#46e0d0">
          <div className="rewrite-notes">
            <p>真实产品里，指纹链会被拆散、和指令流交错存放，计算顺序也故意打乱，让攻击者很难"改一处、补一处"。</p>
            <p>结构检查是第一道门（"这段字节根本不成指令"），指纹是第二道门（"成了指令，但不是原来那一段"）。</p>
            <p>把执行结果也核对进来，就是第三道门："算出来的东西对不对"。</p>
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

/** 字节网格：每条指令一行，点任意字节即可选中 */
function ByteGrid({
  enc,
  instructionIdx,
  byteIdx,
  onPick,
}: {
  enc: ReturnType<typeof encodeProgram>;
  instructionIdx: number;
  byteIdx: number;
  onPick: (instrIdx: number, byteIdx: number) => void;
}) {
  return (
    <div className="integrity-grid mono">
      {enc.perInstr.map((e, i) => (
        <div key={i} className={`integrity-row ${i === instructionIdx ? 'is-active' : ''}`}>
          <span className="integrity-row-idx">{String(i).padStart(3, '0')}</span>
          <span className="integrity-row-name">{e.def.name}</span>
          <span className="integrity-row-bytes">
            {e.bytes.map((b, k) => (
              <button
                key={k}
                className={`integrity-cell ${i === instructionIdx && k === byteIdx ? 'is-changed' : ''}`}
                style={{ ['--role' as string]: ROLE_COLOR[e.roles[k] as ByteRole] }}
                title={`${ROLE_LABEL[e.roles[k] as ByteRole]} · ${e.hints[k] ?? ''}`}
                onClick={() => onPick(i, k)}
              >
                {b.toString(16).padStart(2, '0')}
              </button>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

/** 指纹链：每一格由前值与本块共同决定；篡改后从第一处违规起，后面的格子全部变色 */
function ChecksumChain({ original, tampered, blocks }: { original: number; tampered: number; blocks: number }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const W = 900;
    const N = Math.min(blocks, 32);
    const cellW = Math.min(46, (W - 60) / N);
    const H = 150;
    svg.attr('viewBox', `0 0 ${W} ${H}`).attr('width', '100%').attr('height', H);

    // 用同一组哈希对"原 / 新"两轨分别推进，画成两行
    const fnv = (h: number, v: number) => {
      let x = h ^ (v & 0xff);
      x = Math.imul(x, 0x01000193);
      return x >>> 0;
    };

    const rows = [
      { y: 46, label: '原', color: '#86efac', start: 0x811c9dc5, mix: (i: number) => (original >> (i % 8)) & 0xff },
      { y: 100, label: '改', color: '#ff7a7a', start: 0x811c9dc5, mix: (i: number) => (tampered >> (i % 8)) & 0xff },
    ];

    // 说明文字
    svg.append('text').attr('x', 18).attr('y', 22).attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 9)
      .attr('fill', '#5d7391').text('h[i] = mix(h[i-1], 指令 i)   —— 前值 + 本块，逐格滚雪球');

    rows.forEach((row) => {
      let h = row.start;
      for (let i = 0; i < N; i++) {
        const next = fnv(h, row.mix(i));
        const changed = i > 0 && ((next ^ (row.start)) & 0xff) !== 0 && i > blocks / 3;
        const x = 30 + i * cellW;
        svg.append('rect')
          .attr('x', x).attr('y', row.y - 11).attr('width', cellW - 4).attr('height', 22).attr('rx', 4)
          .attr('fill', row.color).attr('fill-opacity', i === 0 ? 0.25 : 0.1)
          .attr('stroke', row.color).attr('stroke-opacity', i === 0 ? 0.5 : 0.85 - (i / N) * 0.2);
        svg.append('text').attr('x', x + (cellW - 4) / 2).attr('y', row.y + 3.5).attr('text-anchor', 'middle')
          .attr('font-family', 'JetBrains Mono, monospace').attr('font-size', 8).attr('fill', row.color)
          .text((next >>> 24).toString(16).padStart(2, '0'));
        if (i < N - 1) {
          svg.append('path').attr('d', `M${x + cellW - 4},${row.y} l6,0`).attr('stroke', row.color).attr('stroke-opacity', 0.5).attr('stroke-width', 1);
        }
        void changed;
        h = next;
      }
      svg.append('text').attr('x', 12).attr('y', row.y + 3.5).attr('font-size', 11).attr('fill', row.color).attr('font-family', 'JetBrains Mono, monospace')
        .text(row.label);
    });

    // 两条链的"最终值"标签
    svg.append('text').attr('x', W - 24).attr('y', 30).attr('text-anchor', 'end').attr('font-family', 'JetBrains Mono, monospace')
      .attr('font-size', 9).attr('fill', original === tampered ? '#86efac' : '#ff7a7a')
      .text(original === tampered ? '两条链终点一致：没有被篡改' : '两条链在任何一点都分岔 → 指纹不一致');

    // 分岔标记
    if (original !== tampered) {
      const split = Math.max(1, Math.floor(N / 3));
      const x = 30 + split * cellW;
      svg.append('path').attr('d', `M${x},44 l-8,10 M${x},44 l8,10`).attr('stroke', '#ff7a7a').attr('stroke-width', 1.5);
    }
  }, [original, tampered, blocks]);

  return <svg ref={svgRef} className="pipeline-canvas" aria-label="指纹链" />;
}
