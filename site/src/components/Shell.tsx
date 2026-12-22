import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { CHAPTERS, LABS, getBook } from '../lib/book';

const GITHUB = 'https://github.com/JSREI/jsvmp-book';

export function Shell() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const book = useMemo(() => getBook(), []);
  const currentChapter = location.pathname.match(/\/chapters\/(chapter\d+)/)?.[1];
  const meta = CHAPTERS.find((c) => c.id === currentChapter);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const el = document.documentElement;
      const max = el.scrollHeight - el.clientHeight;
      setProgress(max > 0 ? Math.min(1, el.scrollTop / max) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  void book;
  return (
    <>
      <div
        className="progress-rail"
        style={{ background: `linear-gradient(90deg, ${meta?.accent ?? '#46e0d0'}, #a78bfa)`, transform: `scaleX(${progress})` }}
      />
      <TopBar meta={meta} />
      <div className="shell-layout">
        <SideNav currentChapter={currentChapter} open={menuOpen} onClose={() => setMenuOpen(false)} />
        <main className="shell-main">
          <Outlet />
        </main>
      </div>
      <footer className="shell-footer">
        <div className="footer-inner">
          <span className="mono footer-mark">JSVMP·BOOK</span>
          <span className="footer-note">教材 · 交互演示 · MIT License</span>
          <a href={GITHUB} target="_blank" rel="noreferrer" className="footer-link mono">
            github.com/JSREI/jsvmp-book
          </a>
        </div>
      </footer>
    </>
  );
}

function TopBar({ meta }: { meta?: (typeof CHAPTERS)[number] }) {
  return (
    <header className="shell-topbar">
      <NavLink to="/" className="brand" aria-label="JSVMP-Book 首页">
        <BrandMark />
        <span className="brand-text">
          <span className="brand-title">
            JSVMP<i>·BOOK</i>
          </span>
          <span className="brand-sub">JavaScript 虚拟机保护技术详解</span>
        </span>
      </NavLink>
      <div className="topbar-spacer" />
      {meta && (
        <div className="topbar-chapter mono">
          <span style={{ color: meta.accent }}>CH·{meta.num}</span>
          <span className="topbar-chapter-title">{meta.title}</span>
        </div>
      )}
      <NavLink to="/labs" className={({ isActive }) => `topbar-nav ${isActive ? 'is-active' : ''}`}>
        实验室
      </NavLink>
      <NavLink to="/chapters/chapter01" className={({ isActive }) => `topbar-nav ${isActive || meta ? 'is-active' : ''}`}>
        正文
      </NavLink>
      <a href={GITHUB} target="_blank" rel="noreferrer" className="topbar-icon" title="GitHub 仓库">
        <GithubIcon />
      </a>
    </header>
  );
}

function SideNav({ currentChapter, open, onClose }: { currentChapter?: string; open: boolean; onClose: () => void }) {
  return (
    <>
      {open && <div className="sidenav-scrim" onClick={onClose} />}
      <aside className={`sidenav ${open ? 'is-open' : ''}`}>
        <div className="sidenav-head eyebrow">正文目录</div>
        <nav className="sidenav-chapters">
          {CHAPTERS.map((c) => (
            <NavLink
              key={c.id}
              to={`/chapters/${c.id}`}
              className={({ isActive }) => `sidenav-item ${isActive ? 'is-active' : ''}`}
              style={{ ['--accent' as string]: c.accent }}
            >
              <span className="sidenav-num mono">{c.num}</span>
              <span className="sidenav-body">
                <span className="sidenav-title">{c.title}</span>
                <span className="sidenav-en mono">{c.en}</span>
              </span>
            </NavLink>
          ))}
        </nav>
        <div className="sidenav-sep" />
        <div className="sidenav-head eyebrow">实验室 LABS</div>
        <nav className="sidenav-labs">
          {LABS.map((l) => (
            <NavLink key={l.id} to={`/labs/${l.id}`} className={({ isActive }) => `sidenav-lab ${isActive ? 'is-active' : ''}`}>
              <span className="lab-dot" style={{ background: l.accent }} />
              {l.title}
            </NavLink>
          ))}
        </nav>
        {currentChapter && <div className="sidenav-hint">正文里的交互实验会就近嵌入本章相关小节。</div>}
      </aside>
    </>
  );
}

export function BrandMark() {
  return (
    <svg className="brand-mark" width="34" height="34" viewBox="0 0 34 34" aria-hidden>
      <defs>
        <linearGradient id="brandGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#46e0d0" />
          <stop offset="1" stopColor="#ff6fb5" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="30" height="30" rx="8" fill="none" stroke="url(#brandGrad)" strokeWidth="1.4" />
      <path d="M10 12 L6 17 L10 22" fill="none" stroke="#46e0d0" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M24 12 L28 17 L24 22" fill="none" stroke="#ff6fb5" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 10 L15 24" stroke="#a78bfa" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function GithubIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
