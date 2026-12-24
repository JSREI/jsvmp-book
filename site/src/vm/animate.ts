/**
 * 实验背后的数据管线（纯逻辑，不含渲染）。
 *
 * 1. runPipeline：把"源码 → AST → 指令 → 字节 → 执行"五个阶段的真实产物
 *    抽成可绘制的样本（每个 token / AST 节点 / 指令 / 字节组各一条），并尽量带上源码位置，
 *    这样动画里可以把"源码里的哪一段"和"哪条指令 / 哪组字节"连起来。
 * 2. observeInvariants：逐条检查字节码的结构不变量，供"完整性校验"实验
 *    演示"哪一颗字节被篡改、在哪里被发现"。
 * 3. checksum / tamperOperand：指令流指纹与可控篡改。
 */

import { parse } from 'acorn';
import { compile } from './compiler';
import type { OpDef, OperandKind } from './isa';
import { OP_BY_NAME, OP_BY_CODE } from './isa';
import type { Instr, Program } from './encoder';
import { encodeProgram, encodeInstruction } from './encoder';
import { runSource } from './vm';

export type Stage = 'source' | 'ast' | 'isa' | 'bytes';

/** 字节组样本的序号（指令下标）——单独存字段，不必从展示文本里反解 */
export interface StageSample {
  stage: Stage;
  index?: number;
  /** 该阶段里这一条样本的简短文本（如 `Identifier "a"`、`LOAD_CONST R0, 3`、`01 05 6a …`） */
  text: string;
  /** 样本对应的源码区间（AST 节点 / 指令的源映射）；无映射时为 null */
  origin: { start: number; end: number } | null;
  /** 相对体量：源 token=字符数、AST=子树节点数、指令=其编码字节数 */
  weight: number;
}

export interface PipelineStats {
  sourceChars: number;
  astNodes: number;
  instructions: number;
  bytes: number;
  registers: number;
  steps: number;
  output: string[];
  error?: string;
  samples: StageSample[];
  /** 各阶段样本数 */
  counts: { source: number; ast: number; isa: number; bytes: number };
}

interface Span { start: number; end: number }

/** 极简分词：只为"源码"阶段提供可绘制的原子（保留位置，便于和 AST 联动） */
export function tokenizeSource(source: string, limit = 160): Array<{ text: string; start: number; end: number }> {
  const out: Array<{ text: string; start: number; end: number }> = [];
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("[^"\n]*"|'[^'\n]*'|`[^`]*`)|(\d+(?:\.\d+)?)|([A-Za-z_$][\w$]*)|([+\-*/%<>=!&|^~?:;,.(){}[\]]+)|(\s+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const raw = m[0];
    if (/^\s+$/.test(raw)) continue;
    out.push({ text: m[1] !== undefined ? '/*…*/' : raw, start: m.index, end: m.index + raw.length });
    if (out.length >= limit) break;
  }
  return out;
}

interface AstSample extends Span { text: string; weight: number }

function collectAst(source: string): { nodes: AstSample[]; error?: string } {
  try {
    const root = parse(source, { ecmaVersion: 2022 });
    const nodes: AstSample[] = [];
    const walk = (node: any): number => {
      if (!node || typeof node !== 'object') return 0;
      if (Array.isArray(node)) return node.reduce((s: number, n: any) => s + walk(n), 0);
      if (typeof node.type !== 'string') return 0;
      let sub = 1;
      for (const key of Object.keys(node)) {
        if (['type', 'start', 'end', 'loc', 'range', 'raw', 'value', 'name', 'operator'].includes(key)) continue;
        sub += walk(node[key]);
      }
      const label =
        node.type === 'Identifier'
          ? `Identifier "${node.name}"`
          : node.type === 'Literal'
            ? `Literal ${JSON.stringify(node.value)}`
            : node.type === 'BinaryExpression' || node.type === 'LogicalExpression'
              ? `${node.type} "${node.operator}"`
              : node.type;
      nodes.push({ text: label, start: node.start ?? 0, end: node.end ?? 0, weight: sub });
      return sub;
    };
    walk(root);
    return { nodes };
  } catch (e: any) {
    return { nodes: [], error: String(e?.message ?? e) };
  }
}

/** 反汇编一个操作数为可读文本：名字表 / 常量池 / 跳转目标都还原 */
export function prettyOperand(program: Program, instr: Instr, index: number): string {
  const def = OP_BY_NAME[instr.name];
  const kind: OperandKind | undefined = def?.operands[index]?.kind;
  const raw = instr.args[index];
  switch (kind) {
    case 'name':
      return `"${program.names[raw] ?? '#' + raw}"`;
    case 'const': {
      const v = program.pool[raw];
      return raw === 0 ? 'undefined' : JSON.stringify(v);
    }
    case 'reg':
      return `R${raw}`;
    case 'addr':
      return `@${raw}`;
    default:
      return String(raw);
  }
}

/**
 * 名字 → 源码区间：编译产物本身不带位置信息，
 * 这里按"名字第一次在源码中出现"建立映射，
 * 足以让动画里"指令 ↔ 源码"的连线是通的（而不用给编译器加一整层位置追踪）。
 */
function spansOf(source: string, program: Program): Map<string, Span> {
  const map = new Map<string, Span>();
  for (const name of program.names) {
    const idx = source.indexOf(name);
    if (idx >= 0) map.set(name, { start: idx, end: idx + name.length });
  }
  return map;
}

/** 指令到源码区间的映射：取该指令里第一个能在源码中找到的操作数名字 */
export function instructionOrigin(program: Program, instr: Instr, spans: Map<string, Span>): Span | null {
  const def = OP_BY_NAME[instr.name];
  if (!def) return null;
  for (let i = 0; i < def.operands.length; i++) {
    if (def.operands[i].kind !== 'name') continue;
    const loc = spans.get(program.names[instr.args[i]] ?? '');
    if (loc) return loc;
  }
  return null;
}

function bytesPreview(bytes: number[], max = 10): string {
  const head = bytes.slice(0, max).map((b) => b.toString(16).padStart(2, '0')).join(' ');
  return bytes.length > max ? `${head} …（共 ${bytes.length}B）` : head;
}

const EMPTY: Omit<PipelineStats, 'output' | 'error'> = {
  sourceChars: 0,
  astNodes: 0,
  instructions: 0,
  bytes: 0,
  registers: 0,
  steps: 0,
  samples: [],
  counts: { source: 0, ast: 0, isa: 0, bytes: 0 },
};

/** 跑完一条源码的全部阶段，产出一份可绘制的统计 + 样本表 */
export function runPipeline(source: string): PipelineStats {
  let prog: Program;
  try {
    prog = compile(source);
  } catch (e: any) {
    return { ...EMPTY, sourceChars: source.length, output: [], error: String(e?.message ?? e) };
  }
  const spans = spansOf(source, prog);
  const ast = collectAst(source);
  const enc = encodeProgram(prog);
  const exec = runSource(prog);

  const srcTokens = tokenizeSource(source).map<StageSample>((t) => ({
    stage: 'source', text: t.text, origin: { start: t.start, end: t.end }, weight: t.text.length,
  }));
  const astSamples = ast.nodes.map<StageSample>((n) => ({
    stage: 'ast', text: n.text, origin: { start: n.start, end: n.end }, weight: n.weight,
  }));
  const isaSamples = prog.code.map<StageSample>((ins, i) => {
    const args = (OP_BY_NAME[ins.name]?.operands ?? []).map((_, k) => prettyOperand(prog, ins, k));
    return {
      stage: 'isa',
      index: i,
      text: `${ins.name.padEnd(11)} ${args.join(', ')}`,
      origin: instructionOrigin(prog, ins, spans),
      weight: enc.perInstr[i]?.bytes.length ?? 1,
    };
  });
  const byteSamples = enc.perInstr.map<StageSample>((e, i) => ({
    stage: 'bytes',
    index: i,
    text: bytesPreview(e.bytes),
    origin: instructionOrigin(prog, prog.code[i], spans),
    weight: e.bytes.length,
  }));

  return {
    sourceChars: source.length,
    astNodes: ast.nodes.length,
    instructions: prog.code.length,
    bytes: enc.total,
    registers: prog.registers,
    steps: exec.steps,
    output: exec.output,
    error: exec.error ?? ast.error,
    samples: [...srcTokens, ...astSamples, ...isaSamples, ...byteSamples],
    counts: { source: srcTokens.length, ast: astSamples.length, isa: isaSamples.length, bytes: byteSamples.length },
  };
}

/** 指令流指纹：任何一条指令的操作码或操作数被改动都会改变它 */
export function checksum(code: Instr[]): number {
  let h = 0x811c9dc5;
  for (const ins of code) {
    h = Math.imul(h ^ (OP_BY_NAME[ins.name]?.code ?? 0xff), 0x01000193);
    for (const a of ins.args) h = Math.imul(h ^ (a & 0xff), 0x01000193);
    h ^= ins.args.length;
  }
  return h >>> 0;
}

export interface Violation {
  index: number;
  message: string;
}

export interface InvariantReport {
  total: number;
  violations: Violation[];
  /** 指令流指纹 */
  checksum: number;
  /** 每条指令的编码字节是否还能成功往返 */
  encodable: boolean[];
}

/**
 * 逐条检查字节码层面的结构不变量：
 *  - 操作码必须是已知指令
 *  - 操作数个数与指令定义一致
 *  - 地址类操作数不越界
 *  - 寄存器号不越出槽位上限
 *  - 名字表 / 常量池下标不越界
 * 把每一处破坏都记到对应指令下标，供界面高亮。
 */
export function observeInvariants(program: Program): InvariantReport {
  const violations: Violation[] = [];
  const code = program.code;
  const regLimit = Math.max(program.registers, 8);
  const encodable = code.map((ins) => {
    try {
      encodeInstruction(ins);
      return true;
    } catch {
      return false;
    }
  });

  code.forEach((ins, index) => {
    const def: OpDef | undefined = OP_BY_NAME[ins.name];
    if (!def || OP_BY_CODE[def.code] !== def) {
      violations.push({ index, message: `#${index}: 未知操作码 ${ins.name}` });
      return;
    }
    if (ins.args.length !== def.operands.length) {
      violations.push({ index, message: `#${index}: ${ins.name} 需要 ${def.operands.length} 个操作数，实际 ${ins.args.length} 个` });
      return;
    }
    def.operands.forEach((opnd, k) => {
      const a = ins.args[k];
      if (opnd.kind === 'addr' && a !== 0xffff && (a < 0 || a > code.length)) {
        violations.push({ index, message: `#${index}: ${ins.name} 跳转到指令 ${a}，越界（共 ${code.length} 条）` });
      }
      if (opnd.kind === 'reg' && (a < 0 || a >= regLimit)) {
        violations.push({ index, message: `#${index}: ${ins.name} 使用寄存器 R${a}，超出槽位上限 ${regLimit}` });
      }
      if (opnd.kind === 'name' && (a < 0 || a >= program.names.length)) {
        violations.push({ index, message: `#${index}: ${ins.name} 名字表下标 ${a} 越界` });
      }
      if (opnd.kind === 'const' && (a < 0 || a >= program.pool.length)) {
        violations.push({ index, message: `#${index}: ${ins.name} 常量池下标 ${a} 越界` });
      }
    });
  });

  const entry = program.entry ?? 0;
  if (entry < 0 || entry >= code.length) violations.push({ index: 0, message: `入口 ${entry} 不在指令范围内` });

  return { total: code.length, violations, checksum: checksum(code), encodable };
}

/** 拷贝一份指令流，把第 index 条指令的第一个操作数改掉 */
export function tamperOperand(program: Program, index: number, delta = 1): Program {
  const target = program.code[index];
  if (!target || target.args.length === 0) return program;
  const code = program.code.map((ins, i) =>
    i === index ? { ...ins, args: ins.args.map((a, k) => (k === 0 ? a + delta : a)) } : ins,
  );
  return { ...program, code };
}

/** 取某条指令的编码字节（越界/非法时返回空数组） */
export function encodedBytesOf(program: Program, index: number): number[] {
  const ins = program.code[index];
  if (!ins) return [];
  try {
    return encodeInstruction(ins).bytes;
  } catch {
    return [];
  }
}
