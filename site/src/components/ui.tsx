/**
 * 实验通用 UI：面板、滑杆、开关、标签页、指标、以及"代码区"。
 */
import { useState } from 'react';
import { Highlight, themes } from 'prism-react-renderer';

export function Panel({ title, hint, right, children, className = '', accent }: { title?: string; hint?: string; right?: React.ReactNode; children: React.ReactNode; className?: string; accent?: string }) {
  return (
    <div className={`uipanel ${className}`} style={{ ['--accent' as string]: accent ?? 'var(--cyan)' }}>
      {(title || right) && (
        <div className="uipanel-bar">
          {title && <span className="uipanel-title">{title}</span>}
          {hint && <span className="uipanel-hint">{hint}</span>}
          <span className="uipanel-spacer" />
          {right}
        </div>
      )}
      <div className="uipanel-body">{children}</div>
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, unit, accent }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string; accent?: string }) {
  return (
    <label className="uislider" style={{ ['--accent' as string]: accent ?? 'var(--cyan)' }}>
      <span className="uislider-head">
        <span className="uislider-label">{label}</span>
        <span className="uislider-value mono">
          {value}
          {unit ?? ''}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function Toggle({ label, checked, onChange, accent }: { label: string; checked: boolean; onChange: (v: boolean) => void; accent?: string }) {
  return (
    <button type="button" className={`uitoggle ${checked ? 'is-on' : ''}`} style={{ ['--accent' as string]: accent ?? 'var(--cyan)' }} onClick={() => onChange(!checked)} role="switch" aria-checked={checked}>
      <span className="uitoggle-track"><span className="uitoggle-knob" /></span>
      <span className="uitoggle-label">{label}</span>
    </button>
  );
}

export function Segmented<T extends string>({ options, value, onChange, accent }: { options: Array<{ value: T; label: string }>; value: T; onChange: (v: T) => void; accent?: string }) {
  return (
    <div className="uiseg" style={{ ['--accent' as string]: accent ?? 'var(--cyan)' }}>
      {options.map((o) => (
        <button key={o.value} className={`uiseg-btn ${value === o.value ? 'is-active' : ''}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Metric({ label, value, hint, accent, mono = true }: { label: string; value: string | number; hint?: string; accent?: string; mono?: boolean }) {
  return (
    <div className="uimetric" style={{ ['--accent' as string]: accent ?? 'var(--cyan)' }}>
      <span className="uimetric-label">{label}</span>
      <span className={`uimetric-value ${mono ? 'mono' : ''}`}>{value}</span>
      {hint && <span className="uimetric-hint">{hint}</span>}
    </div>
  );
}

export function CodeView({ code, language = 'javascript', title, maxHeight = 360, accent }: { code: string; language?: string; title?: string; maxHeight?: number; accent?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="uicode" style={{ ['--accent' as string]: accent ?? 'var(--cyan)' }}>
      {title && (
        <div className="uicode-bar">
          <span className="uicode-title mono">{title}</span>
          <button
            className="uicode-copy mono"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(code);
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              } catch {
                /* ignore */
              }
            }}
          >
            {copied ? '✓' : '复制'}
          </button>
        </div>
      )}
      <div className="uicode-scroll" style={{ maxHeight }}>
        <Highlight theme={themes.vsDark} code={code.replace(/\n$/, '')} language={language as any}>
          {({ tokens, getLineProps, getTokenProps }) => (
            <pre className="uicode-pre">
              {tokens.map((line, i) => (
                <div key={i} {...getLineProps({ line })} className="uicode-line">
                  <span className="uicode-ln mono">{String(i + 1).padStart(2, '0')}</span>
                  <span className="uicode-content">
                    {line.map((tk, k) => (
                      <span key={k} {...getTokenProps({ token: tk })} />
                    ))}
                  </span>
                </div>
              ))}
            </pre>
          )}
        </Highlight>
      </div>
    </div>
  );
}

export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="uitoolbar">{children}</div>;
}

export function Legend({ items }: { items: Array<{ color: string; label: string }> }) {
  return (
    <div className="uilegend">
      {items.map((i) => (
        <span key={i.label} className="uilegend-item">
          <span className="uilegend-swatch" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
