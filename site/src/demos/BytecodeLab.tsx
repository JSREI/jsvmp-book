/**
 * 实验四：字节码视图
 *
 * 把整段编译产物摊开：指令流、常量池、名字表、寄存器帧。
 * D3 画一条"字节扫描带"，可拖动游标逐字节查看；
 * 右侧同步显示当前指令的字段拆解。
 */
import { useMemo, useState } from 'react';
import { compile } from '../vm/compiler';
import { encodeProgram, ROLE_COLOR, ROLE_LABEL, type ByteRole } from '../vm/encoder';
import { disasmText, runSource } from '../vm/vm';
import { Panel, Metric, Legend, CodeView } from '../components/ui';

const SAMPLES = [
  { label: '简单脚本', code: 'let a = 10;\nlet b = a * 2 + 3;\nconsole.log(b);' },
  { label: '条件分支', code: 'let a = 3, b = 9;\nlet max = 0;\nif (a > b) { max = a; } else { max = b; }\nconsole.log(max);' },
  { label: '函数调用', code: 'function square(x) {\n  return x * x;\n}\nlet r = square(7);\nconsole.log(r);' },
];

const ROLES: ByteRole[] = ['opcode', 'framelen', 'tag', 'operand', 'footer'];

export default function BytecodeLab({ embedded = false }: { embedded?: boolean }) {
  const [sampleIdx, setSampleIdx] = useState(0);
  const [cursor, setCursor] = useState(0);
  const source = SAMPLES[sampleIdx].code;

  const model = useMemo(() => {
    const program = compile(source);
    const enc = encodeProgram(program);
    // 拼成整段字节流，并记录每条指令在流中的起止
    const stream: Array<{ byte: number; role: ByteRole; instr: number; hint: string }> = [];
    const starts: number[] = [];
    enc.perInstr.forEach((e, instrIdx) => {
      starts.push(stream.length);
      e.bytes.forEach((b, k) => stream.push({ byte: b, role: e.roles[k], instr: instrIdx, hint: e.hints[k] }));
    });
    const exec = runSource(program);
    return { program, enc, stream, starts, disasm: disasmText(program), exec };
  }, [source]);

  const clamped = Math.min(cursor, model.stream.length - 1);
  const cell = model.stream[clamped];
  const instrIdx = cell?.instr ?? 0;
  const instr = model.program.code[instrIdx];
  const instrEnc = model.enc.perInstr[instrIdx];
  const instrStart = model.starts[instrIdx];
  const instrEnd = instrStart + (instrEnc?.bytes.length ?? 0);

  return (
    <div className={embedded ? 'lab bytecode-lab is-embedded' : 'lab bytecode-lab'}>
      <div className="lab-main">
        <Panel
          title="字节流"
          hint="拖动游标，逐字节读取"
          right={<span className="chip mono">{model.stream.length} bytes</span>}
          accent="#ff6fb5"
        >
          <div className="bc-toolbar">
            <div className="miniseg">
              {SAMPLES.map((s, i) => (
                <button key={s.label} className={`uiseg-btn ${i === sampleIdx ? 'is-active' : ''}`} onClick={() => { setSampleIdx(i); setCursor(0); }}>
                  {s.label}
                </button>
              ))}
            </div>
            <div className="bc-cursor mono">
              offset <span style={{ color: '#ff6fb5' }}>{clamped}</span> / {model.stream.length - 1}
            </div>
          </div>

          <ByteTape stream={model.stream} starts={model.starts} cursor={clamped} onCursor={setCursor} />

          <input type="range" className="bc-range" min={0} max={Math.max(0, model.stream.length - 1)} value={clamped} onChange={(e) => setCursor(Number(e.target.value))} />

          <Legend items={ROLES.map((r) => ({ color: ROLE_COLOR[r], label: ROLE_LABEL[r] }))} />
        </Panel>

        <div className="metric-row metric-row-sm">
          <Metric label="指令" value={model.program.code.length} accent="#ffb86b" />
          <Metric label="字节" value={model.stream.length} accent="#ff6fb5" />
          <Metric label="寄存器" value={model.program.registers} accent="#46e0d0" />
          <Metric label="常量池" value={model.program.pool.length} accent="#a78bfa" />
          <Metric label="名字表" value={model.program.names.length} accent="#86efac" />
          <Metric label="执行步数" value={model.exec.steps} accent="#8ea3bf" />
        </div>

        <Panel title="反汇编" hint="与字节流同序" accent="#ffb86b">
          <div className="bc-disasm mono">
            {model.disasm.map((line, i) => (
              <button key={i} className={`bc-disasm-row ${i === instrIdx ? 'is-active' : ''}`} onClick={() => setCursor(model.starts[i])}>
                <span className="bc-disasm-idx">{String(i).padStart(3, '0')}</span>
                <span className="bc-disasm-text">{line.replace(/^\s*\d+\s+/, '')}</span>
                <span className="bc-disasm-size">{model.enc.perInstr[i].bytes.length}B</span>
              </button>
            ))}
          </div>
        </Panel>
      </div>

      <div className="lab-side">
        <Panel title="当前指令字段" accent="#ff6fb5">
          {instr && (
            <>
              <div className="bc-field-head">
                <span className="bc-field-name mono">{instr.name}</span>
                <span className="bc-field-range mono">@{instrStart}–{instrEnd - 1}</span>
              </div>
              <div className="bc-fields">
                {instrEnc.bytes.map((b, k) => (
                  <div key={k} className={`bc-field ${instrStart + k === clamped ? 'is-hot' : ''}`} onClick={() => setCursor(instrStart + k)}>
                    <span className="bc-field-idx mono">+{k}</span>
                    <span className="bc-field-byte mono" style={{ color: ROLE_COLOR[instrEnc.roles[k]] }}>
                      {b.toString(16).padStart(2, '0').toUpperCase()}
                    </span>
                    <span className="bc-field-bin mono">{b.toString(2).padStart(8, '0')}</span>
                    <span className="bc-field-hint">{instrEnc.hints[k]}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Panel>

        <Panel title="常量池" accent="#a78bfa">
          <div className="pool-list mono">
            {model.program.pool.map((v, i) => (
              <div key={i} className="pool-row">
                <span className="pool-idx">[{i}]</span>
                <span className="pool-role">{i === 0 ? 'undefined 占位' : typeof v}</span>
                <span className="pool-val">{i === 0 ? 'undefined' : JSON.stringify(v)}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="名字表" accent="#86efac">
          <div className="name-list mono">
            {model.program.names.map((n, i) => (
              <span key={i} className="name-chip">
                <span className="name-idx">{i}</span>
                {n}
              </span>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

/** 一条可拖动的字节带：每 16 字节一行，游标高亮 */
function ByteTape({ stream, starts, cursor, onCursor }: { stream: Array<{ byte: number; role: ByteRole; instr: number }>; starts: number[]; cursor: number; onCursor: (i: number) => void }) {
  const cols = 16;
  const rows = Math.ceil(stream.length / cols);
  const instrOf = (i: number) => stream[i]?.instr ?? -1;
  return (
    <div className="byte-tape">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="byte-tape-row">
          <span className="byte-tape-offset mono">{(r * cols).toString(16).padStart(4, '0')}</span>
          <div className="byte-tape-cells">
            {Array.from({ length: cols }, (_, c) => {
              const i = r * cols + c;
              if (i >= stream.length) return <span key={c} className="byte-tape-empty" />;
              const s = stream[i];
              const isCursor = i === cursor;
              const instrStart = starts[instrOf(i)] === i;
              return (
                <button
                  key={c}
                  className={`byte-tape-cell ${isCursor ? 'is-cursor' : ''} ${instrStart ? 'is-start' : ''}`}
                  style={{ ['--role' as string]: ROLE_COLOR[s.role] }}
                  onClick={() => onCursor(i)}
                  title={`offset ${i} · ${ROLE_LABEL[s.role]}`}
                >
                  {s.byte.toString(16).padStart(2, '0')}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
