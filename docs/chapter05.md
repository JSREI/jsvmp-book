# 第5章：虚拟机解释器开发

在第4章中，我们已经实现了将JavaScript代码转换为VM指令的编译器。本章我们将开发一个虚拟机解释器，用于执行这些VM指令，从而完成JSVMP的完整执行环境。虚拟机解释器是JSVMP的核心运行时，它负责解读指令并执行相应的操作，模拟JavaScript代码的执行行为。

## 5.1 虚拟机架构设计

首先，让我们详细设计虚拟机的整体架构。虚拟机需要处理指令解码、执行操作、管理内存和运行时环境等多个方面。

### 5.1.1 虚拟机组件

一个完整的JSVMP虚拟机包含以下核心组件：

1. **指令解码器(Decoder)**：负责从字节码中解码出指令和操作数
2. **寄存器数组(Registers)**：用于临时存储计算过程中的值
3. **内存管理器(Memory Manager)**：管理堆内存，用于存储对象、数组等
4. **环境记录(Environment Records)**：管理变量作用域和变量绑定
5. **调用栈(Call Stack)**：跟踪函数调用和返回
6. **指令指针(Instruction Pointer, IP)**：指向当前正在执行的指令
7. **原生函数桥接器(Native Bridge)**：连接VM与JavaScript原生函数

![虚拟机架构图：字节码经解码器进入 VM 核心，再下落回宿主环境](../site/public/vm-architecture.svg)

### 5.1.2 运行时数据结构

#### 值表示(Value Representation)

为了处理JavaScript中的各种数据类型，我们需要一个统一的值表示方式：

```javascript
class VMValue {
  constructor(type, value) {
    this.type = type;  // 'number', 'string', 'boolean', 'object', 'undefined', 'null', 'function'
    this.value = value;
  }
  
  // 辅助方法
  isNumber() { return this.type === 'number'; }
  isString() { return this.type === 'string'; }
  isBoolean() { return this.type === 'boolean'; }
  isObject() { return this.type === 'object'; }
  isUndefined() { return this.type === 'undefined'; }
  isNull() { return this.type === 'null'; }
  isFunction() { return this.type === 'function'; }
  
  // 类型转换
  toNumber() {
    if (this.isNumber()) return this.value;
    if (this.isString()) return Number(this.value) || 0;
    if (this.isBoolean()) return this.value ? 1 : 0;
    return 0;
  }
  
  toString() {
    if (this.isString()) return this.value;
    if (this.isNumber() || this.isBoolean()) return String(this.value);
    if (this.isNull()) return 'null';
    if (this.isUndefined()) return 'undefined';
    if (this.isObject()) return '[object Object]';
    if (this.isFunction()) return '[function]';
    return '';
  }
  
  // 等于
  equals(other) {
    if (this.type !== other.type) return false;
    return this.value === other.value;
  }
}
```

#### 环境记录(Environment Records)

环境记录用于存储变量和它们的绑定：

```javascript
class Environment {
  constructor(parent = null) {
    this.variables = new Map(); // 变量名 -> 值
    this.parent = parent;
  }
  
  // 定义变量
  define(name, value) {
    this.variables.set(name, value);
    return value;
  }
  
  // 获取变量值
  get(name) {
    if (this.variables.has(name)) {
      return this.variables.get(name);
    }
    if (this.parent) {
      return this.parent.get(name);
    }
    return new VMValue('undefined', undefined);
  }
  
  // 设置变量值
  set(name, value) {
    if (this.variables.has(name)) {
      this.variables.set(name, value);
      return true;
    }
    if (this.parent) {
      return this.parent.set(name, value);
    }
    return false;
  }
}
```

#### 函数与闭包(Functions and Closures)

虚拟机中的函数表示：

```javascript
class VMFunction {
  constructor(name, paramCount, instructionPointer, env = null) {
    this.name = name;
    this.paramCount = paramCount;
    this.instructionPointer = instructionPointer;
    this.capturedEnv = env; // 闭包捕获的环境
  }
  
  // 创建闭包
  static createClosure(func, env) {
    return new VMFunction(
      func.name,
      func.paramCount,
      func.instructionPointer,
      env
    );
  }
}
```

## 5.2 指令解码器实现

解码器负责从二进制字节码中提取指令和操作数：

```javascript
class VMDecoder {
  constructor(bytecode) {
    this.bytecode = bytecode;
    this.position = 0;
  }
  
  // 读取一个字节
  readByte() {
    if (this.position >= this.bytecode.length) {
      throw new Error('解码器：读取超出字节码范围');
    }
    return this.bytecode[this.position++];
  }
  
  // 读取一个32位整数
  readInt32() {
    const b1 = this.readByte();
    const b2 = this.readByte();
    const b3 = this.readByte();
    const b4 = this.readByte();
    return b1 | (b2 << 8) | (b3 << 16) | (b4 << 24);
  }
  
  // 读取一个64位浮点数
  readFloat64() {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    
    for (let i = 0; i < 8; i++) {
      view.setUint8(i, this.readByte());
    }
    
    return view.getFloat64(0, true);
  }
  
  // 读取一个字符串
  readString() {
    const length = this.readInt32();
    let result = '';
    
    for (let i = 0; i < length; i++) {
      result += String.fromCharCode(this.readByte());
    }
    
    return result;
  }
  
  // 验证文件头
  validateHeader() {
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
    
    const majorVersion = this.readByte();
    const minorVersion = this.readByte();
    
    if (majorVersion > 1 || (majorVersion === 1 && minorVersion > 0)) {
      console.warn(`警告：字节码版本 ${majorVersion}.${minorVersion} 可能不兼容`);
    }
    
    return { majorVersion, minorVersion };
  }
  
  // 解码一条指令
  decodeInstruction() {
    if (this.position >= this.bytecode.length) {
      return null;
    }
    
    const opcode = this.readByte();
    const instruction = { opcode, operands: [] };
    
    switch (opcode) {
      case 0x01: // LOAD_CONST
        instruction.operands.push(this.readByte()); // 目标寄存器
        const constType = this.readByte();
        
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
        instruction.operands.push(this.readByte());  // 目标寄存器
        instruction.operands.push(this.readString()); // 变量名
        break;
      
      case 0x03: // STORE_VAR
        instruction.operands.push(this.readString()); // 变量名
        instruction.operands.push(this.readByte());   // 源寄存器
        break;
      
      // ... 解码其他指令 ...
    }
    
    return instruction;
  }
  
  // 解码所有指令
  decodeAll() {
    // 验证文件头
    this.validateHeader();
    
    // 读取指令数量
    const instructionCount = this.readInt32();
    const instructions = [];
    
    // 解码所有指令
    for (let i = 0; i < instructionCount; i++) {
      const instruction = this.decodeInstruction();
      if (instruction) {
        instructions.push(instruction);
      }
    }
    
    return instructions;
  }
}
```

## 5.3 虚拟机核心实现

### 5.3.1 虚拟机基础结构

```javascript
class VM {
  constructor() {
    this.registers = [];         // 寄存器数组
    this.instructions = [];      // 指令序列
    this.ip = 0;                 // 指令指针
    this.globalEnv = new Environment(); // 全局环境
    this.currentEnv = this.globalEnv;   // 当前环境
    this.callStack = [];         // 调用栈
    
    // 初始化内置对象和函数
    this.initBuiltins();
  }
  
  // 初始化VM内置对象
  initBuiltins() {
    // 全局对象
    this.globalEnv.define('console', new VMValue('object', {
      log: new VMValue('native-function', (...args) => {
        console.log(...args.map(arg => 
          arg.type === 'object' ? JSON.stringify(arg.value) : arg.value
        ));
        return new VMValue('undefined', undefined);
      })
    }));
    
    // Math对象
    this.globalEnv.define('Math', new VMValue('object', {
      random: new VMValue('native-function', () => {
        return new VMValue('number', Math.random());
      }),
      floor: new VMValue('native-function', (x) => {
        return new VMValue('number', Math.floor(x.toNumber()));
      }),
      // 其他Math方法...
    }));
  }
  
  // 加载字节码
  loadBytecode(bytecode) {
    const decoder = new VMDecoder(bytecode);
    this.instructions = decoder.decodeAll();
    this.ip = 0;
  }
  
  // 运行加载的字节码
  run() {
    while (this.ip < this.instructions.length) {
      const instruction = this.instructions[this.ip];
      
      // 执行当前指令
      this.executeInstruction(instruction);
      
      // 执行END指令或者IP超出范围时停止
      if (instruction.opcode === 0xFF || this.ip >= this.instructions.length) {
        break;
      }
    }
  }
  
  // 执行单条指令
  executeInstruction(instruction) {
    const opcode = instruction.opcode;
    const operands = instruction.operands;
    
    switch (opcode) {
      case 0x00: // NOP
        this.ip++;
        break;
        
      case 0x01: // LOAD_CONST
        {
          const regIdx = operands[0];
          const value = operands[1];
          
          // 根据常量类型创建VMValue
          let vmValue;
          if (typeof value === 'number') {
            vmValue = new VMValue('number', value);
          } else if (typeof value === 'string') {
            vmValue = new VMValue('string', value);
          } else if (typeof value === 'boolean') {
            vmValue = new VMValue('boolean', value);
          } else if (value === null) {
            vmValue = new VMValue('null', null);
          } else if (value === undefined) {
            vmValue = new VMValue('undefined', undefined);
          }
          
          this.registers[regIdx] = vmValue;
          this.ip++;
        }
        break;
        
      case 0x02: // LOAD_VAR
        {
          const regIdx = operands[0];
          const varName = operands[1];
          
          // 从环境记录中获取变量值
          const value = this.currentEnv.get(varName);
          this.registers[regIdx] = value;
          this.ip++;
        }
        break;
        
      case 0x03: // STORE_VAR
        {
          const varName = operands[0];
          const regIdx = operands[1];
          
          // 将寄存器中的值存储到变量
          const value = this.registers[regIdx];
          
          // 如果变量已存在则更新，否则在当前环境中定义
          if (!this.currentEnv.set(varName, value)) {
            this.currentEnv.define(varName, value);
          }
          
          this.ip++;
        }
        break;
        
      // ... 实现其他指令 ...
      
      case 0xFF: // END
        // 程序结束
        break;
        
      default:
        throw new Error(`未知指令：0x${opcode.toString(16)}`);
    }
  }
}
```

### 5.3.2 算术和逻辑指令实现

```javascript
// 在executeInstruction方法中添加
case 0x10: // ADD
  {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    let result;
    if (left.isString() || right.isString()) {
      // 字符串连接
      result = new VMValue('string', left.toString() + right.toString());
    } else {
      // 数值相加
      result = new VMValue('number', left.toNumber() + right.toNumber());
    }
    
    this.registers[resultReg] = result;
    this.ip++;
  }
  break;

case 0x11: // SUB
  {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = new VMValue('number', left.toNumber() - right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  break;

case 0x12: // MUL
  {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = new VMValue('number', left.toNumber() * right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  break;

case 0x13: // DIV
  {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    const result = new VMValue('number', left.toNumber() / right.toNumber());
    this.registers[resultReg] = result;
    this.ip++;
  }
  break;

// ... 其他算术和逻辑指令 ...
```

### 5.3.3 比较和条件跳转指令

```javascript
// 在executeInstruction方法中添加
case 0x20: // EQ (==)
  {
    const resultReg = operands[0];
    const leftReg = operands[1];
    const rightReg = operands[2];
    
    const left = this.registers[leftReg];
    const right = this.registers[rightReg];
    
    // 非严格相等
    let equal = false;
    
    if (left.type === right.type) {
      equal = left.value == right.value;
    } else if (left.isNumber() && right.isString()) {
      equal = left.value == Number(right.value);
    } else if (left.isString() && right.isNumber()) {
      equal = Number(left.value) == right.value;
    }
    
    this.registers[resultReg] = new VMValue('boolean', equal);
    this.ip++;
  }
  break;

case 0x30: // JUMP
  {
    const targetIp = operands[0];
    this.ip = targetIp;
  }
  break;

case 0x31: // JUMP_IF_TRUE
  {
    const condReg = operands[0];
    const targetIp = operands[1];
    
    const condition = this.registers[condReg];
    
    // JavaScript真值判断
    let isTruthy = false;
    if (condition.isBoolean()) {
      isTruthy = condition.value;
    } else if (condition.isNumber()) {
      isTruthy = condition.value !== 0;
    } else if (condition.isString()) {
      isTruthy = condition.value !== '';
    } else if (condition.isObject() || condition.isFunction()) {
      isTruthy = true;
    }
    
    if (isTruthy) {
      this.ip = targetIp;
    } else {
      this.ip++;
    }
  }
  break;

case 0x32: // JUMP_IF_FALSE
  {
    const condReg = operands[0];
    const targetIp = operands[1];
    
    const condition = this.registers[condReg];
    
    // JavaScript假值判断
    let isFalsy = false;
    if (condition.isBoolean()) {
      isFalsy = !condition.value;
    } else if (condition.isNumber()) {
      isFalsy = condition.value === 0;
    } else if (condition.isString()) {
      isFalsy = condition.value === '';
    } else if (condition.isNull() || condition.isUndefined()) {
      isFalsy = true;
    }
    
    if (isFalsy) {
      this.ip = targetIp;
    } else {
      this.ip++;
    }
  }
  break;
```

### 5.3.4 函数调用和返回

```javascript
// 函数定义指令
case 0x50: // DEF_FUNC
  {
    const resultReg = operands[0];
    const funcName = operands[1];
    const paramCount = operands[2];
    const bodyIp = operands[3];
    // 新增：参数名。没有它，"参数按什么名字绑定"只能靠引擎猜（见下方 CALL 的注释）
    const paramNames = String(operands[4] ?? '').split(',').filter(Boolean);
    
    // 捕获当前环境：这一行是闭包语义的全部来源
    const func = new VMFunction(funcName, paramCount, bodyIp, this.currentEnv, paramNames);
    this.registers[resultReg] = new VMValue('function', func);
    this.ip++;
  }
  break;

// 函数调用指令
case 0x33: // CALL
  {
    const resultReg = operands[0];
    const funcReg = operands[1];
    const argCount = operands[2];
    const args = [];
    
    // 收集参数
    for (let i = 0; i < argCount; i++) {
      args.push(this.registers[operands[3 + i]]);
    }
    
    const funcValue = this.registers[funcReg];
    
    if (funcValue.isFunction()) {
      const func = funcValue.value;
      
      if (typeof func === 'function') {
        // 原生JavaScript函数
        const result = func(...args);
        this.registers[resultReg] = result;
        this.ip++;
      } else {
        // VM函数
        // 保存当前执行上下文。
        // registers 必须一起保存：函数体里的 R0..Rn 是"这一帧"的临时值，
        // 若和调用者共用同一个寄存器数组，被调用者的中间结果会覆盖调用者尚未用完的值。
        // 经典症状：n * factorial(n-1) 被算成 2^n。
        this.callStack.push({
          ip: this.ip + 1,
          env: this.currentEnv,
          resultReg: resultReg,
          registers: this.registers,
        });
        this.registers = [];              // 新帧使用干净的寄存器堆
        
        // 创建新的函数执行环境，父链指向"创建该函数时捕获的环境"
        const functionEnv = new Environment(func.capturedEnv || this.globalEnv);
        
        // 按名绑定参数（名字来自 DEF_FUNC 的参数名列表）
        const names = func.paramNames ?? [];
        for (let i = 0; i < Math.min(func.paramCount, args.length); i++) {
          functionEnv.define(names[i] ?? `arg${i}`, args[i]);
        }
        
        this.currentEnv = functionEnv;
        this.ip = func.instructionPointer;
      }
    } else {
      throw new Error(`尝试调用非函数值: ${funcValue.type}`);
    }
  }
  break;

// 函数返回指令
case 0x34: // RETURN
  {
    // 第一个操作数是标志位：1 = 后面跟返回值寄存器，0 = 返回 undefined。
    // 注意它已经在解码阶段读进 operands 了，这里不能再去字节流里 readByte()——
    // 那是"解码器已经把流推进过了"的经典双读 bug。
    let returnValue = new VMValue('undefined', undefined);
    if (operands[0] === 1) {
      returnValue = this.registers[operands[1]];
    }
    
    if (this.callStack.length > 0) {
      const callContext = this.callStack.pop();
      this.ip = callContext.ip;
      this.currentEnv = callContext.env;
      this.registers = callContext.registers;   // 还原调用者的寄存器堆
      
      this.registers[callContext.resultReg] = returnValue;
    } else {
      // 主程序返回，结束执行
      this.ip = this.instructions.length;
    }
  }
  break;
```

### 5.3.5 三个"看起来对、跑起来错"的实现细节

上面这段 CALL/RETURN 里藏着三个坑，它们都有相同的特点：**单测如果只测"
返回值对不对"，很容易漏掉；一旦测递归，就立刻现形**。

1. **参数按名绑定，而不是按位置猜。**
   早期实现用 `['x','y','z']` 硬编码绑定参数，于是 `function f(n)` 的 `n` 被绑到 `x`，
   函数体里 `LOAD_VAR n` 永远是 `undefined`——表现是递归深度无限增长。
   修法是把参数名写进 `DEF_FUNC` 的字节码里，调用时按名字 `define`。

2. **寄存器是"每帧一份"，不是全局一份。**
   函数体里的 `R0..Rn` 只服务这一帧的临时值。若调用者和被调用者共用一个寄存器数组，
   被调用者的 `LOAD_VAR R4` 会覆盖调用者的 `R4`，
   最终 `n * factorial(n-1)` 会被算成 `2^n`（每个栈帧都乘同一个数）。

3. **`RETURN` 的标志位在操作数里，不在字节流里。**
   解码器已经把"有没有返回值"读进 `operands[0]`，
   执行时若再去 `readByte()`，读到的是下一条指令的操作码——
   主程序看起来还能跑，函数一多就错乱。

`code/chapter04` 的编译器与 `code/chapter05` 的解释器都已按这三条修正，
`code/chapter05/test_bytecode/factorial.jsvmp` 是专门守住它们的回归样本。

站点版 `site/src/vm/` 是**另一套**实现：它的寄存器与栈帧、参数绑定在
`site/src/vm/vm.ts` 的 `Env`/`makeFrame` 里，`RETURN` 直接取寄存器
（`site/src/vm/isa.ts` 的签名只有 `reg src` 一个操作数，没有标志位）。
所以上面这三条讲的是 `code/` 版与本章代码的写法；把它当作"通用陷阱清单"去读站点代码，
比逐行对照更正更有意义。

### 5.3.6 对象和数组操作

```javascript
// 创建对象
case 0x40: // NEW_OBJECT
  {
    const resultReg = operands[0];
    this.registers[resultReg] = new VMValue('object', {});
    this.ip++;
  }
  break;

// 创建数组
case 0x41: // NEW_ARRAY
  {
    const resultReg = operands[0];
    const length = operands[1];
    this.registers[resultReg] = new VMValue('object', new Array(length));
    this.ip++;
  }
  break;

// 获取属性
case 0x42: // GET_PROP
  {
    const resultReg = operands[0];
    const objReg = operands[1];
    const propReg = operands[2];
    
    const obj = this.registers[objReg];
    const prop = this.registers[propReg];
    
    if (!obj.isObject() && !obj.isFunction()) {
      throw new Error(`尝试获取非对象的属性: ${obj.type}`);
    }
    
    const propName = prop.toString();
    const value = obj.value[propName];
    
    this.registers[resultReg] = value !== undefined
      ? value
      : new VMValue('undefined', undefined);
    
    this.ip++;
  }
  break;

// 设置属性
case 0x43: // SET_PROP
  {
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
    obj.value[propName] = value;
    
    this.ip++;
  }
  break;

// 获取数组元素
case 0x44: // GET_ELEMENT
  {
    const resultReg = operands[0];
    const arrReg = operands[1];
    const idxReg = operands[2];
    
    const arr = this.registers[arrReg];
    const idx = this.registers[idxReg];
    
    if (!arr.isObject() || !Array.isArray(arr.value)) {
      throw new Error(`尝试获取非数组的元素: ${arr.type}`);
    }
    
    const index = idx.toNumber();
    const value = arr.value[index];
    
    this.registers[resultReg] = value !== undefined
      ? value
      : new VMValue('undefined', undefined);
    
    this.ip++;
  }
  break;

// 设置数组元素
case 0x45: // SET_ELEMENT
  {
    const arrReg = operands[0];
    const idxReg = operands[1];
    const valueReg = operands[2];
    
    const arr = this.registers[arrReg];
    const idx = this.registers[idxReg];
    const value = this.registers[valueReg];
    
    if (!arr.isObject() || !Array.isArray(arr.value)) {
      throw new Error(`尝试设置非数组的元素: ${arr.type}`);
    }
    
    const index = idx.toNumber();
    arr.value[index] = value;
    
    this.ip++;
  }
  break;
```

### 5.3.7 作用域管理

```javascript
// 进入作用域
case 0x52: // ENTER_SCOPE
  {
    // 创建新的环境记录，父环境为当前环境
    this.currentEnv = new Environment(this.currentEnv);
    this.ip++;
  }
  break;

// 退出作用域
case 0x53: // EXIT_SCOPE
  {
    // 恢复到父环境
    if (this.currentEnv.parent) {
      this.currentEnv = this.currentEnv.parent;
    }
    this.ip++;
  }
  break;

// 创建闭包
case 0x51: // CREATE_CLOSURE
  {
    const resultReg = operands[0];
    const captureCount = operands[1];
    
    // 获取要捕获的变量列表
    const capturedVars = [];
    for (let i = 0; i < captureCount; i++) {
      capturedVars.push(operands[2 + i]);
    }
    
    // 创建闭包环境
    const closureEnv = new Environment(this.currentEnv);
    
    // 捕获当前环境中的变量
    for (const varName of capturedVars) {
      const value = this.currentEnv.get(varName);
      closureEnv.define(varName, value);
    }
    
    // 函数对象来自上一条 DEF_FUNC 指令的产物（它已经事先捕获了当时的当前环境）
    const funcObj = this.registers[resultReg].value;
    
    // 派生闭包：只替换父环境，函数本体（参数、起始地址、局部变量表）原样继承
    const closure = VMFunction.createClosure(funcObj, closureEnv);
    this.registers[resultReg] = new VMValue('function', closure);
    
    this.ip++;
  }
  break;
```

注意 `closureEnv` 的父环境是 `this.currentEnv`（执行 `CREATE_CLOSURE` 那一刻的环境），
**不是**声明函数时的环境。两者在"函数被定义在块里、又在块外被调用"时会出现差异——
`let` 的块级作用域让前者的行为符合直觉，`var` 则不会。本书第 2 章的"AST 改写沙盒"里的
作用域舞台就是为了把这条差异画出来。

## 5.4 异常处理实现

处理JavaScript的try-catch-finally结构需要特殊的异常处理机制：

```javascript
// 在VM类中添加异常处理相关属性
this.exceptionHandlers = []; // 异常处理程序栈
this.currentException = null; // 当前异常

// try块开始
case 0x35: // TRY_START
  {
    const catchLabel = operands[0];
    
    // 将异常处理程序入栈
    this.exceptionHandlers.push({
      catchIp: catchLabel,
      callStackDepth: this.callStack.length
    });
    
    this.ip++;
  }
  break;

// try块结束
case 0x36: // TRY_END
  {
    // 弹出最近的异常处理程序
    this.exceptionHandlers.pop();
    this.ip++;
  }
  break;

// catch块
case 0x37: // CATCH
  {
    const errorReg = operands[0];
    
    // 将当前异常存储到寄存器中
    this.registers[errorReg] = this.currentException;
    this.currentException = null;
    
    this.ip++;
  }
  break;

// 抛出异常
case 0x38: // THROW
  {
    const errorReg = operands[0];
    this.currentException = this.registers[errorReg];
    
    if (this.exceptionHandlers.length > 0) {
      // 获取最近的异常处理程序
      const handler = this.exceptionHandlers[this.exceptionHandlers.length - 1];
      
      // 恢复调用栈到异常处理程序所在的层级
      while (this.callStack.length > handler.callStackDepth) {
        this.currentEnv = this.callStack.pop().env;
      }
      
      // 跳转到catch块
      this.ip = handler.catchIp;
    } else {
      // 未捕获的异常
      throw new Error(`未捕获的异常: ${this.currentException.toString()}`);
    }
  }
  break;
```

## 5.5 与JavaScript环境交互

为了让VM能够调用JavaScript原生API，我们需要实现一个桥接机制：

```javascript
// 在VM类中添加桥接方法
bridgeToNative(vmFunc) {
  return (...args) => {
    // 将JavaScript参数转换为VM值
    const vmArgs = args.map(arg => {
      if (typeof arg === 'number') {
        return new VMValue('number', arg);
      }
      if (typeof arg === 'string') {
        return new VMValue('string', arg);
      }
      if (typeof arg === 'boolean') {
        return new VMValue('boolean', arg);
      }
      if (arg === null) {
        return new VMValue('null', null);
      }
      if (arg === undefined) {
        return new VMValue('undefined', undefined);
      }
      if (typeof arg === 'object') {
        return new VMValue('object', arg);
      }
      if (typeof arg === 'function') {
        return new VMValue('native-function', arg);
      }
    });
    
    // 调用VM函数
    const result = vmFunc.call(null, ...vmArgs);
    
    // 将VM值转换回JavaScript值
    if (result.isNumber() || result.isString() || result.isBoolean()) {
      return result.value;
    }
    if (result.isNull()) {
      return null;
    }
    if (result.isUndefined()) {
      return undefined;
    }
    if (result.isObject()) {
      return result.value;
    }
    
    return undefined;
  };
}

// 提供从VM向外部暴露函数的方法
exposeFunction(name, vmFunc) {
  if (!vmFunc.isFunction()) {
    throw new Error('只能暴露函数类型');
  }
  
  // 创建桥接函数
  const bridgedFunc = this.bridgeToNative(vmFunc.value);
  
  // 将函数添加到全局对象
  global[name] = bridgedFunc;
  return bridgedFunc;
}
```

## 5.6 完整的虚拟机实现

把前面各节拼起来，一台可用的虚拟机至少要有五个部分：

| 部分 | 职责 | 本书实现（`site/src/vm/vm.ts`） |
| --- | --- | --- |
| 取指 / 译码 | `pc` 指向当前指令，按定义取操作数 | `step()` 取 `program.code[pc]`，`pc++` |
| 执行 | 按操作码分派到具体语义 | `switch (instr.name)` 分支 |
| 帧管理 | 调用时压栈，返回时把结果写回调用者的目标寄存器 | `makeFrame()` / `frames.pop()` / `dstReg` |
| 环境链 | 变量查找沿 `parent` 向外 | `Env { vars, parent }` + `lookup / assign` |
| 控制台桥接 | `console.log` 等内置对象映射到宿主 | `VMHost.console.log` → `output` 数组 |

一段能自检的"最小可运行"示例（可以直接复制进浏览器的控制台，配合 `site/` 的模块一起跑）：

```javascript
import { compile } from './vm/compiler';
import { VM } from './vm/vm';

const program = compile('let a = 1; let b = a + 2; console.log(b);');
const vm = new VM(program);

// 逐条执行，直到停机；每步之后都可以读 snapshot() 检查状态
while (!vm.isHalted()) {
  const r = vm.step();              // r.state: pc / regs / frames / vars / output …
  console.log(r.narrative);         // 这一条指令做了什么，已翻译成一句人话
}
```

`code/chapter05/` 里另有一份 Node 版本的完整实现（含测试字节码与运行示例），
接口与上面这份一致：`compile → VM.step → snapshot`。

## 5.7 性能优化考虑

虚拟机解释执行通常比原生JavaScript执行慢很多，我们可以考虑以下优化技术：

1. **指令缓存**：将频繁执行的指令序列缓存起来
2. **寄存器优化**：减少寄存器分配和访问的开销
3. **内联缓存**：缓存属性查找的结果
4. **即时编译(JIT)**：将热点代码编译为原生代码执行
5. **优化内存分配**：减少对象创建和垃圾收集的开销

## 5.8 项目实践：实现一个简单的虚拟机解释器

本节我们将实现一个简单的虚拟机解释器，可以执行第 4 章中生成的 VM 指令。

`code/chapter05/` 里是 Node 版本的完整实现，模块划分如下：

```
code/chapter05/
├── src/
│   ├── vmValue.js        # 装箱值（对应 5.1.2 的值表示）
│   ├── environment.js    # 作用域链（对应 5.1.2 的环境记录）
│   ├── vmFunction.js     # 函数对象与闭包
│   ├── decoder.js        # 5.2 的指令解码器
│   ├── assembler.js      # 与 decoder 对称的汇编器，测试里用于构造字节码
│   └── vm.js             # 5.3 的虚拟机核心（取指、执行、调用栈）
├── examples/             # 可运行的示例：基本运算、对象、递归、编译+执行
└── test_bytecode/        # 测试用字节码
```

第 5 章还有一份**文本汇编器**（`src/assembler.js`），用来手写一小段指令并直接执行，
它把"指令长什么样"从反汇编视图变成可以自己编辑的东西：

```asm
LOAD_CONST r0, 5
LOAD_CONST r1, 7
ADD r2, r0, r1
LOAD_CONST r3, "7 + 5 = "
ADD r4, r3, r2
LOAD_VAR r5, console
LOAD_CONST r6, log
GET_PROP r7, r5, r6
CALL r8, r7, 1, r4
END
```

约定：寄存器写 `rN`；字符串常量带引号（不带引号的裸词按字符串处理）；
标签写 `:name` 或 `name:` 都行；`RETURN r2` 表示有返回值，单写 `RETURN` 表示返回 undefined。
汇编器与解码器共用 `code/shared/bytecode-format.js`，所以"汇编 → 解码 → 执行"是同一条闭环，
`node --test test/assembler.test.js` 会从汇编文本一路验到输出。

跑一遍完整流程（编译 `examples/factorial.js` 的等价源码 → 写字节码 → 解码执行）：

```bash
cd code/chapter05
npm install
node examples/compile-and-run.js    # 编译并立即执行
node examples/factorial.js          # 执行现成的字节码
npm test                            # 指令解码 / 执行语义测试
```

浏览器里的同一台虚拟机就是本章嵌入的"虚拟机单步调试器"和"三维虚拟机"：
`site/src/vm/vm.ts` 与 `code/chapter05/src/vm.js` 都遵循"寄存器 + 实参栈 + 环境链 + 调用栈"这套结构，
差异只在调用约定（书里的内联实参 vs 站点的实参栈）。

## 5.9 总结

在本章中，我们实现了JSVMP的虚拟机解释器，它能够执行由编译器生成的VM指令。虚拟机包含了指令解码器、寄存器管理、内存管理、环境记录等核心组件，实现了各种指令的解释执行，包括算术运算、条件判断、函数调用、对象操作等。

虚拟机能够有效地执行编译后的JavaScript代码，实现了JSVMP的完整执行环境。不过，由于是解释执行，性能上会有一定损失。在下一章中，我们将探讨如何为JSVMP添加代码混淆和反调试保护机制，进一步提高代码的安全性。 