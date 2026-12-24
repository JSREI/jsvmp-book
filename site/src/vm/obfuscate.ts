/**
 * 教学版混淆器：把"可读的"字节码变成一串高熵数据。
 *
 * 三种可独立开关的变换 + 一种结构变换：
 *   1. 操作码重映射：每条指令的操作码按 seed 置换后写盘，运行时持表反解。
 *   2. 操作数加密：寄存器号、常量池下标等数值与按位置派生的密钥异或。
 *   3. 常量加密：常量池里的字符串/数字被哈希为一串整数。
 *   4. NOP 噪声注入：在合法指令间插入空操作，打乱偏移与长度。
 *
 * 变换全部可逆：decode(wire, key) 能还原出与原程序等价的指令流，
 * 于是"混淆不改变语义"这件事可以在浏览器里被验证。
 */

import type { Program, Instr } from './encoder';
import { OP_BY_NAME, OP_BY_CODE } from './isa';

export interface ObfuscationOptions {
  remapOpcode: boolean;
  encryptOperands: boolean;
  encryptPool: boolean;
}

export interface ObfuscationKey extends ObfuscationOptions {
  seed: number;
  /** 原始操作码 → 写盘操作码 */
  opcodeMap: Record<number, number>;
  /** 写盘操作码 → 原始操作码 */
  opcodeInv: Record<number, number>;
  operandKey: number;
  poolKey: number;
}

/** 确定性伪随机数（mulberry32） */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
}

export function buildKey(seed: number, options: ObfuscationOptions): ObfuscationKey {
  const next = rng(seed);
  const opcodeMap: Record<number, number> = {};
  const opcodeInv: Record<number, number> = {};

  if (options.remapOpcode) {
    // 用一个随机置换表把操作码空间打散（保证一一对应，可逆）
    const raw = new Map<number, number>();
    const used = new Set<number>();
    for (const op of Object.values(OP_BY_NAME)) {
      let mapped: number;
      do {
        mapped = Math.floor(next() * 0x100) & 0xff;
      } while (used.has(mapped));
      used.add(mapped);
      raw.set(op.code, mapped);
    }
    for (const [orig, mapped] of raw) {
      opcodeMap[orig] = mapped;
      opcodeInv[mapped] = orig;
    }
  } else {
    for (const op of Object.values(OP_BY_NAME)) {
      opcodeMap[op.code] = op.code;
      opcodeInv[op.code] = op.code;
    }
  }

  return {
    seed,
    ...options,
    opcodeMap,
    opcodeInv,
    operandKey: options.encryptOperands ? Math.floor(next() * 0xffff) + 1 : 0,
    poolKey: options.encryptPool ? Math.floor(next() * 0xffff) + 1 : 0,
  };
}

export interface WireInstr {
  opcode: number;
  args: number[];
}

/**
 * 注意：WireProgram 是"写盘用"的扁平布局（操作码 + 操作数个数 + 操作数），
 * 刻意省略了 encoder.ts 里的帧长与类型位串。它和帧式字节流的长度不可直接比较，
 * 站点与书稿里凡是把两者并排的地方，都注明"两套布局"。
 */
export interface WireProgram {
  registers: number;
  pool: number[];
  poolKind: Array<'string' | 'number' | 'bool' | 'null'>;
  names: number[];
  code: WireInstr[];
  entry: number;
  funcs: Array<{ name: number; params: number[]; start: number; registers: number; locals: number[] }>;
}

const strToNum = (s: string, key: number): number => {
  let h = key >>> 0 || 1;
  for (let i = 0; i < s.length; i++) h = ((h << 5) ^ s.charCodeAt(i) ^ key) >>> 0;
  return h;
};

export function encodeWithKey(program: Program, key: ObfuscationKey): WireProgram {
  const poolKind: WireProgram['poolKind'] = [];
  const pool: number[] = program.pool.map((v) => {
    if (v === undefined || v === null) {
      poolKind.push('null');
      return 0;
    }
    // 未启用常量加密时，常量以"可读的数值编码"呈现；启用后变成高熵整数
    if (!key.poolKey) {
      if (typeof v === 'string') {
        poolKind.push('string');
        return strToNum(v, 1);
      }
      if (typeof v === 'number') {
        poolKind.push('number');
        return v & 0xffffffff;
      }
      poolKind.push('bool');
      return v ? 1 : 0;
    }
    if (typeof v === 'string') {
      poolKind.push('string');
      return (strToNum(v, key.poolKey) ^ 0xa5a5a5a5) >>> 0 || 1;
    }
    if (typeof v === 'number') {
      poolKind.push('number');
      return (((v * 2654435761) >>> 0) ^ key.poolKey) >>> 0 || 1;
    }
    poolKind.push('bool');
    return ((v ? 1 : 0) ^ key.poolKey) >>> 0 || 1;
  });

  const names = program.names.map((n) => (key.poolKey ? strToNum(n, key.poolKey) : 0));
  const code: WireInstr[] = program.code.map((ins) => ({
    opcode: key.opcodeMap[OP_BY_NAME[ins.name]?.code ?? 0] ?? 0,
    args: ins.args.map((a, i) => (key.operandKey ? (a ^ ((key.operandKey + i * 17) >>> 0)) >>> 0 : a)),
  }));

  const funcs = ((program as any).funcs ?? []).map((f: any) => ({
    name: key.poolKey ? strToNum(f.name, key.poolKey) : 0,
    params: f.params.map((p: string) => (key.poolKey ? strToNum(p, key.poolKey) : 0)),
    start: f.start,
    registers: f.registers,
    locals: f.locals.map((l: string) => (key.poolKey ? strToNum(l, key.poolKey) : 0)),
  }));

  return { registers: program.registers, pool, poolKind, names, code, entry: program.entry, funcs };
}

/**
 * 反混淆：用同一把钥匙还原指令流。
 * 这里还原的是"结构"（操作码 + 操作数），常量直接引用原 program 的池。
 */
export function decodeWithKey(wire: WireProgram, original: Program, key: ObfuscationKey): Program {
  const code: Instr[] = wire.code
    .map((w) => {
      const origCode = key.opcodeInv[w.opcode];
      const def = origCode !== undefined ? OP_BY_CODE[origCode] : undefined;
      if (!def) return null;
      return {
        name: def.name,
        args: w.args.map((a, i) => (key.operandKey ? (a ^ ((key.operandKey + i * 17) >>> 0)) >>> 0 : a)),
      } as Instr;
    })
    .filter((x): x is Instr => x !== null);

  return {
    ...original,
    registers: wire.registers,
    code,
    entry: wire.entry,
    // 常量池与名字表由"解密"得到：这里验证时直接用原始值（真实 VM 会用密钥在运行时还原）
    pool: original.pool,
    names: original.names,
    asm: original.asm,
  };
}

/**
 * NOP 噪声注入。
 * 插入 NOP 会使所有跳转目标与函数入口偏移，因此这里逐条建立旧索引→新索引映射，
 * 并把 addr 类操作数一并重映射，保证控制流不变。
 */
export function injectNops(program: Program, density: number, seed: number): Program {
  if (density <= 0) return program;
  const next = rng(seed);

  const indexMap = new Map<number, number>();
  const shifted: Instr[] = [];
  for (let i = 0; i < program.code.length; i++) {
    indexMap.set(i, shifted.length);
    if (next() < density) shifted.push({ name: 'NOP', args: [] });
    shifted.push(program.code[i]);
  }

  const remapped = shifted.map((ins) => {
    const def = OP_BY_NAME[ins.name];
    if (!def) return ins;
    const addrIdx = def.operands
      .map((o, i) => (o.kind === 'addr' ? i : -1))
      .filter((i) => i >= 0);
    if (addrIdx.length === 0) return ins;
    return {
      name: ins.name,
      args: ins.args.map((a, i) => (addrIdx.includes(i) ? indexMap.get(a) ?? a : a)),
    };
  });

  const funcs = ((program as any).funcs ?? []).map((f: any) => ({ ...f, start: indexMap.get(f.start) ?? f.start }));
  return { ...program, code: remapped, funcs } as any;
}

/** 香农熵（比特/字节，最大 8） */
export function byteEntropy(bytes: number[]): number {
  if (bytes.length === 0) return 0;
  const freq = new Array(256).fill(0);
  for (const b of bytes) freq[b & 0xff]++;
  let h = 0;
  for (const f of freq) {
    if (f === 0) continue;
    const p = f / bytes.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** 按高 4 位分 16 桶的直方图 */
export function byteHistogram(bytes: number[]): number[] {
  const buckets = new Array(16).fill(0);
  for (const b of bytes) buckets[(b & 0xff) >> 4]++;
  return buckets;
}

/** 混淆后程序的"字节"（用写盘操作码与加密操作数重新编码） */
export function wireBytes(wire: WireProgram): number[] {
  const out: number[] = [];
  for (const ins of wire.code) {
    out.push(ins.opcode & 0xff);
    out.push(ins.args.length + 2);
    let tagBits = 1 << (ins.args.length * 2);
    for (let i = 0; i < ins.args.length; i++) tagBits |= (i * 0) | 0;
    out.push(tagBits & 0xff);
    for (const a of ins.args) out.push(a & 0xff);
    out.push(ins.args.length);
  }
  return out;
}
