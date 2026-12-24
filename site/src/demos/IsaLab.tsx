/**
 * 实验三：指令集工作台
 *
 * 浏览书中第 3 章定义的完整指令集；选中任意一条，右侧逐字节展示
 * 「操作码 / 帧长 / 类型位串 / 操作数 / 帧尾」的二进制布局，
 * 并可编辑操作数、做编码 → 解码的往返验证。
 */
import { useMemo, useState } from 'react';
import { ISA, CATEGORY_META, type Category, type OpDef } from '../vm/isa';
import { encodeInstruction, decodeInstruction, ROLE_COLOR, ROLE_LABEL, type ByteRole } from '../vm/encoder';
import { Panel, Segmented, Metric, Toggle, Legend } from '../components/ui';

const CATEGORIES: Array<Category | 'all'> = ['all', 'data', 'arith', 'compare', 'control', 'object', 'func', 'special'];

const DEFAULT_ARGS: Record<string, number[]> = {
  LOAD_CONST: [3, 7],
  LOAD_VAR: [5, 2],
  STORE_VAR: [2, 5],
  ADD: [3, 1, 2],
  JUMP_IF_FALSE: [4, 19],
  CALL: [7, 3, 2],
  NEW_ARRAY: [6, 3],
  SET_PROP: [1, 2, 3],
  DEF_FUNC: [4, 0],
};

const ROLE_ORDER: ByteRole[] = ['opcode', 'framelen', 'tag', 'operand', 'footer'];

export default function IsaLab({ embedded = false }: { embedded?: boolean }) {
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [selectedName, setSelectedName] = useState<string>('ADD');
  const [showDecode, setShowDecode] = useState(true);
  const [args, setArgs] = useState<number[]>(DEFAULT_ARGS.ADD);
  const [highlightIndex, setHighlightIndex] = useState<number | null>(null);

  const filtered = useMemo(() => (category === 'all' ? ISA : ISA.filter((o) => o.category === category)), [category]);
  const selected = ISA.find((o) => o.name === selectedName) ?? ISA[0];

  const pick = (op: OpDef) => {
    setSelectedName(op.name);
    const defaults = DEFAULT_ARGS[op.name] ?? op.operands.map((_, i) => i + 1);
    setArgs(defaults.slice(0, op.operands.length));
  };

  const enc = useMemo(() => encodeInstruction({ name: selected.name, args: args.slice(0, selected.operands.length) }), [selected, args]);
  const decoded = useMemo(() => {
    try {
      const d = decodeInstruction(enc.bytes, 0);
      return { ok: true as const, instr: d.instr };
    } catch (e: any) {
      return { ok: false as const, error: String(e?.message ?? e) };
    }
  }, [enc]);

  const same = decoded.ok && decoded.instr.name === selected.name && JSON.stringify(decoded.instr.args) === JSON.stringify(args.slice(0, selected.operands.length));

  return (
    <div className={embedded ? 'lab isa-lab is-embedded' : 'lab isa-lab'}>
      <div className="lab-main">
        <Panel title="指令集" hint={`${filtered.length} / ${ISA.length} 条`} accent="#ffb86b">
          <div className="isa-filters">
            {CATEGORIES.map((c) => (
              <button key={c} className={`uiseg-btn ${category === c ? 'is-active' : ''}`} onClick={() => setCategory(c)}>
                {c === 'all' ? '全部' : CATEGORY_META[c as Category].label}
              </button>
            ))}
          </div>
          <div className="isa-list">
            {filtered.map((op) => (
              <button
                key={op.name}
                className={`isa-row ${op.name === selected.name ? 'is-active' : ''}`}
                onClick={() => pick(op)}
                style={{ ['--cat' as string]: CATEGORY_META[op.category].color }}
              >
                <span className="isa-row-code mono">0x{op.code.toString(16).padStart(2, '0').toUpperCase()}</span>
                <span className="isa-row-name mono">{op.name}</span>
                <span className="isa-row-cat" style={{ color: CATEGORY_META[op.category].color }}>
                  {CATEGORY_META[op.category].label}
                </span>
                <span className="isa-row-desc">{op.desc}</span>
              </button>
            ))}
          </div>
        </Panel>
      </div>

      <div className="lab-side">
        <Panel
          title={`编码 · ${selected.name}`}
          hint="逐字节观察一条指令"
          right={<Toggle label="显示解码" checked={showDecode} onChange={setShowDecode} accent="#ffb86b" />}
          accent="#ffb86b"
        >
          <div className="isa-op-card" style={{ ['--cat' as string]: CATEGORY_META[selected.category].color }}>
            <div className="isa-op-head">
              <span className="isa-op-name mono">{selected.name}</span>
              <span className="isa-op-code mono">0x{selected.code.toString(16).padStart(2, '0').toUpperCase()}</span>
              <span className="chip">{CATEGORY_META[selected.category].label}</span>
            </div>
            <p className="isa-op-desc">{selected.desc}</p>
            {selected.operands.length > 0 ? (
              <div className="isa-op-args">
                {selected.operands.map((o, i) => (
                  <label key={i} className="isa-arg">
                    <span className="isa-arg-label mono">{o.label}</span>
                    <input
                      className="isa-arg-input mono"
                      type="number"
                      min={0}
                      max={255}
                      value={args[i] ?? 0}
                      onChange={(e) => {
                        const next = [...args];
                        next[i] = Number(e.target.value) & 0xff;
                        setArgs(next);
                      }}
                    />
                    <span className="isa-arg-kind">{kindLabel(o.kind)}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="isa-op-noargs">无操作数</p>
            )}
          </div>
        </Panel>

        <Panel title="字节布局" hint="悬停高亮字段含义" accent="#ffb86b">
          <ByteStrip enc={enc} highlightIndex={highlightIndex} onHover={setHighlightIndex} />
          <Legend items={ROLE_ORDER.map((r) => ({ color: ROLE_COLOR[r], label: ROLE_LABEL[r] }))} />
          <div className="isa-layout-table">
            {enc.bytes.map((b, i) => (
              <div key={i} className={`isa-layout-row ${highlightIndex === i ? 'is-hot' : ''}`} onMouseEnter={() => setHighlightIndex(i)} onMouseLeave={() => setHighlightIndex(null)}>
                <span className="isa-layout-idx mono">{i}</span>
                <span className="isa-layout-byte mono" style={{ color: ROLE_COLOR[enc.roles[i]] }}>
                  {b.toString(16).padStart(2, '0').toUpperCase()}
                </span>
                <span className="isa-layout-bin mono">{bin(b)}</span>
                <span className="isa-layout-role" style={{ color: ROLE_COLOR[enc.roles[i]] }}>{ROLE_LABEL[enc.roles[i]]}</span>
                <span className="isa-layout-hint">{enc.hints[i]}</span>
              </div>
            ))}
          </div>
        </Panel>

        {showDecode && (
          <Panel title="解码往返验证" accent={same ? '#86efac' : '#ff7a7a'}>
            <div className="isa-decode">
              <div className="isa-decode-head">
                <span className={`dot ${same ? 'is-ok' : 'is-bad'}`} style={{ background: same ? '#86efac' : '#ff7a7a' }} />
                {decoded.ok ? (same ? '编码 → 解码 → 语义一致 ✓' : '解码成功但语义有偏差') : `解码失败：${decoded.error}`}
              </div>
              <div className="isa-decode-flow mono">
                <span>{selected.name} {args.slice(0, selected.operands.length).join(', ')}</span>
                <span className="isa-arrow">→</span>
                <span>{enc.bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')}</span>
                <span className="isa-arrow">→</span>
                <span>{decoded.ok ? `${decoded.instr.name} ${decoded.instr.args.join(', ')}` : '✗'}</span>
              </div>
            </div>
            <div className="metric-row metric-row-sm">
              <Metric label="字节数" value={enc.bytes.length} accent="#ffb86b" />
              <Metric label="操作数" value={selected.operands.length} accent="#46e0d0" />
              <Metric label="帧长" value={enc.bytes[1]} accent="#94a3b8" />
              <Metric label="位串" value={`0b${(enc.bytes.slice(2, enc.bytes.length - 1 - selected.operands.length).reduce((a, b) => a * 256 + b, 0) || 0).toString(2)}`} accent="#4fd1c5" />
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}

function kindLabel(kind: string) {
  return { reg: '寄存器', const: '常量池', addr: '地址', name: '名字', imm: '立即数' }[kind] ?? kind;
}

function bin(b: number) {
  return b.toString(2).padStart(8, '0');
}

function ByteStrip({ enc, highlightIndex, onHover }: { enc: ReturnType<typeof encodeInstruction>; highlightIndex: number | null; onHover: (i: number | null) => void }) {
  return (
    <div className="byte-strip">
      {enc.bytes.map((b, i) => (
        <div
          key={i}
          className={`byte-cell ${highlightIndex === i ? 'is-hot' : ''}`}
          style={{ ['--role' as string]: ROLE_COLOR[enc.roles[i]] }}
          onMouseEnter={() => onHover(i)}
          onMouseLeave={() => onHover(null)}
        >
          <span className="byte-cell-value mono">{b.toString(16).padStart(2, '0').toUpperCase()}</span>
          <span className="byte-cell-bar" />
        </div>
      ))}
    </div>
  );
}
