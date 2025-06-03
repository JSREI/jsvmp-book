/**
 * 指令编码器
 * 将指令序列转换为二进制字节码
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
    this.writeByte(opcode);
    
    // 根据操作码处理不同的参数
    switch (opcode) {
      case 0x01: // LOAD_CONST
        this.writeByte(args[0]); // 寄存器编号
        // 根据常量类型选择不同的编码方式
        if (typeof args[1] === 'number') {
          this.writeByte(1); // 类型: 数值
          this.writeFloat64(args[1]);
        } else if (typeof args[1] === 'string') {
          this.writeByte(2); // 类型: 字符串
          this.writeString(args[1]);
        } else if (typeof args[1] === 'boolean') {
          this.writeByte(3); // 类型: 布尔值
          this.writeByte(args[1] ? 1 : 0);
        } else if (args[1] === null) {
          this.writeByte(4); // 类型: null
        } else if (args[1] === undefined) {
          this.writeByte(5); // 类型: undefined
        }
        break;
      
      case 0x02: // LOAD_VAR
        this.writeByte(args[0]); // 寄存器编号
        this.writeString(args[1]); // 变量名
        break;
      
      case 0x03: // STORE_VAR
        this.writeString(args[0]); // 变量名
        this.writeByte(args[1]); // 寄存器编号
        break;
      
      case 0x04: // MOVE
        this.writeByte(args[0]); // 目标寄存器
        this.writeByte(args[1]); // 源寄存器
        break;
      
      case 0x10: // ADD (及其他二元操作)
      case 0x11: // SUB
      case 0x12: // MUL
      case 0x13: // DIV
      case 0x14: // MOD
      case 0x19: // BIT_AND
      case 0x1A: // BIT_OR
      case 0x1B: // BIT_XOR
      case 0x1D: // SHIFT_LEFT
      case 0x1E: // SHIFT_RIGHT
      case 0x1F: // SHIFT_URIGHT
      case 0x20: // EQ
      case 0x21: // NE
      case 0x22: // LT
      case 0x23: // LE
      case 0x24: // GT
      case 0x25: // GE
      case 0x26: // STRICT_EQ
      case 0x27: // STRICT_NE
        this.writeByte(args[0]); // 结果寄存器
        this.writeByte(args[1]); // 左操作数寄存器
        this.writeByte(args[2]); // 右操作数寄存器
        break;
      
      case 0x15: // NEG (及其他一元操作)
      case 0x18: // NOT
      case 0x1C: // BIT_NOT
        this.writeByte(args[0]); // 结果寄存器
        this.writeByte(args[1]); // 操作数寄存器
        break;
      
      case 0x30: // JUMP
        this.writeInt32(args[0]); // 跳转目标
        break;
      
      case 0x31: // JUMP_IF_TRUE
      case 0x32: // JUMP_IF_FALSE
        this.writeByte(args[0]); // 条件寄存器
        this.writeInt32(args[1]); // 跳转目标
        break;
      
      case 0x33: // CALL
        this.writeByte(args[0]); // 结果寄存器
        this.writeByte(args[1]); // 函数寄存器
        this.writeByte(args[2]); // 参数数量
        
        // 写入参数寄存器
        for (let i = 0; i < args[2]; i++) {
          this.writeByte(args[3 + i]);
        }
        break;
      
      case 0x34: // RETURN
        if (args.length > 0) {
          this.writeByte(1); // 有返回值
          this.writeByte(args[0]); // 返回值寄存器
        } else {
          this.writeByte(0); // 无返回值
        }
        break;
      
      case 0x35: // TRY_START
        this.writeString(args[0]); // 异常处理块标签
        break;
      
      case 0x37: // CATCH
        this.writeByte(args[0]); // 异常寄存器
        break;
      
      case 0x38: // THROW
        this.writeByte(args[0]); // 异常寄存器
        break;
      
      case 0x40: // NEW_OBJECT
        this.writeByte(args[0]); // 结果寄存器
        break;
      
      case 0x41: // NEW_ARRAY
        this.writeByte(args[0]); // 结果寄存器
        this.writeInt32(args[1]); // 数组长度
        break;
      
      case 0x42: // GET_PROP
        this.writeByte(args[0]); // 结果寄存器
        this.writeByte(args[1]); // 对象寄存器
        this.writeByte(args[2]); // 属性名寄存器
        break;
      
      case 0x43: // SET_PROP
        this.writeByte(args[0]); // 对象寄存器
        this.writeByte(args[1]); // 属性名寄存器
        this.writeByte(args[2]); // 值寄存器
        break;
      
      case 0x44: // GET_ELEMENT
      case 0x45: // SET_ELEMENT
        this.writeByte(args[0]); // 对象寄存器
        this.writeByte(args[1]); // 索引寄存器
        if (opcode === 0x45) {
          this.writeByte(args[2]); // 值寄存器（只适用于SET_ELEMENT）
        }
        break;
      
      case 0x46: // DELETE_PROP
        this.writeByte(args[0]); // 结果寄存器
        this.writeByte(args[1]); // 对象寄存器
        this.writeByte(args[2]); // 属性名寄存器
        break;
      
      case 0x47: // HAS_PROP
        this.writeByte(args[0]); // 结果寄存器
        this.writeByte(args[1]); // 对象寄存器
        this.writeByte(args[2]); // 属性名寄存器
        break;
      
      case 0x50: // DEF_FUNC
        this.writeByte(args[0]); // 结果寄存器
        this.writeString(args[1]); // 函数名
        this.writeByte(args[2]); // 参数数量
        this.writeString(args[3]); // 函数体标签
        break;
      
      case 0x51: // CREATE_CLOSURE
        this.writeByte(args[0]); // 结果寄存器
        this.writeByte(args[1]); // 捕获的变量数量
        
        // 写入捕获的变量名
        for (let i = 0; i < args[1]; i++) {
          this.writeString(args[2 + i]);
        }
        break;
      
      case 0x54: // BIND_THIS
        this.writeByte(args[0]); // this寄存器
        break;
      
      case 0xF0: // DEBUG
        // 可以添加一些调试信息
        if (args.length > 0 && typeof args[0] === 'string') {
          this.writeString(args[0]);
        }
        break;
      
      case 0x00: // NOP
      case 0x36: // TRY_END
      case 0x52: // ENTER_SCOPE
      case 0x53: // EXIT_SCOPE
      case 0xFF: // END
        // 这些指令没有操作数
        break;
      
      default:
        console.warn(`警告: 未知操作码 0x${opcode.toString(16)}`);
        break;
    }
    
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