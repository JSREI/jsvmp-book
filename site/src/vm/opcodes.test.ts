import { describe, expect, it } from 'vitest';
import { ISA, OP_BY_CODE, OP_BY_NAME } from './isa';
import { compile } from './compiler';
import { encodeInstruction, decodeInstruction } from './encoder';
import { VM } from './vm';

describe('指令集与书稿对齐', () => {
  it('操作码唯一', () => {
    const codes = ISA.map((d) => d.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('书中列出的名字全部存在', () => {
    // 与 docs/chapter03.md 3.4 的表格逐条比对
    const bookNames = [
      'NOP', 'LOAD_CONST', 'LOAD_VAR', 'STORE_VAR', 'MOVE',
      'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'NEG', 'AND', 'OR', 'NOT',
      'BIT_AND', 'BIT_OR', 'BIT_XOR', 'BIT_NOT', 'SHIFT_LEFT', 'SHIFT_RIGHT', 'SHIFT_URIGHT',
      'EQ', 'NE', 'LT', 'LE', 'GT', 'GE', 'STRICT_EQ', 'STRICT_NE',
      'JUMP', 'JUMP_IF_TRUE', 'JUMP_IF_FALSE', 'CALL', 'RETURN', 'THROW',
      'NEW_OBJECT', 'NEW_ARRAY', 'GET_PROP', 'SET_PROP', 'GET_ELEMENT', 'SET_ELEMENT',
      'DELETE_PROP', 'HAS_PROP', 'DEF_FUNC', 'CREATE_CLOSURE', 'ENTER_SCOPE', 'EXIT_SCOPE', 'BIND_THIS',
      'DEBUG', 'CHECK_ENV', 'OBFUSCATE',
    ];
    for (const name of bookNames) expect(OP_BY_NAME[name], name).toBeDefined();
  });

  it('每个指令都能编码并原样解码', () => {
    for (const def of ISA) {
      const args = def.operands.map((_, i) => i + 1);
      const enc = encodeInstruction({ name: def.name, args });
      const dec = decodeInstruction(enc.bytes, 0);
      expect(dec.instr.name).toBe(def.name);
      expect(dec.instr.args).toEqual(args.map((a) => a & 0xff));
      expect(dec.next).toBe(enc.bytes.length);
      expect(OP_BY_CODE[def.code]?.name).toBe(def.name);
    }
  });
});

describe('新增指令的执行语义', () => {
  it('GET_ELEMENT / SET_ELEMENT / HAS_PROP 直接构造指令执行', () => {
    // 手写一小段指令流：让 VM 直接执行这三条指令，验证它们的语义
    const program = {
      registers: 8,
      pool: [undefined as unknown as null, 'x', 10, 20] as Array<string | number | boolean | null>,
      names: ['obj'],
      code: [
        { name: 'NEW_OBJECT', args: [0] },
        { name: 'LOAD_CONST', args: [1, 2] }, // R1 = 10
        { name: 'SET_ELEMENT', args: [0, 1, 1] }, // obj[10] <- 10
        { name: 'GET_ELEMENT', args: [2, 0, 1] }, // R2 = obj[10]
        { name: 'HAS_PROP', args: [3, 0, 1] }, // R3 = (10 in obj)
        { name: 'DEBUG', args: [2] },
        { name: 'DEBUG', args: [3] },
        { name: 'END', args: [] },
      ],
      entry: 0,
      asm: '',
    } as any;
    const r = new VM(program).run();
    expect(r.error).toBeUndefined();
    expect(r.output[0]).toMatch(/R2 = 10$/);
    expect(r.output[1]).toMatch(/R3 = true$/);
  });

  it('CREATE_CLOSURE 以当前环境为父环境', () => {
    const program = compile('function outer() { function inner() { return 1; } return inner; } console.log(outer()());');
    const r = new VM(program).run();
    expect(r.output).toEqual(['1']);
  });
});
