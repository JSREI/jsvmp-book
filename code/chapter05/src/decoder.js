/**
 * VMDecoder类 - 虚拟机字节码解码器
 * 
 * 用于从二进制字节码中解码指令和操作数，解析JSVMP文件格式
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
    // 读取并验证魔数 "JSVMP"
    const magic = [
      this.readByte(), // 'J'
      this.readByte(), // 'S'
      this.readByte(), // 'V'
      this.readByte(), // 'M'
      this.readByte()  // 'P'
    ];
    
    const expectedMagic = [0x4A, 0x53, 0x56, 0x4D, 0x50]; // "JSVMP"
    
    for (let i = 0; i < 5; i++) {
      if (magic[i] !== expectedMagic[i]) {
        throw new Error('无效的JSVMP字节码文件');
      }
    }
    
    // 读取版本号
    const majorVersion = this.readByte();
    const minorVersion = this.readByte();
    
    // 版本检查
    if (majorVersion > 1 || (majorVersion === 1 && minorVersion > 0)) {
      console.warn(`警告：字节码版本 ${majorVersion}.${minorVersion} 可能不兼容`);
    }
    
    return { majorVersion, minorVersion };
  }
  
  /**
   * 解码一条指令
   * @returns {Object|null} 解码后的指令，如果到达字节码末尾则返回null
   */
  decodeInstruction() {
    if (this.position >= this.bytecode.length) {
      return null;
    }
    
    // 读取操作码
    const opcode = this.readByte();
    const instruction = { opcode, operands: [] };
    
    // 根据操作码解析操作数
    switch (opcode) {
      case 0x00: // NOP
        // 无操作数
        break;
        
      case 0x01: // LOAD_CONST
        instruction.operands.push(this.readByte()); // 寄存器编号
        const constType = this.readByte();          // 常量类型
        
        switch (constType) {
          case 1: // 数值
            instruction.operands.push(this.readFloat64());
            break;
          case 2: // 字符串
            instruction.operands.push(this.readString());
            break;
          case 3: // 布尔值
            instruction.operands.push(this.readByte() !== 0);
            break;
          case 4: // null
            instruction.operands.push(null);
            break;
          case 5: // undefined
            instruction.operands.push(undefined);
            break;
        }
        break;
        
      case 0x02: // LOAD_VAR
        instruction.operands.push(this.readByte());   // 寄存器编号
        instruction.operands.push(this.readString()); // 变量名
        break;
        
      case 0x03: // STORE_VAR
        instruction.operands.push(this.readString()); // 变量名
        instruction.operands.push(this.readByte());   // 寄存器编号
        break;
        
      case 0x04: // MOVE
        instruction.operands.push(this.readByte()); // 目标寄存器
        instruction.operands.push(this.readByte()); // 源寄存器
        break;
        
      case 0x10: // ADD (及其他二元操作)
      case 0x11: // SUB
      case 0x12: // MUL
      case 0x13: // DIV
      case 0x14: // MOD
      case 0x16: // AND
      case 0x17: // OR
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
        instruction.operands.push(this.readByte()); // 结果寄存器
        instruction.operands.push(this.readByte()); // 左操作数寄存器
        instruction.operands.push(this.readByte()); // 右操作数寄存器
        break;
        
      case 0x15: // NEG (及其他一元操作)
      case 0x18: // NOT
      case 0x1C: // BIT_NOT
        instruction.operands.push(this.readByte()); // 结果寄存器
        instruction.operands.push(this.readByte()); // 操作数寄存器
        break;
        
      case 0x30: // JUMP
        instruction.operands.push(this.readInt32()); // 目标地址
        break;
        
      case 0x31: // JUMP_IF_TRUE
      case 0x32: // JUMP_IF_FALSE
        instruction.operands.push(this.readByte());  // 条件寄存器
        instruction.operands.push(this.readInt32()); // 目标地址
        break;
        
      case 0x33: // CALL
        instruction.operands.push(this.readByte()); // 结果寄存器
        const isBuiltin = this.readByte();          // 是否为内置函数
        
        if (isBuiltin) {
          instruction.operands.push(this.readString()); // 对象名
          instruction.operands.push(this.readString()); // 方法名
        } else {
          instruction.operands.push(this.readByte());   // 函数寄存器
        }
        
        const argCount = this.readByte();
        instruction.operands.push(argCount);
        
        for (let i = 0; i < argCount; i++) {
          instruction.operands.push(this.readByte()); // 参数寄存器
        }
        break;
        
      case 0x34: // RETURN
        if (this.position < this.bytecode.length) {
          instruction.operands.push(this.readByte()); // 返回值寄存器
        }
        break;
        
      case 0x40: // NEW_OBJECT
        instruction.operands.push(this.readByte()); // 结果寄存器
        break;
        
      case 0x41: // NEW_ARRAY
        instruction.operands.push(this.readByte());  // 结果寄存器
        instruction.operands.push(this.readInt32()); // 数组长度
        break;
        
      case 0x42: // GET_PROP
        instruction.operands.push(this.readByte()); // 结果寄存器
        instruction.operands.push(this.readByte()); // 对象寄存器
        instruction.operands.push(this.readByte()); // 属性名寄存器
        break;
        
      case 0x43: // SET_PROP
        instruction.operands.push(this.readByte()); // 对象寄存器
        instruction.operands.push(this.readByte()); // 属性名寄存器
        instruction.operands.push(this.readByte()); // 值寄存器
        break;
        
      case 0x50: // DEF_FUNC
        instruction.operands.push(this.readByte());   // 结果寄存器
        instruction.operands.push(this.readString()); // 函数名
        instruction.operands.push(this.readByte());   // 参数个数
        instruction.operands.push(this.readInt32());  // 函数体地址
        break;
        
      case 0x52: // ENTER_SCOPE
      case 0x53: // EXIT_SCOPE
      case 0xFF: // END
        // 无操作数
        break;
        
      default:
        console.warn(`警告：未知操作码 0x${opcode.toString(16)}`);
        break;
    }
    
    return instruction;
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