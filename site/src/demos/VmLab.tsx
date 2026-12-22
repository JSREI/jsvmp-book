/**
 * 实验五：虚拟机单步调试器（核心实验）
 *
 * 左侧是源码与反汇编，右侧是运行状态。
 * 单步执行时，当前指令高亮、寄存器与作用域链变化实时可见；
 * 自动播放可调速，一键跑完；修改源码会重新编译并重置。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { compile } from '../vm/compiler';
import { disasmText, VM, type VMState } from '../vm/vm';
import { encodeProgram } from '../vm/encoder';
import { Panel, Metric, Slider, Segmented } from '../components/ui';

const SAMPLES = [
  {
    label: '阶乘递归',
    code: 'function fact(n) {\n  if (n <= 1) return 1;\n  return n * fact(n - 1);\n}\nlet r = fact(4);\nconsole.log(r);',
  },
  {
    label: '闭包计数器',
    code: 'function make() {\n  let c = 0;\n  return function () {\n    c += 1;\n    return c;\n  };\n}\nconst inc = make();\nconsole.log(inc());\nconsole.log(inc());',
  },
  {
    label: '对象操作',
    code: 'const book = { title: "JSVMP", chapters: 9 };\nbook.pages = 320;\nconsole.log(book.title + " has " + book.pages + " pages");',
  },
  {
    label: '循环求和',
    code: 'let sum = 0;\nfor (let i = 1; i <= 5; i++) {\n  sum += i;\n}\nconsole.log(sum);',
  },
  {
    label: '自定义',
    code: 'let a = 10;\nlet b = a * 2 + 3;\nconsole.log(b);',
  },
];

const BUILTINS = new Set(['console', 'Math', 'JSON', 'String', 'Number', 'parseInt', 'parseFloat', 'Array']);

export default function VmLab({ embedded = false }: { embedded?: boolean }) {
  const [sampleIdx, setSampleIdx] = useState(0);
  const [source, setSource] = useState(SAMPLES[0].code);
  const [autoPlay, setAutoPlay] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [view, setView] = useState<'asm' | 'bytes'>('asm');

  const compiled = useMemo(() => {
    try {
      const program = compile(source);
      return { program, error: null as string | null, disasm: disasmText(program), enc: encodeProgram(program) };
    } catch (e: any) {
      return { program: null, error: String(e?.message ?? e), disasm: [] as string[], enc: null };
    }
  }, [source]);

  const vmRef = useRef<VM | null>(null);
  const [state, setState] = useState<VMState | null>(null);
  const [narrative, setNarrative] = useState('等待执行');
  const [executed, setExecuted] = useState<number | null>(null);

  const build = useCallback(() => {
    if (!compiled.program) return;
    const out: string[] = [];
    const vm = new VM(compiled.program, {
      console: { log: (...args: unknown[]) => out.push(args.map((a) => (typeof a === 'string' ? a : String(a))).join(' ')) },
    });
    // 让 vm 的输出同步到 state（VM 内部有自己的 output 数组，这里通过 snapshot 读取）
    vmRef.current = vm;
    setState(vm.snapshot());
    setNarrative('VM 就绪：程序计数器指向第 0 条指令');
    setExecuted(null);
    setAutoPlay(false);
  }, [compiled]);

  useEffect(() => {
    build();
  }, [build]);

  const step = useCallback(() => {
    const vm = vmRef.current;
    if (!vm) return;
    if (vm.isHalted()) {
      build();
      return;
    }
    const prevPc = vm.snapshot().pc;
    const r = vm.step();
    setState(r.state);
    setNarrative(r.narrative);
    setExecuted(prevPc);
    if (r.state.halted) setAutoPlay(false);
  }, [build]);

  const runAll = useCallback(() => {
    const vm = vmRef.current;
    if (!vm) return;
    if (vm.isHalted()) {
      build();
      return;
    }
    let prevPc = vm.snapshot().pc;
    let last = vm.step();
    while (!vm.isHalted()) {
      prevPc = vm.snapshot().pc;
      last = vm.step();
    }
    setState(last.state);
    setNarrative(last.narrative);
    setExecuted(prevPc);
    setAutoPlay(false);
  }, [build]);

  useEffect(() => {
    if (!autoPlay) return;
    const delay = Math.max(16, 1000 / speed);
    const id = window.setInterval(() => step(), delay);
    return () => window.clearInterval(id);
  }, [autoPlay, speed, step]);

  const pc = state?.pc ?? 0;
  const program = compiled.program;
  const enc = compiled.enc;

  const loadSample = (i: number) => {
    setSampleIdx(i);
    setSource(SAMPLES[i].code);
  };

  const visibleVars = (state?.vars ?? []).filter((v) => !(v.scope === 'global' && BUILTINS.has(v.name)));

  return (
    <div className={embedded ? 'lab vm-lab is-embedded' : 'lab vm-lab'}>
      <div className="lab-main">
        <Panel
          title="字节码"
          hint="绿色行为刚执行的指令，青色行为 PC 当前所在"
          accent="#46e0d0"
          right={
            <Segmented options={[{ value: 'asm', label: '反汇编' }, { value: 'bytes', label: '字节' }]} value={view} onChange={setView} accent="#46e0d0" />
          }
        >
          {compiled.error ? (
            <div className="console-err mono">{compiled.error}</div>
          ) : view === 'asm' ? (
            <div className="vm-disasm mono">
              {(compiled.disasm ?? []).map((line, i) => (
                <div key={i} className={`vm-disasm-row ${i === pc && !state?.halted ? 'is-current' : ''} ${i === executed ? 'is-executed' : ''}`}>
                  <span className="vm-disasm-idx">{String(i).padStart(3, '0')}</span>
                  <span className="vm-disasm-text">{line.replace(/^\s*\d+\s+/, '')}</span>
                  <span className="vm-disasm-size">{enc?.perInstr[i].bytes.length ?? 0}B</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="vm-byte-stream mono">
              {enc?.perInstr.map((e, i) => (
                <div key={i} className={`vm-byte-row ${i === pc && !state?.halted ? 'is-current' : ''}`}>
                  <span className="vm-byte-idx">{String(i).padStart(3, '0')}</span>
                  <span className="vm-byte-cells">
                    {e.bytes.map((b, k) => (
                      <span key={k} className="vm-byte-cell">{b.toString(16).padStart(2, '0')}</span>
                    ))}
                  </span>
                  <span className="vm-byte-name">{e.def.name}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="源码" hint="修改后自动重新编译并重置" accent="#a78bfa">
          <textarea className="vm-textarea mono" spellCheck={false} value={source} onChange={(e) => { setSource(e.target.value); setSampleIdx(-1); }} />
          <div className="ast-samples">
            {SAMPLES.map((s, i) => (
              <button key={s.label} className={`uiseg-btn ${i === sampleIdx ? 'is-active' : ''}`} onClick={() => loadSample(i)}>
                {s.label}
              </button>
            ))}
          </div>
        </Panel>
      </div>

      <div className="lab-side">
        <Panel
          title={state?.halted ? (state.error ? '执行出错' : '执行结束') : '运行状态'}
          hint={state ? `栈帧深度 ${state.callDepth} · ${state.frame}` : ''}
          accent={state?.error ? '#ff7a7a' : '#46e0d0'}
          right={
            <div className="vm-controls">
              <button className="btn btn-icon" onClick={build} title="重置">↺</button>
              <button className="btn btn-icon" onClick={step} title="单步">▸|</button>
              <button className="btn btn-icon" onClick={runAll} title="运行到结束">▸▸</button>
              <button className={`btn btn-icon ${autoPlay ? 'is-on' : ''}`} onClick={() => setAutoPlay((v) => !v)} title="自动播放">
                {autoPlay ? '⏸' : '▶'}
              </button>
            </div>
          }
        >
          <div className="vm-narrative">{narrative}</div>
          <div className="vm-speed">
            <Slider label="播放速度" value={speed} min={1} max={40} step={1} onChange={setSpeed} unit=" 步/秒" accent="#46e0d0" />
          </div>
          <div className="metric-row metric-row-sm">
            <Metric label="PC" value={state?.halted ? '—' : pc} accent="#46e0d0" />
            <Metric label="步数" value={state?.steps ?? 0} accent="#8ea3bf" />
            <Metric label="调用深度" value={state?.callDepth ?? 0} accent="#a78bfa" />
            <Metric label="输出行" value={state?.output.length ?? 0} accent="#86efac" />
          </div>
        </Panel>

        <Panel title="寄存器" hint="当前栈帧" accent="#60a5fa">
          <div className="vm-regs">
            {(state?.regsText ?? []).map((v, i) => (
              <div key={i} className="vm-reg">
                <span className="vm-reg-name mono">R{i}</span>
                <span className={`vm-reg-val mono ${v === '—' ? 'is-empty' : ''}`}>{v}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="实参栈" hint="ARG 压入 · CALL 弹出" accent="#ffb86b">
          <div className="vm-args">
            {(state?.argStack ?? []).length === 0 ? (
              <span className="console-dim">（空）</span>
            ) : (
              state!.argStack.map((v, i) => (
                <span key={i} className="vm-arg mono">{v}</span>
              ))
            )}
          </div>
        </Panel>

        <Panel title="作用域链" hint="内层在前，外层在后" accent="#86efac">
          <div className="vm-vars">
            {visibleVars.length === 0 ? (
              <span className="console-dim">（无用户变量）</span>
            ) : (
              visibleVars.map((v, i) => (
                <div key={`${v.scope}-${v.name}-${i}`} className="vm-var">
                  <span className="vm-var-scope" data-kind={v.kind}>
                    {v.scope === 'global' ? 'g' : v.scope.startsWith('fn:') ? 'ƒ' : 'b'}
                  </span>
                  <span className="vm-var-name mono">{v.name}</span>
                  <span className={`vm-var-val mono is-${v.kind}`}>{v.value}</span>
                </div>
              ))
            )}
          </div>
        </Panel>

        <Panel title="控制台输出" accent="#46e0d0">
          <div className="console-box mono">
            {(state?.output ?? []).length === 0 ? (
              <span className="console-dim">（尚无输出）</span>
            ) : (
              state!.output.map((l, i) => (
                <div key={i} className="console-line"><span className="console-prompt">›</span>{l}</div>
              ))
            )}
            {state?.error && <div className="console-err">{state.error}</div>}
          </div>
        </Panel>
      </div>
    </div>
  );
}
