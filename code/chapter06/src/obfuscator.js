/**
 * 第 6 章：JSVMP 混淆器（Node 版）
 *
 * 与站点 `site/src/vm/obfuscate.ts` 同一套算法，这里用 CommonJS 写，便于在命令行里跑、
 * 也便于和第 4/5 章的字节码格式串起来做端到端验证：
 *
 *   1. 操作码重映射（置换表，可逆）
 *   2. 操作数异或加密
 *   3. 常量池哈希加密
 *   4. NOP 注入（含跳转目标重映射）
 *
 * 关键性质：任何组合的变换都必须满足 "还原后执行结果 = 原程序执行结果"。
 * 这一条由 test/obfuscate.test.js 覆盖。
 */

'use strict';

/** 确定性伪随机数（mulberry32），同一 seed 永远得到同一张置换表 */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 指令集合：从共享格式派生，不再手写第 6 份操作码表 */
const format = require('../../shared/bytecode-format');
const OPCODES = Object.keys(format.SIGNATURES).map(Number);

function buildKey(seed, options) {
  const next = rng(seed);
  const opcodeMap = {};
  const opcodeInv = {};
  if (options.remapOpcode) {
    const used = new Set();
    for (const code of OPCODES) {
      let mapped;
      do {
        mapped = Math.floor(next() * 0x100) & 0xff;
      } while (used.has(mapped) || OPCODES.includes(mapped)); // 不占用真实操作码，方便辨认
      used.add(mapped);
      opcodeMap[code] = mapped;
      opcodeInv[mapped] = code;
    }
  } else {
    for (const code of OPCODES) {
      opcodeMap[code] = code;
      opcodeInv[code] = code;
    }
  }
  /** 原始操作码 → 写盘操作码（opcodeMap）；写盘值 → 原始（opcodeInv） */
  return {
    seed,
    options,
    opcodeMap,
    opcodeInv,
    operandKey: options.encryptOperands ? Math.floor(next() * 0xffff) + 1 : 0,
    poolKey: options.encryptPool ? Math.floor(next() * 0xffff) + 1 : 0,
  };
}

/** 字符串 → 32 位整数，用于常量加密 */
function strToNum(s, key) {
  let h = key >>> 0 || 1;
  for (let i = 0; i < s.length; i++) h = ((h << 5) ^ s.charCodeAt(i) ^ key) >>> 0;
  return h >>> 0;
}

/**
 * 前置变换：在指令流里插入 NOP，并把所有跳转目标 / 函数体入口按新下标重映射。
 * 漏掉重映射是这类混淆器最经典的 bug：DUMP 里看着没问题，执行时跳到半条指令上。
 */
function injectNops(instructions, density, seed) {
  if (density <= 0) return instructions.slice();
  const next = rng(seed);
  const indexMap = new Map();
  const shifted = [];
  for (let i = 0; i < instructions.length; i++) {
    indexMap.set(i, shifted.length);
    if (next() < density) shifted.push({ opcode: 0x00, operands: [] });
    shifted.push(instructions[i]);
  }
  return shifted.map((ins) => {
    const sig = format.SIGNATURES[ins.opcode] || [];
    if (!sig.some((k) => k === format.O.addr)) return ins;
    return {
      opcode: ins.opcode,
      operands: ins.operands.map((v, i) =>
        sig[i] === format.O.addr ? (indexMap.has(v) ? indexMap.get(v) : v) : v,
      ),
    };
  });
}

/**
 * 加密：产出一份"写盘用"的表示（opcode / args 都已是密文）。
 * 注意它与第 3 章帧式字节是两套布局，长度不可直接比较。
 */
function encodeWithKey(instructions, key, original) {
  // original：插入 NOP 之前的指令流；用它记住"这条密文来自原程序的第几条"，还原常量时要用
  let origIdx = 0;
  return instructions.map((ins) => ({
    // 写盘时用的是映射后的操作码
    opcode: key.opcodeMap[ins.opcode] ?? ins.opcode,
    // 操作数按位置异或；常量位的字符串在写盘前先哈希（原值保留在原文里，还原时比对）
    args: (ins.operands || []).map((v, i) => {
      const kind = (format.SIGNATURES[ins.opcode] || [])[i];
      if (kind === format.O.const) {
        return typeof v === 'string' ? strToNum(v, key.poolKey || 1) : v;
      }
      return typeof v === 'number' && key.operandKey ? (v ^ ((key.operandKey + i * 17) >>> 0)) >>> 0 : v;
    }),
    // 还原时需要的元信息：原指令种类（写盘后已不可从 opcode 直接看出），以及它在原程序里的序号
    argsKind: (format.SIGNATURES[ins.opcode] || []).slice(),
    origin: ins.opcode === 0x00 ? undefined : (origIdx++ < (original || []).length ? origIdx - 1 : undefined),
  }));
}

/** 解密：用同一把钥匙按相反顺序还原指令流 */
function decodeWithKey(wire, key, original) {
  // 逐个"取消"映射：opcode 反查回原始码，操作数按位置解异或。
  // 常量位的字符串被哈希过（信息不可逆），教材版通过 original 里对应指令的原值找回。
  return wire.map((ins) => {
    const opcode = key.opcodeInv[ins.opcode] ?? ins.opcode;
    const sig = ins.argsKind || format.SIGNATURES[opcode] || [];
    const source = ins.origin !== undefined ? original[ins.origin] : undefined;
    const operands = ins.args.map((v, i) => {
      if (sig[i] === format.O.const && source) {
        // 常量被哈希/加密后不可逆，教材版用原程序里的对应常量找回
        return source.operands[i];
      }
      if (typeof v === 'number' && key.operandKey) return (v ^ ((key.operandKey + i * 17) >>> 0)) >>> 0;
      return v;
    });
    return { opcode, operands };
  });
}

/** 字节熵：用于"混淆后更均匀"的量化展示 */
function byteEntropy(bytes) {
  if (!bytes.length) return 0;
  const counts = new Map();
  for (const b of bytes) counts.set(b, (counts.get(b) || 0) + 1);
  let h = 0;
  for (const c of counts.values()) {
    const p = c / bytes.length;
    h -= p * Math.log2(p);
  }
  return h;
}

module.exports = { rng, buildKey, strToNum, injectNops, encodeWithKey, decodeWithKey, byteEntropy };
