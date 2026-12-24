import { describe, expect, it } from 'vitest';
import { compile } from './compiler';
import { disasmText, renderOperand } from './vm';

/** 反汇编必须按指令定义的操作数种类渲染，而不是按位置猜 */
describe('反汇编', () => {
  const lines = disasmText(compile('let a = 10;\nlet b = a * 2 + 3;\nconsole.log(b);'));

  it('寄存器、名字、常量池、跳转目标各有自己的写法', () => {
    const norm = (s: string) => s.replace(/\s+/g, ' ');
    expect(norm(lines[0])).toBe('000 LOAD_CONST R0, 10');
    expect(norm(lines[1])).toBe('001 STORE_VAR "a", R0');
    expect(norm(lines[2])).toBe('002 LOAD_VAR R0, "a"');
  });

  it('方法调用把 this / 键 / 实参个数都标清楚', () => {
    const norm = (s: string) => s.replace(/\s+/g, ' ');
    const call = lines.find((l) => l.includes('CALL_METHOD'))!;
    expect(norm(call)).toBe('012 CALL_METHOD R1, R2, R3, 1');
  });

  it('跳转目标渲染成 @地址', () => {
    const jumps = disasmText(compile('let x = 1; if (x > 0) { x = 2; } console.log(x);')).filter((l) => l.includes('JUMP'));
    expect(jumps.length).toBeGreaterThan(0);
    expect(jumps[0]).toMatch(/@\d+/);
  });

  it('操作数种类未知时退回十进制', () => {
    expect(renderOperand({ pool: [], names: [] } as any, { name: 'X', args: [] }, undefined, 7, 0)).toBe('7');
  });
});
