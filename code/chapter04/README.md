# 第4章 - JavaScript AST 到 VM 指令的转换器

本项目实现了一个将 JavaScript 代码转换为自定义 VM 指令的编译器，是 JSVMP 开发的核心部分。编译器能够分析 JavaScript 代码的 AST，并为不同的语法结构生成相应的 VM 指令。

## 功能特性

- 解析 JavaScript 代码并生成 AST
- 分析作用域和构建符号表
- 为各种 JavaScript 语法结构生成 VM 指令
- 支持变量声明和赋值
- 支持算术、逻辑和比较运算
- 支持函数定义和调用
- 支持条件语句和循环结构
- 支持对象和数组操作
- 将生成的指令序列序列化为二进制格式

## 与第 5 章共用同一份字节码格式

指令的编码布局由 `code/shared/bytecode-format.js` 唯一定义：第 4 章的 `InstructionEncoder`
与第 5 章的 `VMDecoder` 都从它派生。两章之间的契约由
`node code/shared/format.test.js` 覆盖（编码 → 解码 → 再编码必须逐字节一致）。

改格式时只改 `shared/bytecode-format.js` 的 `SIGNATURES` 表，再跑一次那个测试即可。

## 安装

```bash
# 安装依赖
npm install
```

## 使用方法

### 编译单个文件

```bash
# 将 JavaScript 文件编译为 JSVMP 字节码
node src/index.js examples/factorial.js

# 指定输出文件
node src/index.js examples/factorial.js output.jsvmp
```

### 运行测试

```bash
# 运行所有测试用例
node src/test.js
```

## 目录结构

```
.
├── src/                  # 源代码目录
│   ├── index.js          # 主入口文件
│   ├── astCompiler.js    # AST编译器
│   ├── symbolTable.js    # 符号表实现
│   ├── instructionGenerator.js # 指令生成器
│   ├── encoder.js        # 指令编码器
│   └── test.js           # 测试脚本
├── examples/             # 示例代码
│   └── factorial.js      # 阶乘计算示例
├── test_output/          # 测试输出目录 (自动生成)
├── package.json          # 项目配置文件
└── README.md             # 项目说明
```

## 指令集

编译器生成的指令使用的是前一章设计的虚拟机指令集。主要的指令类别包括：

- **数据操作指令**：LOAD_CONST, LOAD_VAR, STORE_VAR, MOVE
- **算术和逻辑指令**：ADD, SUB, MUL, DIV, MOD, AND, OR, NOT 等
- **比较指令**：EQ, NE, LT, LE, GT, GE, STRICT_EQ, STRICT_NE
- **控制流指令**：JUMP, JUMP_IF_TRUE, JUMP_IF_FALSE, CALL, RETURN 等
- **对象和数组操作指令**：NEW_OBJECT, NEW_ARRAY, GET_PROP, SET_PROP 等
- **作用域和函数指令**：DEF_FUNC, ENTER_SCOPE, EXIT_SCOPE, BIND_THIS 等

## 字节码格式

生成的字节码文件格式如下：

- **文件头**：
  - Magic Number: "JSVMP" (5字节)
  - 版本号: 主版本号(1字节) + 次版本号(1字节)
- **指令数量**：32位整数
- **指令序列**：每条指令包含操作码和操作数

## 示例

以下面的JavaScript代码为例：

```javascript
function add(a, b) {
  return a + b;
}

let result = add(5, 3);
console.log("Result:", result);
```

编译后（`node src/index.js` 的真实输出，此处省略了重复的空格）生成如下指令序列：

```
0: JUMP 9                       # 跳过函数体
1: ENTER_SCOPE                  # 函数体开始
2: LOAD_VAR 0, "a"
3: LOAD_VAR 1, "b"
4: ADD 2, 0, 1
5: RETURN 1, 2                  # 返回 R2
6: LOAD_CONST 3, undefined      # 默认返回 undefined
7: RETURN 1, 3
8: EXIT_SCOPE
9: DEF_FUNC 4, "add", 2, 1, "a,b"   # src, 名字, 参数个数, 函数体入口, 参数名
10: STORE_VAR "add", 4
11: LOAD_VAR 5, "add"
12: LOAD_CONST 6, 5
13: LOAD_CONST 7, 3
14: CALL 8, 5, 2, 6, 7          # dst, fn, argc, 实参寄存器…
15: STORE_VAR "result", 8
16: LOAD_VAR 9, "console"
17: LOAD_CONST 10, "log"
18: GET_PROP 11, 9, 10
19: LOAD_CONST 12, "Result:"
20: LOAD_VAR 13, "result"
21: CALL 14, 11, 2, 12, 13
22: END
```

三个值得注意的细节：

- `RETURN` 的第一个操作数是标志位（1 = 后面跟返回值寄存器，0 = 返回 undefined），
  这样"有无返回值"不需要靠猜。
- `DEF_FUNC` 带着参数名列表（`"a,b"`）：虚拟机在调用时按名字绑定参数，
  而不是用 `['x','y','z']` 之类的硬编码顺序。没有它，`function f(n)` 的参数会被绑到 `x`。
- `CALL` 的实参寄存器跟在 `argc` 之后（书中的约定），与站点 `ARG` 实参栈的写法不同，
  但指令长度是确定的，便于编码与反汇编。

## 下一步开发

在下一章中，我们将实现虚拟机解释器，用于执行本章生成的VM指令，从而完成JSVMP的执行环境。 