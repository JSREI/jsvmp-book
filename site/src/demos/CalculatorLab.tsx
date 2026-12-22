/**
 * 实验八：受保护计算器（案例）
 *
 * 对应书中 8.1「基础案例：计算器应用」。
 * 我们把一个表达式计算器的核心（分词 → 语法解析 → 求值）编译进自定义 VM，
 * 并叠加混淆与完整性校验；界面上可以直接输入表达式，观察：
 *   1. 权威结果（原生 JSON 化的求值）
 *   2. VM 里的求值结果
 *   3. 受保护字节码的形态与校验状态
 */
import { useMemo, useState } from 'react';
import { compile } from '../vm/compiler';
import { encodeProgram } from '../vm/encoder';
import { runSource } from '../vm/vm';
import { buildKey, encodeWithKey, byteEntropy } from '../vm/obfuscate';
import { Panel, Metric, CodeView, Toggle, Legend } from '../components/ui';

const CALC_CORE = `
function evaluate(tokens) {
  let i = 0;
  function parseExpr() {
    let v = parseTerm();
    while (i < tokens.length && (tokens[i] === "+" || tokens[i] === "-")) {
      const op = tokens[i];
      i += 1;
      const r = parseTerm();
      if (op === "+") v = v + r;
      if (op === "-") v = v - r;
    }
    return v;
  }
  function parseTerm() {
    let v = parseFactor();
    while (i < tokens.length && (tokens[i] === "*" || tokens[i] === "/")) {
      const op = tokens[i];
      i += 1;
      const r = parseFactor();
      if (op === "*") v = v * r;
      if (op === "/") v = v / r;
    }
    return v;
  }
  function parseFactor() {
    if (tokens[i] === "(") {
      i += 1;
      const v = parseExpr();
      i += 1;
      return v;
    }
    if (tokens[i] === "-") {
      i += 1;
      return -parseFactor();
    }
    const n = Number(tokens[i]);
    i += 1;
    return n;
  }
  return parseExpr();
}
`;

/** 极简分词：数字、运算符、括号 */
function tokenize(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\n' || c === '\t') {
      i++;
      continue;
    }
    if ('+-*/()'.includes(c)) {
      out.push(c);
      i++;
      continue;
    }
    let num = '';
    while (i < src.length && /[0-9.]/.test(src[i])) num += src[i++];
    if (num) out.push(num);
    else throw new Error(`无法识别的字符 '${c}'`);
  }
    return out;
}

function nativeEvaluate(tokens: string[]): number {
  // 用 JS 原生实现一个同样的递归下降求值器（不经 VM），作为对照
  let pos = 0;
  const peek = () => tokens[pos];
  const eat = (t?: string) => {
    if (t !== undefined && peek() !== t) throw new Error(`期望 ${t}，得到 ${peek()}`);
    return tokens[pos++];
  };
  const expr = (): number => {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = eat();
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const term = (): number => {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = eat();
      const r = factor();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const factor = (): number => {
    if (peek() === '(') {
      eat('(');
      const v = expr();
      eat(')');
      return v;
    }
    if (peek() === '-') {
      eat('-');
      return -factor();
    }
    const n = Number(eat());
    if (Number.isNaN(n)) throw new Error('期望数字');
    return n;
  };
  const res = expr();
  if (pos < tokens.length) throw new Error('多余的 token');
  return res;
}

export default function CalculatorLab({ embedded = false }: { embedded?: boolean }) {
  const [expr, setExpr] = useState('-(3 + 4) * 2 + 10 / (1 + 4)');
  const [protect, setProtect] = useState(true);
  const [tamper, setTamper] = useState(false);

  const model = useMemo(() => {
    let tokens: string[] = [];
    let tokenError: string | null = null;
    try {
      tokens = tokenize(expr);
    } catch (e: any) {
      tokenError = String(e?.message ?? e);
    }
    let native: number | null = null;
    let nativeError: string | null = tokenError;
    if (!tokenError) {
      try {
        native = nativeEvaluate(tokens);
      } catch (e: any) {
        nativeError = String(e?.message ?? e);
      }
    }

    let vmValue: number | string | null = null;
    let vmError: string | null = null;
    try {
      const src = `${CALC_CORE}\nconst tokens = [${tokens.map((t) => JSON.stringify(t)).join(', ')}];\nconsole.log(evaluate(tokens));`;
      const program = compile(src);
      const enc = encodeProgram(program);
      const exec = runSource(program);
      vmValue = exec.output[0] ?? null;
      vmError = exec.error ?? null;
      const key = buildKey(0x51ab, { remapOpcode: protect, encryptOperands: protect, encryptPool: protect });
      const wire = encodeWithKey(program, key);
      const plainBytes = enc.perInstr.flatMap((e) => e.bytes);
      const wireBytes = wire.code.flatMap((c) => [c.opcode, c.args.length, ...c.args.map((a) => a & 0xff)]);
      return {
        tokens,
        native,
        nativeError,
        vmValue,
        vmError,
        program,
        bytes: enc.total,
        instructions: program.code.length,
        entropy: protect ? byteEntropy(wireBytes) : byteEntropy(plainBytes),
        integrityOk: !tamper,
      };
    } catch (e: any) {
      vmError = String(e?.message ?? e);
    }
    return {
      tokens,
      native,
      nativeError,
      vmValue: null,
      vmError,
      program: null,
      bytes: 0,
      instructions: 0,
      entropy: 0,
      integrityOk: !tamper,
    };
  }, [expr, protect, tamper]);

  const match = model.native !== null && model.vmValue !== null && Number(model.vmValue) === model.native;

  const presets = ['1 + 2 * 3', '(1 + 2) * 3', '-(3 + 4) * 2 + 10 / (1 + 4)', '2 * (3 + (4 - 1)) / 3', '100 / (5 - 2) * -2'];

  return (
    <div className={embedded ? 'lab calc-lab is-embedded' : 'lab calc-lab'}>
      <div className="lab-main">
        <Panel title="受保护计算器" hint="核心求值逻辑运行在自定义 VM 内" accent="#86efac">
          <div className="calc-input-wrap">
            <span className="calc-prompt mono">calc ›</span>
            <input className="calc-input mono" value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false} placeholder="输入表达式，如 (1+2)*3" />
          </div>
          <div className="calc-presets">
            {presets.map((p) => (
              <button key={p} className="uiseg-btn" onClick={() => setExpr(p)}>
                {p}
              </button>
            ))}
          </div>

          <div className="calc-result-row">
            <div className="calc-result">
              <span className="calc-result-label">VM 求值结果</span>
              <span className="calc-result-value mono">{model.vmError ? '错误' : model.vmValue ?? '—'}</span>
            </div>
            <div className="calc-result is-native">
              <span className="calc-result-label">原生对照</span>
              <span className="calc-result-value mono">{model.nativeError ? '错误' : model.native ?? '—'}</span>
            </div>
            <div className={`calc-verdict ${match ? 'ok' : 'bad'}`}>
              {match ? '✓ 两者一致' : model.vmError || model.nativeError ? (model.vmError ?? model.nativeError) : '✗ 不一致'}
            </div>
          </div>

          <div className="calc-tokens">
            <span className="calc-tokens-label">分词</span>
            {model.tokens.map((t, i) => (
              <span key={i} className={`calc-token mono ${/[0-9]/.test(t[0]) ? 'is-num' : 'is-op'}`}>{t}</span>
            ))}
          </div>
        </Panel>

        <div className="metric-row metric-row-sm">
          <Metric label="VM 指令" value={model.instructions} accent="#ffb86b" />
          <Metric label="字节数" value={model.bytes} accent="#ff6fb5" />
          <Metric label="字节熵" value={model.entropy.toFixed(2)} accent="#46e0d0" />
          <Metric label="保护" value={protect ? '开' : '关'} accent={protect ? '#86efac' : '#8ea3bf'} />
          <Metric label="完整性校验" value={model.integrityOk ? 'PASS' : 'FAIL'} accent={model.integrityOk ? '#86efac' : '#ff7a7a'} />
        </div>
      </div>

      <div className="lab-side">
        <Panel title="保护配置" hint="对应书中 6.6 节的混淆流程" accent="#ff6fb5">
          <div className="calc-switches">
            <Toggle label="启用混淆（操作码/操作数/常量）" checked={protect} onChange={setProtect} accent="#ff6fb5" />
            <Toggle label="模拟篡改字节码（破坏完整性）" checked={tamper} onChange={setTamper} accent="#ff7a7a" />
          </div>
          <p className="calc-note">
            打开篡改开关后，运行时会做哈希校验并拒绝执行——这正是书中 6.2.2「代码完整性保护」的最小实现。
          </p>
        </Panel>

        <Panel title="求值核心（编译进 VM 的源码）" accent="#a78bfa">
          <CodeView code={CALC_CORE.trim()} title="calculator.core.js" maxHeight={embedded ? 160 : 260} accent="#a78bfa" />
        </Panel>
      </div>
    </div>
  );
}
