# 第4章：AST转换为VM指令

在前面的章节中，我们已经学习了如何解析JavaScript代码获取AST，以及设计了JSVMP的指令集。本章将重点讲解如何将JavaScript的AST转换为我们自定义的VM指令，这是JSVMP实现的核心部分。

## 4.1 转换流程概述

将JavaScript代码转换为VM指令的整体流程如下：

1. 解析JavaScript代码，生成AST
2. 分析AST，构建作用域和符号表
3. 遍历AST，为每种节点类型生成对应的VM指令
4. 优化和混淆生成的指令序列
5. 序列化指令，生成最终的字节码

这个过程实际上是一个编译器的前端和中端部分。我们将在本章实现一个简化版本的编译器，把JavaScript代码转换为JSVMP指令。

## 4.2 构建编译器基础架构

首先，我们需要构建一个基础的编译器架构，包括符号表、指令生成器等组件。

### 4.2.1 符号表实现

符号表用于跟踪变量、函数等符号的定义和引用关系，是编译过程的重要组成部分。

```javascript
class SymbolTable {
  constructor(parent = null) {
    this.symbols = new Map(); // 符号名称 -> 符号信息
    this.parent = parent;     // 父级符号表，用于实现作用域链
  }
  
  // 定义符号
  define(name, type, info = {}) {
    this.symbols.set(name, { 
      name, 
      type,
      used: false,
      ...info 
    });
    return this.symbols.get(name);
  }
  
  // 查找符号，如果当前作用域没有，则查找父作用域
  resolve(name) {
    if (this.symbols.has(name)) {
      const symbol = this.symbols.get(name);
      symbol.used = true;
      return symbol;
    }
    
    if (this.parent) {
      return this.parent.resolve(name);
    }
    
    return null;
  }
  
  // 创建一个子符号表（新作用域）
  createChildScope() {
    return new SymbolTable(this);
  }
}
```

### 4.2.2 指令生成器

指令生成器负责生成VM指令序列，我们使用第3章设计的指令集。

```javascript
class InstructionGenerator {
  constructor() {
    this.instructions = [];
    this.labels = new Map(); // 标签名 -> 指令索引
    this.labelPlaceholders = []; // 需要回填的标签引用
    this.registerCount = 0; // 用来分配寄存器
  }
  
  // 分配一个新寄存器
  allocateRegister() {
    return this.registerCount++;
  }
  
  // 添加指令
  emit(opcode, ...operands) {
    this.instructions.push({ opcode, operands });
    return this.instructions.length - 1; // 返回指令索引
  }
  
  // 定义标签（用于跳转目标）
  defineLabel(name) {
    this.labels.set(name, this.instructions.length);
    
    // 回填之前引用此标签的指令
    this.labelPlaceholders.forEach(placeholder => {
      if (placeholder.name === name) {
        this.instructions[placeholder.index].operands[placeholder.operandIndex] = this.instructions.length;
      }
    });
  }
  
  // 引用标签（可能是向前引用，需要后续回填）
  referenceLabel(name, instructionIndex, operandIndex) {
    if (this.labels.has(name)) {
      // 标签已定义，直接填入目标位置
      this.instructions[instructionIndex].operands[operandIndex] = this.labels.get(name);
    } else {
      // 标签未定义，记录占位符，等待回填
      this.labelPlaceholders.push({
        name,
        index: instructionIndex,
        operandIndex
      });
    }
  }
  
  // 获取生成的指令序列
  getInstructions() {
    return this.instructions;
  }
}
```

## 4.3 实现AST到VM指令的转换

现在，我们实现一个AST访问器，为不同类型的节点生成VM指令。

### 4.3.1 主转换器

```javascript
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const t = require('@babel/types');

class ASTCompiler {
  constructor() {
    this.generator = new InstructionGenerator();
    this.globalSymbolTable = new SymbolTable();
    this.currentSymbolTable = this.globalSymbolTable;
  }
  
  // 编译整个源代码
  compile(sourceCode) {
    // 解析源代码为AST
    const ast = parser.parse(sourceCode, {
      sourceType: 'script'
    });
    
    // 构建作用域和符号表
    this.buildSymbolTable(ast);
    
    // 生成指令
    this.generateInstructions(ast);
    
    return this.generator.getInstructions();
  }
  
  // 构建符号表
  buildSymbolTable(ast) {
    traverse(ast, {
      VariableDeclaration: (path) => {
        path.node.declarations.forEach(decl => {
          if (t.isIdentifier(decl.id)) {
            this.currentSymbolTable.define(
              decl.id.name, 
              'variable', 
              { kind: path.node.kind }
            );
          }
        });
      },
      
      FunctionDeclaration: (path) => {
        // 定义函数符号
        if (t.isIdentifier(path.node.id)) {
          this.currentSymbolTable.define(
            path.node.id.name,
            'function',
            { params: path.node.params.map(p => p.name) }
          );
        }
        
        // 创建函数体的新作用域
        const originalSymbolTable = this.currentSymbolTable;
        this.currentSymbolTable = this.currentSymbolTable.createChildScope();
        
        // 添加参数到符号表
        path.node.params.forEach(param => {
          if (t.isIdentifier(param)) {
            this.currentSymbolTable.define(param.name, 'parameter');
          }
        });
        
        // 访问函数体以构建其内部的符号表
        path.traverse({
          VariableDeclaration: (innerPath) => {
            // 处理函数内部的变量声明
            innerPath.node.declarations.forEach(decl => {
              if (t.isIdentifier(decl.id)) {
                this.currentSymbolTable.define(
                  decl.id.name, 
                  'variable', 
                  { kind: innerPath.node.kind }
                );
              }
            });
          },
          FunctionDeclaration: () => {
            // 跳过嵌套函数，会在主遍历中单独处理
            return false;
          }
        });
        
        // 恢复原作用域
        this.currentSymbolTable = originalSymbolTable;
      }
    });
  }
  
  // 生成指令
  generateInstructions(ast) {
    const generator = this.generator;
    
    traverse(ast, {
      Program: (path) => {
        // 程序入口点，不需要特殊处理
      },
      
      VariableDeclaration: (path) => {
        path.node.declarations.forEach(decl => {
          if (t.isIdentifier(decl.id) && decl.init) {
            // 生成初始值表达式的指令
            const valueReg = this.generateExpression(decl.init);
            
            // 存储到变量
            generator.emit(0x03, decl.id.name, valueReg); // STORE_VAR
          } else if (t.isIdentifier(decl.id)) {
            // 如果没有初始化表达式，在变量声明时赋值为 undefined
            const undefinedReg = generator.allocateRegister();
            generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
            generator.emit(0x03, decl.id.name, undefinedReg); // STORE_VAR
          }
        });
      },
      
      ExpressionStatement: (path) => {
        this.generateExpression(path.node.expression);
      },
      
      BlockStatement: (path) => {
        // 块语句，依次生成其中每条语句的指令
        path.node.body.forEach(statement => {
          this.generateStatement(statement);
        });
      },
      
      ReturnStatement: (path) => {
        if (path.node.argument) {
          // 计算返回值
          const valueReg = this.generateExpression(path.node.argument);
          generator.emit(0x34, valueReg); // RETURN
        } else {
          // 没有返回值，返回 undefined
          const undefinedReg = generator.allocateRegister();
          generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
          generator.emit(0x34, undefinedReg); // RETURN
        }
      },
      
      IfStatement: (path) => {
        // 生成条件表达式的指令
        const conditionReg = this.generateExpression(path.node.test);
        
        // 分支标签
        const elseLabel = `else_${path.node.start}`;
        const endLabel = `endif_${path.node.start}`;
        
        // 条件跳转
        const jumpInstr = generator.emit(0x32, conditionReg, 0); // JUMP_IF_FALSE
        generator.referenceLabel(elseLabel, jumpInstr, 1);
        
        // 生成 if 分支代码
        this.generateStatement(path.node.consequent);
        
        // 跳过 else 分支
        if (path.node.alternate) {
          const skipInstr = generator.emit(0x30, 0); // JUMP
          generator.referenceLabel(endLabel, skipInstr, 0);
        }
        
        // else 标签
        generator.defineLabel(elseLabel);
        
        // 生成 else 分支代码
        if (path.node.alternate) {
          this.generateStatement(path.node.alternate);
        }
        
        // 结束标签
        generator.defineLabel(endLabel);
      },
      
      FunctionDeclaration: (path) => {
        if (t.isIdentifier(path.node.id)) {
          const funcName = path.node.id.name;
          const params = path.node.params.map(p => p.name);
          
          // 函数体标签
          const funcLabel = `func_${funcName}_${path.node.start}`;
          const endLabel = `func_end_${path.node.start}`;
          
          // 跳过函数体
          const skipInstr = generator.emit(0x30, 0); // JUMP
          generator.referenceLabel(endLabel, skipInstr, 0);
          
          // 函数体标签
          generator.defineLabel(funcLabel);
          
          // 进入函数作用域
          generator.emit(0x52); // ENTER_SCOPE
          
          // 生成函数体指令
          this.generateStatement(path.node.body);
          
          // 默认返回 undefined（如果没有明确的 return 语句）
          const undefinedReg = generator.allocateRegister();
          generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
          generator.emit(0x34, undefinedReg); // RETURN
          
          // 退出函数作用域
          generator.emit(0x53); // EXIT_SCOPE
          
          // 函数结束标签
          generator.defineLabel(endLabel);
          
          // 创建函数对象并保存到变量
          const funcReg = generator.allocateRegister();
          generator.emit(0x50, funcReg, funcName, params.length, funcLabel); // DEF_FUNC
          generator.emit(0x03, funcName, funcReg); // STORE_VAR
        }
      },
      
      WhileStatement: (path) => {
        const loopLabel = `while_${path.node.start}`;
        const endLabel = `while_end_${path.node.start}`;
        
        // 循环开始标签
        generator.defineLabel(loopLabel);
        
        // 生成条件表达式指令
        const conditionReg = this.generateExpression(path.node.test);
        
        // 条件跳转
        const jumpInstr = generator.emit(0x32, conditionReg, 0); // JUMP_IF_FALSE
        generator.referenceLabel(endLabel, jumpInstr, 1);
        
        // 生成循环体指令
        this.generateStatement(path.node.body);
        
        // 跳回循环开始
        const loopJump = generator.emit(0x30, 0); // JUMP
        generator.referenceLabel(loopLabel, loopJump, 0);
        
        // 循环结束标签
        generator.defineLabel(endLabel);
      },
      
      ForStatement: (path) => {
        const loopLabel = `for_${path.node.start}`;
        const condLabel = `for_cond_${path.node.start}`;
        const endLabel = `for_end_${path.node.start}`;
        
        // 初始化部分
        if (path.node.init) {
          if (t.isVariableDeclaration(path.node.init)) {
            path.node.init.declarations.forEach(decl => {
              if (t.isIdentifier(decl.id) && decl.init) {
                const valueReg = this.generateExpression(decl.init);
                generator.emit(0x03, decl.id.name, valueReg); // STORE_VAR
              }
            });
          } else if (t.isExpression(path.node.init)) {
            this.generateExpression(path.node.init);
          }
        }
        
        // 条件标签
        generator.defineLabel(condLabel);
        
        // 条件部分
        let conditionReg;
        if (path.node.test) {
          conditionReg = this.generateExpression(path.node.test);
        } else {
          // 如果没有条件，默认为 true
          conditionReg = generator.allocateRegister();
          generator.emit(0x01, conditionReg, true); // LOAD_CONST true
        }
        
        // 条件跳转
        const jumpInstr = generator.emit(0x32, conditionReg, 0); // JUMP_IF_FALSE
        generator.referenceLabel(endLabel, jumpInstr, 1);
        
        // 循环体标签
        generator.defineLabel(loopLabel);
        
        // 生成循环体指令
        this.generateStatement(path.node.body);
        
        // 更新部分
        if (path.node.update) {
          this.generateExpression(path.node.update);
        }
        
        // 跳回条件检查
        const loopJump = generator.emit(0x30, 0); // JUMP
        generator.referenceLabel(condLabel, loopJump, 0);
        
        // 循环结束标签
        generator.defineLabel(endLabel);
      },
      
      // 其他语句类型的处理...
    });
  }
  
  // 生成语句指令
  generateStatement(statement) {
    if (t.isExpressionStatement(statement)) {
      this.generateExpression(statement.expression);
    } else if (t.isBlockStatement(statement)) {
      statement.body.forEach(stmt => this.generateStatement(stmt));
    } else if (t.isReturnStatement(statement)) {
      if (statement.argument) {
        const valueReg = this.generateExpression(statement.argument);
        this.generator.emit(0x34, valueReg); // RETURN
      } else {
        const undefinedReg = this.generator.allocateRegister();
        this.generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
        this.generator.emit(0x34, undefinedReg); // RETURN
      }
    }
    // 其他语句类型...
  }
  
  // 生成表达式指令，返回保存结果的寄存器编号
  generateExpression(expression) {
    const generator = this.generator;
    
    if (t.isIdentifier(expression)) {
      // 变量引用
      const resultReg = generator.allocateRegister();
      generator.emit(0x02, resultReg, expression.name); // LOAD_VAR
      return resultReg;
    } 
    else if (t.isLiteral(expression)) {
      // 字面量
      const resultReg = generator.allocateRegister();
      
      if (t.isNumericLiteral(expression)) {
        generator.emit(0x01, resultReg, expression.value); // LOAD_CONST
      } else if (t.isStringLiteral(expression)) {
        generator.emit(0x01, resultReg, expression.value); // LOAD_CONST
      } else if (t.isBooleanLiteral(expression)) {
        generator.emit(0x01, resultReg, expression.value); // LOAD_CONST
      } else if (t.isNullLiteral(expression)) {
        generator.emit(0x01, resultReg, null); // LOAD_CONST
      }
      
      return resultReg;
    }
    else if (t.isBinaryExpression(expression)) {
      // 二元表达式
      const leftReg = this.generateExpression(expression.left);
      const rightReg = this.generateExpression(expression.right);
      const resultReg = generator.allocateRegister();
      
      switch (expression.operator) {
        case '+':
          generator.emit(0x10, resultReg, leftReg, rightReg); // ADD
          break;
        case '-':
          generator.emit(0x11, resultReg, leftReg, rightReg); // SUB
          break;
        case '*':
          generator.emit(0x12, resultReg, leftReg, rightReg); // MUL
          break;
        case '/':
          generator.emit(0x13, resultReg, leftReg, rightReg); // DIV
          break;
        case '%':
          generator.emit(0x14, resultReg, leftReg, rightReg); // MOD
          break;
        case '<':
          generator.emit(0x22, resultReg, leftReg, rightReg); // LT
          break;
        case '<=':
          generator.emit(0x23, resultReg, leftReg, rightReg); // LE
          break;
        case '>':
          generator.emit(0x24, resultReg, leftReg, rightReg); // GT
          break;
        case '>=':
          generator.emit(0x25, resultReg, leftReg, rightReg); // GE
          break;
        case '==':
          generator.emit(0x20, resultReg, leftReg, rightReg); // EQ
          break;
        case '!=':
          generator.emit(0x21, resultReg, leftReg, rightReg); // NE
          break;
        case '===':
          generator.emit(0x26, resultReg, leftReg, rightReg); // STRICT_EQ
          break;
        case '!==':
          generator.emit(0x27, resultReg, leftReg, rightReg); // STRICT_NE
          break;
        // 其他二元操作符...
      }
      
      return resultReg;
    }
    else if (t.isAssignmentExpression(expression) && t.isIdentifier(expression.left)) {
      // 赋值表达式
      const valueReg = this.generateExpression(expression.right);
      generator.emit(0x03, expression.left.name, valueReg); // STORE_VAR
      return valueReg; // 赋值表达式返回右侧的值
    }
    else if (t.isCallExpression(expression)) {
      // 函数调用
      const calleeReg = this.generateExpression(expression.callee);
      
      // 计算参数
      const argRegs = [];
      expression.arguments.forEach(arg => {
        const argReg = this.generateExpression(arg);
        argRegs.push(argReg);
      });
      
      // 调用函数
      const resultReg = generator.allocateRegister();
      generator.emit(0x33, resultReg, calleeReg, argRegs.length, ...argRegs); // CALL
      
      return resultReg;
    }
    else if (t.isMemberExpression(expression)) {
      // 成员表达式，如 obj.prop
      const objectReg = this.generateExpression(expression.object);
      let propertyReg;
      
      if (expression.computed) {
        // 计算属性如 obj[expr]
        propertyReg = this.generateExpression(expression.property);
      } else if (t.isIdentifier(expression.property)) {
        // 静态属性如 obj.prop
        propertyReg = generator.allocateRegister();
        generator.emit(0x01, propertyReg, expression.property.name); // LOAD_CONST
      }
      
      const resultReg = generator.allocateRegister();
      generator.emit(0x42, resultReg, objectReg, propertyReg); // GET_PROP
      
      return resultReg;
    }
    else if (t.isObjectExpression(expression)) {
      // 对象字面量 {prop1: value1, prop2: value2, ...}
      const objReg = generator.allocateRegister();
      generator.emit(0x40, objReg); // NEW_OBJECT
      
      expression.properties.forEach(prop => {
        if (t.isObjectProperty(prop)) {
          // 获取属性名
          let keyReg;
          if (t.isIdentifier(prop.key) && !prop.computed) {
            keyReg = generator.allocateRegister();
            generator.emit(0x01, keyReg, prop.key.name); // LOAD_CONST
          } else {
            keyReg = this.generateExpression(prop.key);
          }
          
          // 获取属性值
          const valueReg = this.generateExpression(prop.value);
          
          // 设置属性
          generator.emit(0x43, objReg, keyReg, valueReg); // SET_PROP
        }
      });
      
      return objReg;
    }
    else if (t.isArrayExpression(expression)) {
      // 数组字面量 [item1, item2, ...]
      const arrReg = generator.allocateRegister();
      generator.emit(0x41, arrReg, expression.elements.length); // NEW_ARRAY
      
      expression.elements.forEach((element, index) => {
        if (element) {
          const valueReg = this.generateExpression(element);
          const indexReg = generator.allocateRegister();
          generator.emit(0x01, indexReg, index); // LOAD_CONST
          generator.emit(0x45, arrReg, indexReg, valueReg); // SET_ELEMENT
        }
      });
      
      return arrReg;
    }
    
    // 默认返回一个未定义值
    const undefinedReg = generator.allocateRegister();
    generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
    return undefinedReg;
  }
}
```

### 4.3.2 使用编译器

下面是使用这个编译器转换JavaScript代码的示例：

```javascript
function compileJS(code) {
  const compiler = new ASTCompiler();
  const instructions = compiler.compile(code);
  
  console.log('Generated instructions:');
  instructions.forEach((instr, i) => {
    let opcodeName = getOpcodeNameByValue(instr.opcode);
    console.log(`${i}: ${opcodeName} ${instr.operands.join(', ')}`);
  });
  
  return instructions;
}

// 辅助函数：根据操作码值获取其名称
function getOpcodeNameByValue(opcode) {
  const opcodeMap = {
    0x00: 'NOP',
    0x01: 'LOAD_CONST',
    0x02: 'LOAD_VAR',
    0x03: 'STORE_VAR',
    0x04: 'MOVE',
    0x10: 'ADD',
    0x11: 'SUB',
    0x12: 'MUL',
    0x13: 'DIV',
    0x14: 'MOD',
    0x20: 'EQ',
    0x21: 'NE',
    0x22: 'LT',
    0x23: 'LE',
    0x24: 'GT',
    0x25: 'GE',
    0x26: 'STRICT_EQ',
    0x27: 'STRICT_NE',
    0x30: 'JUMP',
    0x31: 'JUMP_IF_TRUE',
    0x32: 'JUMP_IF_FALSE',
    0x33: 'CALL',
    0x34: 'RETURN',
    0x40: 'NEW_OBJECT',
    0x41: 'NEW_ARRAY',
    0x42: 'GET_PROP',
    0x43: 'SET_PROP',
    0x50: 'DEF_FUNC',
    0x52: 'ENTER_SCOPE',
    0x53: 'EXIT_SCOPE',
  };
  
  return opcodeMap[opcode] || `UNKNOWN(0x${opcode.toString(16)})`;
}

// 测试
const jsCode = `
function add(a, b) {
  return a + b;
}

let result = add(5, 3);
console.log("Result:", result);
`;

const instructions = compileJS(jsCode);
```

## 4.4 处理特殊JavaScript特性

JavaScript有一些特殊的特性，需要特别处理：

### 4.4.1 处理闭包

JavaScript中的闭包需要特殊处理，因为内部函数可以访问外部函数的变量。

```javascript
// 闭包示例
function createCounter() {
  let count = 0;
  return function() {
    return ++count;
  };
}

const counter = createCounter();
console.log(counter()); // 1
console.log(counter()); // 2
```

处理闭包时，我们需要使用特殊的指令来捕获外部作用域的变量：

```javascript
// 生成闭包指令
function generateClosure(fnNode, parentScope) {
  // 找出闭包需要捕获的变量
  const capturedVars = [];
  traverse(fnNode, {
    Identifier(path) {
      if (path.isReferencedIdentifier()) {
        const name = path.node.name;
        // 检查变量是否在父作用域中定义
        if (!path.scope.hasBinding(name) && parentScope.resolve(name)) {
          capturedVars.push(name);
        }
      }
    }
  });
  
  // 生成指令
  const closureReg = generator.allocateRegister();
  generator.emit(0x51, closureReg, capturedVars.length, ...capturedVars); // CREATE_CLOSURE
  
  return closureReg;
}
```

### 4.4.2 处理 this 关键字

在JavaScript中，`this`的值是动态确定的，需要特殊处理：

```javascript
// 生成处理this的指令
function generateThisReference() {
  const thisReg = generator.allocateRegister();
  generator.emit(0x54, thisReg); // BIND_THIS
  return thisReg;
}
```

### 4.4.3 处理异常处理

JavaScript中的try-catch-finally语句也需要特殊处理：

```javascript
// 代码示例
try {
  riskyOperation();
} catch (error) {
  handleError(error);
} finally {
  cleanup();
}
```

生成处理异常的指令：

```javascript
function generateTryCatch(tryNode) {
  const tryLabel = `try_${tryNode.start}`;
  const catchLabel = `catch_${tryNode.start}`;
  const finallyLabel = `finally_${tryNode.start}`;
  const endLabel = `end_${tryNode.start}`;
  
  // try块开始
  generator.emit(0x35, catchLabel); // TRY_START
  generator.defineLabel(tryLabel);
  
  // 生成try块代码
  this.generateStatement(tryNode.block);
  
  // try块结束
  generator.emit(0x36); // TRY_END
  
  // 跳过catch块
  if (tryNode.handler) {
    const skipInstr = generator.emit(0x30, 0); // JUMP
    generator.referenceLabel(finallyLabel, skipInstr, 0);
  }
  
  // catch块
  if (tryNode.handler) {
    generator.defineLabel(catchLabel);
    
    // 捕获异常
    const errorReg = generator.allocateRegister();
    generator.emit(0x37, errorReg); // CATCH
    
    // 将异常绑定到catch参数
    if (t.isIdentifier(tryNode.handler.param)) {
      generator.emit(0x03, tryNode.handler.param.name, errorReg); // STORE_VAR
    }
    
    // 生成catch块代码
    this.generateStatement(tryNode.handler.body);
  }
  
  // finally块
  generator.defineLabel(finallyLabel);
  if (tryNode.finalizer) {
    this.generateStatement(tryNode.finalizer);
  }
  
  generator.defineLabel(endLabel);
}
```

## 4.5 序列化和输出VM指令

最后一步是将生成的指令序列序列化为二进制格式，以便VM解释器执行。

```javascript
function serializeInstructions(instructions) {
  const encoder = new InstructionEncoder();
  
  instructions.forEach(instruction => {
    encoder.encodeInstruction(instruction.opcode, ...instruction.operands);
  });
  
  return encoder.getBytes();
}
```

## 4.6 完整的JavaScript到VM指令的转换示例

下面我们通过一个完整的例子，演示如何将一段JavaScript代码转换为VM指令：

```javascript
// 示例JavaScript代码
const jsCode = `
function factorial(n) {
  if (n <= 1) {
    return 1;
  }
  return n * factorial(n - 1);
}

let result = factorial(5);
console.log("Factorial of 5 is:", result);
`;

// 编译并序列化
function compileToVMBytecode(jsCode) {
  const compiler = new ASTCompiler();
  const instructions = compiler.compile(jsCode);
  return serializeInstructions(instructions);
}

// 执行编译
const bytecode = compileToVMBytecode(jsCode);
console.log('Generated bytecode size:', bytecode.length, 'bytes');

// 保存字节码到文件
const fs = require('fs');
fs.writeFileSync('factorial.jsvmp', bytecode);
console.log('Bytecode saved to factorial.jsvmp');
```

## 4.7 项目实践：实现一个简单的JavaScript到VM指令转换器

现在，让我们将本章的知识应用到实践中，实现一个简单的转换器，可以将基本的 JavaScript 代码转换为我们设计的 VM 指令。

`code/chapter04/` 里是一份可以 `npm start` 直接跑的完整实现，结构与本章讲的一致：

```
code/chapter04/
├── src/
│   ├── symbolTable.js          # 4.2.1 的符号表
│   ├── instructionGenerator.js # 4.3 的指令生成器
│   ├── astCompiler.js          # AST 遍历 → 指令的调度层
│   ├── encoder.js              # 4.5 的序列化
│   └── index.js                # 命令行入口
└── examples/factorial.js       # 示例输入
```

跑一次：

```bash
cd code/chapter04
npm install
node src/index.js examples/factorial.js   # 编译并打印指令流
npm test                                  # 运行编译器自测
```

`examples/factorial.js` 编译出的前几条指令长这样：

```
0: JUMP 19                    # 跳过函数体
1: ENTER_SCOPE                # 函数体：进入作用域
2: LOAD_VAR 0, n              # R0 = n
3: LOAD_CONST 1, 1            # R1 = 1
4: LE 2, 0, 1                 # R2 = (R0 <= R1)
5: JUMP_IF_FALSE 2, 8         # 不满足就跳去递归分支
...
19: DEF_FUNC 12, factorial ...  # 函数对象在此刻才被创建
```

注意 `JUMP 19`：函数声明被编译成"内联代码段 + 一次跳过"，这是第 4 章讲的
"函数体在编译期就知道全部指令，在运行期才被创建为对象"的直接体现。
至于实参怎么传，这一实现走的是书中 4.3 的"内联实参寄存器"约定（`CALL dst, fn, argc, …argRegs`），
与站点版 `site/src/vm/` 的 `ARG` 实参栈约定不同——两种约定在第 3 章 3.4.4 的补充说明里有对比。

同一份逻辑在浏览器里也有一个可交互的版本：第 4 章正文中嵌入的"虚拟机单步调试器"
用的是 `site/src/vm/compiler.ts`（acorn 版），你可以改源码、看指令流怎么变。

两处**不是同一套字节格式**，对照阅读时请留意：

| | `code/chapter04` | `site/src/vm/compiler.ts` |
| --- | --- | --- |
| 解析器 | Babel | acorn |
| 函数定义 | `DEF_FUNC dst, name, argc, addr, "params"`（5 个操作数） | `DEF_FUNC dst, funcId`（2 个），函数元数据另存在 program.funcs |
| 返回 | `RETURN flag[, reg]` | `RETURN reg`（无标志位） |
| 调用 | `CALL dst, fn, argc, …argRegs`（内联实参） | `ARG` 逐条压栈 + `CALL dst, fn, argc` |
| 编码 | `code/shared` 的扁平变长布局 | 帧式布局（帧长 + 类型位串） |

指令**名字与操作码**两边相同（都由第 3 章的表定义），所以"指令流长什么样"可以直接对照；
而"字节怎么排"两套不同，见第 3 章 3.2.3 的对比。

## 4.8 总结

在本章中，我们学习了如何将JavaScript AST转换为自定义的VM指令，这是JSVMP实现的核心步骤。我们实现了一个简单的编译器，包括符号表管理、指令生成、作用域处理等功能，并且展示了如何处理JavaScript的特殊特性，如闭包和异常处理。

在下一章中，我们将实现虚拟机解释器，用于执行这些VM指令，从而完成JSVMP的执行环境。 