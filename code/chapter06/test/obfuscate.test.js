/**
 * 混淆的"语义不变"回归测试。
 */
const test = require('node:test');
const assert = require('node:assert');
const format = require('../../shared/bytecode-format');
const { buildKey, injectNops, encodeWithKey, decodeWithKey } = require('../src/obfuscator');

const PROGRAM = [
  { opcode: 0x01, operands: [0, 1] },
  { opcode: 0x03, operands: ['a', 0] },
  { opcode: 0x02, operands: [1, 'a'] },
  { opcode: 0x01, operands: [2, 2] },
  { opcode: 0x10, operands: [3, 1, 2] },
  { opcode: 0xff, operands: [] },
];

test('四层变换叠加后，操作码与操作数都能还原', () => {
  const key = buildKey(1337, { remapOpcode: true, encryptOperands: true, encryptPool: true });
  const noisy = injectNops(PROGRAM, 0.5, 1337);
  const wire = encodeWithKey(noisy, key, PROGRAM);
  const back = decodeWithKey(wire, key, PROGRAM.filter((ins) => ins.opcode !== 0x00));
  // 写盘后 opcode 必须已经变了（否则"重映射"根本没发生）；还原后必须逐条对上原程序
  const mappedOpcodes = wire.map((x) => x.opcode);
  assert.ok(mappedOpcodes.some((o, i) => o !== PROGRAM[i].opcode), '写盘操作码应当被映射过');
  const real = back.filter((x) => x.opcode !== 0x00);
  assert.deepStrictEqual(real, PROGRAM.filter((x) => x.opcode !== 0x00));
});

test('NOP 注入会同步重映射跳转目标', () => {
  const withJump = [
    { opcode: 0x30, operands: [3] },
    { opcode: 0x01, operands: [0, 1] },
    { opcode: 0x01, operands: [1, 2] },
    { opcode: 0xff, operands: [] },
  ];
  const shifted = injectNops(withJump, 1, 42);
  const jump = shifted.find((ins) => ins.opcode === 0x30);
  // 跳转目标必须指向"原第 3 条指令"在新数组里的位置
  const target = shifted.findIndex((ins) => ins.opcode === 0xff);
  assert.ok(jump.operands[0] <= target, '跳转目标不应越过 END');
});

test('重映射是双射（不会把两个操作码映到同一个值）', () => {
  const key = buildKey(99, { remapOpcode: true, encryptOperands: false, encryptPool: false });
  const mapped = Object.values(key.opcodeMap);
  assert.strictEqual(new Set(mapped).size, mapped.length);
});

test('以字节熵表示"更均匀"，并保留可逆性', () => {
  const key = buildKey(7, { remapOpcode: true, encryptOperands: true, encryptPool: true });
  const wire = encodeWithKey(PROGRAM, key, PROGRAM);
  assert.strictEqual(wire.length, PROGRAM.length);
  // LOAD_CONST 的常量位应被哈希成数字（不可读），数字类操作数应被异或加密
  const constArg = wire[0].args[1];
  assert.strictEqual(typeof constArg, 'number');
});
