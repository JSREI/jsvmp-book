/**
 * JSVMP汇编器
 * 将文本格式的JSVMP汇编代码转换为二进制字节码
 */

const fs = require('fs');
const path = require('path');

class Assembler {
  constructor() {
    this.bytecode = [];
    this.labels = {};
    this.labelRefs = [];
    this.currentLine = 0;
    this.builtinFuncs = {
      'console.log': true,
      'Math.random': true,
      'Math.floor': true,
      'Math.ceil': true,
      'Math.round': true,
      'Math.abs': true
    };
  }
  
  /**
   * 写入一个字节
   * @param {number} byte - 要写入的字节
   */
  writeByte(byte) {
    this.bytecode.push(byte & 0xFF);
  }
  
  /**
   * 写入一个16位整数（小端序）
   * @param {number} value - 要写入的整数
   */
  writeInt16(value) {
    this.writeByte(value & 0xFF);
    this.writeByte((value >> 8) & 0xFF);
  }
  
  /**
   * 写入一个32位整数（小端序）
   * @param {number} value - 要写入的整数
   */
  writeInt32(value) {
    this.writeByte(value & 0xFF);
    this.writeByte((value >> 8) & 0xFF);
    this.writeByte((value >> 16) & 0xFF);
    this.writeByte((value >> 24) & 0xFF);
  }
  
  /**
   * 写入一个64位浮点数
   * @param {number} value - 要写入的浮点数
   */
  writeFloat64(value) {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setFloat64(0, value, true);
    for (let i = 0; i < 8; i++) {
      this.writeByte(view.getUint8(i));
    }
  }
  
  /**
   * 写入一个字符串
   * @param {string} str - 要写入的字符串
   */
  writeString(str) {
    // 将字符串转换为UTF-8字节数组
    const encoder = new TextEncoder();
    const bytes = encoder.encode(str);
    
    // 写入字符串长度
    this.writeInt32(bytes.length);
    
    // 写入字符串内容
    for (const byte of bytes) {
      this.writeByte(byte);
    }
  }
  
  /**
   * 写入文件头
   */
  writeHeader() {
    // 写入魔数 "JSVMP"
    this.writeByte(0x4A); // 'J'
    this.writeByte(0x53); // 'S'
    this.writeByte(0x56); // 'V'
    this.writeByte(0x4D); // 'M'
    this.writeByte(0x50); // 'P'
    
    // 写入版本号 (1.0)
    this.writeByte(1); // 主版本号
    this.writeByte(0); // 次版本号
  }
  
  /**
   * 解析寄存器编号
   * @param {string} reg - 寄存器字符串 (如 "r0", "r1" 等)
   * @returns {number} 寄存器编号
   */
  parseRegister(reg) {
    if (!reg.startsWith('r')) {
      throw new Error(`无效的寄存器名: ${reg}`);
    }
    const num = parseInt(reg.slice(1));
    if (isNaN(num) || num < 0 || num > 255) {
      throw new Error(`无效的寄存器编号: ${reg}`);
    }
    return num;
  }
  
  /**
   * 解析常量值
   * @param {string} value - 常量字符串
   * @returns {Object} 常量类型和值
   */
  parseConstant(value) {
    if (value === 'null') {
      return { type: 4, value: null };
    }
    if (value === 'undefined') {
      return { type: 5, value: undefined };
    }
    if (value === 'true' || value === 'false') {
      return { type: 3, value: value === 'true' };
    }
    if (value.startsWith('"') || value.startsWith("'")) {
      // 去除引号并处理转义字符
      const str = value.slice(1, -1)
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\'/g, "'")
        .replace(/\\\\/g, '\\');
      return { type: 2, value: str };
    }
    const num = parseFloat(value);
    if (!isNaN(num)) {
      return { type: 1, value: num };
    }
    throw new Error(`无效的常量值: ${value}`);
  }
  
  /**
   * 获取操作码
   * @param {string} mnemonic - 指令助记符
   * @returns {number} 操作码
   */
  getOpcode(mnemonic) {
    const opcodes = {
      'NOP': 0x00,
      'LOAD_CONST': 0x01,
      'LOAD_VAR': 0x02,
      'STORE_VAR': 0x03,
      'MOVE': 0x04,
      'ADD': 0x10,
      'SUB': 0x11,
      'MUL': 0x12,
      'DIV': 0x13,
      'MOD': 0x14,
      'NEG': 0x15,
      'AND': 0x16,
      'OR': 0x17,
      'NOT': 0x18,
      'BIT_AND': 0x19,
      'BIT_OR': 0x1A,
      'BIT_XOR': 0x1B,
      'BIT_NOT': 0x1C,
      'EQ': 0x20,
      'LT': 0x22,
      'LE': 0x23,
      'GT': 0x24,
      'STRICT_EQ': 0x26,
      'JUMP': 0x30,
      'JUMP_IF_TRUE': 0x31,
      'JUMP_IF_FALSE': 0x32,
      'CALL': 0x33,
      'RETURN': 0x34,
      'NEW_OBJECT': 0x40,
      'NEW_ARRAY': 0x41,
      'GET_PROP': 0x42,
      'SET_PROP': 0x43,
      'DEF_FUNC': 0x50,
      'ENTER_SCOPE': 0x52,
      'EXIT_SCOPE': 0x53,
      'END': 0xFF
    };
    
    const opcode = opcodes[mnemonic];
    if (opcode === undefined) {
      throw new Error(`未知的指令: ${mnemonic}`);
    }
    return opcode;
  }
  
  /**
   * 处理一行汇编代码
   * @param {string} line - 一行汇编代码
   */
  processLine(line) {
    // 去除注释和空白
    line = line.split('#')[0].trim();
    if (!line) return;
    
    // 处理标签
    if (line.endsWith(':')) {
      const label = line.slice(0, -1);
      this.labels[label] = this.bytecode.length;
      return;
    }
    
    // 分割指令和操作数
    const parts = line.split(/[,\s]+/).filter(Boolean);
    const mnemonic = parts[0];
    const operands = parts.slice(1);
    
    // 写入操作码
    const opcode = this.getOpcode(mnemonic);
    this.writeByte(opcode);
    
    // 根据指令类型处理操作数
    switch (opcode) {
      case 0x01: // LOAD_CONST
        this.writeByte(this.parseRegister(operands[0]));
        const constant = this.parseConstant(operands[1]);
        this.writeByte(constant.type);
        switch (constant.type) {
          case 1: this.writeFloat64(constant.value); break;
          case 2: this.writeString(constant.value); break;
          case 3: this.writeByte(constant.value ? 1 : 0); break;
        }
        break;
        
      case 0x02: // LOAD_VAR
        this.writeByte(this.parseRegister(operands[0]));
        this.writeString(operands[1]);
        break;
        
      case 0x03: // STORE_VAR
        this.writeString(operands[0]);
        this.writeByte(this.parseRegister(operands[1]));
        break;
        
      case 0x04: // MOVE
        this.writeByte(this.parseRegister(operands[0]));
        this.writeByte(this.parseRegister(operands[1]));
        break;
        
      case 0x33: // CALL
        this.writeByte(this.parseRegister(operands[0])); // 结果寄存器
        
        if (this.builtinFuncs[operands[1]]) {
          // 内置函数调用
          const [obj, method] = operands[1].split('.');
          this.writeString(obj);
          this.writeString(method);
          this.writeByte(1); // 标记为内置函数
        } else {
          // 普通函数调用
          this.writeByte(this.parseRegister(operands[1])); // 函数寄存器
          this.writeByte(0); // 标记为普通函数
        }
        
        const argCount = parseInt(operands[2]);
        this.writeByte(argCount);
        
        // 写入参数寄存器
        for (let i = 0; i < argCount; i++) {
          this.writeByte(this.parseRegister(operands[3 + i]));
        }
        break;
        
      case 0x50: // DEF_FUNC
        this.writeByte(this.parseRegister(operands[0])); // 结果寄存器
        this.writeString(operands[1]); // 函数名
        this.writeByte(parseInt(operands[2])); // 参数个数
        // 记录标签引用，稍后解析
        this.labelRefs.push({
          position: this.bytecode.length,
          label: operands[3]
        });
        this.writeInt32(0); // 占位
        break;
        
      case 0x30: // JUMP
      case 0x31: // JUMP_IF_TRUE
      case 0x32: // JUMP_IF_FALSE
        if (opcode === 0x30) {
          // 无条件跳转
          this.labelRefs.push({
            position: this.bytecode.length,
            label: operands[0]
          });
          this.writeInt32(0); // 占位
        } else {
          // 条件跳转
          this.writeByte(this.parseRegister(operands[0]));
          this.labelRefs.push({
            position: this.bytecode.length,
            label: operands[1]
          });
          this.writeInt32(0); // 占位
        }
        break;
        
      case 0x40: // NEW_OBJECT
      case 0x52: // ENTER_SCOPE
      case 0x53: // EXIT_SCOPE
      case 0xFF: // END
        if (operands.length > 0) {
          this.writeByte(this.parseRegister(operands[0]));
        }
        break;
        
      case 0x41: // NEW_ARRAY
        this.writeByte(this.parseRegister(operands[0]));
        this.writeInt32(parseInt(operands[1]));
        break;
        
      case 0x42: // GET_PROP
      case 0x43: // SET_PROP
        this.writeByte(this.parseRegister(operands[0]));
        this.writeByte(this.parseRegister(operands[1]));
        if (opcode === 0x43) {
          this.writeByte(this.parseRegister(operands[2]));
        }
        break;
        
      default:
        // 其他双操作数指令
        if (operands.length >= 3) {
          this.writeByte(this.parseRegister(operands[0]));
          this.writeByte(this.parseRegister(operands[1]));
          this.writeByte(this.parseRegister(operands[2]));
        } else if (operands.length >= 2) {
          this.writeByte(this.parseRegister(operands[0]));
          this.writeByte(this.parseRegister(operands[1]));
        }
    }
  }
  
  /**
   * 解析汇编代码
   * @param {string} source - 汇编代码
   * @returns {Buffer} 二进制字节码
   */
  assemble(source) {
    // 写入文件头
    this.writeHeader();
    
    // 按行处理汇编代码
    const lines = source.split('\n');
    for (let i = 0; i < lines.length; i++) {
      this.currentLine = i + 1;
      try {
        this.processLine(lines[i]);
      } catch (error) {
        throw new Error(`第${this.currentLine}行: ${error.message}`);
      }
    }
    
    // 解析标签引用
    for (const ref of this.labelRefs) {
      const targetAddress = this.labels[ref.label];
      if (targetAddress === undefined) {
        throw new Error(`未定义的标签: ${ref.label}`);
      }
      // 在引用位置写入目标地址
      this.bytecode[ref.position] = targetAddress & 0xFF;
      this.bytecode[ref.position + 1] = (targetAddress >> 8) & 0xFF;
      this.bytecode[ref.position + 2] = (targetAddress >> 16) & 0xFF;
      this.bytecode[ref.position + 3] = (targetAddress >> 24) & 0xFF;
    }
    
    return Buffer.from(this.bytecode);
  }
}

// 如果直接运行此文件
if (require.main === module) {
  if (process.argv.length < 4) {
    console.error('用法: node assembler.js <输入文件> <输出文件>');
    process.exit(1);
  }
  
  const inputFile = process.argv[2];
  const outputFile = process.argv[3];
  
  try {
    const source = fs.readFileSync(inputFile, 'utf8');
    const assembler = new Assembler();
    const bytecode = assembler.assemble(source);
    fs.writeFileSync(outputFile, bytecode);
    console.log(`汇编成功: ${outputFile}`);
  } catch (error) {
    console.error('汇编失败:', error.message);
    process.exit(1);
  }
}

module.exports = Assembler; 