# 第3章：设计虚拟机指令集

本章我们将深入探讨JSVMP虚拟机的指令集设计。指令集是虚拟机的核心，它定义了虚拟机能够执行的所有操作。一个设计良好的指令集不仅能够表达JavaScript的所有语义，还应该考虑执行效率、代码大小和保护强度等因素。

## 3.1 指令集设计原则

在设计JSVMP的指令集时，我们需要遵循以下原则：

### 3.1.1 完备性

指令集必须能够表达JavaScript语言的所有特性，包括：

- 基本运算（算术、逻辑、比较等）
- 变量操作（声明、赋值、读取）
- 控制流（条件、循环、异常处理）
- 函数（定义、调用、返回）
- 对象操作（创建、属性访问、方法调用）
- ES6+特性（箭头函数、解构赋值、类等）

### 3.1.2 简洁性

虽然指令集需要完备，但也应力求简洁：

- 避免冗余指令
- 使用通用指令处理相似操作
- 合理组合基本指令实现复杂功能

### 3.1.3 性能考虑

指令设计应考虑执行效率：

- 常见操作应有对应的专用指令
- 减少指令解释的复杂度
- 优化热点路径的指令

### 3.1.4 安全性

作为保护机制，指令设计应增加逆向分析难度：

- 避免直接映射到JavaScript操作
- 引入冗余或混淆指令
- 设计可变指令编码

## 3.2 指令格式设计

为了实现我们的JSVMP，我们需要定义指令的基本格式。一个典型的指令格式可能包含以下部分：

### 3.2.1 基本指令结构

```
+------------------+--------------------+------------------------+
| Opcode (1 byte)  | Operand Size       | Operands (variable)    |
+------------------+--------------------+------------------------+
```

- **Opcode（操作码）**：1字节，标识指令类型
- **Operand Size（操作数大小）**：表示操作数部分的长度
- **Operands（操作数）**：可变长度，包含指令的参数

### 3.2.2 操作数编码

操作数可以有多种类型，我们需要设计编码方式：

1. **常量值（立即数）**：直接编码在指令中的常量
2. **寄存器引用**：引用虚拟机的寄存器
3. **内存地址**：引用栈或堆中的数据
4. **偏移量**：用于控制流指令的跳转

示例编码：

```
+----------+------------+----------------+
| Type (2) | Size (2)   | Value (n)      |
+----------+------------+----------------+
```

- Type: 00=常量, 01=寄存器, 10=内存, 11=偏移
- Size: 操作数占用字节数
- Value: 实际值

### 3.2.3 两套实现采用的两种编码

配套代码里有**两套互不相同的字节布局**，它们服务的目标不同，不要混用：

| | 站点版 `site/src/vm/encoder.ts` | `code/` 版 `code/shared/bytecode-format.js` |
| --- | --- | --- |
| 布局 | 帧式 | 扁平变长 |
| 指令结构 | 操作码 1B + 帧长 1B + 类型位串(LEB) + 每操作数 1B + 帧尾个数 1B | 操作码 1B + 按指令签名逐个写操作数 |
| 类型信息 | 集中成"类型位串"（2 位/操作数 + 终止位） | 隐含在指令签名表里 |
| 操作数宽度 | 一律 1 字节（值先 `& 0xff`） | reg/imm = 1B，addr = 32 位 int，name = int32 长度 + UTF-8 |
| 常量 | 写常量池下标 | 写类型标记 + 值（数字用 f64） |
| 优点 | 帧长自校验、按帧切分不会错位；适合展示"逐字节布局" | 无冗余字段、跳转地址不会因超过 255 条指令而截断；适合真实执行 |

站点加载的字节码由站点自己的编译、编码、解释三段闭环负责；
`code/chapter04 → code/chapter05` 走的是 `code/shared` 那套。**两边不互通**，
也不需要互通——它们是同一个设计的两种取舍，书中用第 3.4 节的指令集把它们统一起来。

一点实用的判断：

- 只想"看清一条指令长什么样" → 用帧式版（站点 §3.6 的实验就是按它渲染的）。
- 想"真的跑一段超过 255 条指令的程序" → 用扁平版（`code/`，地址是 32 位）。
- 帧式版把操作数压到 1 字节，超过 255 条指令时跳转目标会被截断——
  这正是教学版规模受限的原因，也是它只用来做演示的原因。

## 3.3 虚拟机架构概览

在设计指令集之前，我们需要首先确定虚拟机的基本架构：

### 3.3.1 栈式vs寄存器式

虚拟机主要有两种架构：

1. **栈式虚拟机**：
   - 操作数隐式存储在栈上
   - 指令简单，代码紧凑
   - 例如：JVM, CPython VM

2. **寄存器式虚拟机**：
   - 使用显式寄存器存储操作数
   - 指令较长但数量少
   - 通常执行效率更高
   - 例如：Lua VM, Dalvik VM

为了平衡指令大小和执行效率，我们选择基于寄存器的架构，但也利用栈来处理函数调用和复杂表达式。

### 3.3.2 虚拟机组件

我们的JSVMP虚拟机将包含以下核心组件：

1. **寄存器组**：用于存储临时数据和计算结果
2. **操作数栈**：用于处理复杂表达式和参数传递
3. **调用栈**：管理函数调用和返回
4. **堆内存**：存储对象、数组等数据
5. **指令指针**：指向当前执行的指令
6. **环境记录**：存储词法环境和变量值

## 3.4 基本指令类型

下面我们将设计JSVMP的基本指令集，按功能分类：

### 3.4.1 数据操作指令

```
指令名        操作码   说明
-------------------------------
LOAD_CONST    0x01    将常量加载到寄存器
LOAD_VAR      0x02    加载变量值到寄存器
STORE_VAR     0x03    将寄存器值存储到变量
MOVE          0x04    在寄存器之间移动值
```

示例：
```
// 原始代码: let a = 10;
LOAD_CONST R0, 10    // 将常量10加载到寄存器R0
STORE_VAR "a", R0    // 将R0中的值存储到变量a
```

### 3.4.2 算术和逻辑指令

```
指令名        操作码   说明
-------------------------------
ADD           0x10    加法
SUB           0x11    减法
MUL           0x12    乘法
DIV           0x13    除法
MOD           0x14    取余
NEG           0x15    取负
AND           0x16    逻辑与
OR            0x17    逻辑或
NOT           0x18    逻辑非
BIT_AND       0x19    按位与
BIT_OR        0x1A    按位或
BIT_XOR       0x1B    按位异或
BIT_NOT       0x1C    按位取反
SHIFT_LEFT    0x1D    左移
SHIFT_RIGHT   0x1E    右移
SHIFT_URIGHT  0x1F    无符号右移
TYPEOF        0x28    typeof 结果的类型名
```

示例：
```
// 原始代码: let c = a + b;
LOAD_VAR R0, "a"     // 加载变量a到R0
LOAD_VAR R1, "b"     // 加载变量b到R1
ADD R2, R0, R1       // R2 = R0 + R1
STORE_VAR "c", R2    // 将R2中的值存储到变量c
```

### 3.4.3 比较指令

```
指令名        操作码   说明
-------------------------------
EQ            0x20    等于
NE            0x21    不等于
LT            0x22    小于
LE            0x23    小于等于
GT            0x24    大于
GE            0x25    大于等于
STRICT_EQ     0x26    严格等于
STRICT_NE     0x27    严格不等于
```

示例：
```
// 原始代码: if (a < b)
LOAD_VAR R0, "a"     // 加载变量a到R0
LOAD_VAR R1, "b"     // 加载变量b到R1
LT R2, R0, R1        // R2 = (R0 < R1)
JUMP_IF_FALSE R2, label_else  // 如果R2为false，跳转到else分支
```

### 3.4.4 控制流指令

```
指令名        操作码   说明
-------------------------------
JUMP          0x30    无条件跳转
JUMP_IF_TRUE  0x31    条件为真时跳转
JUMP_IF_FALSE 0x32    条件为假时跳转
CALL          0x33    调用函数
RETURN        0x34    从函数返回
TRY_START     0x35    开始try块
TRY_END       0x36    结束try块
CATCH         0x37    捕获异常
THROW         0x38    抛出异常
ARG           0x39    压入实参栈（本实现的调用约定）
CALL_METHOD   0x3A    以对象为 this 调用方法
```

补充说明（与本书配套实现 `site/src/vm/` 对齐）：

- **调用约定**：本书实现先用 `ARG` 逐条把实参压入实参栈，再由 `CALL dst, fn, argc` 一次弹出，
  而不是把实参寄存器内联写进 `CALL` 的操作数。两种约定都能工作，前者让指令长度固定、便于编码，
  后者的指令更短但操作数个数不确定。
- **try / catch**：`TRY_START/TRY_END/CATCH` 在书中给出编码位置，配套教学版只保留指令定义（解码器能认出），
  执行语义留作练习。出于完整性，实现侧对**新增的名称**（`ARG`、`CALL_METHOD`）同样登记在指令表里，保证两边能一一对上。

示例：
```
// 原始代码: 
// if (a > b) {
//   max = a;
// } else {
//   max = b;
// }

LOAD_VAR R0, "a"     // 加载变量a到R0
LOAD_VAR R1, "b"     // 加载变量b到R1
GT R2, R0, R1        // R2 = (R0 > R1)
JUMP_IF_FALSE R2, else_label  // 如果R2为false，跳转到else_label
STORE_VAR "max", R0  // max = a
JUMP end_label       // 跳转到结束
else_label:
STORE_VAR "max", R1  // max = b
end_label:
// 继续执行...
```

### 3.4.5 对象和数组操作指令

```
指令名             操作码   说明
------------------------------------
NEW_OBJECT        0x40    创建新对象
NEW_ARRAY         0x41    创建新数组
GET_PROP          0x42    获取对象属性
SET_PROP          0x43    设置对象属性
GET_ELEMENT       0x44    获取数组元素
SET_ELEMENT       0x45    设置数组元素
DELETE_PROP       0x46    删除对象属性
HAS_PROP          0x47    检查属性是否存在
```

`GET_PROP` 与 `GET_ELEMENT` 的区别是语义约定而非机器实现：前者取命名属性（字符串键），
后者按下标读取（把键强制转为无符号整数），越界得 `undefined`。`HAS_PROP` 对应 JavaScript 的 `in` 运算符。

示例：
```
// 原始代码: 
// let obj = { name: "John" };
// obj.age = 30;

NEW_OBJECT R0               // 创建空对象到R0
LOAD_CONST R1, "name"       // 加载属性名到R1
LOAD_CONST R2, "John"       // 加载属性值到R2
SET_PROP R0, R1, R2         // R0[R1] = R2
STORE_VAR "obj", R0         // obj = R0

LOAD_VAR R0, "obj"          // 加载obj到R0
LOAD_CONST R1, "age"        // 加载属性名到R1
LOAD_CONST R2, 30           // 加载属性值到R2
SET_PROP R0, R1, R2         // R0[R1] = R2
```

### 3.4.6 函数和作用域指令

```
指令名             操作码   说明
------------------------------------
DEF_FUNC          0x50    定义函数
CREATE_CLOSURE    0x51    创建闭包
ENTER_SCOPE       0x52    进入作用域
EXIT_SCOPE        0x53    退出作用域
BIND_THIS         0x54    绑定this值
```

示例：
```
// 原始代码:
// function greet(name) {
//   return "Hello, " + name;
// }

DEF_FUNC R0, "greet", 1, @1, "name"  // dst, 名字, 参数个数, 函数体入口, 参数名
                                   //（这是 code/ 版约定；站点版写 DEF_FUNC R0, funcId，函数元数据另存）
STORE_VAR "greet", R0

// @1 开始是函数体（配套实现里由编译器回填这个地址）
@1: ENTER_SCOPE             // 进入函数作用域
    LOAD_CONST R0, "Hello, "
    LOAD_VAR R1, "name"
    ADD R2, R0, R1
    RETURN 1, R2            // 标志位 1 + 返回值寄存器
    EXIT_SCOPE              // 退出函数作用域（RETURN 之后的收尾）

// 没有返回值的函数写成：
//   RETURN 0
```

### 3.4.7 特殊指令

```
指令名             操作码   说明
------------------------------------
NOP               0x00    无操作
DEBUG             0xF0    调试点
CHECK_ENV         0xF1    检查运行环境
OBFUSCATE         0xF2    执行混淆操作
END               0xFF    程序结束
```

## 3.5 指令编码优化

为了提高JSVMP的保护强度，我们可以对指令编码进行以下优化：

### 3.5.1 指令混淆

1. **可变指令长度**：不同指令使用不同长度，增加解析难度
2. **动态操作码映射**：根据上下文动态改变指令的操作码
3. **填充指令**：在有效指令之间插入无效指令
4. **指令重组**：将一个指令拆分为多个，或将多个指令合并为一个

### 3.5.2 指令混淆示例

原始指令序列：
```
LOAD_VAR R0, "a"
LOAD_VAR R1, "b"
ADD R2, R0, R1
STORE_VAR "c", R2
```

混淆后可能变为：
```
NOP
LOAD_VAR R0, "a"
OBFUSCATE
MOVE R3, R0
LOAD_VAR R1, "b"
NOP
ADD R2, R3, R1
DEBUG [dummy data]
STORE_VAR "c", R2
```

### 3.5.3 指令编码多态

为了进一步增加破解难度，我们可以实现指令多态：同一个JavaScript操作可以映射到不同的指令序列。例如，`a + b`可能被编译为：

方案1：
```
LOAD_VAR R0, "a"
LOAD_VAR R1, "b"
ADD R2, R0, R1
```

方案2：
```
LOAD_VAR R0, "b"
LOAD_VAR R1, "a"
SWAP R0, R1
ADD R2, R0, R1
```

方案3：
```
LOAD_VAR R0, "a"
PUSH R0
LOAD_VAR R1, "b"
ADD_STACK R1
POP R2
```

## 3.6 实现指令编码和解码

下面我们实现简单的指令编码和解码方法：

```javascript
// 指令编码器
class InstructionEncoder {
  constructor() {
    this.buffer = [];
  }
  
  // 写入一个字节
  writeByte(value) {
    this.buffer.push(value & 0xFF);
    return this;
  }
  
  // 写入一个32位整数
  writeInt32(value) {
    this.writeByte(value & 0xFF)
        .writeByte((value >> 8) & 0xFF)
        .writeByte((value >> 16) & 0xFF)
        .writeByte((value >> 24) & 0xFF);
    return this;
  }
  
  // 写入一个字符串
  writeString(str) {
    // 写入字符串长度
    this.writeInt32(str.length);
    
    // 写入字符串内容
    for (let i = 0; i < str.length; i++) {
      this.writeByte(str.charCodeAt(i));
    }
    return this;
  }
  
  // 编码一条指令
  encodeInstruction(opcode, ...args) {
    this.writeByte(opcode);
    
    // 根据操作码处理不同的参数
    switch (opcode) {
      case 0x01: // LOAD_CONST
        this.writeByte(args[0]); // 寄存器编号
        // 根据常量类型选择不同的编码方式
        if (typeof args[1] === 'number') {
          this.writeByte(1); // 类型: 数值
          this.writeInt32(args[1]);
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
        this.writeByte(args[0]); // 结果寄存器
        this.writeByte(args[1]); // 左操作数寄存器
        this.writeByte(args[2]); // 右操作数寄存器
        break;
      
      case 0x30: // JUMP
        this.writeInt32(args[0]); // 跳转目标
        break;
      
      case 0x31: // JUMP_IF_TRUE
      case 0x32: // JUMP_IF_FALSE
        this.writeByte(args[0]); // 条件寄存器
        this.writeInt32(args[1]); // 跳转目标
        break;
      
      // ... 其他指令的编码 ...
    }
    
    return this;
  }
  
  // 获取编码后的字节数组
  getBytes() {
    return new Uint8Array(this.buffer);
  }
}

// 指令解码器
class InstructionDecoder {
  constructor(bytes) {
    this.bytes = bytes;
    this.position = 0;
  }
  
  // 读取一个字节
  readByte() {
    if (this.position >= this.bytes.length) {
      throw new Error('读取超出缓冲区范围');
    }
    return this.bytes[this.position++];
  }
  
  // 读取一个32位整数
  readInt32() {
    const b1 = this.readByte();
    const b2 = this.readByte();
    const b3 = this.readByte();
    const b4 = this.readByte();
    return b1 | (b2 << 8) | (b3 << 16) | (b4 << 24);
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
  
  // 解码下一条指令
  decodeNextInstruction() {
    if (this.position >= this.bytes.length) {
      return null;
    }
    
    const opcode = this.readByte();
    const instruction = { opcode };
    
    // 根据操作码解码不同的参数
    switch (opcode) {
      case 0x01: // LOAD_CONST
        instruction.register = this.readByte();
        const type = this.readByte();
        
        switch (type) {
          case 1: // 数值
            instruction.value = this.readInt32();
            break;
          case 2: // 字符串
            instruction.value = this.readString();
            break;
          case 3: // 布尔值
            instruction.value = this.readByte() !== 0;
            break;
          case 4: // null
            instruction.value = null;
            break;
          case 5: // undefined
            instruction.value = undefined;
            break;
        }
        break;
      
      case 0x02: // LOAD_VAR
        instruction.register = this.readByte();
        instruction.varName = this.readString();
        break;
      
      case 0x03: // STORE_VAR
        instruction.varName = this.readString();
        instruction.register = this.readByte();
        break;
      
      case 0x04: // MOVE
        instruction.destReg = this.readByte();
        instruction.sourceReg = this.readByte();
        break;
      
      case 0x10: // ADD (及其他二元操作)
      case 0x11: // SUB
      case 0x12: // MUL
      case 0x13: // DIV
        instruction.resultReg = this.readByte();
        instruction.leftReg = this.readByte();
        instruction.rightReg = this.readByte();
        break;
      
      case 0x30: // JUMP
        instruction.target = this.readInt32();
        break;
      
      case 0x31: // JUMP_IF_TRUE
      case 0x32: // JUMP_IF_FALSE
        instruction.condReg = this.readByte();
        instruction.target = this.readInt32();
        break;
      
      // ... 其他指令的解码 ...
      
      default:
        instruction.raw = [opcode];
        break;
    }
    
    return instruction;
  }
  
  // 解码所有指令
  decodeAll() {
    const instructions = [];
    let instruction;
    
    while ((instruction = this.decodeNextInstruction()) !== null) {
      instructions.push(instruction);
    }
    
    return instructions;
  }
}
```

## 3.7 测试指令编码和解码

下面我们测试上述编码和解码功能：

```javascript
// 测试指令编码和解码
function testInstructionEncoding() {
  // 创建编码器
  const encoder = new InstructionEncoder();
  
  // 编码一组指令（模拟 let c = a + b）
  encoder.encodeInstruction(0x02, 0, 'a')       // LOAD_VAR R0, "a"
         .encodeInstruction(0x02, 1, 'b')       // LOAD_VAR R1, "b" 
         .encodeInstruction(0x10, 2, 0, 1)      // ADD R2, R0, R1
         .encodeInstruction(0x03, 'c', 2);      // STORE_VAR "c", R2
  
  // 获取字节码
  const bytecode = encoder.getBytes();
  console.log('编码后的字节码:', bytecode);
  
  // 创建解码器并解码
  const decoder = new InstructionDecoder(bytecode);
  const instructions = decoder.decodeAll();
  
  // 打印解码后的指令
  console.log('解码后的指令:');
  instructions.forEach((instr, i) => {
    console.log(`指令 ${i}:`, instr);
  });
  
  return { bytecode, instructions };
}

// 运行测试
testInstructionEncoding();
```

## 3.8 总结

在本章中，我们：

1. 讨论了虚拟机指令集设计的基本原则
2. 设计了JSVMP的指令格式和基本指令集
3. 实现了指令的编码和解码
4. 探讨了增强保护强度的指令混淆技术

一个设计良好的指令集是构建高效JSVMP的基础。在下一章中，我们将实现一个将JavaScript代码转换为这些VM指令的编译器。 