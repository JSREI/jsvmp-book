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

编译后将生成类似下面的指令序列：

```
0: JUMP 5
1: ENTER_SCOPE
2: LOAD_VAR 0, "a"
3: LOAD_VAR 1, "b"
4: ADD 2, 0, 1
5: RETURN 2
6: EXIT_SCOPE
7: DEF_FUNC 0, "add", 2, 1
8: STORE_VAR "add", 0
9: LOAD_CONST 1, 5
10: LOAD_CONST 2, 3
11: LOAD_VAR 3, "add"
12: CALL 4, 3, 2, 1, 2
13: STORE_VAR "result", 4
14: LOAD_VAR 5, "console"
15: LOAD_CONST 6, "log"
16: GET_PROP 7, 5, 6
17: LOAD_CONST 8, "Result:"
18: LOAD_VAR 9, "result"
19: CALL 10, 7, 2, 8, 9
20: END
```

## 下一步开发

在下一章中，我们将实现虚拟机解释器，用于执行本章生成的VM指令，从而完成JSVMP的执行环境。 