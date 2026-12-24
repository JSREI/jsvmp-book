/**
 * JSVMP 虚拟机解释器（教学版）。
 *
 * 设计要点：
 * - 寄存器组 + 栈帧：每次函数调用压入新帧（自己的寄存器、环境、this、返回地址）。
 * - 环境链：帧内 ENTER_SCOPE 压一个子环境；闭包 = 函数对象捕获的环境。
 * - 单步执行 `step()`：返回「执行了什么 + 执行后的状态」，React 用它逐帧做动画。
 * - 原生桥接：console / Math / JSON 等宿主对象作为变量注入全局环境。
 *
 * 对应书中第 5 章「解释器核心架构」「运行时数据结构」「原生函数桥接」。
 */

import type { Program, Instr } from './encoder';
import { encodeProgram } from './encoder';
import { OP_BY_NAME, type OpDef } from './isa';

type Value = unknown;

/** 环境记录：变量名 → 值；parent 构成作用域链（闭包即父链） */
export class Env {
  vars = new Map<string, Value>();
  constructor(public parent: Env | null = null, public label = 'scope') {}

  lookup(name: string): Value {
    let e: Env | null = this;
    while (e) {
      if (e.vars.has(name)) return e.vars.get(name);
      e = e.parent;
    }
    return undefined;
  }

  define(name: string, value: Value) {
    this.vars.set(name, value);
  }

  /** 就近赋值；沿途找不到就在当前作用域定义 */
  assign(name: string, value: Value) {
    let e: Env | null = this;
    while (e) {
      if (e.vars.has(name)) {
        e.vars.set(name, value);
        return;
      }
      e = e.parent;
    }
    this.vars.set(name, value);
  }

  /** 某变量是否已绑定 */
  has(name: string): boolean {
    let e: Env | null = this;
    while (e) {
      if (e.vars.has(name)) return true;
      e = e.parent;
    }
    return false;
  }
}

export interface VMFunction {
  kind: 'vm';
  name: string;
  params: string[];
  funcId: number;
  start: number;
  registers: number;
  locals: string[];
  env: Env;
}

export function isVMFunction(v: unknown): v is VMFunction {
  return typeof v === 'object' && v !== null && (v as any).kind === 'vm';
}

interface Frame {
  id: number;
  fnName: string;
  pc: number;
  returnPc: number;
  dstReg: number;
  regs: Value[];
  env: Env;
  envStack: Env[];
  thisValue: Value;
  /** 进入该帧时压入的实参（已格式化），仅用于展示 */
  argsText?: string[];
}

export interface VarEntry {
  scope: string;
  name: string;
  value: string;
  kind: 'primitive' | 'object' | 'function';
}

/** 调用栈里的一帧（只读快照，供"栈帧动画"类实验绘制） */
export interface FrameSnapshot {
  id: number;
  fnName: string;
  pc: number;
  returnPc: number;
  dstReg: number;
  /** 该帧寄存器槽里非 undefined 的数量 */
  liveRegs: number;
  /** 该帧环境链长度（含全局） */
  envDepth: number;
  /** 该帧捕获的闭包父环境标签，undefined 表示父环境就是全局 */
  closureOf?: string;
  args: string[];
}

export interface VMState {
  pc: number;
  regs: Value[];
  regsText: string[];
  argStack: string[];
  output: string[];
  vars: VarEntry[];
  scopes: string[];
  steps: number;
  callDepth: number;
  frame: string;
  halted: boolean;
  error?: string;
  last?: { text: string; kind: 'ok' | 'err' | 'end' | 'call' | 'return' };
  /** 当前帧相对函数入口的偏移，用于高亮函数体 */
  functionName?: string;
  /** 完整调用栈（栈底在前） */
  frames: FrameSnapshot[];
}

export interface VMHost {
  console?: { log: (...args: unknown[]) => void };
  extra?: Record<string, Value>;
  /** 反调试演示：是否处于 devtools 打开状态 */
  devtoolsOpen?: () => boolean;
  /** 时钟（可注入，用于反调试耗时检测演示） */
  now?: () => number;
}

const MAX_STEPS = 50000;

export function fmt(v: Value, depth = 0): string {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return 'NaN';
    if (!Number.isFinite(v)) return v > 0 ? 'Infinity' : '-Infinity';
    return Object.is(v, -0) ? '-0' : String(v);
  }
  if (typeof v === 'string') return depth === 0 ? JSON.stringify(v) : v;
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'function') return `ƒ ${(v as any).name || 'anonymous'}()`;
  if (isVMFunction(v)) return `ƒ ${v.name}()`;
  if (Array.isArray(v)) {
    if (depth > 2) return '[…]';
    return `[${v.map((x) => fmt(x, depth + 1)).join(', ')}]`;
  }
  if (typeof v === 'object') {
    if (depth > 2) return '{…}';
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return `{ ${entries.map(([k, x]) => `${k}: ${fmt(x, depth + 1)}`).join(', ')} }`;
  }
  return String(v);
}

function truthy(v: Value): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  if (typeof v === 'string') return v.length > 0;
  if (typeof v === 'boolean') return v;
  return true;
}

const BUILTIN_NAMES = ['console', 'Math', 'JSON', 'String', 'Number', 'parseInt', 'parseFloat', 'Array'];

function makeGlobals(host: VMHost, builtins: Set<string>): Env {
  const g = new Env(null, 'global');
  const log: (...args: unknown[]) => void = (...args: unknown[]) => {
    const line = args.map((a) => (typeof a === 'string' ? a : fmt(a))).join(' ');
    host.console?.log(line);
  };
  g.define('console', { log, error: log, warn: log, info: log });
  g.define('Math', {
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    abs: Math.abs,
    max: Math.max,
    min: Math.min,
    pow: Math.pow,
    sqrt: Math.sqrt,
    random: Math.random,
    PI: Math.PI,
  });
  g.define('JSON', { stringify: (v: unknown) => JSON.stringify(v), parse: (s: string) => JSON.parse(s) });
  g.define('String', (v: unknown) => String(v));
  g.define('Number', (v: unknown) => Number(v));
  g.define('parseInt', (v: string, r?: number) => Number.parseInt(v, r));
  g.define('parseFloat', (v: string) => Number.parseFloat(v));
  g.define('Array', { isArray: Array.isArray });
  if (host.extra) for (const [k, v] of Object.entries(host.extra)) g.define(k, v);
  for (const k of g.vars.keys()) builtins.add(k);
  return g;
}

export interface StepResult {
  state: VMState;
  instr: Instr | null;
  narrative: string;
}

export class VM {
  readonly program: Program;
  private globals: Env;
  private builtins = new Set<string>();
  private frames: Frame[] = [];
  private argStack: Value[] = [];
  private output: string[] = [];
  private steps = 0;
  private frameSeq = 1;
  private halted = false;
  private error: string | undefined;
  private last: VMState['last'];
  private funcs: Array<{ name: string; params: string[]; start: number; registers: number; locals: string[] }>;
  private host: VMHost;

  constructor(program: Program, host: VMHost = {}) {
    this.program = program;
    this.host = host;
    this.globals = makeGlobals(
      {
        ...host,
        console: {
          log: (...args: unknown[]) => {
            const line = args.map((a) => String(a)).join(' ');
            this.pushOutput(line);
            host.console?.log?.(line);
          },
        },
      },
      this.builtins,
    );
    this.funcs = ((program as any).funcs ?? []) as any[];
    this.frames = [this.makeFrame('<script>', program.entry, Math.max(program.registers, 8), this.globals, undefined, -1, -1)];
  }

  private makeFrame(fnName: string, pc: number, registers: number, env: Env, thisValue: Value, returnPc: number, dstReg: number): Frame {
    return {
      id: this.frameSeq++,
      fnName,
      pc,
      returnPc,
      dstReg,
      regs: new Array(Math.max(registers, 8)).fill(undefined),
      env,
      envStack: [env],
      thisValue,
    };
  }

  private get frame(): Frame {
    return this.frames[this.frames.length - 1];
  }

  private get curEnv(): Env {
    return this.frame.envStack[this.frame.envStack.length - 1];
  }

  private pool(k: number): Value {
    const v = this.program.pool[k];
    // 常量池第 0 项被占位用作 undefined
    return k === 0 ? undefined : v;
  }

  private name(n: number): string {
    return this.program.names[n] ?? `#${n}`;
  }

  isHalted() {
    return this.halted;
  }

  /** 取某条指令的可读汇编形式 */
  text(instr: Instr): string {
    const args = instr.args.map((a, i) => {
      if (instr.name === 'STORE_VAR' || instr.name === 'LOAD_VAR') return i === 0 ? this.name(a) : `R${a}`;
      return String(a);
    });
    return `${instr.name} ${args.join(', ')}`;
  }

  snapshot(): VMState {
    const f = this.frame;
    const vars: VarEntry[] = [];
    const scopes: string[] = [];
    let env: Env | null = this.curEnv;
    let depth = 0;
    while (env) {
      const label = env === this.globals ? 'global' : env.label;
      scopes.unshift(label);
      const entries: VarEntry[] = [];
      for (const [name, value] of env.vars) {
        if (env === this.globals && this.builtins.has(name) && BUILTIN_NAMES.includes(name)) continue;
        entries.push({
          scope: label,
          name,
          value: fmt(value),
          kind: isVMFunction(value) || typeof value === 'function' ? 'function' : typeof value === 'object' && value !== null ? 'object' : 'primitive',
        });
      }
      // 内层作用域排在前面
      vars.unshift(...entries);
      env = env.parent;
      depth++;
      if (depth > 8) break;
    }
    return {
      pc: f.pc,
      regs: f.regs,
      regsText: f.regs.map((v) => (v === undefined ? '—' : fmt(v))),
      argStack: this.argStack.map((v) => fmt(v)),
      output: [...this.output],
      vars,
      scopes,
      steps: this.steps,
      callDepth: this.frames.length - 1,
      frame: f.fnName,
      halted: this.halted,
      error: this.error,
      last: this.last,
      functionName: f.fnName === '<script>' ? undefined : f.fnName,
      frames: this.frames.map((fr) => {
        let envDepth = 0;
        let env: Env | null = fr.envStack[fr.envStack.length - 1];
        while (env) {
          envDepth++;
          env = env.parent;
          if (envDepth > 12) break;
        }
        const parent = fr.env.parent;
        return {
          id: fr.id,
          fnName: fr.fnName,
          pc: fr.pc,
          returnPc: fr.returnPc,
          dstReg: fr.dstReg,
          liveRegs: fr.regs.filter((r) => r !== undefined).length,
          envDepth,
          closureOf: parent && parent !== this.globals ? parent.label : undefined,
          args: fr.argsText ?? [],
        };
      }),
    };
  }

  private setLast(text: string, kind: VMState['last'] extends infer T ? (T extends { kind: infer K } ? K : never) : never) {
    this.last = { text, kind };
  }

  private pushOutput(line: string) {
    this.output.push(line);
    if (this.output.length > 200) this.output.shift();
  }

  /** 执行一条指令，返回执行结果与可读说明 */
  step(): StepResult {
    if (this.halted) return { state: this.snapshot(), instr: null, narrative: '已停机' };
    if (this.steps >= MAX_STEPS) {
      this.halted = true;
      this.error = `超过 ${MAX_STEPS} 步上限，疑似死循环`;
      this.setLast(this.error, 'err');
      return { state: this.snapshot(), instr: null, narrative: this.error };
    }
    const f = this.frame;
    const instr = this.program.code[f.pc];
    if (!instr) {
      this.halted = true;
      this.error = `PC ${f.pc} 越界`;
      return { state: this.snapshot(), instr: null, narrative: this.error };
    }
    f.pc++;
    this.steps++;
    let narrative = '';
    try {
      narrative = this.execute(instr, f);
    } catch (e: any) {
      this.halted = true;
      this.error = String(e?.message ?? e);
      this.setLast(this.error, 'err');
      return { state: this.snapshot(), instr, narrative: `抛出异常：${this.error}` };
    }
    return { state: this.snapshot(), instr, narrative };
  }

  private execute(instr: Instr, f: Frame): string {
    const a = instr.args;
    const R = f.regs;
    const set = (reg: number, v: Value): Value => {
      R[reg] = v;
      return v;
    };
    const prop = (obj: any, key: any): Value => {
      if (obj === undefined || obj === null) throw new TypeError(`Cannot read properties of ${obj} (reading '${key}')`);
      return Reflect.get(Object(obj), String(key), obj);
    };

    switch (instr.name) {
      case 'NOP':
        return '空指令，什么也不做（常被插入以干扰反汇编）';

      case 'LOAD_CONST': {
        const v = this.pool(a[1]);
        set(a[0], v);
        const t = `R${a[0]} ← 常量池[${a[1]}] = ${fmt(v)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'LOAD_VAR': {
        const nm = this.name(a[1]);
        if (!this.curEnv.has(nm) && !this.globals.has(nm)) {
          // 未声明：按 JS 语义得到 undefined（不报错，便于演示）
          set(a[0], undefined);
          const t = `R${a[0]} ← ${nm}（未声明 → undefined）`;
          this.setLast(t, 'ok');
          return t;
        }
        const v = this.curEnv.lookup(nm);
        set(a[0], v);
        const t = `R${a[0]} ← ${nm} = ${fmt(v)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'STORE_VAR': {
        const nm = this.name(a[0]);
        const v = R[a[1]];
        this.curEnv.assign(nm, v);
        const t = `${nm} ← ${fmt(v)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'MOVE': {
        set(a[0], R[a[1]]);
        const t = `R${a[0]} ← R${a[1]} = ${fmt(R[a[1]])}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'ADD':
      case 'SUB':
      case 'MUL':
      case 'DIV':
      case 'MOD': {
        const x = R[a[1]] as any;
        const y = R[a[2]] as any;
        let v: any;
        switch (instr.name) {
          case 'ADD': v = x + y; break;
          case 'SUB': v = x - y; break;
          case 'MUL': v = x * y; break;
          case 'DIV': v = x / y; break;
          default: v = x % y; break;
        }
        set(a[0], v);
        const t = `R${a[0]} ← ${fmt(x)} ${instr.name === 'ADD' ? '+' : instr.name === 'SUB' ? '-' : instr.name === 'MUL' ? '×' : instr.name === 'DIV' ? '/' : '%'} ${fmt(y)} = ${fmt(v)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'NEG': {
        const v = -(R[a[1]] as any);
        set(a[0], v);
        const t = `R${a[0]} ← -${fmt(R[a[1]])} = ${fmt(v)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'NOT': {
        const v = !truthy(R[a[1]]);
        set(a[0], v);
        const t = `R${a[0]} ← !${fmt(R[a[1]])} = ${fmt(v)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'AND':
      case 'OR': {
        const x = truthy(R[a[1]]);
        const y = truthy(R[a[2]]);
        const v = instr.name === 'AND' ? x && y : x || y;
        set(a[0], v);
        const t = `R${a[0]} ← ${x} ${instr.name} ${y} = ${v}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'BIT_AND':
      case 'BIT_OR':
      case 'BIT_XOR':
      case 'SHIFT_LEFT':
      case 'SHIFT_RIGHT':
      case 'SHIFT_URIGHT': {
        const x = Number(R[a[1]]) | 0;
        const y = Number(R[a[2]]) | 0;
        let v: number;
        switch (instr.name) {
          case 'BIT_AND': v = x & y; break;
          case 'BIT_OR': v = x | y; break;
          case 'BIT_XOR': v = x ^ y; break;
          case 'SHIFT_LEFT': v = x << y; break;
          case 'SHIFT_RIGHT': v = x >> y; break;
          default: v = x >>> y; break;
        }
        set(a[0], v);
        const t = `R${a[0]} ← ${instr.name}(${x}, ${y}) = ${v}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'BIT_NOT': {
        const v = ~(Number(R[a[1]]) | 0);
        set(a[0], v);
        const t = `R${a[0]} ← ~${fmt(R[a[1]])} = ${v}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'EQ':
      case 'NE':
      case 'LT':
      case 'LE':
      case 'GT':
      case 'GE':
      case 'STRICT_EQ':
      case 'STRICT_NE': {
        const x = R[a[1]] as any;
        const y = R[a[2]] as any;
        const sym: Record<string, string> = { EQ: '==', NE: '!=', LT: '<', LE: '<=', GT: '>', GE: '>=', STRICT_EQ: '===', STRICT_NE: '!==' };
        // eslint-disable-next-line eqeqeq
        const v =
          instr.name === 'EQ' ? x == y
          : instr.name === 'NE' ? x != y
          : instr.name === 'LT' ? x < y
          : instr.name === 'LE' ? x <= y
          : instr.name === 'GT' ? x > y
          : instr.name === 'GE' ? x >= y
          : instr.name === 'STRICT_EQ' ? x === y
          : x !== y;
        set(a[0], v);
        const t = `R${a[0]} ← ${fmt(x)} ${sym[instr.name]} ${fmt(y)} → ${v}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'TYPEOF': {
        const v = typeof (R[a[1]] as any);
        set(a[0], v);
        const t = `R${a[0]} ← typeof ${fmt(R[a[1]])} = "${v}"`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'JUMP': {
        f.pc = a[0];
        this.setLast(`跳转到指令 ${a[0]}`, 'ok');
        return `跳转到指令 ${a[0]}`;
      }

      case 'JUMP_IF_TRUE':
      case 'JUMP_IF_FALSE': {
        const cond = truthy(R[a[0]]);
        const take = instr.name === 'JUMP_IF_TRUE' ? cond : !cond;
        if (take) f.pc = a[1];
        const t = `条件 ${fmt(R[a[0]])} = ${cond} → ${take ? `跳转到 ${a[1]}` : '顺序执行'}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'ARG': {
        this.argStack.push(R[a[0]]);
        const t = `实参栈 ← ${fmt(R[a[0]])}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'CALL':
      case 'CALL_METHOD': {
        const argc = instr.name === 'CALL' ? a[2] : a[3];
        const args = this.argStack.splice(this.argStack.length - argc, argc);
        const fnValue = instr.name === 'CALL' ? R[a[1]] : prop(R[a[1]], R[a[2]]);
        const thisValue = instr.name === 'CALL' ? undefined : R[a[1]];
        const keyText = instr.name === 'CALL' ? '' : String(R[a[2]]);
        if (isVMFunction(fnValue)) {
          const fn = fnValue;
          const meta = this.funcs[fn.funcId];
          const env = new Env(fn.env, `fn:${fn.name}`); // 函数自己的作用域，父链 = 捕获环境（闭包）
          fn.params.forEach((p, i) => env.define(p, args[i]));
          (meta?.locals ?? []).forEach((l) => {
            if (!env.vars.has(l)) env.define(l, undefined);
          });
          env.define('arguments', args);
          const frame = this.makeFrame(fn.name, fn.start, Math.max(fn.registers, 8), env, thisValue, f.pc, a[0]);
          frame.argsText = args.map((x) => fmt(x));
          this.frames.push(frame);
          const t = `${keyText ? `${keyText}(` : `${fn.name}(`}${args.map((x) => fmt(x)).join(', ')}) → 压入栈帧 #${frame.id}`;
          this.setLast(t, 'call');
          return t;
        }
        if (typeof fnValue === 'function') {
          const v = (fnValue as (...x: unknown[]) => unknown).apply(thisValue, args);
          set(a[0], v);
          const t = `${keyText || (fnValue as any).name || 'anonymous'}(${args.map((x) => fmt(x)).join(', ')}) → ${fmt(v)}（原生函数）`;
          this.setLast(t, 'call');
          return t;
        }
        throw new TypeError(`${keyText || fmt(fnValue)} 不是函数`);
      }

      case 'RETURN': {
        const v = R[a[0]];
        const done = this.frames.pop()!;
        if (this.frames.length === 0) {
          this.halted = true;
          this.setLast(`脚本返回 ${fmt(v)}`, 'end');
          return `脚本结束，返回值 ${fmt(v)}`;
        }
        const caller = this.frame;
        if (done.dstReg >= 0) caller.regs[done.dstReg] = v;
        this.setLast(`从 ${done.fnName} 返回 ${fmt(v)} → R${done.dstReg}（栈帧 #${done.id} 销毁）`, 'return');
        return `从 ${done.fnName} 返回 ${fmt(v)}，栈帧 #${done.id} 销毁`;
      }

      case 'THROW': {
        throw new Error(`未捕获异常：${fmt(R[a[0]])}`);
      }

      case 'NEW_OBJECT': {
        set(a[0], {});
        this.setLast(`R${a[0]} ← {}`, 'ok');
        return `R${a[0]} ← 新对象 {}`;
      }

      case 'NEW_ARRAY': {
        const count = a[1];
        const items = this.argStack.splice(this.argStack.length - count, count);
        set(a[0], items);
        this.setLast(`R${a[0]} ← ${fmt(items)}`, 'ok');
        return `R${a[0]} ← 新数组 ${fmt(items)}`;
      }

      case 'GET_PROP': {
        const obj = R[a[1]];
        const key = R[a[2]];
        const v = prop(obj, key);
        set(a[0], v);
        const t = `R${a[0]} ← ${fmt(obj)}[${JSON.stringify(key)}] = ${fmt(v)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'SET_PROP': {
        const obj = R[a[0]];
        if (obj === null || obj === undefined) throw new TypeError(`Cannot set properties of ${obj}`);
        Reflect.set(Object(obj), String(R[a[1]]), R[a[2]]);
        const t = `${fmt(obj)}[${JSON.stringify(R[a[1]])}] ← ${fmt(R[a[2]])}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'DELETE_PROP': {
        const obj = R[a[0]] as any;
        const key = String(R[a[1]]);
        const ok = delete obj[key];
        const t = `delete ${fmt(obj)}[${JSON.stringify(key)}] → ${ok}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'GET_ELEMENT': {
        // 与 GET_PROP 的区别只在语义约定：这里按"整数下标"读，越界得 undefined
        const obj = R[a[1]];
        const idx = Number(R[a[2]]) >>> 0;
        const v = obj == null ? undefined : (obj as any)[idx];
        set(a[0], v);
        const t = `R${a[0]} ← ${fmt(obj)}[${idx}] = ${fmt(v)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'SET_ELEMENT': {
        const obj = R[a[0]];
        if (obj == null) throw new TypeError(`Cannot set element of ${obj}`);
        const idx = Number(R[a[1]]) >>> 0;
        Reflect.set(Object(obj), String(idx), R[a[2]]);
        const t = `${fmt(obj)}[${idx}] ← ${fmt(R[a[2]])}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'HAS_PROP': {
        const obj = R[a[1]];
        const key = R[a[2]];
        const has = obj != null && Reflect.has(Object(obj), String(key));
        set(a[0], has);
        const t = `R${a[0]} ← (${JSON.stringify(key)} in ${fmt(obj)}) = ${has}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'CREATE_CLOSURE': {
        // 从一个函数对象派生闭包：新的 VMFunction 以当前环境为父环境
        const src = R[a[1]];
        if (!isVMFunction(src)) throw new TypeError(`CREATE_CLOSURE 需要一个 VM 函数，实际得到 ${fmt(src)}`);
        const fn: VMFunction = { ...src, env: this.curEnv };
        set(a[0], fn);
        const t = `R${a[0]} ← 闭包 ${fn.name}（捕获作用域 ${this.curEnv.label}）`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'DEF_FUNC': {
        const fn: VMFunction = {
          kind: 'vm',
          name: this.funcs[a[1]]?.name ?? '<anonymous>',
          params: this.funcs[a[1]]?.params ?? [],
          funcId: a[1],
          start: this.funcs[a[1]]?.start ?? 0,
          registers: this.funcs[a[1]]?.registers ?? 8,
          locals: this.funcs[a[1]]?.locals ?? [],
          env: this.curEnv, // 捕获当前环境 → 闭包
        };
        set(a[0], fn);
        const t = `R${a[0]} ← 函数对象 ${fn.name}（捕获作用域 ${this.curEnv.label}）`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'BIND_THIS': {
        set(a[0], f.thisValue);
        const t = `R${a[0]} ← this = ${fmt(f.thisValue)}`;
        this.setLast(t, 'ok');
        return t;
      }

      case 'ENTER_SCOPE': {
        const child = new Env(this.curEnv, `block@${f.pc}`);
        f.envStack.push(child);
        this.setLast('进入块级作用域', 'ok');
        return '进入块级作用域';
      }

      case 'EXIT_SCOPE': {
        if (f.envStack.length > 1) f.envStack.pop();
        this.setLast('退出块级作用域', 'ok');
        return '退出块级作用域';
      }

      case 'DEBUG': {
        this.pushOutput(`[debug] R${a[0]} = ${fmt(R[a[0]])}`);
        this.setLast(`调试输出 R${a[0]} = ${fmt(R[a[0]])}`, 'ok');
        return `调试输出 R${a[0]} = ${fmt(R[a[0]])}`;
      }

      case 'CHECK_ENV': {
        const dev = this.host.devtoolsOpen?.() ?? false;
        const t = `环境检查：devtools ${dev ? '已打开 ⚠' : '未打开 ✓'}`;
        this.setLast(t, dev ? 'err' : 'ok');
        return t;
      }

      case 'OBFUSCATE': {
        this.setLast('混淆占位指令（本身不改变语义）', 'ok');
        return '混淆占位指令（本身不改变语义）';
      }

      case 'END': {
        this.halted = true;
        this.setLast('程序正常结束', 'end');
        return '程序正常结束';
      }

      default:
        throw new Error(`未实现的指令 ${instr.name}`);
    }
  }

  /** 一次性跑完（测试与静态示例用） */
  run(): { output: string[]; error?: string; steps: number } {
    while (!this.halted && this.steps < MAX_STEPS) this.step();
    return { output: this.output, error: this.error, steps: this.steps };
  }
}

/** 便捷函数：编译 + 运行 */
export function runSource(program: Program, host: VMHost = {}) {
  const out: string[] = [];
  const vm = new VM(program, { ...host, console: { log: (...args: unknown[]) => out.push(args.map((a) => (typeof a === 'string' ? a : fmt(a))).join(' ')) } });
  let steps = 0;
  while (!vm.isHalted() && steps < MAX_STEPS) {
    vm.step();
    steps++;
  }
  return { output: out, error: vm.snapshot().error, steps };
}

/** 反汇编文本（用于展示"字节码"之外的便于阅读形式） */
/**
 * 反汇编：按指令定义里的"操作数种类"渲染每个参数（寄存器 R、名字 "x"、常量池 k→值、跳转 @addr）。
 * 早期版本按位置猜（只对 LOAD_VAR/STORE_VAR 特判），结果 `LOAD_VAR` 会印成 `a, R0`，与书稿正好相反。
 */
export function disasmText(program: Program): string[] {
  return program.code.map((ins, i) => {
    const def = OP_BY_NAME[ins.name];
    const args = ins.args.map((av, idx) => renderOperand(program, ins, def, av, idx));
    return `${String(i).padStart(3, '0')}  ${ins.name.padEnd(13)} ${args.join(', ')}`;
  });
}

export function renderOperand(program: Program, ins: Instr, def: OpDef | undefined, value: number, idx: number): string {
  const kind = def?.operands[idx]?.kind;
  switch (kind) {
    case 'reg':
      return `R${value}`;
    case 'name':
      return `"${program.names[value] ?? '#' + value}"`;
    case 'const':
      return value === 0 ? 'undefined' : JSON.stringify(program.pool[value]);
    case 'addr':
      return `@${value}`;
    case 'imm':
      return String(value);
    default:
      return String(value);
  }
}

/** 编码统计 */
export function bytecodeSize(program: Program) {
  return encodeProgram(program);
}
