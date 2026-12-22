/**
 * JSVMP 字节码编码器（教学版）。
 *
 * 编码格式（对应书中第 3 章「指令格式」）：
 *
 *   ┌──────────┬───────────────┬───────────────┬──────────────┬─────────┐
 *   │ 操作码 1B │ 帧长 1B       │ 类型位串 LEB  │ 操作数载荷    │ 个数 1B │
 *   └──────────┴───────────────┴───────────────┴──────────────┴─────────┘
 *
 * - 类型位串：每个操作数 2 位 tag（0=寄存器 1=常量池 2=地址 3=名字），
 *   低位在前拼成一个整数，最高位补终止位 1，再 LEB128 变长编码。
 * - 帧长：把整条指令的字节数写在帧头，解码器据此切分变长的指令流。
 * - 个数：帧尾再冗余记一份操作数个数，供解码时交叉校验。
 *
 * "帧头帧长 + 帧尾个数" 的双重冗余是刻意的：解码器要多走一遍校验，
 * 这也是书中 3.5.1「可变指令长度」的入门版。
 */

import type { OpDef, OperandKind } from './isa';
import { OP_BY_NAME } from './isa';

export interface Instr {
  name: string;
  /** 各操作数的数值：寄存器号 / 常量池下标 / 指令地址 / 名字表下标 / 立即数 */
  args: number[];
}

export interface Program {
  /** 寄存器槽数量 */
  registers: number;
  /** 常量池：字符串 / 数字 / 布尔 / null */
  pool: Array<string | number | boolean | null>;
  /** 名字表：变量名、属性名 */
  names: string[];
  /** 指令序列 */
  code: Instr[];
  /** 入口指令地址 */
  entry: number;
  /** 汇编文本，便于展示 */
  asm: string;
}

const TAG: Record<OperandKind, number> = { reg: 0, const: 1, addr: 2, name: 3, imm: 3 };
const TAG_NAME = ['寄存器', '常量', '地址', '名字/立即数'];

/** LEB128 编码（无符号） */
export function encodeLeb128(value: number): number[] {
  const out: number[] = [];
  let v = value;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    out.push(byte);
  } while (v !== 0);
  return out;
}

export function decodeLeb128(bytes: number[], start: number): { value: number; next: number } {
  let value = 0;
  let shift = 0;
  let i = start;
  while (i < bytes.length) {
    const byte = bytes[i++];
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7;
  }
  return { value, next: i };
}

export type ByteRole = 'opcode' | 'framelen' | 'tag' | 'operand' | 'footer';

export const ROLE_COLOR: Record<ByteRole, string> = {
  opcode: '#f472b6',
  framelen: '#94a3b8',
  tag: '#4fd1c5',
  operand: '#f6ad55',
  footer: '#c084fc',
};

export const ROLE_LABEL: Record<ByteRole, string> = {
  opcode: '操作码',
  framelen: '帧长',
  tag: '类型位串',
  operand: '操作数',
  footer: '帧尾个数',
};

export interface EncodedInstruction {
  instr: Instr;
  def: OpDef;
  bytes: number[];
  roles: ByteRole[];
  /** 每个字节的语义标签，用于悬停说明 */
  hints: string[];
}

export function encodeInstruction(instr: Instr): EncodedInstruction {
  const def: OpDef | undefined = OP_BY_NAME[instr.name];
  if (!def) throw new Error(`未知指令 ${instr.name}`);

  const bytes: number[] = [];
  const roles: ByteRole[] = [];
  const hints: string[] = [];
  const push = (value: number, role: ByteRole, hint: string) => {
    bytes.push(value);
    roles.push(role);
    hints.push(hint);
  };

  // 1) 操作码
  push(def.code, 'opcode', `${def.name}`);

  // 2) 类型位串 → LEB128
  let tagBits = 0;
  def.operands.forEach((opnd, i) => {
    tagBits |= TAG[opnd.kind] << (i * 2);
  });
  tagBits |= 1 << (def.operands.length * 2); // 终止位
  const tagBytes = encodeLeb128(tagBits);

  // 3) 帧长 = 1(操作码) + 1(帧长) + tagBytes + 操作数 + 1(帧尾)
  const frameLen = 2 + tagBytes.length + def.operands.length + 1;
  push(frameLen, 'framelen', `整条指令共 ${frameLen} 字节`);

  // 4) 类型位串
  for (const b of tagBytes) push(b, 'tag', '操作数类型（2 位/个）');

  // 5) 操作数载荷
  def.operands.forEach((opnd, i) => {
    push((instr.args[i] ?? 0) & 0xff, 'operand', `${opnd.label}：${TAG_NAME[TAG[opnd.kind]]}`);
  });

  // 6) 帧尾个数
  push(def.operands.length, 'footer', '帧尾：操作数个数（交叉校验）');

  return { instr, def, bytes, roles, hints };
}

/**
 * 逆向解码：从帧长切分，回读类型位串，再逐字节还原操作数。
 * 供 demo 验证「编码 → 解码 → 语义一致」，也用于展示"解码器如何工作"。
 */
export function decodeInstruction(bytes: number[], offset: number): { instr: Instr; next: number } {
  const opcode = bytes[offset];
  const def = Object.values(OP_BY_NAME).find((d) => d.code === opcode);
  if (!def) throw new Error(`未知操作码 0x${opcode.toString(16)}`);

  const frameLen = bytes[offset + 1];
  const tagStart = offset + 2;
  const leb = decodeLeb128(bytes, tagStart);
  const operandCount = bytes[offset + frameLen - 1];
  if (operandCount !== def.operands.length) throw new Error('帧尾操作数个数与指令定义不符');

  const payloadStart = leb.next;
  const args: number[] = [];
  for (let k = 0; k < operandCount; k++) {
    const tag = (leb.value >> (k * 2)) & 0x3;
    if (tag !== TAG[def.operands[k].kind]) throw new Error(`第 ${k} 个操作数类型 tag 不匹配`);
    args.push(bytes[payloadStart + k]);
  }

  return { instr: { name: def.name, args }, next: offset + frameLen };
}

export interface EncodedProgram {
  total: number;
  perInstr: EncodedInstruction[];
}

export function encodeProgram(program: Program): EncodedProgram {
  const perInstr = program.code.map(encodeInstruction);
  return { total: perInstr.reduce((s, e) => s + e.bytes.length, 0), perInstr };
}

/** 解码整段字节流，用于自检 */
export function decodeProgram(perInstr: EncodedInstruction[]): Instr[] {
  // 先把整体字节流拼起来，再逐条从帧头切分
  const stream: number[] = [];
  for (const e of perInstr) stream.push(...e.bytes);
  const out: Instr[] = [];
  let offset = 0;
  while (offset < stream.length) {
    const { instr, next } = decodeInstruction(stream, offset);
    out.push(instr);
    offset = next;
  }
  return out;
}
