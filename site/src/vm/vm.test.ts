import { describe, expect, it } from 'vitest';
import { compile } from './compiler';
import { encodeProgram, decodeProgram } from './encoder';
import { runSource } from './vm';

const run = (src: string) => {
  const program = compile(src);
  return { program, ...runSource(program) };
};

describe('编译器与 VM', () => {
  it('算术与变量', () => {
    const r = run('let a = 10; let b = a * 2 + 3; console.log(b);');
    expect(r.error).toBeUndefined();
    expect(r.output).toEqual(['23']);
  });

  it('if/else', () => {
    const r = run('let a = 3; let b = 9; let m = 0; if (a > b) { m = a; } else { m = b; } console.log(m);');
    expect(r.output).toEqual(['9']);
  });

  it('for 循环与 continue/break', () => {
    const r = run('let s = 0; for (let i = 0; i < 5; i++) { if (i === 2) continue; if (i === 4) break; s += i; } console.log(s);');
    expect(r.output).toEqual(['4']);
  });

  it('递归阶乘', () => {
    const r = run('function f(n) { if (n <= 1) return 1; return n * f(n - 1); } console.log(f(6));');
    expect(r.output).toEqual(['720']);
  });

  it('闭包捕获环境', () => {
    const r = run(`
      function makeCounter() {
        let c = 0;
        return function () { c += 1; return c; };
      }
      const inc = makeCounter();
      inc(); inc(); console.log(inc());
    `);
    expect(r.output).toEqual(['3']);
  });

  it('对象与成员调用', () => {
    const r = run(`
      const obj = { name: "jsvmp", times: 2 };
      obj.greet = function () { return "hi " + obj.name; };
      console.log(obj.greet());
    `);
    expect(r.output).toEqual(['hi jsvmp']);
  });

  it('数组方法调用', () => {
    const r = run(`
      const arr = [3, 1, 2];
      arr.push(5);
      console.log(arr.length);
      console.log(arr.join("-"));
    `);
    expect(r.output).toEqual(['4', '3-1-2-5']);
  });

  it('字符串模板', () => {
    const r = run('let n = 4; console.log(`n = ${n}, n^2 = ${n * n}`);');
    expect(r.output).toEqual(['n = 4, n^2 = 16']);
  });

  it('逻辑短路与三元', () => {
    const r = run('let a = 0; let b = 5; let x = a || b; let y = a ? "t" : "f"; console.log(x); console.log(y);');
    expect(r.output).toEqual(['5', 'f']);
  });

  it('字节码编码可逆', () => {
    const program = compile('let a = 1 + 2; console.log(a);');
    const enc = encodeProgram(program);
    const decoded = decodeProgram(enc.perInstr);
    expect(decoded.map((i) => i.name)).toEqual(program.code.map((i) => i.name));
    expect(decoded.map((i) => i.args)).toEqual(program.code.map((i) => i.args));
  });
});

describe('编码器布局', () => {
  it('帧长字段等于字节数', () => {
    const program = compile('let a = 1;');
    const enc = encodeProgram(program);
    for (const e of enc.perInstr) {
      expect(e.bytes[1]).toBe(e.bytes.length);
    }
  });
});
