/**
 * VM类 - JSVMP虚拟机核心
 * 
 * 负责执行JSVMP指令，管理寄存器、作用域和调用栈等
 */

const VMValue = require('./vmValue');
const Environment = require('./environment');
const VMFunction = require('./vmFunction');
const VMDecoder = require('./decoder');

class VM {
  /**
   * 构造函数
   */
  constructor() {
    this.registers = [];         // 寄存器数组
    this.instructions = [];      // 指令序列
    this.ip = 0;                 // 指令指针
    this.globalEnv = new Environment(); // 全局环境
    this.currentEnv = this.globalEnv;   // 当前环境
    this.callStack = [];         // 调用栈
    this.exceptionHandlers = []; // 异常处理程序栈
    this.currentException = null; // 当前异常
    this.labels = {};           // 标签 -> 指令地址映射
    
    // 初始化内置对象和函数
    this.initBuiltins();
  }
  
  /**
   * 初始化虚拟机内置对象
   */
  initBuiltins() {
    const VMValue = require('./vmValue');

    // console对象
    const consoleObj = VMValue.object({});
    
    // console.log
    consoleObj.setProperty('log', VMValue.fromNative((...args) => {
      const formattedArgs = args.map(arg => {
        if (arg instanceof VMValue) {
          return arg.toString();
        }
        return String(arg);
      });
      console.log(...formattedArgs);
      return VMValue.undefined();
    }));
    
    // 将console对象添加到全局环境
    this.globalEnv.define('console', consoleObj);
    
    // Math对象
    const mathObj = VMValue.object({});
    
    // Math.random
    mathObj.setProperty('random', VMValue.fromNative(() => {
      return VMValue.number(Math.random());
    }));
    
    // Math.floor
    mathObj.setProperty('floor', VMValue.fromNative((x) => {
      if (!(x instanceof VMValue)) {
        throw new Error('Math.floor参数必须是VMValue');
      }
      return VMValue.number(Math.floor(x.toNumber()));
    }));
    
    // Math.ceil
    mathObj.setProperty('ceil', VMValue.fromNative((x) => {
      if (!(x instanceof VMValue)) {
        throw new Error('Math.ceil参数必须是VMValue');
      }
      return VMValue.number(Math.ceil(x.toNumber()));
    }));
    
    // Math.round
    mathObj.setProperty('round', VMValue.fromNative((x) => {
      if (!(x instanceof VMValue)) {
        throw new Error('Math.round参数必须是VMValue');
      }
      return VMValue.number(Math.round(x.toNumber()));
    }));
    
    // Math.abs
    mathObj.setProperty('abs', VMValue.fromNative(function(x) {
      return VMValue.number(Math.abs(x.toNumber()));
    }));
    
    // 将Math对象添加到全局环境
    this.globalEnv.define('Math', mathObj);
    
    // Array对象的原型方法
    const arrayProto = VMValue.object({});
    
    // Array.prototype.push
    arrayProto.setProperty('push', VMValue.fromNative(function(item) {
      if (this.value && Array.isArray(this.value)) {
        this.value.push(item);
        return VMValue.number(this.value.length);
      }
      return VMValue.undefined();
    }));
    
    // Array.prototype.length (getter)
    arrayProto.setProperty('length', VMValue.fromNative(function() {
      if (this.value && Array.isArray(this.value)) {
        return VMValue.number(this.value.length);
      }
      return VMValue.number(0);
    }));
  }
  
  /**
   * 加载字节码
   * @param {Uint8Array|Buffer} bytecode - 二进制字节码
   */
  loadBytecode(bytecode) {
    const decoder = new VMDecoder(bytecode);
    this.instructions = decoder.decodeAll();
    this.ip = 0;
    
    // 处理标签（将函数体标签映射到指令地址）
    this.processLabels();
  }
  
  /**
   * 处理指令中的标签
   * 将函数定义中的标签名映射到实际的指令地址
   */
  processLabels() {
    // 先找出所有的DEF_FUNC指令
    this.instructions.forEach((instr, index) => {
      if (instr.opcode === 0x50) { // DEF_FUNC
        const funcLabel = instr.operands[3]; // 函数体标签
        
        // 查找标签对应的指令地址
        for (let i = 0; i < this.instructions.length; i++) {
          // 根据约定，可以通过注释或特殊指令来标记标签位置
          // 这里假设在编译阶段已经将标签转换为指令地址
          if (i === Number(funcLabel)) {
            this.labels[funcLabel] = i;
            break;
          }
        }
      }
    });
  }
  
  /**
   * 运行虚拟机
   */
  run() {
    while (this.ip < this.instructions.length) {
      const instruction = this.instructions[this.ip];
      
      // 执行指令
      this.executeInstruction(instruction);
      
      // 检查程序是否结束
      if (instruction.opcode === 0xFF || // END指令
          this.ip >= this.instructions.length) {
        break;
      }
    }
  }
  
  /**
   * 执行单条指令
   * @param {Object} instruction - 指令对象 {opcode, operands}
   */
  executeInstruction(instruction) {
    const opcode = instruction.opcode;
    const operands = instruction.operands;
    
    try {
      switch (opcode) {
        case 0x00: // NOP
          this.ip++;
          break;
          
        case 0x01: // LOAD_CONST
          this.executeLoadConst(operands);
          break;
          
        case 0x02: // LOAD_VAR
          this.executeLoadVar(operands);
          break;
          
        case 0x03: // STORE_VAR
          this.executeStoreVar(operands);
          break;
          
        case 0x04: // MOVE
          this.executeMove(operands);
          break;
          
        case 0x10: // ADD
          this.executeAdd(operands);
          break;
          
        case 0x11: // SUB
          this.executeSub(operands);
          break;
          
        case 0x12: // MUL
          this.executeMul(operands);
          break;
          
        case 0x13: // DIV
          this.executeDiv(operands);
          break;
          
        case 0x14: // MOD
          this.executeMod(operands);
          break;
          
        case 0x15: // NEG
          this.executeNeg(operands);
          break;
          
        case 0x16: // AND
          this.executeAnd(operands);
          break;
          
        case 0x17: // OR
          this.executeOr(operands);
          break;
          
        case 0x18: // NOT
          this.executeNot(operands);
          break;
          
        case 0x19: // BIT_AND
          this.executeBitAnd(operands);
          break;
          
        case 0x1A: // BIT_OR
          this.executeBitOr(operands);
          break;
          
        case 0x1B: // BIT_XOR
          this.executeBitXor(operands);
          break;
          
        case 0x1C: // BIT_NOT
          this.executeBitNot(operands);
          break;
          
        case 0x20: // EQ
          this.executeEq(operands);
          break;
          
        case 0x26: // STRICT_EQ
          this.executeStrictEq(operands);
          break;
          
        case 0x22: // LT
          this.executeLt(operands);
          break;
          
        case 0x24: // GT
          this.executeGt(operands);
          break;
          
        case 0x23: // LE
          this.executeLe(operands);
          break;
          
        case 0x21: // NE
          this.executeNe(operands);
          break;
          
        case 0x25: // GE
          this.executeGe(operands);
          break;
          
        case 0x27: // STRICT_NE
          this.executeStrictNe(operands);
          break;
          
        case 0x45: // SET_ELEMENT
          this.executeSetProp(operands);
          break;
          
        case 0x30: // JUMP
          this.executeJump(operands);
          break;
          
        case 0x31: // JUMP_IF_TRUE
          this.executeJumpIfTrue(operands);
          break;
          
        case 0x32: // JUMP_IF_FALSE
          this.executeJumpIfFalse(operands);
          break;
          
        case 0x33: // CALL
          this.executeCall(operands);
          break;
          
        case 0x34: // RETURN
          this.executeReturn(operands);
          break;
          
        case 0x40: // NEW_OBJECT
          this.executeNewObject(operands);
          break;
          
        case 0x41: // NEW_ARRAY
          this.executeNewArray(operands);
          break;
          
        case 0x42: // GET_PROP
          this.executeGetProp(operands);
          break;
          
        case 0x43: // SET_PROP
          this.executeSetProp(operands);
          break;
          
        case 0x50: // DEF_FUNC
          this.executeDefFunc(operands);
          break;
          
        case 0x52: // ENTER_SCOPE
          this.executeEnterScope();
          break;
          
        case 0x53: // EXIT_SCOPE
          this.executeExitScope();
          break;
          
        case 0xFF: // END
          // 程序结束，不做任何操作
          this.ip++;
          break;
          
        default:
          throw new Error(`未知指令: 0x${opcode.toString(16)}`);
      }
    } catch (error) {
      if (this.exceptionHandlers.length > 0) {
        // 有异常处理程序，将异常传递给处理程序
        this.currentException = VMValue.fromNative(error.message || error);
        
        // 获取最近的异常处理程序
        const handler = this.exceptionHandlers[this.exceptionHandlers.length - 1];
        
        // 恢复调用栈到异常处理程序所在的层级
        while (this.callStack.length > handler.callStackDepth) {
          this.currentEnv = this.callStack.pop().env;
        }
        
        // 跳转到catch块
        this.ip = handler.catchIp;
      } else {
        // 未捕获的异常，向上传递
        throw error;
      }
    }
  }
  
  // ======== 指令执行方法 ========
  
  /**
   * 执行LOAD_CONST指令
   * @param {Array} operands - 操作数数组
   */
  executeLoadConst(operands) {
    const regIdx = operands[0];
    const value = operands[1];
    
    // 根据常量类型创建VMValue
    let vmValue;
    if (typeof value === 'number') {
      vmValue = VMValue.number(value);
    } else if (typeof value === 'string') {
      vmValue = VMValue.string(value);
    } else if (typeof value === 'boolean') {
      vmValue = VMValue.boolean(value);
    } else if (value === null) {
      vmValue = VMValue.null();
    } else if (value === undefined) {
      vmValue = VMValue.undefined();
    } else {
      vmValue = VMValue.fromNative(value);
    }
    
    this.registers[regIdx] = vmValue;
    this.ip++;
  }
  
  /**
   * 执行LOAD_VAR指令
   * @param {Array} operands - 操作数数组
   */
  executeLoadVar(operands) {
    const VMValue = require('./vmValue');
    const resultReg = operands[0];
    const varName = operands[1];
    
    // 在当前环境及其父环境中查找变量
    let value = this.currentEnv.lookup(varName);
    
    // 如果找不到变量，尝试在全局环境中查找
    if (!value && this.currentEnv !== this.globalEnv) {
      value = this.globalEnv.lookup(varName);
    }
    
    // 如果仍然找不到变量，返回undefined
    if (!value) {
      value = VMValue.undefined();
    }
    
    this.registers[resultReg] = value;
    this.ip++;
  }
  
  /**
   * 执行STORE_VAR指令
   * @param {Array} operands - 操作数数组
   */
  executeStoreVar(operands) {
    const varName = operands[0];
    const valueReg = operands[1];
    const value = this.registers[valueReg];
    
    // 如果变量已经存在，则更新值
    if (this.currentEnv.has(varName)) {
      this.currentEnv.set(varName, value);
    } else {
      // 否则在当前环境中定义新变量
      this.currentEnv.define(varName, value);
    }
    
    this.ip++;
  }
  
  /**
   * 执行MOVE指令
   * @param {Array} operands - 操作数数组
   */
  executeMove(operands) {
    const targetReg = operands[0];
    const sourceReg = operands[1];
    
    this.registers[targetReg] = this.registers[sourceReg];
    this.ip++;
  }
  
  /**
   * 执行ADD指令
   * @param {Array} operands - 操作数数组
   */
  executeAdd(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    let result;
    if (left.isString() || right.isString()) {
      // 字符串连接
      result = VMValue.string(left.toString() + right.toString());
    } else {
      // 数值相加
      result = VMValue.number(left.toNumber() + right.toNumber());
    }
    
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行SUB指令
   * @param {Array} operands - 操作数数组
   */
  executeSub(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.number(left.toNumber() - right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行MUL指令
   * @param {Array} operands - 操作数数组
   */
  executeMul(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.number(left.toNumber() * right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行DIV指令
   * @param {Array} operands - 操作数数组
   */
  executeDiv(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.number(left.toNumber() / right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行MOD指令
   * @param {Array} operands - 操作数数组
   */
  executeMod(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.number(left.toNumber() % right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行NEG指令
   * @param {Array} operands - 操作数数组
   */
  executeNeg(operands) {
    const resultReg = operands[0];
    const operandReg = operands[1];
    
    const operand = this.registers[operandReg];
    const result = VMValue.number(-operand.toNumber());
    
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行AND指令
   * @param {Array} operands - 操作数数组
   */
  executeAnd(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    // 逻辑与的短路行为
    if (!left.toBoolean()) {
      // 如果左操作数为假，结果为左操作数
      this.registers[resultReg] = left;
    } else {
      // 如果左操作数为真，结果为右操作数
      this.registers[resultReg] = right;
    }
    
    this.ip++;
  }
  
  /**
   * 执行OR指令
   * @param {Array} operands - 操作数数组
   */
  executeOr(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    // 逻辑或的短路行为
    if (left.toBoolean()) {
      // 如果左操作数为真，结果为左操作数
      this.registers[resultReg] = left;
    } else {
      // 如果左操作数为假，结果为右操作数
      this.registers[resultReg] = right;
    }
    
    this.ip++;
  }
  
  /**
   * 执行NOT指令
   * @param {Array} operands - 操作数数组
   */
  executeNot(operands) {
    const resultReg = operands[0];
    const operandReg = operands[1];
    
    const operand = this.registers[operandReg];
    const result = VMValue.boolean(!operand.toBoolean());
    
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行BIT_AND指令
   * @param {Array} operands - 操作数数组
   */
  executeBitAnd(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.number(left.toNumber() & right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行BIT_OR指令
   * @param {Array} operands - 操作数数组
   */
  executeBitOr(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.number(left.toNumber() | right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行BIT_XOR指令
   * @param {Array} operands - 操作数数组
   */
  executeBitXor(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.number(left.toNumber() ^ right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行BIT_NOT指令
   * @param {Array} operands - 操作数数组
   */
  executeBitNot(operands) {
    const resultReg = operands[0];
    const operandReg = operands[1];
    
    const operand = this.registers[operandReg];
    const result = VMValue.number(~operand.toNumber());
    
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行EQ指令 (==)
   * @param {Array} operands - 操作数数组
   */
  executeEq(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.boolean(left.equals(right));
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行STRICT_EQ指令 (===)
   * @param {Array} operands - 操作数数组
   */
  executeStrictEq(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.boolean(left.strictEquals(right));
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行LT指令 (<)
   * @param {Array} operands - 操作数数组
   */
  executeLt(operands) {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = VMValue.boolean(left.toNumber() < right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  
  /**
   * 执行GT指令（大于运算）
   * @param {Array} operands - 操作数数组
   */
  executeNe(operands) {
    const left = this.registers[operands[1]];
    const right = this.registers[operands[2]];
    const eq = left.toNumber() === right.toNumber();
    this.registers[operands[0]] = VMValue.boolean(!eq);
    this.ip++;
  }

  executeGe(operands) {
    const left = this.registers[operands[1]];
    const right = this.registers[operands[2]];
    this.registers[operands[0]] = VMValue.boolean(left.toNumber() >= right.toNumber());
    this.ip++;
  }

  executeStrictNe(operands) {
    const left = this.registers[operands[1]];
    const right = this.registers[operands[2]];
    this.registers[operands[0]] = VMValue.boolean(left.type !== right.type || left.value !== right.value);
    this.ip++;
  }

  executeGt(operands) {
    const VMValue = require('./vmValue');
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    // 将两个操作数转换为数字后比较
    const leftNum = left.toNumber();
    const rightNum = right.toNumber();
    const result = leftNum > rightNum;
    
    this.registers[resultReg] = VMValue.boolean(result);
    this.ip++;
  }
  
  /**
   * 执行LE指令（小于等于运算）
   * @param {Array} operands - 操作数数组
   */
  executeLe(operands) {
    const VMValue = require('./vmValue');
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    // 将两个操作数转换为数字后比较
    const leftNum = left.toNumber();
    const rightNum = right.toNumber();
    const result = leftNum <= rightNum;
    
    this.registers[resultReg] = VMValue.boolean(result);
    this.ip++;
  }
  
  /**
   * 执行JUMP指令
   * @param {Array} operands - 操作数数组
   */
  executeJump(operands) {
    const targetIp = operands[0];
    this.ip = targetIp;
  }
  
  /**
   * 执行JUMP_IF_TRUE指令
   * @param {Array} operands - 操作数数组
   */
  executeJumpIfTrue(operands) {
    const condReg = operands[0];
    const targetIp = operands[1];
    
    const condition = this.registers[condReg];
    
    if (condition.toBoolean()) {
      this.ip = targetIp;
    } else {
      this.ip++;
    }
  }
  
  /**
   * 执行JUMP_IF_FALSE指令
   * @param {Array} operands - 操作数数组
   */
  executeJumpIfFalse(operands) {
    const condReg = operands[0];
    const targetIp = operands[1];
    
    const condition = this.registers[condReg];
    
    if (!condition.toBoolean()) {
      this.ip = targetIp;
    } else {
      this.ip++;
    }
  }
  
  /**
   * 执行CALL指令
   * @param {Array} operands - 操作数数组
   */
  executeCall(operands) {
    const VMValue = require('./vmValue');
    const resultReg = operands[0];
    const funcReg = operands[1];
    const argCount = operands[2];
    const args = [];
    
    // 收集参数
    for (let i = 0; i < argCount; i++) {
      args.push(this.registers[operands[3 + i]]);
    }
    
    const funcValue = this.registers[funcReg];
    
    if (!funcValue || !funcValue.isFunction()) {
      throw new Error(`尝试调用非函数值: ${funcValue ? funcValue.type : 'undefined'}`);
    }
    
    if (funcValue.isNativeFunction()) {
      // 调用原生JavaScript函数
      try {
        // 对于原生函数，直接调用
        const result = funcValue.value.apply(null, args);
        this.registers[resultReg] = result instanceof VMValue ? result : VMValue.fromNative(result);
      } catch (err) {
        console.error('原生函数调用失败:', err);
        this.registers[resultReg] = VMValue.undefined();
      }
    } else {
      // VM函数
      const func = funcValue.value;
      
      // 保存当前执行上下文
      // registers 也要随帧保存：参数个数与递归深度不同，函数体里的 R0..Rn 用于自己的临时值，
      // 若与调用者共用同一数组，被调用者的 LOAD_VAR 会把调用者"还没用完"的寄存器覆盖掉
      // （典型症状：n * factorial(n-1) 算成 2^n）。
      this.callStack.push({
        ip: this.ip + 1,              // 返回地址
        env: this.currentEnv,         // 当前环境
        resultReg: resultReg,         // 结果寄存器
        registers: this.registers     // 调用者的寄存器堆
      });
      this.registers = [];            // 被调用者使用干净的寄存器堆
      
      // 创建新的函数执行环境
      const functionEnv = new Environment(
        func.capturedEnv || this.globalEnv
      );
      
      // 绑定参数：参数名随 DEF_FUNC 一起写在字节码里（func.paramNames），
      // 不再用 ['x','y','z'] 的硬编码猜测——那会把 function f(n) 的参数绑到 x 上，函数体读 n 恒为 undefined。
      const names = (func.paramNames && func.paramNames.length)
        ? func.paramNames
        : Array.from({ length: func.paramCount }, (_, i) => `arg${i}`);
      for (let i = 0; i < Math.min(func.paramCount, args.length); i++) {
        functionEnv.define(names[i] || `arg${i}`, args[i]);
      }
      
      // 切换到函数执行环境
      this.currentEnv = functionEnv;
      
      // 跳转到函数体
      this.ip = func.instructionPointer;
      return; // 不增加IP，因为跳转到新的位置
    }
    
    this.ip++;
  }
  
  /**
   * 执行RETURN指令
   * @param {Array} operands - 操作数数组
   */
  executeReturn(operands) {
    const VMValue = require('./vmValue');
    
    // 约定（见 code/shared/bytecode-format.js）：RETURN 的第一个操作数是标志位，
    // 1 表示后面跟一个返回值寄存器，0 表示返回 undefined。
    let returnValue = VMValue.undefined();
    const hasValue = operands.length > 0 && operands[0] === 1;
    if (hasValue) {
      const valueReg = operands[1];
      returnValue = this.registers[valueReg];
    }
    
    // 如果调用栈为空，说明是全局代码的return
    if (this.callStack.length === 0) {
      this.ip++;
      return;
    }
    
    // 恢复调用上下文
    const context = this.callStack.pop();
    this.ip = context.ip;
    this.currentEnv = context.env;
    this.registers = context.registers || this.registers; // 还原调用者的寄存器堆
    
    // 将返回值存储到调用者的结果寄存器中
    this.registers[context.resultReg] = returnValue;
  }
  
  /**
   * 执行NEW_OBJECT指令
   * @param {Array} operands - 操作数数组
   */
  executeNewObject(operands) {
    const resultReg = operands[0];
    this.registers[resultReg] = VMValue.object({});
    this.ip++;
  }
  
  /**
   * 执行NEW_ARRAY指令
   * @param {Array} operands - 操作数数组
   */
  executeNewArray(operands) {
    const resultReg = operands[0];
    const length = operands[1];
    this.registers[resultReg] = VMValue.object(new Array(length));
    this.ip++;
  }
  
  /**
   * 执行GET_PROP指令
   * @param {Array} operands - 操作数数组
   */
  executeGetProp(operands) {
    const VMValue = require('./vmValue');
    const resultReg = operands[0];
    const objReg = operands[1];
    const propReg = operands[2];
    
    const obj = this.registers[objReg];
    const prop = this.registers[propReg];
    
    if (!obj || !obj.isObject()) {
      this.registers[resultReg] = VMValue.undefined();
      this.ip++;
      return;
    }
    
    const propName = prop.toString();
    const value = obj.getProperty(propName);
    
    this.registers[resultReg] = value;
    this.ip++;
  }
  
  /**
   * 执行SET_PROP指令
   * @param {Array} operands - 操作数数组
   */
  executeSetProp(operands) {
    const objReg = operands[0];
    const propReg = operands[1];
    const valueReg = operands[2];
    
    const obj = this.registers[objReg];
    const prop = this.registers[propReg];
    const value = this.registers[valueReg];
    
    if (!obj.isObject() && !obj.isFunction()) {
      throw new Error(`尝试设置非对象的属性: ${obj.type}`);
    }
    
    const propName = prop.toString();
    obj.setProperty(propName, value);
    
    this.ip++;
  }
  
  /**
   * 执行DEF_FUNC指令
   * @param {Array} operands - 操作数数组
   */
  executeDefFunc(operands) {
    const VMValue = require('./vmValue');
    const VMFunction = require('./vmFunction');

    const resultReg = operands[0];
    const funcName = operands[1];
    const paramCount = operands[2];
    // 第 4 个操作数是"函数体入口指令下标"，由编译器在回填标签时写成数字。
    // 早期版本对数字也会去猜 ENTER_SCOPE 的位置，结果把入口定到第 1 条指令——
    // 函数一跳进去就落到全局代码的 ENTER_SCOPE，再 RETURN 回来，形成死循环。
    const bodyIp = typeof operands[3] === 'number' ? operands[3] : parseInt(operands[3], 10);
    if (!Number.isInteger(bodyIp) || bodyIp < 0 || bodyIp >= this.instructions.length) {
      throw new Error(`DEF_FUNC ${funcName}：函数体入口 ${operands[3]} 无效`);
    }

    // 捕获当前环境，供调用时作为新环境的父链（闭包语义）
    const paramNames = String(operands[4] ?? '').split(',').filter(Boolean);
    const func = new VMFunction(funcName, paramCount, bodyIp, this.currentEnv, paramNames);
    this.registers[resultReg] = new VMValue('function', func);
    this.ip++;
  }

  /**
   * 执行ENTER_SCOPE指令
   */
  executeEnterScope() {
    this.currentEnv = new Environment(this.currentEnv);
    this.ip++;
  }
  
  /**
   * 执行EXIT_SCOPE指令
   */
  executeExitScope() {
    if (this.currentEnv.parent) {
      this.currentEnv = this.currentEnv.parent;
    }
    this.ip++;
  }
}

module.exports = VM;