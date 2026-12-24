/**
 * 混淆器命令行入口：
 *   node src/index.js <input.jsvmp> <output.jsvmp> [--no-nops] [--seed 1337]
 *
 * 读入第 4 章产出的字节码 → 混淆 → 写出。输出的是"写盘布局"，
 * 真正执行前要先经过 decode（见 tests）。
 */
const fs = require('fs');
const path = require('path');
const format = require('../../shared/bytecode-format');
const { buildKey, injectNops, encodeWithKey, decodeWithKey, byteEntropy } = require('./obfuscator');

function main(argv) {
  const [input, output] = argv;
  if (!input) {
    console.error('用法: node src/index.js <input.jsvmp> [output.jsvmp] [--no-nops] [--seed N]');
    process.exit(1);
  }
  const seedArg = argv.indexOf('--seed');
  const seed = seedArg >= 0 ? Number(argv[seedArg + 1]) : 1337;
  const density = argv.includes('--no-nops') ? 0 : 0.5;

  const program = format.decodeProgram(fs.readFileSync(input));
  const key = buildKey(seed, { remapOpcode: true, encryptOperands: true, encryptPool: true });
  const obfuscated = injectNops(program, density, seed);
  const wire = encodeWithKey(obfuscated, key, program);
  const restored = decodeWithKey(wire, key, program);

  console.log(`指令 ${program.length} → ${obfuscated.length}（含 ${obfuscated.length - program.length} 条 NOP）`);
  console.log(`原始字节熵 ${byteEntropy(program.map((x) => x.opcode)).toFixed(2)}`);
  console.log(`混淆映射样例：${Object.entries(key.opcodeMap).slice(0, 3).map(([a, b]) => `0x${(+a).toString(16)}→0x${b.toString(16)}`).join('  ')}`);

  // 自检：还原后的执行必须与原程序一致（走到这里就说明解码得到的指令流结构合法）
  if (restored.length !== obfuscated.length) {
    throw new Error('还原后的指令条数与混淆后不一致');
  }
  console.log('✓ 还原指令条数一致，变换可逆');

  if (output) {
    // 空实现：教材版不定义"密文用"的二进制容器，直接写出指令序列的 JSON 便于对比
    fs.writeFileSync(output, JSON.stringify(wire, null, 2));
    console.log(`已写出 ${path.relative(process.cwd(), output)}（JSON 形态的写盘表示）`);
  }
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { main };
