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
    // 整串都是数字才算数值（防止 "12abc" 被 parseFloat 截成 12）
    if (!isNaN(num) && String(num) === value.trim()) {
      return { type: 1, value: num };
    }
    // 其余一律当作字符串：汇编里写 log 与写 "log" 等价
    return { type: 2, value: String(value) };
  }
  
  /**
   * 获取操作码
   * @param {string} mnemonic - 指令助记符
   * @returns {number} 操作码
   */
  getOpcode(mnemonic) {
    // 操作码表从共享格式派生：汇编器不再维护第六份手工表
    const format = require('../../shared/bytecode-format');
    const code = Object.keys(format.NAMES).find((k) => format.NAMES[k].toUpperCase() === mnemonic.toUpperCase());
    if (code === undefined) throw new Error(`未知的指令: ${mnemonic}`);
    return Number(code);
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
   *
   * 编码委托给 `code/shared/bytecode-format.js`：汇编器只负责把助记符翻译成
   * (opcode, operands)，真正的字节布局由那一份唯一真源决定。
   * 早先这里自带一套"操作码后紧跟操作数"的布局，与解码器不一致，
   * 汇编出来的 .bin 文件解码器根本吃不下。
   *
   * @param {string} source - 汇编代码
   * @returns {Buffer} 二进制字节码
   */
  assemble(source) {
    const format = require('../../shared/bytecode-format');

    // 第一遍：收集标签所在指令下标
    const instrs = [];
    const labels = {};
    const pending = [];
    const lines = source.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // 标签两种写法都支持：`name:`（伪指令式）与 `:name`（前缀式）
      const trailing = line.match(/^\s*([^;:#]+?)\s*:\s*$/);
      if (trailing) { labels[trailing[1].trim()] = instrs.length; continue; }
      const prefixed = line.match(/^\s*:\s*([A-Za-z_][\w.-]*)\s*$/);
      if (prefixed) { labels[prefixed[1]] = instrs.length; continue; }
      const asm = line.replace(/\s*[;#].*$/, '').trim();
      if (!asm) continue;
      const mnemonic = asm.split(/\s+/)[0].toUpperCase();
      const opcode = this.getOpcode(mnemonic);
      // 参数按逗号切分而不是按空白：`"7 * 6 = "` 这类带空格的字符串常量必须整体保留
      const operands = splitOperands(asm.slice(mnemonic.length)).map(splitConstant);
      instrs.push({ opcode, operands, line: i + 1, labelTokens: [] });
    }

    // 第二遍：把操作数转换成格式模块需要的数值 / 字符串
    //
    // RETURN 单独处理：它的签名是 [flag, reg]，而汇编里只写一个寄存器名（或什么都不写）。
    // 如果按通用游标走，那个寄存器名会被 flag 位吃掉；所以先把它展开成 [1, reg] / [0, 0]。
    const sig = (op) => format.SIGNATURES[op] || [];
    const built = instrs.map((ins) => {
      if (ins.opcode === 0x34) {
        return {
          opcode: ins.opcode,
          operands: ins.operands.length ? [1, this.parseRegister(ins.operands[0])] : [0, 0],
          kinds: ['ret', 'ret'],
        };
      }
      const kinds = sig(ins.opcode);
      const args = [];
      let k = 0;
      for (const kind of kinds) {
        if (kind === 'argRegs') {
          // 可变操作数段：个数来自前一个 imm
          const argc = args[args.length - 1] | 0;
          for (let i = 0; i < argc; i++) args.push(this.parseRegister(ins.operands[k++]));
          continue;
        }
        const raw = ins.operands[k++];
        if (kind === 'addr') { args.push(-1); continue; } // -1 = 待回填
        if (kind === 'reg') { args.push(this.parseRegister(raw)); continue; }
        if (kind === 'imm') { args.push(parseInt(raw, 10) & 0xff); continue; }
        if (kind === 'const') { args.push(this.parseConstant(raw).value); continue; }
        args.push(raw === undefined ? '' : raw);
      }
      return { opcode: ins.opcode, operands: args, kinds };
    });

    // 第三遍：回填跳转目标 / 函数体地址（RETURN 已在第二遍定稿）
    built.forEach((b, idx) => {
      const ins = instrs[idx];
      let pos = 0;
      b.kinds.forEach((kind, k) => {
        if (kind === 'ret') return; // 已定稿
        if (kind === 'argRegs') {
          pos += b.operands[k - 1] | 0;
          return;
        }
        const raw = ins.operands[pos++];
        if (kind !== 'addr') return;
        const key = raw && raw.replace ? raw.replace(/^:/, '') : raw;
        if (raw === undefined || labels[key] === undefined) {
          throw new Error(`第${ins.line}行: 未定义的标签 ${raw}`);
        }
        b.operands[k] = labels[key];
      });
      // -1 是 addr 的占位：必须已被回填
      if (b.operands.some((v, i) => v === -1)) {
        throw new Error(`第${ins.line}行: 有跳转目标未回填`);
      }
    });

    return format.encodeProgram(built.map(({ opcode, operands }) => ({ opcode, operands })));
  }
}


/** 按顶层逗号切分操作数（忽略引号内的逗号） */
function splitOperands(rest) {
  const out = [];
  let buf = '';
  let quote = null;
  for (const ch of rest) {
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === ',') { out.push(buf.trim()); buf = ''; continue; }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

/** 字符串常量去掉外层引号，其余原样返回 */
function splitConstant(token) {
  if (!token) return token;
  const q = token[0];
  if ((q === '"' || q === "'") && token[token.length - 1] === q) {
    return token.slice(1, -1);
  }
  return token;
}

// 如果直接运行此文件
module.exports = Assembler; 