/**
 * JSVMP指令生成器
 * 负责生成VM指令序列，管理标签和寄存器分配
 */
class InstructionGenerator {
  constructor() {
    this.instructions = [];         // 指令列表
    this.labels = new Map();        // 标签名 -> 指令索引
    this.labelPlaceholders = [];    // 需要回填的标签引用
    this.registerCount = 0;         // 用来分配寄存器
    this.labelSeq = 0;              // 自动标签序号
  }

  /**
   * 生成一个不重名的标签（函数表达式等没有自然名字的块用它）
   */
  uniqueLabel(prefix = 'L') {
    return `${prefix}_auto_${this.labelSeq++}`;
  }
  
  /**
   * 分配一个新寄存器
   * @returns {number} 寄存器编号
   */
  allocateRegister() {
    return this.registerCount++;
  }
  
  /**
   * 添加指令
   * @param {number} opcode - 指令操作码
   * @param {...any} operands - 操作数
   * @returns {number} 指令索引
   */
  emit(opcode, ...operands) {
    this.instructions.push({ opcode, operands });
    return this.instructions.length - 1; // 返回指令索引
  }
  
  /**
   * 定义标签（用于跳转目标）
   * @param {string} name - 标签名称
   */
  defineLabel(name) {
    this.labels.set(name, this.instructions.length);
    
    // 回填之前引用此标签的指令
    this.labelPlaceholders.forEach((placeholder, index) => {
      if (placeholder.name === name) {
        this.instructions[placeholder.index].operands[placeholder.operandIndex] = this.instructions.length;
        this.labelPlaceholders[index] = null; // 标记为已处理
      }
    });
    
    // 清理已处理的占位符
    this.labelPlaceholders = this.labelPlaceholders.filter(p => p !== null);
  }
  
  /**
   * 引用标签（可能是向前引用，需要后续回填）
   * @param {string} name - 标签名称
   * @param {number} instructionIndex - 引用标签的指令索引
   * @param {number} operandIndex - 操作数索引
   */
  referenceLabel(name, instructionIndex, operandIndex) {
    if (this.labels.has(name)) {
      // 标签已定义，直接填入目标位置
      this.instructions[instructionIndex].operands[operandIndex] = this.labels.get(name);
    } else {
      // 标签未定义，记录占位符，等待回填
      this.labelPlaceholders.push({
        name,
        index: instructionIndex,
        operandIndex
      });
    }
  }
  
  /**
   * 获取生成的指令序列
   * @returns {Array} 指令对象数组
   */
  getInstructions() {
    // 检查是否有未解析的标签引用
    if (this.labelPlaceholders.length > 0) {
      const unresolvedLabels = this.labelPlaceholders.map(p => p.name).join(', ');
      console.warn(`警告: 存在未解析的标签引用: ${unresolvedLabels}`);
    }
    
    return this.instructions;
  }
  
  /**
   * 辅助方法: 获取操作码的可读名称
   * @param {number} opcode - 操作码
   * @returns {string} 操作码名称
   */
  static getOpcodeName(opcode) {
    const opcodeMap = {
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
      0x1D: 'SHIFT_LEFT',
      0x1E: 'SHIFT_RIGHT',
      0x1F: 'SHIFT_URIGHT',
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
      0x35: 'TRY_START',
      0x36: 'TRY_END',
      0x37: 'CATCH',
      0x38: 'THROW',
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
      0xF0: 'DEBUG',
      0xF1: 'CHECK_ENV',
      0xF2: 'OBFUSCATE',
      0xFF: 'END'
    };
    
    return opcodeMap[opcode] || `UNKNOWN(0x${opcode.toString(16)})`;
  }
  
  /**
   * 打印指令序列（调试用）
   */
  printInstructions() {
    console.log('生成的指令序列:');
    this.instructions.forEach((instr, i) => {
      const opcodeName = InstructionGenerator.getOpcodeName(instr.opcode);
      console.log(`${i}: ${opcodeName} ${instr.operands.join(', ')}`);
    });
  }
}

module.exports = InstructionGenerator; 