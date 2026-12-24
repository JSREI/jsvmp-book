import { useNavigate } from 'react-router-dom';
import { LABS, getBook } from '../lib/book';
import { HeroCube } from '../components/HeroCube';
import type { ChapterMeta } from '../lib/book';

export function HomePage() {
  const book = getBook();
  const navigate = useNavigate();

  return (
    <div className="home">
      <Hero onStart={() => navigate('/chapters/chapter01')} onLabs={() => navigate('/labs')} />
      <ChapterIndex
        chapters={book.chapters.map((c) => ({ ...c.meta, readingMinutes: c.readingMinutes, charCount: c.charCount }))}
        onOpen={(id) => navigate(`/chapters/${id}`)}
      />
      <LabGrid />
      <PipelineBanner onOpen={() => navigate('/labs/pipeline')} />
      <Closing />
    </div>
  );
}

function Hero({ onStart, onLabs }: { onStart: () => void; onLabs: () => void }) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow hero-eyebrow">INTERACTIVE TEXTBOOK · 交互式教材</div>
        <h1 className="hero-title">
          JavaScript<br />
          <span className="hero-title-accent">虚拟机保护</span>
          <span className="hero-title-suffix">技术详解</span>
        </h1>
        <p className="hero-sub">
          从抽象语法树到自定义指令集，从字节码编码到虚拟机解释执行，
          再到混淆与反调试——一本书，也是一打可以在浏览器里真实操作的解释器实验。
        </p>
        <div className="hero-actions">
          <button className="btn btn-primary hero-btn" onClick={onStart}>
            开始阅读 <span className="mono hero-btn-arrow">→</span>
          </button>
          <button className="btn hero-btn-ghost" onClick={onLabs}>
            打开实验室
          </button>
        </div>
        <div className="hero-stats">
          <Stat value="9" label="章节" />
          <Stat value="12" label="交互实验" />
          <Stat value="1040" label="行解释器" />
          <Stat value="MIT" label="许可证" />
        </div>
      </div>
      <HeroVisual />
    </section>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="hero-stat">
      <span className="hero-stat-value mono">{value}</span>
      <span className="hero-stat-label">{label}</span>
    </div>
  );
}

function HeroVisual() {
  return (
    <div className="hero-visual">
      <HeroCube />
      <div className="hero-visual-caption mono">bytecode · stream · running</div>
    </div>
  );
}

function ChapterIndex({ chapters, onOpen }: { chapters: Array<ChapterMeta & { readingMinutes: number; charCount: number }>; onOpen: (id: string) => void }) {
  return (
    <section className="section">
      <SectionHead eyebrow="CONTENTS" title="九章正文" sub="按顺序阅读，或直接跳到某个实验。" />
      <div className="chapter-grid">
        {chapters.map((c) => (
          <button
            key={c.id}
            className="chapter-card"
            style={{ ['--accent' as string]: c.accent }}
            onClick={() => onOpen(c.id)}
          >
            <span className="chapter-card-num mono">{c.num}</span>
            <span className="chapter-card-en mono">{c.en}</span>
            <span className="chapter-card-title">{c.title}</span>
            <span className="chapter-card-tagline">{c.tagline}</span>
            <span className="chapter-card-meta mono">
              {c.readingMinutes} min · {c.charCount} 字
            </span>
            <span className="chapter-card-glow" />
          </button>
        ))}
      </div>
    </section>
  );
}

function LabGrid() {
  const navigate = useNavigate();
  return (
    <section className="section">
      <SectionHead eyebrow="LABORATORY" title="在浏览器里拆开一台虚拟机" sub="每个实验都是真实实现，不是动画录像。" />
      <div className="lab-grid">
        {LABS.map((l) => (
          <button key={l.id} className="lab-card" style={{ ['--accent' as string]: l.accent }} onClick={() => navigate(`/labs/${l.id}`)}>
            <span className="lab-card-dot" />
            <span className="lab-card-title">{l.title}</span>
            <span className="lab-card-en mono">{l.en}</span>
            <span className="lab-card-blurb">{l.blurb}</span>
            <span className="lab-card-go mono">进入 →</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function PipelineBanner({ onOpen }: { onOpen: () => void }) {
  const steps = ['源码', 'AST', '指令', '编码', 'VM'];
  return (
    <section className="section">
      <button className="pipeline-banner" onClick={onOpen}>
        <div className="pipeline-banner-copy">
          <span className="eyebrow">THE WHOLE PIPELINE</span>
          <span className="pipeline-banner-title">一条源码，五个形态</span>
          <span className="pipeline-banner-sub">点击查看每一步的实时光效与数据变换</span>
        </div>
        <div className="pipeline-banner-steps">
          {steps.map((s, i) => (
            <span key={s} className="pipeline-banner-step mono" style={{ animationDelay: `${i * 120}ms` }}>
              {s}
              {i < steps.length - 1 && <span className="pipeline-arrow">→</span>}
            </span>
          ))}
        </div>
      </button>
    </section>
  );
}

function Closing() {
  return (
    <section className="section closing">
      <p className="closing-quote">
        “保护代码的目的从来不是让所有人都看不懂，<br />
        而是让逆向它的成本高过收益。”
      </p>
      <p className="closing-note">
        本书配套的全部代码、演示与文档均以 MIT 许可证开源。欢迎在你自己的项目里拆开、改造、重新组装。
      </p>
    </section>
  );
}

export function SectionHead({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="section-head">
      <span className="eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}
