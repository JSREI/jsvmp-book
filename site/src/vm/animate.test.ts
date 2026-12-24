import { describe, expect, it } from 'vitest';
import { compile } from './compiler';
import { runSource } from './vm';
import { encodeProgram } from './encoder';
import { buildKey, byteEntropy, decodeWithKey, encodeWithKey, injectNops } from './obfuscate';
import { observeInvariants, runPipeline, tamperOperand } from './animate';

describe('不变量检查（完整性校验）', () => {
  it('完整字节码通过全部校验', () => {
    const program = compile('let a = 1; let b = a + 2; console.log(b);');
    const report = observeInvariants(program);
    expect(report.total).toBeGreaterThan(0);
    expect(report.violations).toEqual([]);
  });

  it('篡改一条指令的操作数会被发现（结构层面或指纹层面）', () => {
    const program = compile('let a = 1; let b = a + 2; console.log(b);');
    const tampered = tamperOperand(program, 0, 1);
    const report = observeInvariants(tampered);
    const structural = report.violations.length > 0;
    const fingerprint = report.checksum !== observeInvariants(program).checksum;
    expect(structural || fingerprint).toBe(true);
    expect(fingerprint).toBe(true);
  });

  it('越界地址与帧尾计数不符都会被标记', () => {
    const program = compile('console.log(1);');
    const broken = { ...program, code: [...program.code, { name: 'JUMP', args: [9999] }] };
    expect(observeInvariants(broken).violations.some((v) => v.message.includes('越界'))).toBe(true);
  });
});

describe('流水线实验室的数据管线', () => {
  it('五个阶段都有真实数据', () => {
    const stats = runPipeline('let a = 10; console.log(a * 2);');
    expect(stats.astNodes).toBeGreaterThan(0);
    expect(stats.instructions).toBeGreaterThan(0);
    expect(stats.bytes).toBeGreaterThan(stats.instructions);
    expect(stats.steps).toBeGreaterThan(0);
    expect(stats.samples.length).toBeGreaterThan(0);
    expect(stats.counts.isa).toBe(stats.instructions);
    expect(stats.counts.bytes).toBe(stats.instructions);
  });
});

describe('混淆后的字节码仍可还原执行', () => {
  it('四层变换叠加后输出一致', () => {
    const program = compile('let s = 0; for (let i = 0; i < 4; i++) { s += i; } console.log(s);');
    const plain = runSource(program);
    const key = buildKey(424242, { remapOpcode: true, encryptOperands: true, encryptPool: true });
    const noisy = injectNops(program, 0.6, 99);
    const wire = encodeWithKey(noisy, key);
    const restored = runSource(decodeWithKey(wire, noisy, key));
    expect(restored.output).toEqual(plain.output);
    expect(wire.code.length).toBeGreaterThan(program.code.length);
  });
});

describe('混淆实验室（第 6 章 6.6.2）引用的那组实测数字', () => {
  // 这组数字在书稿里被当作"实测结果"列出，所以必须由测试真正守住：
  // 书稿里的 171 字节 / 熵 4.65 用的是与 ObfuscatorLab 相同的扁平写盘公式
  // （opcode + 操作数个数 + 每个操作数 & 0xff），而不是 encoder 的帧式字节。
  const SRC = 'function fib(n) {\n  if (n < 2) return n;\n  return fib(n - 1) + fib(n - 2);\n}\nconsole.log(fib(6));';

  it('原始与混淆后的指标与书稿一致', () => {
    const program = compile(SRC);
    const plain = runSource(program);
    const enc = encodeProgram(program);
    const wireFlat = (code: ReturnType<typeof compile>['code']) =>
      code.flatMap((c) => [c.name, c.args.length, ...c.args.map((a) => a & 0xff)]);

    const key = buildKey(1337, { remapOpcode: true, encryptOperands: true, encryptPool: true });
    const noisy = injectNops(program, 0.5, 1337);
    const wire = encodeWithKey(noisy, key);

    // 写盘字节：与实验室一致，用"映射后的 opcode + 个数 + 操作数"扁平序列
    const wireBytes = wire.code.flatMap((c) => [c.opcode, c.args.length, ...c.args.map((a) => a & 0xff)]);
    const plainBytes = enc.perInstr.flatMap((e) => e.bytes);

    expect(program.code.length).toBe(34);
    expect(noisy.code.length).toBe(52);
    expect(noisy.code.filter((i) => i.name === 'NOP').length).toBe(18);
    expect(enc.total).toBe(204);
    expect(wireBytes.length).toBe(171);
    expect(byteEntropy(plainBytes).toFixed(2)).toBe('4.00');
    expect(byteEntropy(wireBytes).toFixed(2)).toBe('4.65');
    expect(plain.steps).toBe(306);
    expect(runSource(noisy).steps).toBe(448);
    expect(plain.output).toEqual(['8']);
    expect(runSource(decodeWithKey(wire, noisy, key)).output).toEqual(['8']);
  });
});
