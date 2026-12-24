/**
 * 字节码格式的回归测试：编码 → 解码 → 再编码，必须逐字节一致。
 *
 * 为什么要单独测这件事：
 * 第 4 章的编码器与第 5 章的解码器曾经各写各的格式，"第 4 章编出来的字节码第 5 章解不开"，
 * 而两边各自的单元测试都是绿的。这组测试直接跨两章跑，就是为了堵住这种"各自都自洽"的漏洞。
 */

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const format = require('./bytecode-format');

/** 覆盖每种操作数种类的一条样例程序 */
const SAMPLE = [
  { opcode: 0x00, operands: [] },                    // NOP
  { opcode: 0x01, operands: [0, 42] },               // LOAD_CONST 数字
  { opcode: 0x01, operands: [1, '文本'] },            // LOAD_CONST 字符串（含 UTF-8）
  { opcode: 0x01, operands: [2, true] },             // LOAD_CONST 布尔
  { opcode: 0x01, operands: [3, null] },             // LOAD_CONST null
  { opcode: 0x02, operands: [4, '变量'] },            // LOAD_VAR
  { opcode: 0x03, operands: ['target', 4] },         // STORE_VAR
  { opcode: 0x04, operands: [5, 4] },                // MOVE
  { opcode: 0x10, operands: [6, 5, 4] },             // ADD
  { opcode: 0x30, operands: [12] },                  // JUMP
  { opcode: 0x31, operands: [6, 12] },               // JUMP_IF_TRUE
  { opcode: 0x33, operands: [7, 8, 2, 9, 10] },      // CALL dst, fn, argc=2, args
  { opcode: 0x34, operands: [1, 7] },                // RETURN 1, reg（有返回值）
  { opcode: 0x34, operands: [0, 0] },                // RETURN 0, 0（无返回值，寄存器位占位）
  { opcode: 0x50, operands: [11, 'fn', 2, 1, 'a,b'] }, // DEF_FUNC 带参数名
  { opcode: 0x54, operands: [11] },                  // BIND_THIS
  { opcode: 0xff, operands: [] },                    // END
];

test('编码 → 解码 → 再编码，逐字节一致', () => {
  const bytes1 = format.encodeProgram(SAMPLE);
  const decoded = format.decodeProgram(bytes1);
  assert.deepStrictEqual(decoded, SAMPLE);
  const bytes2 = format.encodeProgram(decoded);
  assert.deepStrictEqual(bytes2, bytes1);
});

test('未登记的操作码会被明确拒绝，而不是写成"看起来合法"的字节', () => {
  assert.throws(() => {
    const w = new format.ByteWriter();
    format.encodeInstruction(w, 0x7f, []);
  }, /未登记/);
});

test('截断的字节流报出精确偏移', () => {
  const bytes = format.encodeProgram(SAMPLE);
  assert.throws(() => format.decodeProgram(bytes.subarray(0, bytes.length - 10)), /截断|提前结束/);
});

test('第 4 章编码器与第 5 章解码器走同一条格式', () => {
  const InstructionEncoder = require(path.join(__dirname, '../chapter04/src/encoder.js'));
  const VMDecoder = require(path.join(__dirname, '../chapter05/src/decoder.js'));

  const encoder = new InstructionEncoder();
  for (const b of format.MAGIC) encoder.writeByte(b);
  encoder.writeByte(format.VERSION_MAJOR).writeByte(format.VERSION_MINOR);
  encoder.writeInt32(SAMPLE.length);
  for (const ins of SAMPLE) encoder.encodeInstruction(ins.opcode, ...ins.operands);

  const decoder = new VMDecoder(encoder.getBytes());
  assert.deepStrictEqual(decoder.decodeAll(), SAMPLE);
});
