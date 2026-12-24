# 第6章：代码混淆与保护

在前面的章节中，我们已经实现了基本的JSVMP系统，包括代码分析、指令集设计、代码转换和虚拟机解释器。本章将重点介绍如何通过混淆和保护技术增强JSVMP的安全性，使其更难被逆向分析和破解。

## 6.1 代码混淆技术概述

代码混淆是一种通过改变代码的结构和表现形式，但保持功能不变的技术。在JSVMP中，我们可以在多个层面应用混淆：

1. **指令级混淆**：修改指令编码、增加冗余指令
2. **控制流混淆**：打乱基本块顺序、插入虚假分支
3. **数据混淆**：常量加密、动态解密
4. **标识符混淆**：变量名、函数名替换

### 6.1.1 混淆的目标与挑战

混淆技术主要解决以下问题：

1. **静态分析防护**
   - 阻止反编译和反汇编
   - 增加代码理解难度
   - 隐藏程序逻辑和算法

2. **动态分析防护**
   - 防止调试器附加
   - 检测运行时环境
   - 保护执行流程

3. **代码完整性保护**
   - 防止代码被修改
   - 防止代码被注入
   - 防止代码被提取

### 6.1.2 混淆技术的局限性

1. **性能开销**
   - 指令解释开销
   - 解密运算开销
   - 内存占用增加

2. **兼容性问题**
   - 浏览器差异
   - JavaScript引擎特性
   - 第三方库兼容

3. **维护难度**
   - 调试复杂度增加
   - 错误定位困难
   - 代码可读性降低

## 6.2 VM级别的保护措施

### 6.2.1 反调试技术

1. **开发者工具检测**
```javascript
function detectDevTools() {
    const threshold = 100;
    const start = performance.now();
    debugger;
    const end = performance.now();
    return (end - start) > threshold;
}
```

2. **断点检测**
- 检测执行时间异常
- 检测调用栈深度
- 检测函数执行上下文

3. **时间差异检测**
- 监控函数执行时间
- 检测系统时间异常
- 使用多重时间源

4. **堆栈跟踪检测**
- 分析Error.stack
- 检测调用链完整性
- 验证函数调用顺序

### 6.2.2 环境完整性保护

1. **代码完整性校验**
```javascript
function verifyCodeIntegrity(code, signature) {
    const hash = calculateHash(code);
    return verifySignature(hash, signature);
}
```

2. **运行时环境检测**
- 检测浏览器特性
- 验证DOM环境
- 检测模拟器

3. **内存布局随机化**
- 动态重定位代码
- 随机化数据存储
- 混淆内存结构

## 6.3 指令混淆实现

### 6.3.1 动态指令编码

1. **指令格式动态变化**
```
原始指令格式：
[opcode][operand1][operand2]

混淆后可能的格式：
[key][encrypted_opcode][padding][encrypted_operand1][encrypted_operand2]
```

2. **操作码映射表**

映射表必须是一个**置换**：每个原始操作码都被换成一个新值，且两两不重复——否则解码时就分不清
哪个字节是哪个指令。做法是先用固定种子的伪随机数发生器打出候选值，遇到重复就重掷，直到整张表铺开：

```javascript
// site/src/vm/obfuscate.ts 里的实现（节选）
export function buildKey(seed, options) {
  const next = rng(seed);                   // mulberry32，同一种子 → 同一张表
  const opcodeMap = {};
  const opcodeInv = {};
  const used = new Set();
  for (const op of Object.values(OP_BY_NAME)) {
    let mapped;
    do {                                    // 重掷到不冲突为止
      mapped = Math.floor(next() * 0x100) & 0xff;
    } while (used.has(mapped));
    used.add(mapped);
    opcodeMap[op.code] = mapped;            // 写盘用这张
    opcodeInv[mapped] = op.code;            // 运行时的解码表
  }
  return { seed, opcodeMap, opcodeInv, /* … */ };
}
```

以种子 1337 为例，`LOAD_CONST(0x01)` 被换成 `0x30`、`STORE_VAR(0x03)` 被换成 `0xA4`、
`ADD(0x10)` 被换成 `0x61`。换一张种子，整张表重排；但**解码器手里必须有同一张反表**。
所以真正的产品不会把表明摆着放进代码，而是把它拆散、用若干常量拼出来，或在运行时分几步算出来。

3. **多态指令实现**
- 等价指令替换
- 指令组合变换
- 随机填充指令

### 6.3.2 控制流混淆

1. **基本块切分与重组**
```
原始代码块：
A -> B -> C -> D

混淆后：
A -> X -> C -> Y -> B -> D
其中X、Y为虚假块
```

2. **虚假分支注入**
```javascript
// 原始代码
function calculate(x) {
    return x * 2;
}

// 混淆后
function calculate(x, seed) {
    if (absurdPredicate(seed, x)) {   // 真值对给定的 seed/x 恒定，但读代码的人看不出来
        x = transform1(x);
    } else {
        x = transform2(x);
    }
    return x;
}

// 两个分支必须都把 x 变成同一个值，否则语义就变了。
// 一个真实可用的形态：分支选择由"输入本身编码的种子"决定。
function absurdPredicate(seed, x) {
    const h = (seed * 1103515245 + 12345) >>> 0;
    return ((h ^ (x | 0)) & 1) === (h & 1);   // 对同一次调用是确定值
}
```

注意最后一句：**虚假分支的两个出口必须等价**。真实混淆器在插入分支时，
会给两支都写上"把 x 变成正确值"的代码，只是路径不同。如果两支结果不一致，程序会随机出错——
这是很多自研混淆器上线后"偶发 bug"的真实来源。本书的混淆实验室里，`NOP 注入`
可以直观地展示"结构变了、语义没变"，而虚假分支属于进阶练习。

## 6.4 数据保护机制

### 6.4.1 字符串加密

1. **动态解密机制**
```javascript
const encryptedStrings = {
    's1': encrypt('hello'),
    's2': encrypt('world')
};

function getString(key) {
    return decrypt(encryptedStrings[key]);
}
```

2. **分段加密存储**
- 字符串分片存储
- 动态重组算法
- 解密时间分散

### 6.4.2 常量保护

1. **常量分解与合成**
```javascript
// 原始常量
const KEY = 12345;

// 混淆后
const KEY = ((x * 17 + 23) ^ 0xFFFF) >>> 2;
```

2. **白盒加密**
- 查表替换
- 随机置换
- 代数混淆

## 6.5 反逆向分析技术

### 6.5.1 代码防提取

1. **代码完整性校验**
```javascript
class CodeVerifier {
    constructor(code) {
        this.code = code;
        this.checksum = this.calculateChecksum();
    }

    verify() {
        return this.checksum === this.calculateChecksum();
    }
}
```

2. **内存布局保护**
- 代码段加密
- 数据段混淆
- 动态重定位

### 6.5.2 运行时保护

1. **执行流程保护**
- 控制流平坦化
- 代码块乱序
- 虚假跳转注入

2. **关键算法保护**
- 算法分片
- 动态重组
- 时间延迟

## 6.6 实现JSVMP的混淆器

### 6.6.1 混淆器架构

混淆器的本质是"一串可逆变换的串联"，每个变换吃进一份字节码、吐出另一份，钥匙（key）贯穿其中：

```javascript
// 真实实现见 site/src/vm/obfuscate.ts，这里是把它的骨架抽出来
class VMObfuscator {
  constructor(seed, options) {
    this.key = buildKey(seed, options);   // 操作码表 / 操作数密钥 / 常量密钥
    this.steps = [];
  }

  use(step) { this.steps.push(step); return this; }

  /** 只做"编码"方向的全部变换 */
  process(program) {
    return this.steps.reduce((p, step) => step.forward(p, this.key), program);
  }

  /** 反向：解码器用同一把钥匙把指令流还原 */
  restore(wire) {
    return this.steps.reduceRight((p, step) => step.backward(p, this.key), wire);
  }
}
```

本书实现的四个变换（每一项都可以单独关掉，便于对比效果）：

| 变换 | 做了什么 | 代价 |
| --- | --- | --- |
| 操作码重映射 | 按种子置换整张操作码表 | 每条指令解码时多一次表查 |
| 操作数加密 | 操作数 `a` 与 `key + i*17` 异或 | 每条指令多一次异或 |
| 常量加密 | 字符串/数字哈希成 32 位整数，存进掩码池 | 每次取常量多一次解掩码 |
| NOP 注入 | 在合法指令间插入空指令，并**重映射所有跳转目标** | 指令变多、偏移全变 |

最后一项的关键不是"插入 NOP"，而是插入之后**跳转目标必须跟着挪**：
混淆器在生成新指令流的同时维护一张 `旧下标 → 新下标` 的映射，把每条 `JUMP`/`JUMP_IF_FALSE`
的 `addr` 操作数按新下标改写。漏掉这一步，一次跳转就会落到半条指令上。

### 6.6.2 实测：混淆只改变形态，不改变语义

这是可以验证的，不是口号。以一段计算斐波那契的源码为例（种子 1337、四层全开、NOP 密度 50%）：

```javascript
function fib(n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}
console.log(fib(6));
```

实测结果（`site/src/vm/animate.test.ts` 有对应的自动化断言，数字被测试锁住）：

| 指标 | 原始 | 混淆后 |
| --- | --- | --- |
| 指令条数 | 34 | 52（其中 18 条是 NOP） |
| 编码长度 | 204 字节（帧式） | 171 字节（扁平写盘布局） |
| 字节熵 | 4.00 bit/byte | 4.65 bit/byte |
| 执行步数 | 306 | 448 |
| 输出 | `8` | `8` |
| 还原后执行 | — | `8`（与原程序一致） |

> 混淆后的"编码长度"反而变小了：这里比较的是两套不同布局——原始列是编码器产出的帧式字节，
> 混淆列是"写盘用"的扁平布局（操作码 + 操作数个数 + 操作数），省略了帧长与类型位串。
> 真正上线时需要统一成同一种布局才有可比性；这一点在 `site/src/vm/obfuscate.ts` 的注释里也有标注。

字节熵上升、指令变长、步数变多，但**输出不变**——这就是"混淆"与"加密"的关键差别：
加密的目标是让没有钥匙的人看不了，混淆的目标是让没有钥匙的人**读不懂**，而两者的钥匙都必须留在执行端。

### 6.6.2 混淆流程

1. **预处理阶段**
   - 代码解析
   - AST生成
   - 依赖分析

2. **转换阶段**
   - 指令混淆
   - 控制流变换
   - 数据保护

3. **后处理阶段**
   - 代码生成
   - 完整性校验
   - 性能优化

### 6.6.3 配置与优化

1. **混淆配置**

配置项要和实现一一对上，否则只是文档幻觉。本书实现实际支持的开关如下：

```javascript
const options = {
  remapOpcode: true,      // 操作码重映射
  encryptOperands: true,  // 操作数异或加密
  encryptPool: true,      // 常量加密
  // NOP 注入是结构变换，另有参数：injectNops(program, density, seed)
};
const key = buildKey(/* seed */ 1337, options);
const wire = encodeWithKey(program, key);   // 写给"外部"看的字节形态
```

像 `watermarkLevel`、`stringEncryption: 'aes'` 这类工业级配置属于完整产品的范畴，本书没有实现，
也不会在示例代码里假装实现了。想加，可以作为练习：在 `obfuscate.ts` 里新增一个变换，
并为它写一个"还原后输出不变"的测试。

2. **性能优化建议**
   - 选择性混淆
   - 缓存优化
   - 延迟解密
   - 按需加载

## 6.7 小结

本章介绍了JSVMP系统中的代码混淆与保护技术，包括：

1. 多层次的混淆策略
2. 反调试与环境保护
3. 指令和控制流混淆
4. 数据加密与保护
5. 反逆向分析技术

这些技术共同构建了一个完整的代码保护体系，能够有效提高JavaScript代码的安全性。在实际应用中，应根据具体需求和性能要求，合理选择和组合这些保护措施。 