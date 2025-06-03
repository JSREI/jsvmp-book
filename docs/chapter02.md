# 第2章：JavaScript代码分析

在实现JSVMP之前，我们需要深入理解JavaScript代码的结构和解析方式。本章将介绍JavaScript代码分析的基础知识，包括AST（抽象语法树）的概念、解析工具以及如何操作AST。

## 2.1 JavaScript语法和AST

### 2.1.1 什么是抽象语法树

抽象语法树（Abstract Syntax Tree，简称AST）是源代码的抽象语法结构的树状表现形式。每个AST节点表示源代码中的一个结构。相比于源代码的文本形式，AST更易于程序分析和处理。

以下面的JavaScript代码为例：

```javascript
function add(a, b) {
  return a + b;
}
```

解析为AST后的结构大致如下（简化表示）：

```json
{
  "type": "Program",
  "body": [
    {
      "type": "FunctionDeclaration",
      "id": {
        "type": "Identifier",
        "name": "add"
      },
      "params": [
        {
          "type": "Identifier",
          "name": "a"
        },
        {
          "type": "Identifier",
          "name": "b"
        }
      ],
      "body": {
        "type": "BlockStatement",
        "body": [
          {
            "type": "ReturnStatement",
            "argument": {
              "type": "BinaryExpression",
              "operator": "+",
              "left": {
                "type": "Identifier",
                "name": "a"
              },
              "right": {
                "type": "Identifier",
                "name": "b"
              }
            }
          }
        ]
      }
    }
  ]
}
```

### 2.1.2 JavaScript AST节点类型

JavaScript AST中常见的节点类型包括：

1. **Program**：整个程序的根节点
2. **FunctionDeclaration**：函数声明
3. **VariableDeclaration**：变量声明
4. **ExpressionStatement**：表达式语句
5. **BinaryExpression**：二元表达式（如`a + b`）
6. **CallExpression**：函数调用表达式
7. **Identifier**：标识符
8. **Literal**：字面量（如数字、字符串）
9. **BlockStatement**：块语句（用花括号包围的语句组）
10. **IfStatement**：if条件语句
11. **ForStatement**、**WhileStatement**：循环语句
12. **ObjectExpression**：对象字面量
13. **ArrayExpression**：数组字面量
14. **MemberExpression**：成员访问表达式（如`obj.prop`或`arr[idx]`）

了解这些节点类型对于我们后续转换JavaScript代码到VM指令至关重要。

## 2.2 使用Babel解析JavaScript代码

Babel是一个广泛使用的JavaScript编译器，它提供了强大的工具来解析和转换JavaScript代码。在本书中，我们将使用Babel相关的包来处理AST。

### 2.2.1 安装Babel依赖

首先，我们需要安装以下Babel相关的包：

```bash
npm install --save-dev @babel/parser @babel/traverse @babel/generator @babel/types
```

这些包的功能如下：

- **@babel/parser**：将JavaScript代码解析为AST
- **@babel/traverse**：用于遍历和修改AST
- **@babel/generator**：将AST转换回JavaScript代码
- **@babel/types**：包含用于构建和验证AST节点的工具

### 2.2.2 解析代码为AST

以下是使用Babel解析JavaScript代码的基本示例：

```javascript
const parser = require('@babel/parser');

function parseCode(code) {
  return parser.parse(code, {
    sourceType: 'module',  // 可以是 'module' 或 'script'
    plugins: [
      'jsx',               // 支持JSX语法
      'typescript',        // 支持TypeScript语法
      'decorators',        // 支持装饰器
      'classProperties',   // 支持类属性
      // 其他需要的插件...
    ]
  });
}

const code = `
function add(a, b) {
  return a + b;
}
`;

const ast = parseCode(code);
console.log(JSON.stringify(ast, null, 2)); // 格式化输出AST
```

### 2.2.3 遍历和修改AST

使用`@babel/traverse`可以遍历和修改AST：

```javascript
const traverse = require('@babel/traverse').default;
const t = require('@babel/types');

function visitAST(ast) {
  traverse(ast, {
    // 访问所有二元表达式
    BinaryExpression(path) {
      if (path.node.operator === '+') {
        console.log('发现加法操作:', path.node);
        
        // 可以修改AST节点
        // 例如，将 a + b 转换为 add(a, b)
        path.replaceWith(
          t.callExpression(
            t.identifier('add'),
            [path.node.left, path.node.right]
          )
        );
      }
    },
    // 访问所有函数声明
    FunctionDeclaration(path) {
      console.log('函数名:', path.node.id.name);
      console.log('参数个数:', path.node.params.length);
    }
  });
}

// 使用上面生成的ast
visitAST(ast);
```

### 2.2.4 生成代码

使用`@babel/generator`可以将修改后的AST转换回JavaScript代码：

```javascript
const generate = require('@babel/generator').default;

function generateCode(ast) {
  const output = generate(ast, {
    comments: false,  // 是否包含注释
    compact: false    // 是否生成压缩代码
  });
  
  return output.code;
}

// 使用修改后的ast
const transformedCode = generateCode(ast);
console.log(transformedCode);
```

## 2.3 AST分析实战

下面我们将通过一些实际例子，展示如何分析不同类型的JavaScript代码结构。

### 2.3.1 分析变量声明和赋值

```javascript
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;

const code = `
let x = 1;
const y = 2;
var z = x + y;
`;

const ast = parser.parse(code);

// 收集变量信息
const variables = [];

traverse(ast, {
  VariableDeclaration(path) {
    const kind = path.node.kind; // 'var', 'let', 或 'const'
    
    path.node.declarations.forEach(decl => {
      variables.push({
        name: decl.id.name,
        kind,
        hasInitializer: decl.init !== null,
        initType: decl.init ? decl.init.type : null
      });
    });
  }
});

console.log(variables);
/* 输出结果类似：
[
  { name: 'x', kind: 'let', hasInitializer: true, initType: 'NumericLiteral' },
  { name: 'y', kind: 'const', hasInitializer: true, initType: 'NumericLiteral' },
  { name: 'z', kind: 'var', hasInitializer: true, initType: 'BinaryExpression' }
]
*/
```

### 2.3.2 分析函数调用

```javascript
const code = `
console.log('Hello');
Math.max(1, 2, 3);
window.addEventListener('click', function() {});
`;

const ast = parser.parse(code);

// 收集函数调用信息
const functionCalls = [];

traverse(ast, {
  CallExpression(path) {
    const callee = path.node.callee;
    let name;
    
    if (callee.type === 'Identifier') {
      // 直接函数调用，如 foo()
      name = callee.name;
    } else if (callee.type === 'MemberExpression') {
      // 方法调用，如 obj.method()
      const object = callee.object.name || '(computed)';
      const property = callee.property.name || '(computed)';
      name = `${object}.${property}`;
    }
    
    functionCalls.push({
      name,
      arguments: path.node.arguments.length,
      location: {
        line: path.node.loc.start.line,
        column: path.node.loc.start.column
      }
    });
  }
});

console.log(functionCalls);
/* 输出结果类似：
[
  { name: 'console.log', arguments: 1, location: { line: 2, column: 0 } },
  { name: 'Math.max', arguments: 3, location: { line: 3, column: 0 } },
  { name: 'window.addEventListener', arguments: 2, location: { line: 4, column: 0 } }
]
*/
```

### 2.3.3 分析控制流结构

```javascript
const code = `
if (x > 0) {
  console.log('Positive');
} else if (x < 0) {
  console.log('Negative');
} else {
  console.log('Zero');
}

for (let i = 0; i < 10; i++) {
  doSomething(i);
}

while (condition) {
  doWhileLoop();
}
`;

const ast = parser.parse(code);

// 收集控制流信息
const controlFlows = [];

traverse(ast, {
  IfStatement(path) {
    controlFlows.push({
      type: 'IfStatement',
      hasElse: path.node.alternate !== null,
      testType: path.node.test.type
    });
  },
  ForStatement(path) {
    controlFlows.push({
      type: 'ForStatement',
      initType: path.node.init ? path.node.init.type : null,
      updateType: path.node.update ? path.node.update.type : null
    });
  },
  WhileStatement(path) {
    controlFlows.push({
      type: 'WhileStatement',
      testType: path.node.test.type
    });
  }
});

console.log(controlFlows);
```

## 2.4 为JSVMP准备的代码分析策略

在设计JSVMP时，我们需要特别关注以下几个方面的代码分析：

### 2.4.1 作用域分析

了解变量的作用域对于VM实现至关重要。我们需要分析：

- 全局变量和局部变量
- 变量声明的提升
- 闭包
- 块级作用域（let、const）

```javascript
const code = `
var global = 1;

function outer() {
  var a = 1;
  let b = 2;
  
  if (true) {
    let c = 3;
    var d = 4;
  }
  
  function inner() {
    var e = a + b;
    console.log(global);
  }
  
  return inner;
}
`;

// 实现作用域分析...
```

### 2.4.2 数据流分析

追踪数据在代码中的流动，对于优化VM指令很有帮助：

- 变量的定义和使用
- 常量传播
- 冗余计算消除

### 2.4.3 控制流分析

分析代码的控制流可以帮助我们设计VM的执行路径：

- if-else、switch-case路径
- 循环结构
- try-catch-finally块
- 函数调用和返回

## 2.5 实现一个简单的代码分析器

下面我们将实现一个简单的代码分析器，作为JSVMP项目的第一步：

```javascript
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const t = require('@babel/types');

class CodeAnalyzer {
  constructor() {
    this.functions = [];
    this.variables = [];
    this.calls = [];
    this.scopes = [];
  }
  
  analyze(code) {
    const ast = parser.parse(code);
    this.collectInfo(ast);
    return {
      functions: this.functions,
      variables: this.variables,
      calls: this.calls,
      scopes: this.scopes
    };
  }
  
  collectInfo(ast) {
    let currentScope = null;
    
    traverse(ast, {
      Program(path) {
        currentScope = { type: 'global', variables: [] };
      },
      
      FunctionDeclaration(path) {
        const func = {
          name: path.node.id.name,
          params: path.node.params.map(p => p.name),
          async: path.node.async,
          generator: path.node.generator,
          location: path.node.loc
        };
        
        this.functions.push(func);
        
        const prevScope = currentScope;
        currentScope = { 
          type: 'function', 
          name: path.node.id.name, 
          variables: [], 
          parent: prevScope 
        };
        this.scopes.push(currentScope);
        
        path.traverse({
          exit(childPath) {
            if (childPath.node === path.node) {
              currentScope = prevScope;
            }
          }
        });
      },
      
      VariableDeclaration(path) {
        path.node.declarations.forEach(decl => {
          if (t.isIdentifier(decl.id)) {
            this.variables.push({
              name: decl.id.name,
              kind: path.node.kind,
              scope: currentScope ? currentScope.type : 'unknown',
              scopeName: currentScope ? currentScope.name : 'unknown',
              location: decl.loc
            });
            
            if (currentScope) {
              currentScope.variables.push(decl.id.name);
            }
          }
        });
      },
      
      CallExpression(path) {
        let name;
        if (t.isIdentifier(path.node.callee)) {
          name = path.node.callee.name;
        } else if (t.isMemberExpression(path.node.callee)) {
          const obj = path.node.callee.object;
          const prop = path.node.callee.property;
          name = `${t.isIdentifier(obj) ? obj.name : '(computed)'}.${t.isIdentifier(prop) ? prop.name : '(computed)'}`;
        } else {
          name = '(complex)';
        }
        
        this.calls.push({
          name,
          args: path.node.arguments.length,
          location: path.node.loc
        });
      }
    }, this); // 传入this作为上下文
  }
}

// 使用分析器
const analyzer = new CodeAnalyzer();
const result = analyzer.analyze(`
function add(a, b) {
  var result = a + b;
  console.log(result);
  return result;
}

let x = 10;
const y = 20;
add(x, y);
`);

console.log(JSON.stringify(result, null, 2));
```

## 2.6 总结

本章我们学习了如何使用Babel工具解析和分析JavaScript代码，包括AST结构、遍历和修改AST、作用域分析等内容。这些知识将为我们实现JSVMP奠定基础。

在下一章中，我们将开始设计JSVMP的指令集，为将JavaScript代码转换为VM指令做准备。 