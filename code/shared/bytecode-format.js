/**
 * JSVMP 字节码格式的唯一权威定义（第 3–5 章共用）。
 *
 * 为什么要有这个文件：
 * 第 4 章的编码器、第 5 章的解码器最初各写各的，同一份指令在两边被编码成不同字节，
 * 于是"第 4 章编译出来的字节码，第 5 章解不开"。这类 bug 不会报编译错，只会让读者在
 * 两章之间来回怀疑自己。把格式收进一个模块，编码器与解码器都从它派生，问题就不可能再出现。
 *
 * 文件格式（小端序）：
 *
 *   +----------------+--------------+----------------------+---------------------------+
 *   | "JSVMP" (5B)   | version(2B)  | instructionCount(4B) | instruction[count] …      |
 *   +----------------+--------------+----------------------+---------------------------+
 *
 * 指令格式（变长）：
 *
 *   +------------+---------------------+----------------------+
 *   | opcode(1B) | operands (按类型变长) |                      |
 *   +------------+---------------------+----------------------+
 *
 * 操作数编码约定：
 *   - reg   ：1 字节寄存器号（0..255）
 *   - name  ：int32 长度 + UTF-8 字节
 *   - addr  ：int32 指令下标（跳转目标 / 函数体入口）
 *   - imm   ：1 字节立即数
 *   - const ：类型 1 字节 + 值（1=number f64、2=string、3=bool 1 字节、4=null、5=undefined）
 *
 * 指令签名表 SIGNATURES 是这里唯一的"真源"：编码器、解码器、汇编器、以及任何要生成
 * 或读取字节码的地方都查它。加一条新指令只需要往 SIGNATURES 里加一行。
 */

'use strict';

/** 读字节流时"数据不够了"的专用错误：保留已读到的偏移，便于上层给出精确报错 */
class TruncatedStreamError extends Error {
  constructor(at) {
    super(`字节流在第 ${at} 字节处提前结束`);
    this.name = 'TruncatedStreamError';
    this.at = at;
    this.needMore = true;
  }
}

const MAGIC = [0x4a, 0x53, 0x56, 0x4d, 0x50]; // "JSVMP"
const VERSION_MAJOR = 1;
const VERSION_MINOR = 0;

/** 操作数种类：reg / name / addr / imm / const */
const O = {
  reg: 'reg',
  name: 'name',
  addr: 'addr',
  imm: 'imm',
  const: 'const',
};

/**
 * 每条指令的操作数签名（按顺序）。
 * 与 docs/chapter03.md 的 3.4 操作码表一一对应；0x39 ARG 与 0x3A CALL_METHOD 是站点实现的扩展。
 */
const SIGNATURES = {
  0x00: [], // NOP
  0x01: [O.reg, O.const], // LOAD_CONST
  0x02: [O.reg, O.name], // LOAD_VAR
  0x03: [O.name, O.reg], // STORE_VAR
  0x04: [O.reg, O.reg], // MOVE

  0x10: [O.reg, O.reg, O.reg], // ADD
  0x11: [O.reg, O.reg, O.reg], // SUB
  0x12: [O.reg, O.reg, O.reg], // MUL
  0x13: [O.reg, O.reg, O.reg], // DIV
  0x14: [O.reg, O.reg, O.reg], // MOD
  0x15: [O.reg, O.reg], // NEG
  0x16: [O.reg, O.reg, O.reg], // AND
  0x17: [O.reg, O.reg, O.reg], // OR
  0x18: [O.reg, O.reg], // NOT
  0x19: [O.reg, O.reg, O.reg], // BIT_AND
  0x1a: [O.reg, O.reg, O.reg], // BIT_OR
  0x1b: [O.reg, O.reg, O.reg], // BIT_XOR
  0x1c: [O.reg, O.reg], // BIT_NOT
  0x1d: [O.reg, O.reg, O.reg], // SHIFT_LEFT
  0x1e: [O.reg, O.reg, O.reg], // SHIFT_RIGHT
  0x1f: [O.reg, O.reg, O.reg], // SHIFT_URIGHT

  0x20: [O.reg, O.reg, O.reg], // EQ
  0x21: [O.reg, O.reg, O.reg], // NE
  0x22: [O.reg, O.reg, O.reg], // LT
  0x23: [O.reg, O.reg, O.reg], // LE
  0x24: [O.reg, O.reg, O.reg], // GT
  0x25: [O.reg, O.reg, O.reg], // GE
  0x26: [O.reg, O.reg, O.reg], // STRICT_EQ
  0x27: [O.reg, O.reg, O.reg], // STRICT_NE
  0x28: [O.reg, O.reg], // TYPEOF

  0x30: [O.addr], // JUMP
  0x31: [O.reg, O.addr], // JUMP_IF_TRUE
  0x32: [O.reg, O.addr], // JUMP_IF_FALSE
  0x33: [O.reg, O.reg, O.imm, 'argRegs'], // CALL：dst, fn, argc, 随后跟 argc 个 reg
  0x34: [O.imm, 'retReg'], // RETURN：1 = 后面跟返回值寄存器；0 = 到此为止
  0x35: [O.name], // TRY_START
  0x36: [], // TRY_END
  0x37: [O.reg], // CATCH
  0x38: [O.reg], // THROW
  0x39: [O.reg], // ARG
  0x3a: [O.reg, O.reg, O.reg, O.imm, 'argRegs'], // CALL_METHOD：dst, obj, key, argc, args

  0x40: [O.reg], // NEW_OBJECT
  0x41: [O.reg, O.imm], // NEW_ARRAY
  0x42: [O.reg, O.reg, O.reg], // GET_PROP
  0x43: [O.reg, O.reg, O.reg], // SET_PROP
  0x44: [O.reg, O.reg, O.reg], // GET_ELEMENT
  0x45: [O.reg, O.reg, O.reg], // SET_ELEMENT
  0x46: [O.reg, O.reg, O.reg], // DELETE_PROP
  0x47: [O.reg, O.reg, O.reg], // HAS_PROP

  // DEF_FUNC：dst, 函数名, 参数个数, 函数体入口, 参数名（逗号分隔，可为空字符串）
  0x50: [O.reg, O.name, O.imm, O.addr, O.name],
  0x51: [O.reg, O.reg], // CREATE_CLOSURE
  0x52: [], // ENTER_SCOPE
  0x53: [], // EXIT_SCOPE
  0x54: [O.reg], // BIND_THIS

  0xf0: [O.imm], // DEBUG
  0xf1: [], // CHECK_ENV
  0xf2: [], // FUSCATE
  0xff: [], // END
};

const NAMES = {
  0x00: 'NOP',
  0x01: 'LOAD_CONST',
  0x02: 'LOAD_VAR',
  0x03: 'STORE_VAR',
  0x04: 'MOVE',
  0x10: 'ADD',
  0x11: 'SUB',
  0x12: 'MUL',
  0x13: 'DIV',
  0x14: 'MOD',
  0x15: 'NEG',
  0x16: 'AND',
  0x17: 'OR',
  0x18: 'NOT',
  0x19: 'BIT_AND',
  0x1a: 'BIT_OR',
  0x1b: 'BIT_XOR',
  0x1c: 'BIT_NOT',
  0x1d: 'SHIFT_LEFT',
  0x1e: 'SHIFT_RIGHT',
  0x1f: 'SHIFT_URIGHT',
  0x20: 'EQ',
  0x21: 'NE',
  0x22: 'LT',
  0x23: 'LE',
  0x24: 'GT',
  0x25: 'GE',
  0x26: 'STRICT_EQ',
  0x27: 'STRICT_NE',
  0x28: 'TYPEOF',
  0x30: 'JUMP',
  0x31: 'JUMP_IF_TRUE',
  0x32: 'JUMP_IF_FALSE',
  0x33: 'CALL',
  0x34: 'RETURN',
  0x35: 'TRY_START',
  0x36: 'TRY_END',
  0x37: 'CATCH',
  0x38: 'THROW',
  0x39: 'ARG',
  0x3a: 'CALL_METHOD',
  0x40: 'NEW_OBJECT',
  0x41: 'NEW_ARRAY',
  0x42: 'GET_PROP',
  0x43: 'SET_PROP',
  0x44: 'GET_ELEMENT',
  0x45: 'SET_ELEMENT',
  0x46: 'DELETE_PROP',
  0x47: 'HAS_PROP',
  0x50: 'DEF_FUNC',
  0x51: 'CREATE_CLOSURE',
  0x52: 'ENTER_SCOPE',
  0x53: 'EXIT_SCOPE',
  0x54: 'BIND_THIS',
  0xf0: 'DEBUG',
  0xf1: 'CHECK_ENV',
  0xf2: 'OBFUSCATE',
  0xff: 'END',
};

class ByteWriter {
  constructor() {
    this.bytes = [];
  }

  u8(v) {
    this.bytes.push(v & 0xff);
    return this;
  }

  i32(v) {
    const n = v | 0;
    this.bytes.push(n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff);
    return this;
  }

  f64(v) {
    const ab = new ArrayBuffer(8);
    new DataView(ab).setFloat64(0, v, true);
    for (let i = 0; i < 8; i++) this.bytes.push(new DataView(ab).getUint8(i));
    return this;
  }

  str(s) {
    const bytes = Buffer.from(String(s), 'utf8');
    this.i32(bytes.length);
    for (const b of bytes) this.bytes.push(b);
    return this;
  }

  constant(value) {
    if (typeof value === 'number' && !Number.isNaN(value)) {
      this.u8(1).f64(value);
    } else if (typeof value === 'string') {
      this.u8(2).str(value);
    } else if (typeof value === 'boolean') {
      this.u8(3).u8(value ? 1 : 0);
    } else if (value === null) {
      this.u8(4);
    } else {
      this.u8(5);
    }
    return this;
  }
}

class ByteReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.pos = 0;
  }

  get remaining() {
    return this.bytes.length - this.pos;
  }

  u8() {
    if (this.pos >= this.bytes.length) throw new TruncatedStreamError(this.pos);
    return this.bytes[this.pos++];
  }

  i32() {
    const b0 = this.u8(), b1 = this.u8(), b2 = this.u8(), b3 = this.u8();
    return (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) | 0;
  }

  f64() {
    const ab = new ArrayBuffer(8);
    const view = new DataView(ab);
    for (let i = 0; i < 8; i++) view.setUint8(i, this.u8());
    return view.getFloat64(0, true);
  }

  str() {
    const n = this.i32();
    if (n < 0 || this.pos + n > this.bytes.length) throw new TruncatedStreamError(this.pos);
    const chunk = this.bytes.subarray ? this.bytes.subarray(this.pos, this.pos + n) : this.bytes.slice(this.pos, this.pos + n);
    this.pos += n;
    return Buffer.from(chunk).toString('utf8');
  }

  constant() {
    const type = this.u8();
    switch (type) {
      case 1: return this.f64();
      case 2: return this.str();
      case 3: return this.u8() !== 0;
      case 4: return null;
      case 5: return undefined;
      default: throw new Error(`未知常量类型 ${type}`);
    }
  }
}

/** 把一条指令（{opcode, operands: [...]}）写成字节 */
function encodeInstruction(writer, opcode, operands = []) {
  writer.u8(opcode);
  const sig = SIGNATURES[opcode];
  if (!sig) throw new Error(`未登记的指令 0x${opcode.toString(16)}`);

  let k = 0;
  for (const kind of sig) {
    if (kind === 'argRegs') {
      // CALL / CALL_METHOD 的实参寄存器个数由前一操作数（imm）给出
      const argc = operands[k - 1] | 0;
      for (let i = 0; i < argc; i++) writer.u8(operands[k++] & 0xff);
      continue;
    }
    if (kind === 'retReg') {
      // RETURN：只有标志位为 1 时才写出返回值寄存器
      if ((operands[0] | 0) === 1) writer.u8(operands[k] & 0xff);
      k++;
      continue;
    }
    const v = operands[k++];
    switch (kind) {
      case O.reg:
        writer.u8(v & 0xff);
        break;
      case O.imm:
        writer.u8(v & 0xff);
        break;
      case O.addr:
        writer.i32(v | 0);
        break;
      case O.name:
        // NEW / DEF_FUNC 的名字可能是不带引号的形式，统一按字符串写
        writer.str(String(v));
        break;
      case O.const:
        // 常量是第 2 个操作数（LOAD_CONST dst, value）——按当前位置取值，别写成 operands[1]
        writer.constant(v);
        break;
      default:
        throw new Error(`未知操作数种类 ${kind}`);
    }
  }
  return writer;
}

/** 读一条指令，返回 {opcode, operands, next}；读到末尾抛出 {needMore} */
function decodeInstruction(reader) {
  const opcode = reader.u8();
  const sig = SIGNATURES[opcode];
  if (!sig) throw new Error(`未登记的指令 0x${opcode.toString(16)}`);
  const operands = [];
  for (const kind of sig) {
    if (kind === 'argRegs') {
      const argc = operands[operands.length - 1] | 0;
      for (let i = 0; i < argc; i++) operands.push(reader.u8());
      continue;
    }
    if (kind === 'retReg') {
      if ((operands[0] | 0) === 1) operands.push(reader.u8());
      continue;
    }
    switch (kind) {
      case O.reg: operands.push(reader.u8()); break;
      case O.imm: operands.push(reader.u8()); break;
      case O.addr: operands.push(reader.i32()); break;
      case O.name: operands.push(reader.str()); break;
      case O.const: operands.push(reader.constant()); break;
      default: throw new Error(`未知操作数种类 ${kind}`);
    }
  }
  return { opcode, operands };
}

function opcodeName(opcode) {
  return NAMES[opcode] ?? `0x${opcode.toString(16)}`;
}

/** 版本校验 + 读文件头，返回 {major, minor, count} */
function readHeader(reader) {
  for (const b of MAGIC) {
    if (reader.u8() !== b) throw new Error('无效的 JSVMP 字节码文件（魔数不符）');
  }
  const major = reader.u8();
  const minor = reader.u8();
  if (major > VERSION_MAJOR) throw new Error(`不支持的主版本 ${major}.${minor}`);
  const count = reader.i32();
  if (count < 0) throw new Error('指令数量为负数');
  return { major, minor, count };
}

/** 序列化整个指令序列（带文件头） */
function encodeProgram(instructions) {
  const w = new ByteWriter();
  for (const b of MAGIC) w.u8(b);
  w.u8(VERSION_MAJOR).u8(VERSION_MINOR);
  w.i32(instructions.length);
  for (const ins of instructions) encodeInstruction(w, ins.opcode, ins.operands ?? []);
  return Buffer.from(
    // 写成紧凑的字节流
    w.bytes,
  );
}

/** 反序列化整段字节码；遇到非法内容抛出清晰的错误（不再输出"未知操作码"后一路读歪） */
function decodeProgram(buffer) {
  const r = new ByteReader(buffer);
  const header = readHeader(r);
  const out = [];
  for (let i = 0; i < header.count; i++) {
    try {
      out.push(decodeInstruction(r));
    } catch (err) {
      if (err && err.needMore) throw new Error(`第 ${i + 1} 条指令被截断（偏移 ${err.at}）：字节码与格式定义不一致`);
      throw err;
    }
  }
  if (r.remaining > 0) {
    throw new Error(`末尾还有 ${r.remaining} 字节未被解析：指令数量与实际内容不符`);
  }
  return out;
}

module.exports = {
  MAGIC,
  TruncatedStreamError,
  VERSION_MAJOR,
  VERSION_MINOR,
  O,
  SIGNATURES,
  NAMES,
  ByteWriter,
  ByteReader,
  encodeInstruction,
  decodeInstruction,
  encodeProgram,
  decodeProgram,
  opcodeName,
  readHeader,
};
