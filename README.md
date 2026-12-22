# JSVMP-Book: JavaScript虚拟机保护技术详解

![JSVMP](https://img.shields.io/badge/JSVMP-v1.0.0-blue)
![Node.js](https://img.shields.io/badge/Node.js-v14+-green)
![License](https://img.shields.io/badge/License-MIT-yellow)

> **在线阅读**：<https://jsrei.github.io/jsvmp-book/> —— 交互式版本，正文旁嵌入了可操作的编译器、字节码与解释器实验。

## 项目简介

JSVMP-Book是一个关于JavaScript虚拟机保护技术的教程和代码实现项目。本项目通过详细的文档和配套代码，全面介绍了JSVMP（JavaScript Virtual Machine Protection，JavaScript虚拟机保护）技术的原理、设计和实现。

JSVMP技术通过将JavaScript源代码转换为自定义的字节码，并通过特制的解释器执行，能够有效防止代码被直接查看、分析和修改，是一种重要的JavaScript代码保护手段。

除 Markdown 正文外，仓库还包含一个基于 TypeScript + React 的交互式站点（`site/`），其中的编译器、编码器与虚拟机是真实实现而非动画示意：

| 实验 | 内容 | 技术 |
| --- | --- | --- |
| 保护流水线 | 源码 → AST → 指令 → 字节 → VM 的粒子流 | D3.js |
| AST 探查器 | acorn 实时解析、树与源码联动高亮 | D3.js |
| 指令集工作台 | 浏览指令集，逐字节观察指令编码 | React |
| 字节码视图 | 字节转储、常量池、名字表、反汇编 | React |
| 虚拟机单步调试器 | 寄存器、实参栈、作用域链、调用栈单步执行 | React |
| 混淆实验室 | 操作码重映射、操作数/常量加密、NOP 注入、熵对比 | React |
| 性能实验室 | 原生 vs VM 耗时、规模-步数曲线 | D3.js |
| 受保护计算器 | 把表达式求值器编译进 VM 并叠加保护 | React |

首页视觉使用 three.js 实时渲染字节立方体晶格。站点的核心实现位于 `site/src/vm/`，并配有单元测试（`npm test`）。

## 项目结构

```
jsvmp-book/
├── docs/                # 技术文档
│   ├── README.md        # 文档主页
│   ├── chapter01.md     # 第1章：JSVMP技术概述
│   ├── chapter02.md     # 第2章：JavaScript代码分析
│   ├── chapter03.md     # 第3章：虚拟机指令设计
│   ├── chapter04.md     # 第4章：代码转换实现
│   ├── chapter05.md     # 第5章：虚拟机解释器实现
│   ├── chapter06.md     # 第6章：代码混淆与保护
│   ├── chapter07.md     # 第7章：性能优化
│   ├── chapter08.md     # 第8章：实战案例
│   └── chapter09.md     # 第9章：总结与展望
│
├── site/                # TypeScript + React 交互式站点（部署于 GitHub Pages）
└── code/                # 代码实现
    ├── chapter02/       # 第2章代码
    ├── chapter03/       # 第3章代码
    ├── chapter04/       # 第4章代码
    ├── chapter05/       # 第5章代码
    ├── chapter06/       # 第6章代码
    ├── chapter07/       # 第7章代码
    └── chapter08/       # 第8章代码
```

## 主要内容

1. **JSVMP基础理论**：深入讲解JavaScript虚拟机原理、代码保护需求和技术挑战
2. **代码分析与转换**：详细介绍如何分析JavaScript源码并转换为自定义字节码
3. **虚拟机实现**：完整实现一个可执行自定义字节码的JavaScript虚拟机
4. **混淆与保护**：探讨多种代码混淆和安全保护技术
5. **性能优化**：分析JSVMP性能瓶颈并提供多种优化方案
6. **实战应用**：通过多个实际案例展示JSVMP的应用方法

## 快速开始

### 在线阅读交互版

直接访问 <https://jsrei.github.io/jsvmp-book/>。本地开发：

```bash
cd site
npm install
npm run dev      # 开发服务器
npm test         # 编译器 / 编码器 / 虚拟机的单元测试
npm run build    # 产物在 site/dist
```

站点构建时直接读取 `docs/*.md`，因此修改书稿即等于修改正文。

### 阅读文档

1. 进入docs目录，从README.md开始阅读
```bash
cd docs
```

2. 按章节顺序阅读文档，理解JSVMP的技术原理

### 运行代码示例

1. 安装Node.js环境（14.0+版本）

2. 进入相应章节的代码目录
```bash
cd code/chapterXX
```

3. 安装依赖
```bash
npm install
```

4. 运行示例
```bash
npm run example
```

## 技术特点

- **完整性**：覆盖JSVMP技术的各个方面，从基础理论到实战应用
- **实用性**：所有技术点都有对应的代码实现和示例
- **渐进式**：由浅入深，循序渐进地介绍复杂技术
- **可扩展**：模块化设计，便于扩展和定制

## 适用人群

- JavaScript安全开发工程师
- 前端代码保护技术研究者
- 对代码混淆和保护感兴趣的开发者
- Web应用安全从业人员

## 贡献指南

我们欢迎各种形式的贡献，包括但不限于：

- 提交issue报告bug或提出新功能建议
- 完善文档内容
- 改进代码实现
- 分享使用经验和最佳实践

请参考[贡献指南](./CONTRIBUTING.md)了解详细信息。

## 版权和许可

本项目采用[MIT许可证](./LICENSE)。

## 联系方式

- 项目主页：https://github.com/your-username/jsvmp-book
- 问题反馈：https://github.com/your-username/jsvmp-book/issues
- 电子邮件：your-email@example.com

## 致谢

感谢所有为本项目做出贡献的开发者，以及JavaScript社区的支持。 