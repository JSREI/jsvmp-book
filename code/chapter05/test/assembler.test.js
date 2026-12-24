/**
 * 汇编器回归测试：汇编出来的 .bin 必须能被解码器读、被解释器跑。
 *
 * 这里的坑很典型：汇编器、解码器、解释器各自"看起来对"，但字节布局不一致时
 * 只有把它们串起来跑才会暴露。所以测试直接从汇编文本一路走到执行结果。
 */
const test = require('node:test');
const assert = require('node:assert');
const Assembler = require('../src/assembler');
const VMDecoder = require('../src/decoder');
const VM = require('../src/vm');

function run(asm) {
  const buf = new Assembler().assemble(asm);
  const ins = new VMDecoder(buf).decodeAll();
  const vm = new VM();
  vm.loadBytecode(buf);
  const out = [];
  const orig = console.log;
  console.log = (...a) => out.push(a.join(' '));
  try {
    vm.run();
  } finally {
    console.log = orig;
  }
  return { buf, ins, out };
}

test('常量、算术与 console.log', () => {
  const { out } = run(`
LOAD_CONST r0, 5
LOAD_CONST r1, 7
ADD r2, r0, r1
LOAD_CONST r3, "7 + 5 = "
ADD r4, r3, r2
LOAD_VAR r5, console
LOAD_CONST r6, log
GET_PROP r7, r5, r6
CALL r8, r7, 1, r4
END`);
  assert.deepStrictEqual(out, ['7 + 5 = 12']);
});

test('标签跳转（前缀式 :label 与伪指令 name: 都支持）', () => {
  // 循环体从 :loop 开始，初始化在它之前；回边指回 :loop 而不是 :loop 之上的 LOAD_CONST
  const { out } = run(`
LOAD_CONST r0, 0
LOAD_CONST r1, 1
LOAD_CONST r2, 3
:loop
ADD r0, r0, r1
LT r3, r0, r2
JUMP_IF_TRUE r3, loop
LOAD_VAR r4, console
LOAD_CONST r5, log
GET_PROP r6, r4, r5
CALL r7, r6, 1, r0
END`);
  assert.deepStrictEqual(out, ['3']);
});

test('RETURN 无返回值与有返回值都编码成固定 2 操作数', () => {
  const noValue = run('RETURN').ins[0];
  const withValue = run('RETURN r2').ins[0];
  assert.deepStrictEqual(noValue.operands, [0, 0]);
  assert.deepStrictEqual(withValue.operands, [1, 2]);
});

test('函数定义 + 按名绑定参数 + 返回', () => {
  const { out } = run(`
JUMP :main
:add
ENTER_SCOPE
LOAD_VAR r0, a
LOAD_VAR r1, b
ADD r2, r0, r1
RETURN r2
EXIT_SCOPE
:main
LOAD_CONST r5, 3
LOAD_CONST r6, 4
DEF_FUNC r7, add, 2, :add, "a,b"
CALL r8, r7, 2, r5, r6
LOAD_CONST r9, "add(3,4) = "
ADD r10, r9, r8
LOAD_VAR r11, console
LOAD_CONST r12, log
GET_PROP r13, r11, r12
CALL r14, r13, 1, r10
END`);
  assert.deepStrictEqual(out, ['add(3,4) = 7']);
});
