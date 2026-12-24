/**
 * AST编译器 - 将JavaScript AST转换为VM指令
 */
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const t = require('@babel/types');
const SymbolTable = require('./symbolTable');
const InstructionGenerator = require('./instructionGenerator');

class ASTCompiler {
  /**
   * 构造函数
   */
  constructor() {
    this.generator = new InstructionGenerator();
    this.globalSymbolTable = new SymbolTable();
    this.currentSymbolTable = this.globalSymbolTable;
  }
  
  /**
   * 编译整个源代码
   * @param {string} sourceCode - JavaScript源代码
   * @returns {Array} 指令序列
   */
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
  
  /**
   * 构建符号表
   * @param {Object} ast - JavaScript AST
   */
  buildSymbolTable(ast) {
    traverse(ast, {
      // 处理变量声明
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
      
      // 处理函数声明
      FunctionDeclaration: (path) => {
        // 定义函数符号
        if (t.isIdentifier(path.node.id)) {
          this.currentSymbolTable.define(
            path.node.id.name,
            'function',
            { 
              params: path.node.params.map(p => p.name),
              async: path.node.async,
              generator: path.node.generator
            }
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
  
  /**
   * 生成指令
   * @param {Object} ast - JavaScript AST
   */
  generateInstructions(ast) {
    const generator = this.generator;
    
    traverse(ast, {
      Program: (path) => {
        // 程序入口点，依次处理每条语句
        path.node.body.forEach(stmt => {
          this.generateStatement(stmt);
        });
      }
    });
    
    // 添加程序结束指令
    generator.emit(0xFF); // END
  }
  
  /**
   * 生成语句指令
   * @param {Object} statement - 语句节点
   */
  generateStatement(statement) {
    const generator = this.generator;
    
    if (t.isExpressionStatement(statement)) {
      // 表达式语句
      this.generateExpression(statement.expression);
    } 
    else if (t.isBlockStatement(statement)) {
      // 块语句
      statement.body.forEach(stmt => this.generateStatement(stmt));
    } 
    else if (t.isReturnStatement(statement)) {
      // return语句
      if (statement.argument) {
        const valueReg = this.generateExpression(statement.argument);
        generator.emit(0x34, 1, valueReg); // RETURN 1, reg：有返回值
      } else {
        const undefinedReg = generator.allocateRegister();
        generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
        generator.emit(0x34, 0, 0); // RETURN 0, 0：无返回值（寄存器位占位）
      }
    }
    else if (t.isVariableDeclaration(statement)) {
      // 变量声明
      statement.declarations.forEach(decl => {
        if (t.isIdentifier(decl.id)) {
          if (decl.init) {
            // 有初始化值
            const valueReg = this.generateExpression(decl.init);
            generator.emit(0x03, decl.id.name, valueReg); // STORE_VAR
          } else {
            // 没有初始化值，默认为undefined
            const undefinedReg = generator.allocateRegister();
            generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
            generator.emit(0x03, decl.id.name, undefinedReg); // STORE_VAR
          }
        }
      });
    }
    else if (t.isIfStatement(statement)) {
      // if语句
      this.generateIfStatement(statement);
    }
    else if (t.isForStatement(statement)) {
      // for循环
      this.generateForStatement(statement);
    }
    else if (t.isWhileStatement(statement)) {
      // while循环
      this.generateWhileStatement(statement);
    }
    else if (t.isFunctionDeclaration(statement)) {
      // 函数声明
      this.generateFunctionDeclaration(statement);
    }
    else if (t.isTryStatement(statement)) {
      // try-catch语句
      this.generateTryStatement(statement);
    }
    // 其他语句类型...
  }
  
  /**
   * 生成if语句的指令
   * @param {Object} statement - if语句节点
   */
  generateIfStatement(statement) {
    const generator = this.generator;
    
    // 生成条件表达式的指令
    const conditionReg = this.generateExpression(statement.test);
    
    // 分支标签
    const elseLabel = `else_${statement.start}`;
    const endLabel = `endif_${statement.start}`;
    
    // 条件跳转
    const jumpInstr = generator.emit(0x32, conditionReg, 0); // JUMP_IF_FALSE
    generator.referenceLabel(elseLabel, jumpInstr, 1);
    
    // 生成 if 分支代码
    this.generateStatement(statement.consequent);
    
    // 跳过 else 分支
    if (statement.alternate) {
      const skipInstr = generator.emit(0x30, 0); // JUMP
      generator.referenceLabel(endLabel, skipInstr, 0);
    }
    
    // else 标签
    generator.defineLabel(elseLabel);
    
    // 生成 else 分支代码
    if (statement.alternate) {
      this.generateStatement(statement.alternate);
    }
    
    // 结束标签
    generator.defineLabel(endLabel);
  }
  
  /**
   * 生成for循环的指令
   * @param {Object} statement - for循环节点
   */
  generateForStatement(statement) {
    const generator = this.generator;
    
    const loopLabel = `for_${statement.start}`;
    const condLabel = `for_cond_${statement.start}`;
    const endLabel = `for_end_${statement.start}`;
    
    // 初始化部分
    if (statement.init) {
      if (t.isVariableDeclaration(statement.init)) {
        statement.init.declarations.forEach(decl => {
          if (t.isIdentifier(decl.id) && decl.init) {
            const valueReg = this.generateExpression(decl.init);
            generator.emit(0x03, decl.id.name, valueReg); // STORE_VAR
          }
        });
      } else if (t.isExpression(statement.init)) {
        this.generateExpression(statement.init);
      }
    }
    
    // 条件标签
    generator.defineLabel(condLabel);
    
    // 条件部分
    let conditionReg;
    if (statement.test) {
      conditionReg = this.generateExpression(statement.test);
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
    this.generateStatement(statement.body);
    
    // 更新部分
    if (statement.update) {
      this.generateExpression(statement.update);
    }
    
    // 跳回条件检查
    const loopJump = generator.emit(0x30, 0); // JUMP
    generator.referenceLabel(condLabel, loopJump, 0);
    
    // 循环结束标签
    generator.defineLabel(endLabel);
  }
  
  /**
   * 生成while循环的指令
   * @param {Object} statement - while循环节点
   */
  generateWhileStatement(statement) {
    const generator = this.generator;
    
    const loopLabel = `while_${statement.start}`;
    const endLabel = `while_end_${statement.start}`;
    
    // 循环开始标签
    generator.defineLabel(loopLabel);
    
    // 生成条件表达式指令
    const conditionReg = this.generateExpression(statement.test);
    
    // 条件跳转
    const jumpInstr = generator.emit(0x32, conditionReg, 0); // JUMP_IF_FALSE
    generator.referenceLabel(endLabel, jumpInstr, 1);
    
    // 生成循环体指令
    this.generateStatement(statement.body);
    
    // 跳回循环开始
    const loopJump = generator.emit(0x30, 0); // JUMP
    generator.referenceLabel(loopLabel, loopJump, 0);
    
    // 循环结束标签
    generator.defineLabel(endLabel);
  }
  
  /**
   * 生成函数声明的指令
   * @param {Object} statement - 函数声明节点
   */
  generateFunctionDeclaration(statement) {
    const generator = this.generator;
    
    if (t.isIdentifier(statement.id)) {
      const funcName = statement.id.name;
      const params = statement.params.map(p => p.name);
      
      // 函数体标签
      const funcLabel = `func_${funcName}_${statement.start}`;
      const endLabel = `func_end_${statement.start}`;
      
      // 跳过函数体
      const skipInstr = generator.emit(0x30, 0); // JUMP
      generator.referenceLabel(endLabel, skipInstr, 0);
      
      // 函数体标签
      generator.defineLabel(funcLabel);
      
      // 进入函数作用域
      generator.emit(0x52); // ENTER_SCOPE
      
      // 生成函数体指令
      this.generateStatement(statement.body);
      
      // 默认返回 undefined（如果没有明确的 return 语句）
      const undefinedReg = generator.allocateRegister();
      generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
      generator.emit(0x34, 1, undefinedReg); // RETURN 1, reg
      
      // 退出函数作用域
      generator.emit(0x53); // EXIT_SCOPE
      
      // 函数结束标签
      generator.defineLabel(endLabel);
      
      // 创建函数对象并保存到变量。
      // 函数体入口先用 0 占位，再用 referenceLabel 回填成真实指令下标——
      // 直接传标签字符串会让写进字节码的是一个"不是数字的地址"。
      const funcReg = generator.allocateRegister();
      const defInstr = generator.emit(0x50, funcReg, funcName, params.length, 0, params.join(',')); // DEF_FUNC
      generator.referenceLabel(funcLabel, defInstr, 3);
      generator.emit(0x03, funcName, funcReg); // STORE_VAR
    }
  }
  
  /**
   * 生成try-catch语句的指令
   * @param {Object} statement - try语句节点
   */
  generateTryStatement(statement) {
    const generator = this.generator;
    
    const tryLabel = `try_${statement.start}`;
    const catchLabel = `catch_${statement.start}`;
    const finallyLabel = `finally_${statement.start}`;
    const endLabel = `end_${statement.start}`;
    
    // try块开始
    generator.emit(0x35, catchLabel); // TRY_START
    generator.defineLabel(tryLabel);
    
    // 生成try块代码
    this.generateStatement(statement.block);
    
    // try块结束
    generator.emit(0x36); // TRY_END
    
    // 跳过catch块
    if (statement.handler) {
      const skipInstr = generator.emit(0x30, 0); // JUMP
      generator.referenceLabel(finallyLabel, skipInstr, 0);
    }
    
    // catch块
    if (statement.handler) {
      generator.defineLabel(catchLabel);
      
      // 捕获异常
      const errorReg = generator.allocateRegister();
      generator.emit(0x37, errorReg); // CATCH
      
      // 将异常绑定到catch参数
      if (t.isIdentifier(statement.handler.param)) {
        generator.emit(0x03, statement.handler.param.name, errorReg); // STORE_VAR
      }
      
      // 生成catch块代码
      this.generateStatement(statement.handler.body);
    }
    
    // finally块
    generator.defineLabel(finallyLabel);
    if (statement.finalizer) {
      this.generateStatement(statement.finalizer);
    }
    
    generator.defineLabel(endLabel);
  }
  
  /**
   * 生成表达式指令，返回保存结果的寄存器编号
   * @param {Object} expression - 表达式节点
   * @returns {number} 保存表达式结果的寄存器编号
   */
  generateExpression(expression) {
    const generator = this.generator;
    
    if (t.isIdentifier(expression)) {
      // 变量引用
      const resultReg = generator.allocateRegister();
      generator.emit(0x02, resultReg, expression.name); // LOAD_VAR
      return resultReg;
    } 
    else if (t.isFunctionExpression(expression) || t.isArrowFunctionExpression(expression)) {
      // 函数表达式 / 箭头函数：与函数声明同一机制（内联代码段 + DEF_FUNC 捕获当前环境）。
      // 早期版本只编译 FunctionDeclaration，`return function(){}` 会被当成"未定义表达式"，
      // 于是闭包示例里 counter() 调用的其实是 undefined。
      const body = expression.body;
      const isBlock = t.isBlockStatement(body);
      const params = expression.params.map(p => {
        if (!t.isIdentifier(p)) throw new Error('暂不支持的参数形式：解构 / 默认值');
        return p.name;
      });
      const name = expression.id?.name ?? '<anonymous>';
      const label = generator.uniqueLabel('func');
      const endLabel = generator.uniqueLabel('func_end');

      const skipInstr = generator.emit(0x30, 0); // JUMP 跳过函数体
      generator.referenceLabel(endLabel, skipInstr, 0);
      generator.defineLabel(label);

      // 函数体在独立作用域里编译：先 ENTER_SCOPE，再生成语句
      generator.emit(0x52);
      if (isBlock) {
        body.body.forEach(stmt => this.generateStatement(stmt));
      } else {
        const r = this.generateExpression(body);
        generator.emit(0x34, 1, r);
      }
      const undefReg = generator.allocateRegister();
      generator.emit(0x01, undefReg, undefined);
      generator.emit(0x34, 1, undefReg);
      generator.emit(0x53);
      generator.defineLabel(endLabel);

      const funcReg = generator.allocateRegister();
      const defInstr = generator.emit(0x50, funcReg, name, params.length, 0, params.join(','));
      generator.referenceLabel(label, defInstr, 3);
      return funcReg;
    }
    else if (t.isTemplateLiteral(expression)) {
      // 模板字符串 `a${x}b`：编译成"若干 LOAD_CONST + ADD 串接"。
      // 早期版本漏了这一支，模板字符串参数会被静默当成 undefined 传给 CALL。
      const parts = [];
      const quasis = expression.quasis.map(q => q.value.cooked ?? q.value.raw);
      for (let i = 0; i < quasis.length; i++) {
        if (quasis[i]) parts.push(() => {
          const r = generator.allocateRegister();
          generator.emit(0x01, r, quasis[i]);
          return r;
        });
        if (expression.expressions[i]) {
          const node = expression.expressions[i];
          parts.push(() => this.generateExpression(node));
        }
      }
      if (!parts.length) {
        const r = generator.allocateRegister();
        generator.emit(0x01, r, '');
        return r;
      }
      let acc = parts[0]();
      for (let i = 1; i < parts.length; i++) {
        const rhs = parts[i]();
        const dst = generator.allocateRegister();
        generator.emit(0x10, dst, acc, rhs); // ADD（字符串拼接由 VM 的 ADD 处理）
        acc = dst;
      }
      return acc;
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
      } else if (t.isRegExpLiteral(expression)) {
        // 正则表达式需要特殊处理，这里简化为字符串
        generator.emit(0x01, resultReg, expression.pattern); // LOAD_CONST
      }
      
      return resultReg;
    }
    else if (t.isBinaryExpression(expression)) {
      // 二元表达式
      return this.generateBinaryExpression(expression);
    }
    else if (t.isUnaryExpression(expression)) {
      // 一元表达式
      return this.generateUnaryExpression(expression);
    }
    else if (t.isAssignmentExpression(expression)) {
      // 赋值表达式
      return this.generateAssignmentExpression(expression);
    }
    else if (t.isCallExpression(expression)) {
      // 函数调用
      return this.generateCallExpression(expression);
    }
    else if (t.isMemberExpression(expression)) {
      // 成员表达式，如 obj.prop
      return this.generateMemberExpression(expression);
    }
    else if (t.isObjectExpression(expression)) {
      // 对象字面量 {prop1: value1, prop2: value2, ...}
      return this.generateObjectExpression(expression);
    }
    else if (t.isArrayExpression(expression)) {
      // 数组字面量 [item1, item2, ...]
      return this.generateArrayExpression(expression);
    }
    else if (t.isUpdateExpression(expression)) {
      // 更新表达式 ++i, i++
      return this.generateUpdateExpression(expression);
    }
    
    // 默认返回一个未定义值
    const undefinedReg = generator.allocateRegister();
    generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
    return undefinedReg;
  }
  
  /**
   * 生成二元表达式的指令
   * @param {Object} expression - 二元表达式节点
   * @returns {number} 保存表达式结果的寄存器编号
   */
  generateBinaryExpression(expression) {
    const generator = this.generator;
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
      case '&':
        generator.emit(0x19, resultReg, leftReg, rightReg); // BIT_AND
        break;
      case '|':
        generator.emit(0x1A, resultReg, leftReg, rightReg); // BIT_OR
        break;
      case '^':
        generator.emit(0x1B, resultReg, leftReg, rightReg); // BIT_XOR
        break;
      case '<<':
        generator.emit(0x1D, resultReg, leftReg, rightReg); // SHIFT_LEFT
        break;
      case '>>':
        generator.emit(0x1E, resultReg, leftReg, rightReg); // SHIFT_RIGHT
        break;
      case '>>>':
        generator.emit(0x1F, resultReg, leftReg, rightReg); // SHIFT_URIGHT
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
      case '&&':
        generator.emit(0x16, resultReg, leftReg, rightReg); // AND
        break;
      case '||':
        generator.emit(0x17, resultReg, leftReg, rightReg); // OR
        break;
      default:
        console.warn(`警告: 未知二元操作符 '${expression.operator}'`);
        // 默认简单复制左操作数
        generator.emit(0x04, resultReg, leftReg); // MOVE
    }
    
    return resultReg;
  }
  
  /**
   * 生成一元表达式的指令
   * @param {Object} expression - 一元表达式节点
   * @returns {number} 保存表达式结果的寄存器编号
   */
  generateUnaryExpression(expression) {
    const generator = this.generator;
    const argReg = this.generateExpression(expression.argument);
    const resultReg = generator.allocateRegister();
    
    switch (expression.operator) {
      case '-':
        generator.emit(0x15, resultReg, argReg); // NEG
        break;
      case '!':
        generator.emit(0x18, resultReg, argReg); // NOT
        break;
      case '~':
        generator.emit(0x1C, resultReg, argReg); // BIT_NOT
        break;
      default:
        console.warn(`警告: 未知一元操作符 '${expression.operator}'`);
        // 默认简单复制操作数
        generator.emit(0x04, resultReg, argReg); // MOVE
    }
    
    return resultReg;
  }
  
  /**
   * 生成赋值表达式的指令
   * @param {Object} expression - 赋值表达式节点
   * @returns {number} 保存表达式结果的寄存器编号
   */
  generateAssignmentExpression(expression) {
    const generator = this.generator;
    const valueReg = this.generateExpression(expression.right);
    
    if (t.isIdentifier(expression.left)) {
      // 简单变量赋值: a = value
      generator.emit(0x03, expression.left.name, valueReg); // STORE_VAR
    } 
    else if (t.isMemberExpression(expression.left)) {
      // 属性赋值: obj.prop = value 或 obj[prop] = value
      const objReg = this.generateExpression(expression.left.object);
      let propReg;
      
      if (expression.left.computed) {
        // 计算属性: obj[prop]
        propReg = this.generateExpression(expression.left.property);
      } else if (t.isIdentifier(expression.left.property)) {
        // 静态属性: obj.prop
        propReg = generator.allocateRegister();
        generator.emit(0x01, propReg, expression.left.property.name); // LOAD_CONST
      }
      
      generator.emit(0x43, objReg, propReg, valueReg); // SET_PROP
    }
    
    return valueReg; // 赋值表达式的值就是右侧的值
  }
  
  /**
   * 生成函数调用的指令
   * @param {Object} expression - 函数调用表达式节点
   * @returns {number} 保存函数返回值的寄存器编号
   */
  generateCallExpression(expression) {
    const generator = this.generator;
    const calleeReg = this.generateExpression(expression.callee);
    
    // 计算参数
    const argRegs = [];
    expression.arguments.forEach(arg => {
      const argReg = this.generateExpression(arg);
      argRegs.push(argReg);
    });
    
    // 调用函数（约定见 code/shared/bytecode-format.js：CALL dst, fn, argc, …argRegs）
    const resultReg = generator.allocateRegister();
    generator.emit(0x33, resultReg, calleeReg, argRegs.length, ...argRegs); // CALL
    
    return resultReg;
  }
  
  /**
   * 生成成员表达式的指令
   * @param {Object} expression - 成员表达式节点
   * @returns {number} 保存表达式结果的寄存器编号
   */
  generateMemberExpression(expression) {
    const generator = this.generator;
    const objectReg = this.generateExpression(expression.object);
    let propertyReg;
    
    if (expression.computed) {
      // 计算属性: obj[expr]
      propertyReg = this.generateExpression(expression.property);
    } else if (t.isIdentifier(expression.property)) {
      // 静态属性: obj.prop
      propertyReg = generator.allocateRegister();
      generator.emit(0x01, propertyReg, expression.property.name); // LOAD_CONST
    }
    
    const resultReg = generator.allocateRegister();
    generator.emit(0x42, resultReg, objectReg, propertyReg); // GET_PROP
    
    return resultReg;
  }
  
  /**
   * 生成对象表达式的指令
   * @param {Object} expression - 对象表达式节点
   * @returns {number} 保存对象的寄存器编号
   */
  generateObjectExpression(expression) {
    const generator = this.generator;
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
  
  /**
   * 生成数组表达式的指令
   * @param {Object} expression - 数组表达式节点
   * @returns {number} 保存数组的寄存器编号
   */
  generateArrayExpression(expression) {
    const generator = this.generator;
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
  
  /**
   * 生成更新表达式的指令 (++i, i++)
   * @param {Object} expression - 更新表达式节点
   * @returns {number} 保存表达式结果的寄存器编号
   */
  generateUpdateExpression(expression) {
    const generator = this.generator;
    
    if (t.isIdentifier(expression.argument)) {
      // 读取当前值
      const argReg = generator.allocateRegister();
      generator.emit(0x02, argReg, expression.argument.name); // LOAD_VAR
      
      // 计算新值
      const oneReg = generator.allocateRegister();
      generator.emit(0x01, oneReg, 1); // LOAD_CONST 1
      
      const newValueReg = generator.allocateRegister();
      if (expression.operator === '++') {
        generator.emit(0x10, newValueReg, argReg, oneReg); // ADD
      } else if (expression.operator === '--') {
        generator.emit(0x11, newValueReg, argReg, oneReg); // SUB
      }
      
      // 保存新值
      generator.emit(0x03, expression.argument.name, newValueReg); // STORE_VAR
      
      // 根据prefix决定返回新值还是旧值
      if (expression.prefix) {
        return newValueReg;
      } else {
        return argReg;
      }
    }
    
    // 不支持的更新表达式，返回undefined
    const undefinedReg = generator.allocateRegister();
    generator.emit(0x01, undefinedReg, undefined); // LOAD_CONST undefined
    return undefinedReg;
  }
}

module.exports = ASTCompiler; 