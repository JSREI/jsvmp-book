# 第5章 - JavaScript 虚拟机解释器

本项目实现了一个 JSVMP 虚拟机解释器，用于执行由第4章编译器生成的字节码文件。虚拟机解释器是 JSVMP 的核心运行时，它负责加载字节码、解码指令、执行操作，并模拟 JavaScript 代码的执行行为。

## 功能特性

- 从字节码文件加载和解码指令
- 实现完整的 JSVMP 指令集解释执行
- 支持基本的算术、逻辑和比较操作
- 支持条件语句和循环结构
- 支持函数定义和调用，包括递归
- 支持对象和数组操作
- 支持变量作用域和闭包
- 内置基本的 JavaScript 原生对象和函数

## 字节码格式

解码器不做自己的格式实现，而是委托给 `code/shared/bytecode-format.js`。
这样"第 4 章编译出来的字节码第 5 章一定能解开"是由测试保证的，而不是靠两处手写同步。

## 安装

```bash
# 安装依赖
npm install
```

## 使用方法

### 运行字节码文件

```bash
# 运行JSVMP字节码文件
node src/index.js run path/to/file.jsvmp
```

### 解释执行JavaScript代码

```bash
# 编译并立即执行JavaScript代码
node src/index.js interpret path/to/file.js
```

### 运行测试

```bash
# 运行所有测试
npm test
```

### 编译并运行示例

```bash
# 编译并运行所有示例
node examples/compile-and-run.js
```

### 手写指令（文本汇编器）

`src/assembler.js` 把汇编文本翻译成同一种字节码，可以直接跑：

```bash
node -e "
const A=require('./src/assembler'), VM=require('./src/vm');
const buf = new A().assemble('LOAD_CONST r0, 42\nEND');
const vm = new VM(); vm.loadBytecode(buf); vm.run();
"
```

语法要点：`rN` 是寄存器；字符串最好带引号（不带的裸词按字符串处理）；
标签 `:name` / `name:` 皆可；`RETURN r2` 有返回值，单写 `RETURN` 返回 undefined。

## 目录结构

```
.
├── src/                   # 源代码目录
│   ├── index.js           # 主入口文件
│   ├── vm.js              # 虚拟机核心实现
│   ├── vmValue.js         # VM值表示系统
│   ├── environment.js     # 环境记录实现
│   ├── vmFunction.js      # VM函数对象
│   ├── decoder.js         # 字节码解码器
│   └── test.js            # 测试脚本
├── examples/              # 示例代码
│   ├── simple.js          # 基本算术和条件示例
│   ├── factorial.js       # 递归阶乘函数示例
│   ├── objects.js         # 对象和数组操作示例
│   └── compile-and-run.js # 编译并运行示例的脚本
├── test_bytecode/         # 测试字节码文件目录(自动生成)
├── docs/                  # 文档
│   └── vm_architecture.txt # 虚拟机架构图
├── package.json           # 项目配置文件
└── README.md              # 项目说明
```

## 虚拟机架构

JSVMP虚拟机解释器由以下核心组件构成：

1. **VM核心** - 负责指令执行和虚拟机状态管理
2. **指令解码器** - 从二进制字节码中解码指令和操作数
3. **VM值系统** - 表示和操作各种JavaScript数据类型
4. **环境记录** - 管理变量作用域和变量绑定
5. **函数对象** - 表示虚拟机中的函数，支持闭包

详细的架构图见 `docs/vm_architecture.txt` 文件。

## 指令集

虚拟机支持第3章设计的完整指令集，主要包括：

- **数据操作指令**：LOAD_CONST, LOAD_VAR, STORE_VAR, MOVE
- **算术和逻辑指令**：ADD, SUB, MUL, DIV, MOD, AND, OR, NOT 等
- **比较指令**：EQ, NE, LT, LE, GT, GE, STRICT_EQ, STRICT_NE
- **控制流指令**：JUMP, JUMP_IF_TRUE, JUMP_IF_FALSE, CALL, RETURN 等
- **对象和数组操作指令**：NEW_OBJECT, NEW_ARRAY, GET_PROP, SET_PROP 等
- **作用域和函数指令**：DEF_FUNC, ENTER_SCOPE, EXIT_SCOPE, BIND_THIS 等

## 性能考虑

虚拟机解释执行通常比原生JavaScript执行慢很多，但我们采取了一些优化措施：

1. 减少内存分配和对象创建
2. 优化属性访问
3. 缓存解码后的指令序列
4. 优化热点执行路径

## 后续扩展

在下一章中，我们将在此虚拟机基础上添加代码混淆和反调试保护机制，进一步提高JSVMP的安全性。 