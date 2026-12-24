/**
 * VMDecoder 类 - 虚拟机字节码解码器
 *
 * 字节布局的**唯一权威定义**在 `code/shared/bytecode-format.js`。
 * 这里把解码工作整体委托给它：若解码结果与第 4 章编码器不一致，两边的测试会立刻红，
 * 而不是等到"读者复制字节码跑不通"才发现。
 */
class VMDecoder {
  /**
   * 构造函数
   * @param {Uint8Array|Buffer} bytecode - 二进制字节码
   */
  constructor(bytecode) {
    this.bytecode = bytecode;
    this.position = 0;
    this.decoder = new TextDecoder();
  }
  
  /**
   * 读取一个字节
   * @returns {number} 一个字节 (0-255)
   */
  readByte() {
    if (this.position >= this.bytecode.length) {
      throw new Error('解码器：读取超出字节码范围');
    }
    return this.bytecode[this.position++];
  }
  
  /**
   * 读取一个16位整数 (小端序)
   * @returns {number} 16位整数
   */
  readInt16() {
    const b1 = this.readByte();
    const b2 = this.readByte();
    return b1 | (b2 << 8);
  }
  
  /**
   * 读取一个32位整数 (小端序)
   * @returns {number} 32位整数
   */
  readInt32() {
    const b1 = this.readByte();
    const b2 = this.readByte();
    const b3 = this.readByte();
    const b4 = this.readByte();
    return b1 | (b2 << 8) | (b3 << 16) | (b4 << 24);
  }
  
  /**
   * 读取一个64位浮点数
   * @returns {number} 64位浮点数
   */
  readFloat64() {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    
    for (let i = 0; i < 8; i++) {
      view.setUint8(i, this.readByte());
    }
    
    return view.getFloat64(0, true); // 小端序
  }
  
  /**
   * 读取一个字符串
   * @returns {string} UTF-8字符串
   */
  readString() {
    const length = this.readInt32();
    const bytes = new Uint8Array(length);
    
    for (let i = 0; i < length; i++) {
      bytes[i] = this.readByte();
    }
    
    return this.decoder.decode(bytes);
  }
  
  /**
   * 验证JSVMP文件头
   * @returns {Object} 版本信息
   */
  validateHeader() {
    const format = require('../../shared/bytecode-format');
    const reader = new format.ByteReader(this.bytecode);
    const header = format.readHeader(reader);
    this.position = reader.pos;
    if (header.major !== format.VERSION_MAJOR || header.minor !== format.VERSION_MINOR) {
      console.warn(`警告：字节码版本 ${header.major}.${header.minor}，本项目期望 ${format.VERSION_MAJOR}.${format.VERSION_MINOR}`);
    }
    this.instructionCount = header.count;
    return header;
  }

  /**
   * 解码一条指令
   * @returns {Object|null} 解码后的指令，如果到达字节码末尾则返回null
   */
  decodeInstruction() {
    if (this.position >= this.bytecode.length) return null;
    const format = require('../../shared/bytecode-format');
    const reader = new format.ByteReader(this.bytecode);
    reader.pos = this.position;
    let out;
    try {
      out = format.decodeInstruction(reader);
    } catch (err) {
      if (err && err.needMore) throw new Error(`解码器：读取超出字节码范围（偏移 ${err.at}）`);
      throw err;
    }
    this.position = reader.pos;
    return out;
  }

  /**
   * 解码所有指令
   * @returns {Array} 指令数组
   */
  decodeAll() {
    // 验证文件头
    this.validateHeader();
    
    const instructions = [];
    let instruction;
    
    try {
      while ((instruction = this.decodeInstruction()) !== null) {
        instructions.push(instruction);
      }
    } catch (error) {
      console.warn('解码第' + (instructions.length + 1) + '条指令失败');
      throw error;
    }
    
    return instructions;
  }
  
  /**
   * 获取操作码的助记符
   * @param {number} opcode - 操作码
   * @returns {string} 助记符
   */
  static getOpcodeName(opcode) {
    const opcodeNames = {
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
      0x1A: 'BIT_OR',
      0x1B: 'BIT_XOR',
      0x1C: 'BIT_NOT',
      0x20: 'EQ',
      0x21: 'NE',
      0x22: 'LT',
      0x23: 'LE',
      0x24: 'GT',
      0x25: 'GE',
      0x26: 'STRICT_EQ',
      0x27: 'STRICT_NE',
      0x30: 'JUMP',
      0x31: 'JUMP_IF_TRUE',
      0x32: 'JUMP_IF_FALSE',
      0x33: 'CALL',
      0x34: 'RETURN',
      0x40: 'NEW_OBJECT',
      0x41: 'NEW_ARRAY',
      0x42: 'GET_PROP',
      0x43: 'SET_PROP',
      0x50: 'DEF_FUNC',
      0x52: 'ENTER_SCOPE',
      0x53: 'EXIT_SCOPE',
      0xFF: 'END'
    };
    
    return opcodeNames[opcode] || `UNKNOWN(0x${opcode.toString(16)})`;
  }
}

module.exports = VMDecoder; 