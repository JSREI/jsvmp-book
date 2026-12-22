/**
 * 实验六：混淆实验室
 *
 * 勾选三种保护手段，实时观察字节熵与字节转储的变化，
 * 再点「解密还原执行」证明：混淆只改变形态，不改变语义。
 */
import { useMemo, useState } from 'react';
import { compile } from '../vm/compiler';
import { encodeProgram } from '../vm/encoder';
import { runSource } from '../vm/vm';
import { buildKey, encodeWithKey, decodeWithKey, byteEntropy, injectNops } from '../vm/obfuscate';
import { Panel, Metric, Toggle, Slider, Legend } from '../components/ui';

const SOURCE = `function fib(n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}
let out = [];
for (let i = 0; i < 7; i++) {
  out.push(fib(i));
}
console.log(out.join(","));`;

export default function ObfuscatorLab({ embedded = false }: { embedded?: boolean }) {
  const [remap, setRemap] = useState(true);
  const [encryptOperands, setEncryptOperands] = useState(false);
  const [encryptPool, setEncryptPool] = useState(false);
  const [nops, setNops] = useState(false);
  const [density, setDensity] = useState(50);
  const [seed, setSeed] = useState(1337);

  const base = useMemo(() => {
    const program = compile(SOURCE);
    return { program, enc: encodeProgram(program) };
  }, []);

  const obf = useMemo(() => {
    const key = buildKey(seed, { remapOpcode: remap, encryptOperands, encryptPool });
    const withNops = nops ? injectNops(base.program, density / 100, seed) : base.program;
    const wire = encodeWithKey(withNops, key);
    const original = runSource(base.program);
    const obfuscated = runSource(withNops);
    let restoredText = '';
    let execOk = false;
    try {
      const r = runSource(decodeWithKey(wire, withNops, key));
      restoredText = r.output.join('\n');
      execOk = restoredText === original.output.join('\n');
    } catch (e: any) {
      restoredText = String(e?.message ?? e);
    }
    const wirePlainBytes = wire.code.flatMap((c) => [c.opcode, c.args.length, ...c.args.map((a) => a & 0xff)]);
    const plainBytes = base.enc.perInstr.flatMap((e) => e.bytes);
    const nopCount = withNops.code.filter((c) => c.name === 'NOP').length;
    return {
      key,
      wire,
      programNops: withNops,
      original,
      obfuscated,
      restoredText,
      execOk,
      entropyBefore: byteEntropy(plainBytes),
      entropyAfter: byteEntropy(wirePlainBytes),
      wireBytes: wirePlainBytes,
      plainBytes,
      nopCount,
      consts: wire.pool.slice(0, 10),
    };
  }, [base, remap, encryptOperands, encryptPool, nops, density, seed]);

  const hexRows = useMemo(() => {
    const bytes = obf.wireBytes;
    const rows: string[] = [];
    for (let i = 0; i < Math.min(bytes.length, 16 * 22); i += 16) {
      const slice = bytes.slice(i, i + 16);
      const hex = slice.map((b) => b.toString(16).padStart(2, '0')).join(' ');
      const ascii = slice.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '·')).join('');
      rows.push(`${i.toString(16).padStart(4, '0')}  ${hex.padEnd(47)}  |${ascii}|`);
    }
    return rows;
  }, [obf]);

  return (
    <div className={embedded ? 'lab obf-lab is-embedded' : 'lab obf-lab'}>
      <div className="lab-main">
        <Panel title="保护手段" hint="可自由叠加" accent="#ff6fb5" right={<button className="btn btn-icon" onClick={() => setSeed((s) => (s * 7919 + 13) % 65521)}>换密钥</button>}>
          <div className="obf-switches">
            <div className="obf-switch">
              <Toggle label="操作码重映射" checked={remap} onChange={setRemap} accent="#ff6fb5" />
              <span className="obf-switch-hint">每条指令的操作码按 seed 置换后写盘，VM 持表反解</span>
            </div>
            <div className="obf-switch">
              <Toggle label="操作数加密" checked={encryptOperands} onChange={setEncryptOperands} accent="#ffb86b" />
              <span className="obf-switch-hint">寄存器号、地址等数值与按位置派生的密钥异或</span>
            </div>
            <div className="obf-switch">
              <Toggle label="常量加密" checked={encryptPool} onChange={setEncryptPool} accent="#a78bfa" />
              <span className="obf-switch-hint">常量池中的字符串与数字被哈希为整数</span>
            </div>
            <div className="obf-switch">
              <Toggle label="NOP 噪声注入" checked={nops} onChange={setNops} accent="#46e0d0" />
              <span className="obf-switch-hint">插入空操作，打乱偏移与长度（跳转目标会自动重映射）</span>
            </div>
          </div>
          {nops && (
            <div className="obf-density">
              <Slider label="注入密度" value={density} min={5} max={200} step={5} onChange={setDensity} unit="%" accent="#46e0d0" />
            </div>
          )}
          <div className="obf-key mono">
            seed <span style={{ color: '#ff6fb5' }}>{seed}</span> · 操作数密钥 <span style={{ color: '#ffb86b' }}>0x{obf.key.operandKey.toString(16)}</span> · 常量密钥{' '}
            <span style={{ color: '#a78bfa' }}>0x{obf.key.poolKey.toString(16)}</span>
          </div>
        </Panel>

        <div className="metric-row">
          <Metric label="原始字节熵" value={obf.entropyBefore.toFixed(2)} hint="比特/字节，最大 8" accent="#8ea3bf" />
          <Metric label="混淆后熵" value={obf.entropyAfter.toFixed(2)} accent="#ff6fb5" />
          <Metric label="指令数" value={`${base.program.code.length} → ${obf.programNops.code.length}`} hint={`含 ${obf.nopCount} 条 NOP`} accent="#46e0d0" />
          <Metric label="执行步数" value={`${obf.original.steps} → ${obf.obfuscated.steps}`} accent="#ffb86b" />
          <Metric label="语义一致" value={obf.execOk ? '✓' : '✗'} hint="还原后输出 = 原程序输出" accent={obf.execOk ? '#86efac' : '#ff7a7a'} />
        </div>

        <Panel title="混淆后的字节转储" hint="数值看起来更均匀、更不可读" accent="#ff6fb5">
          <div className="obf-hexdump mono">
            {hexRows.map((r, i) => (
              <div key={i} className="obf-hexdump-row">{r}</div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="lab-side">
        <Panel title="加密后的常量池" hint="字符串已不可辨识" accent="#a78bfa">
          <div className="obf-const-list mono">
            {obf.consts.map((v, i) => (
              <div key={i} className="obf-const-row">
                <span className="obf-const-idx">[{i}]</span>
                <span className="obf-const-val">0x{(v >>> 0).toString(16).padStart(8, '0')}</span>
                <span className="obf-const-kind">{obf.wire.poolKind[i] ?? ''}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="操作码映射（前 12 条）" hint="原码 → 写盘码" accent="#ff6fb5">
          <div className="obf-opmap mono">
            {Object.entries(obf.key.opcodeMap).slice(0, 12).map(([orig, mapped]) => (
              <div key={orig} className="obf-opmap-row">
                <span>0x{Number(orig).toString(16).padStart(2, '0')}</span>
                <span className="obf-opmap-arrow">→</span>
                <span style={{ color: '#ff6fb5' }}>0x{Number(mapped).toString(16).padStart(2, '0')}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="解密还原并执行" hint="证明混淆只是一层壳" accent="#86efac">
          <div className="console-box mono">
            {obf.restoredText.split('\n').map((l, i) => (
              <div key={i} className="console-line"><span className="console-prompt">›</span>{l}</div>
            ))}
            <div className={`obf-verify ${obf.execOk ? 'ok' : 'bad'}`}>{obf.execOk ? '✓ 还原执行 = 原程序执行' : '✗ 还原后行为不一致'}</div>
          </div>
        </Panel>

        <Panel title="原程序输出" hint="用于对比" accent="#46e0d0">
          <div className="console-box mono">
            {obf.original.output.map((l, i) => (
              <div key={i} className="console-line"><span className="console-prompt">›</span>{l}</div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
