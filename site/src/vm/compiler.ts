/**
 * 源码 → 字节码 编译器（教学版，基于 acorn）。
 *
 * 覆盖书中第 4 章关心的主要语法：变量/函数/闭包、算术与比较、控制流、
 * 对象与数组字面量、成员访问与方法调用、三元与短路表达式、简单的
 * 自增自减与复合赋值。
 *
 * 编译结果不是直接可读的 JS —— 而是自定义指令，这正是 JSVMP 的意义。
 */

import { parse } from 'acorn';
import type { Node } from 'acorn';
import { BINARY_TO_OP, UNARY_TO_OP } from './isa';
import type { Instr, Program } from './encoder';

interface FuncMeta {
  name: string;
  params: string[];
  start: number;
  registers: number;
  locals: string[];
}

const UNDEFINED_POOL_ID = 0;

export class CompileError extends Error {
  constructor(
    message: string,
    public line?: number,
  ) {
    super(line ? `${message}（第 ${line} 行）` : message);
  }
}

/**
 * 寄存器分配：语句级 mark/release。
 *
 * 一个语句执行期间，其表达式各子结果必须同时存活，所以语句内部只分配不回收；
 * 语句结束时把分配指针回退到语句开始处，让下一条语句复用这些槽位。
 * 这样"同时存活"的寄存器数只取决于单条语句的表达式深度，而非整个脚本长度。
 */
class Registers {
  private next = 0;
  max = 0;

  alloc(): number {
    const r = this.next++;
    this.max = Math.max(this.max, this.next);
    return r;
  }

  mark(): number {
    return this.next;
  }

  release(mark: number) {
    this.next = mark;
  }
}

export class Compiler {
  private code: Instr[] = [];
  private pool: Array<string | number | boolean | null> = [undefined as unknown as null];
  private poolIndex = new Map<string, number>();
  private names: string[] = [];
  private nameIndex = new Map<string, number>();
  private funcs: FuncMeta[] = [];
  private regs = new Registers();
  private pendingJumps: Array<{ index: number; label: string }> = [];
  private labels = new Map<string, number>();
  private labelSeq = 0;
  private loopStack: Array<{ breakLabel: string; continueLabel: string }> = [];
  private currentFuncLocals: string[] = [];
  private globalRegsMax = 0;

  /** 把常量加入常量池，返回下标 */
  private k(value: string | number | boolean | null): number {
    const key = `${typeof value}:${String(value)}`;
    if (this.poolIndex.has(key)) return this.poolIndex.get(key)!;
    const idx = this.pool.length;
    this.pool.push(value);
    this.poolIndex.set(key, idx);
    return idx;
  }

  /** 把名字加入名字表，返回下标 */
  private n(name: string): number {
    if (this.nameIndex.has(name)) return this.nameIndex.get(name)!;
    const idx = this.names.length;
    this.names.push(name);
    this.nameIndex.set(name, idx);
    return idx;
  }

  private emit(name: string, ...args: number[]): number {
    this.code.push({ name, args });
    return this.code.length - 1;
  }

  private newLabel(prefix = 'L'): string {
    return `${prefix}${this.labelSeq++}`;
  }

  private defineLabel(label: string) {
    this.labels.set(label, this.code.length);
    for (const p of this.pendingJumps) {
      if (p.label === label) {
        this.code[p.index].args[this.code[p.index].args.length - 1] = this.code.length;
      }
    }
    this.pendingJumps = this.pendingJumps.filter((p) => p.label !== label);
  }

  private jumpTo(name: string, label: string, condReg?: number) {
    const targetKnown = this.labels.has(label);
    const idx = this.emit(name, ...(condReg !== undefined ? [condReg] : []), targetKnown ? this.labels.get(label)! : 0xffff);
    // 向后跳转（标签已定义）当场回填；向前跳转记录占位，等 defineLabel 回填
    if (!targetKnown) this.pendingJumps.push({ index: idx, label });
  }

  private line(node: Node): number | undefined {
    return (node as any).loc?.start?.line;
  }

  private unsupported(node: Node): never {
    throw new CompileError(`演示编译器暂不支持语法节点 ${node.type}`, this.line(node));
  }

  // ---------------- 语句 ----------------

  compile(source: string): Program {
    let ast: Node;
    try {
      ast = parse(source, { ecmaVersion: 2022, locations: true, allowAwaitOutsideFunction: false }) as unknown as Node;
    } catch (e: any) {
      throw new CompileError(`语法错误：${e.message}`, e.loc?.line);
    }
    const root = ast as any;
    this.newFuncFrame();
    // 函数声明提升：先创建函数对象，再执行其余语句（模拟 JS 的 hoisting 语义）
    for (const stmt of root.body) {
      if (stmt.type === 'FunctionDeclaration' && stmt.id) this.hoistFunction(stmt);
    }
    for (const stmt of root.body) this.statement(stmt);
    this.emit('END');
    this.globalRegsMax = this.regs.max;

    const program: Program = {
      registers: Math.max(this.globalRegsMax, ...this.funcs.map((f) => f.registers)),
      pool: this.pool,
      names: this.names,
      code: this.code,
      entry: 0,
      asm: this.disassemble(),
    };
    (program as any).funcs = this.funcs;
    return program;
  }

  /** 进入一个函数/脚本级的新寄存器上下文 */
  private newFuncFrame() {
    this.regs = new Registers();
    this.currentFuncLocals = [];
  }

  /** 把函数声明提升到当前作用域开头 */
  private hoistFunction(node: any) {
    const def = this.functionExpr(node);
    const r = this.regs.alloc();
    this.emit('DEF_FUNC', r, def.funcId);
    this.emit('STORE_VAR', this.n(node.id.name), r);
    this.currentFuncLocals.push(node.id.name);
  }

  private statement(node: any) {
    const mark = this.regs.mark();
    try {
      this.dispatchStatement(node);
    } finally {
      this.regs.release(mark);
    }
  }

  private dispatchStatement(node: any) {
    switch (node.type) {
      case 'VariableDeclaration':
        for (const decl of node.declarations) {
          if (decl.id.type !== 'Identifier') this.unsupported(decl.id);
          this.currentFuncLocals.push(decl.id.name);
          if (decl.init) {
            const r = this.expr(decl.init);
            this.emit('STORE_VAR', this.n(decl.id.name), r);
          } else {
            const k = this.k(undefined as unknown as null);
            const r = this.regs.alloc();
            this.emit('LOAD_CONST', r, k);
            this.emit('STORE_VAR', this.n(decl.id.name), r);
          }
        }
        return;

      case 'FunctionDeclaration': {
        if (!node.id) return this.statement(node.body);
        // 正常路径下已在 hoistFunction 中处理；此处兜底
        return;
      }

      case 'BlockStatement': {
        this.emit('ENTER_SCOPE');
        for (const s of node.body) this.statement(s);
        this.emit('EXIT_SCOPE');
        return;
      }

      case 'ExpressionStatement': {
        const r = this.expr(node.expression);
        return;
      }

      case 'IfStatement': {
        const test = this.expr(node.test);
        const elseLabel = this.newLabel('else');
        const endLabel = this.newLabel('endif');
        this.jumpTo('JUMP_IF_FALSE', node.alternate ? elseLabel : endLabel, test); 
        this.statement(node.consequent);
        if (node.alternate) {
          this.jumpTo('JUMP', endLabel);
          this.defineLabel(elseLabel);
          this.statement(node.alternate);
        }
        this.defineLabel(endLabel);
        return;
      }

      case 'WhileStatement': {
        const testLabel = this.newLabel('while');
        const endLabel = this.newLabel('endwhile');
        this.defineLabel(testLabel);
        const test = this.expr(node.test);
        this.jumpTo('JUMP_IF_FALSE', endLabel, test); 
        this.loopStack.push({ breakLabel: endLabel, continueLabel: testLabel });
        this.statement(node.body);
        this.loopStack.pop();
        this.jumpTo('JUMP', testLabel);
        this.defineLabel(endLabel);
        return;
      }

      case 'ForStatement': {
        const testLabel = this.newLabel('for');
        const updateLabel = this.newLabel('forupdate');
        const endLabel = this.newLabel('endfor');
        if (node.init) {
          if (node.init.type === 'VariableDeclaration') this.statement(node.init);
          else {
            const r = this.expr(node.init);
          }
        }
        this.defineLabel(testLabel);
        if (node.test) {
          const test = this.expr(node.test);
          this.jumpTo('JUMP_IF_FALSE', endLabel, test); 
        }
        this.loopStack.push({ breakLabel: endLabel, continueLabel: updateLabel });
        this.statement(node.body);
        this.loopStack.pop();
        this.defineLabel(updateLabel);
        if (node.update) {
          const r = this.expr(node.update);
        }
        this.jumpTo('JUMP', testLabel);
        this.defineLabel(endLabel);
        return;
      }

      case 'BreakStatement': {
        const loop = this.loopStack[this.loopStack.length - 1];
        if (!loop) throw new CompileError('break 不在循环内', this.line(node));
        this.jumpTo('JUMP', loop.breakLabel);
        return;
      }

      case 'ContinueStatement': {
        const loop = this.loopStack[this.loopStack.length - 1];
        if (!loop) throw new CompileError('continue 不在循环内', this.line(node));
        this.jumpTo('JUMP', loop.continueLabel);
        return;
      }

      case 'ReturnStatement': {
        const r = node.argument ? this.expr(node.argument) : this.loadUndefined();
        this.emit('RETURN', r);
        return;
      }

      case 'ThrowStatement': {
        const r = this.expr(node.argument);
        this.emit('THROW', r);
        return;
      }

      case 'EmptyStatement':
        return;

      case 'DebuggerStatement':
        this.emit('DEBUG', this.loadConstStr('debugger'));
        return;

      default:
        this.unsupported(node);
    }
  }

  private loadUndefined(): number {
    const r = this.regs.alloc();
    this.emit('LOAD_CONST', r, UNDEFINED_POOL_ID);
    return r;
  }

  private loadConstNumber(n: number): number {
    const r = this.regs.alloc();
    this.emit('LOAD_CONST', r, this.k(n));
    return r;
  }

  private loadConstStr(s: string): number {
    const r = this.regs.alloc();
    this.emit('LOAD_CONST', r, this.k(s));
    return r;
  }

  // ---------------- 表达式 ----------------

  private expr(node: any): number {
    switch (node.type) {
      case 'Literal': {
        if (node.regex) throw new CompileError('暂不支持正则字面量', this.line(node));
        if (node.bigint) throw new CompileError('暂不支持 BigInt', this.line(node));
        const r = this.regs.alloc();
        this.emit('LOAD_CONST', r, this.k(node.value as any));
        return r;
      }

      case 'Identifier': {
        if (node.name === 'this') {
          const r = this.regs.alloc();
          this.emit('BIND_THIS', r);
          return r;
        }
        const r = this.regs.alloc();
        this.emit('LOAD_VAR', r, this.n(node.name));
        return r;
      }

      case 'TemplateLiteral': {
        // 依次拼接 quasis 与 expressions（先字面量再插值也可，保持文档顺序即可）
        let acc: number | undefined;
        for (let i = 0; i < node.quasis.length; i++) {
          if (node.quasis[i].value.cooked !== '') {
            const s = this.loadConstStr(node.quasis[i].value.cooked);
            if (acc === undefined) acc = s;
            else {
              const out = this.regs.alloc();
              this.emit('ADD', out, acc, s);  
              acc = out;
            }
          }
          if (i < node.expressions.length) {
            const v = this.expr(node.expressions[i]);
            if (acc === undefined) acc = v;
            else {
              const out = this.regs.alloc();
              this.emit('ADD', out, acc, v);  
              acc = out;
            }
          }
        }
        if (acc === undefined) return this.loadConstStr('');
        return acc;
      }

      case 'BinaryExpression': {
        if (node.operator === '**') throw new CompileError('暂不支持 ** 运算符', this.line(node));
        const op = BINARY_TO_OP[node.operator];
        if (!op) this.unsupported(node);
        const a = this.expr(node.left);
        const b = this.expr(node.right);
        const out = this.regs.alloc();
        this.emit(op, out, a, b);  
        return out;
      }

      case 'LogicalExpression': {
        // 短路：结果寄存器先放左值，需再求值时覆盖
        const a = this.expr(node.left);
        const endLabel = this.newLabel('logic');
        const keep = node.operator === '&&' ? 'JUMP_IF_FALSE' : 'JUMP_IF_TRUE';
        const aCopy = this.regs.alloc();
        this.emit('MOVE', aCopy, a);
        this.jumpTo(keep, endLabel, a);
        const b = this.expr(node.right);
        this.emit('MOVE', a, b); 
        this.defineLabel(endLabel); 
        return a;
      }

      case 'UnaryExpression': {
        const op = UNARY_TO_OP[node.operator];
        if (!op) this.unsupported(node);
        // void / typeof 特殊：void 舍弃操作数返回 undefined
        if (node.operator === 'void') {
          const r = this.expr(node.argument);
          return this.loadUndefined();
        }
        const a = this.expr(node.argument);
        const out = this.regs.alloc();
        this.emit(op, out, a); 
        return out;
      }

      case 'UpdateExpression': {
        const target = node.argument;
        if (target.type !== 'Identifier') throw new CompileError('暂不支持对非变量自增/自减', this.line(node));
        const cur = this.regs.alloc();
        this.emit('LOAD_VAR', cur, this.n(target.name));
        const one = this.loadConstNumber(1);
        const updated = this.regs.alloc();
        this.emit(node.operator === '++' ? 'ADD' : 'SUB', updated, cur, one);
        this.emit('STORE_VAR', this.n(target.name), updated); 
        if (node.prefix) { 
          return updated;
        } 
        return cur;
      }

      case 'AssignmentExpression': {
        if (node.operator === '=') {
          if (node.left.type === 'Identifier') {
            const v = this.expr(node.right);
            this.emit('STORE_VAR', this.n(node.left.name), v);
            return v;
          }
          if (node.left.type === 'MemberExpression') {
            const obj = this.expr(node.left.object);
            const key = this.keyOf(node.left);
            const v = this.expr(node.right);
            this.emit('SET_PROP', obj, key, v);  
            return v;
          }
          this.unsupported(node.left);
        }
        // 复合赋值：a += b
        const binOp = BINARY_TO_OP[node.operator.slice(0, -1)];
        if (!binOp) this.unsupported(node);
        if (node.left.type === 'Identifier') {
          const name = node.left.name;
          const a = this.regs.alloc();
          this.emit('LOAD_VAR', a, this.n(name));
          const b = this.expr(node.right);
          const out = this.regs.alloc();
          this.emit(binOp, out, a, b);
          this.emit('STORE_VAR', this.n(name), out);   
          return out;
        }
        if (node.left.type === 'MemberExpression') {
          const obj = this.expr(node.left.object);
          const key = this.keyOf(node.left);
          const a = this.regs.alloc();
          this.emit('GET_PROP', a, obj, key);
          const b = this.expr(node.right);
          const out = this.regs.alloc();
          this.emit(binOp, out, a, b);
          this.emit('SET_PROP', obj, key, out);    
          return out;
        }
        return this.unsupported(node);
      }

      case 'ConditionalExpression': {
        const test = this.expr(node.test);
        const altLabel = this.newLabel('alt');
        const endLabel = this.newLabel('cond');
        const out = this.regs.alloc();
        this.jumpTo('JUMP_IF_FALSE', altLabel, test); 
        const a = this.expr(node.consequent);
        this.emit('MOVE', out, a);
        this.jumpTo('JUMP', endLabel); 
        this.defineLabel(altLabel);
        const b = this.expr(node.alternate);
        this.emit('MOVE', out, b); 
        this.defineLabel(endLabel);
        return out;
      }

      case 'ArrayExpression': {
        for (const el of node.elements) {
          if (!el) {
            const r = this.loadUndefined();
            this.emit('ARG', r);
            continue;
          }
          if (el.type === 'SpreadElement') throw new CompileError('暂不支持展开运算符', this.line(el));
          const r = this.expr(el);
          this.emit('ARG', r);
        }
        const out = this.regs.alloc();
        this.emit('NEW_ARRAY', out, node.elements.length);
        return out;
      }

      case 'ObjectExpression': {
        const out = this.regs.alloc();
        this.emit('NEW_OBJECT', out);
        for (const prop of node.properties) {
          if (prop.type !== 'Property' || prop.computed) throw new CompileError('暂不支持计算属性名 / 展开', this.line(prop));
          const keyName = prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value);
          const key = this.loadConstStr(keyName);
          const val = this.expr(prop.value);
          this.emit('SET_PROP', out, key, val);  
        }
        return out;
      }

      case 'MemberExpression': {
        const obj = this.expr(node.object);
        const key = this.keyOf(node);
        const out = this.regs.alloc();
        this.emit('GET_PROP', out, obj, key);  
        return out;
      }

      case 'CallExpression': {
        const args: number[] = [];
        for (const a of node.arguments) {
          if (a.type === 'SpreadElement') throw new CompileError('暂不支持展开运算符', this.line(a));
          const r = this.expr(a);
          this.emit('ARG', r);
          args.push(r);
        }
        const out = this.regs.alloc();
        if (node.callee.type === 'MemberExpression') {
          const obj = this.expr(node.callee.object);
          const key = this.keyOf(node.callee);
          this.emit('CALL_METHOD', out, obj, key, node.arguments.length);  
        } else {
          const fn = this.expr(node.callee);
          this.emit('CALL', out, fn, node.arguments.length); 
        }
        return out;
      }

      case 'ArrowFunctionExpression':
      case 'FunctionExpression': {
        const def = this.functionExpr(node);
        const out = this.regs.alloc();
        this.emit('DEF_FUNC', out, def.funcId);
        return out;
      }

      case 'SequenceExpression': {
        let last = this.loadUndefined();
        for (const e of node.expressions) { 
          last = this.expr(e);
        }
        return last;
      }

      default:
        this.unsupported(node);
    }
  }

  private keyOf(node: any): number {
    if (node.computed) return this.expr(node.property);
    const name = node.property.type === 'Identifier' ? node.property.name : String(node.property.value);
    return this.loadConstStr(name);
  }

  /** 编译函数体，返回 funcId；函数体作为内联代码段，用 JUMP 跨越 */
  private functionExpr(node: any): { funcId: number } {
    const name = node.id?.name ?? '<anonymous>';
    const params: string[] = node.params.map((p: any) => {
      if (p.type !== 'Identifier') throw new CompileError('暂不支持解构参数 / 默认参数', this.line(p));
      return p.name;
    });

    const funcId = this.funcs.length;
    const funcs = this.funcs;
    // 占位，稍后填充
    funcs.push({ name, params, start: 0, registers: 0, locals: [] });

    const skip = this.newLabel('skipfun');
    this.jumpTo('JUMP', skip);
    const start = this.code.length;

    // 函数体使用独立的寄存器空间
    const savedRegs = this.regs;
    const savedLocals = this.currentFuncLocals;
    const savedLoops = this.loopStack;
    this.newFuncFrame();
    this.loopStack = [];

    const body = node.body;
    if (body.type === 'BlockStatement') {
      // 函数体内的函数声明同样提升到函数作用域开头
      for (const s of body.body) {
        if (s.type === 'FunctionDeclaration' && s.id) this.hoistFunction(s);
      }
      for (const s of body.body) this.statement(s);
    } else {
      // 箭头函数表达式体
      const r = this.expr(body);
      this.emit('RETURN', r);
    }
    const undef = this.regs.alloc();
    this.emit('LOAD_CONST', undef, UNDEFINED_POOL_ID);
    this.emit('RETURN', undef);

    funcs[funcId].registers = this.regs.max;
    funcs[funcId].locals = this.currentFuncLocals;
    funcs[funcId].start = start;

    this.regs = savedRegs;
    this.currentFuncLocals = savedLocals;
    this.loopStack = savedLoops;
    this.defineLabel(skip);

    return { funcId };
  }

  // ---------------- 反汇编 ----------------

  disassemble(): string {
    const lines: string[] = [];
    for (let i = 0; i < this.code.length; i++) {
      const ins = this.code[i];
      const addr = `0x${(i * 4).toString(16).padStart(4, '0')}`; // 展示用的伪地址
      lines.push(`${addr}  ${ins.name.padEnd(12)} ${ins.args.join(', ')}`);
    }
    return lines.join('\n');
  }
}

export function compile(source: string): Program {
  return new Compiler().compile(source);
}

export interface DisasmLine {
  addr: number;
  index: number;
  name: string;
  args: number[];
}

export function disassemble(program: Program): DisasmLine[] {
  return program.code.map((instr, index) => ({ addr: index, index, name: instr.name, args: instr.args }));
}

export function funcsOf(program: Program): FuncMeta[] {
  return (program as any).funcs as FuncMeta[];
}

/** 把名字/常量表中的索引还原为可读形式（展示与调试用） */
export function describeInstr(program: Program, instr: Instr): string[] {
  return instr.args.map((a) => String(a));
}
