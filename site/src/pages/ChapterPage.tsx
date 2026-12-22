import { useNavigate, Link } from 'react-router-dom';
import { getChapter, LABS, type LabId } from '../lib/book';
import { useMemo } from 'react';
import { Markdown } from '../components/Markdown';
import { LabRunner } from '../components/LabRunner';

export function ChapterPage({ chapterId }: { chapterId: string }) {
  const chapter = useMemo(() => getChapter(chapterId), [chapterId]);
  const navigate = useNavigate();

  if (!chapter) {
    return (
      <div className="chapter-page">
        <div className="chapter-missing">
          <span className="eyebrow">NOT FOUND</span>
          <h1>没有这一章</h1>
          <Link to="/" className="btn">返回首页</Link>
        </div>
      </div>
    );
  }

  const idx = chapter.sections.findIndex((s) => s.number);
  const meta = chapter.meta;

  return (
    <div className="chapter-page" style={{ ['--accent' as string]: meta.accent }}>
      <ChapterHeader meta={meta} title={chapter.title} tagline={meta.tagline} readingMinutes={chapter.readingMinutes} charCount={chapter.charCount} />

      <article className="chapter-body">
        {chapter.sections.map((section, i) => {
          const demo = meta.demos.find((d) => d.after === section.number);
          const isFirst = i === idx;
          return (
            <section key={section.id} id={section.id} className="chapter-section">
              {section.heading && <SectionHeading number={section.number} heading={section.heading} accent={meta.accent} />}
              {section.body && <Markdown markdown={section.body} accent={meta.accent} />}
              {isFirst && meta.demos.length > 0 && (
                <div className="chapter-lab-inline">
                  <div className="chapter-lab-inline-head">
                    <span className="eyebrow">INTERACTIVE</span>
                    <span className="chapter-lab-inline-title">本章有 {meta.demos.length} 个可交互实验</span>
                    <span className="chapter-lab-inline-hint">它们会嵌在文中的小标题之间</span>
                  </div>
                </div>
              )}
              {demo && (
                <div className="chapter-embed">
                  <EmbedLab labId={demo.lab} />
                </div>
              )}
            </section>
          );
        })}
      </article>

      <ChapterFooter chapterId={chapterId} onNavigate={navigate} />
    </div>
  );
}

function ChapterHeader({
  meta,
  title,
  tagline,
  readingMinutes,
  charCount,
}: {
  meta: { num: string; title: string; en: string; accent: string };
  title: string;
  tagline: string;
  readingMinutes: number;
  charCount: number;
}) {
  return (
    <header className="chapter-head">
      <div className="chapter-head-top">
        <span className="chapter-head-glyph mono">CH·{meta.num}</span>
        <span className="chapter-head-en mono">{meta.en}</span>
      </div>
      <h1 className="chapter-head-title">{title}</h1>
      <p className="chapter-head-tagline">{tagline}</p>
      <div className="chapter-head-meta">
        <span className="chip"><span className="dot" style={{ background: meta.accent }} /> 约 {readingMinutes} 分钟</span>
        <span className="chip">≈ {charCount} 字</span>
        <span className="chip">章节编号 {meta.num}</span>
      </div>
    </header>
  );
}

function SectionHeading({ number, heading, accent }: { number: string | null; heading: string; accent: string }) {
  const clean = heading.replace(/\d+(\.\d+)+/, '').trim();
  return (
    <h2 className="chapter-section-heading" style={{ ['--accent' as string]: accent }}>
      {number && <span className="chapter-section-num mono">{number}</span>}
      <span>{clean}</span>
    </h2>
  );
}

function EmbedLab({ labId }: { labId: LabId }) {
  const meta = LABS.find((l) => l.id === labId);
  return (
    <div className="embed-lab" style={{ ['--accent' as string]: meta?.accent ?? 'var(--cyan)' }}>
      <div className="embed-lab-bar">
        <span className="embed-lab-dot" />
        <span className="embed-lab-title">{meta?.title ?? '交互实验'}</span>
        <span className="embed-lab-en mono">{meta?.en}</span>
        <span className="embed-lab-spacer" />
        <Link to={`/labs/${labId}`} className="embed-lab-link mono">全屏打开 ↗</Link>
      </div>
      <LabRunner labId={labId} embedded />
    </div>
  );
}

function ChapterFooter({ chapterId, onNavigate }: { chapterId: string; onNavigate: (p: string) => void }) {
  const ids = ['chapter01', 'chapter02', 'chapter03', 'chapter04', 'chapter05', 'chapter06', 'chapter07', 'chapter08', 'chapter09'];
  const i = ids.indexOf(chapterId);
  const prev = i > 0 ? ids[i - 1] : null;
  const next = i >= 0 && i < ids.length - 1 ? ids[i + 1] : null;
  const prevCh = prev ? getChapter(prev) : null;
  const nextCh = next ? getChapter(next) : null;
  return (
    <footer className="chapter-foot">
      {prevCh ? (
        <button className="chapter-nav" onClick={() => onNavigate(`/chapters/${prev}`)}>
          <span className="chapter-nav-dir mono">← 上一章</span>
          <span className="chapter-nav-title">{prevCh.title}</span>
        </button>
      ) : <span />}
      {nextCh ? (
        <button className="chapter-nav is-next" onClick={() => onNavigate(`/chapters/${next}`)}>
          <span className="chapter-nav-dir mono">下一章 →</span>
          <span className="chapter-nav-title">{nextCh.title}</span>
        </button>
      ) : (
        <button className="chapter-nav is-next" onClick={() => onNavigate('/labs')}>
          <span className="chapter-nav-dir mono">全部读完 →</span>
          <span className="chapter-nav-title">去实验室动手</span>
        </button>
      )}
    </footer>
  );
}
