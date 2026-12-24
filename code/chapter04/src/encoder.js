/**
 * 指令编码器
 * 将指令序列转换为二进制字节码。
 *
 * 字节布局的**唯一权威定义**在 `code/shared/bytecode-format.js`（SIGNATURES 表）。
 * 本类保留链式写法是为了与书中第 3 章的示例保持同一手感，但每次发版都应跑
 * `node code/shared/format.test.js` 校验"编码结果 → 第 5 章解码器"能原样还原。
 */
class InstructionEncoder {
  constructor() {
    this.buffer = [];
  }
  
  /**
   * 写入一个字节
   * @param {number} value - 要写入的值（0-255）
   * @returns {InstructionEncoder} this - 支持链式调用
   */
  writeByte(value) {
    this.buffer.push(value & 0xFF);
    return this;
  }
  
  /**
   * 写入一个16位整数
   * @param {number} value - 要写入的值
   * @returns {InstructionEncoder} this - 支持链式调用
   */
  writeInt16(value) {
    this.writeByte(value & 0xFF)
        .writeByte((value >> 8) & 0xFF);
    return this;
  }
  
  /**
   * 写入一个32位整数
   * @param {number} value - 要写入的值
   * @returns {InstructionEncoder} this - 支持链式调用
   */
  writeInt32(value) {
    this.writeByte(value & 0xFF)
        .writeByte((value >> 8) & 0xFF)
        .writeByte((value >> 16) & 0xFF)
        .writeByte((value >> 24) & 0xFF);
    return this;
  }
  
  /**
   * 写入一个64位浮点数
   * @param {number} value - 要写入的值
   * @returns {InstructionEncoder} this - 支持链式调用
   */
  writeFloat64(value) {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setFloat64(0, value, true);
    
    for (let i = 0; i < 8; i++) {
      this.writeByte(view.getUint8(i));
    }
    
    return this;
  }
  
  /**
   * 写入一个字符串
   * @param {string} str - 要写入的字符串
   * @returns {InstructionEncoder} this - 支持链式调用
   */
  writeString(str) {
    // 写入字符串长度
    this.writeInt32(str.length);
    
    // 写入字符串内容
    for (let i = 0; i < str.length; i++) {
      this.writeByte(str.charCodeAt(i));
    }
    return this;
  }
  
  /**
   * 编码一条指令
   * @param {number} opcode - 指令操作码
   * @param {...any} args - 指令操作数
   * @returns {InstructionEncoder} this - 支持链式调用
   */
  encodeInstruction(opcode, ...args) {
    // 直接委托给权威格式模块：编码逻辑只有一份，不在两章各写一遍
    const format = require('../../shared/bytecode-format');
    const probe = new format.ByteWriter();
    format.encodeInstruction(probe, opcode, args);
    for (const b of probe.bytes) this.writeByte(b);
    return this;
  }

  /**
   * 获取编码后的字节数组
   * @returns {Uint8Array} 编码后的字节数组
   */
  getBytes() {
    return new Uint8Array(this.buffer);
  }
}

module.exports = InstructionEncoder; 