/**
 * Markdown 渲染：章节正文。
 *
 * - 代码块用 prism-react-renderer 做语法高亮，带复制按钮与语言标签。
 * - 正文中的 `代码` 片段、图注、表格都做了暗色适配。
 * - 正文第一段后的"本章实验"横幅由 ChapterPage 插入，这里保持纯渲染。
 */
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Highlight, themes } from 'prism-react-renderer';
import { useState } from 'react';

type Props = { markdown: string; accent?: string };

function langLabel(lang?: string) {
  if (!lang) return 'text';
  const map: Record<string, string> = { js: 'javascript', jsx: 'jsx', ts: 'typescript', bash: 'shell', sh: 'shell', json: 'json' };
  return map[lang] ?? lang;
}

function CodeBlock({ code, lang, accent }: { code: string; lang?: string; accent?: string }) {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* 剪贴板不可用时静默 */
    }
  };
  return (
    <div className="md-code" style={{ ['--accent' as string]: accent ?? 'var(--cyan)' }}>
      <div className="md-code-bar">
        <span className="md-code-lang mono">{langLabel(lang)}</span>
        <div className="md-code-actions">
          <button className="md-code-btn mono" onClick={() => setWrap((w) => !w)}>
            {wrap ? '不换行' : '自动换行'}
          </button>
          <button className="md-code-btn mono" onClick={copy}>
            {copied ? '已复制 ✓' : '复制'}
          </button>
        </div>
      </div>
      <Highlight theme={themes.vsDark} code={code.replace(/\n$/, '')} language={(langLabel(lang) || 'text') as any}>
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre className={`md-pre ${wrap ? 'is-wrap' : ''}`}>
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })} className="md-line">
                <span className="md-ln mono">{i + 1}</span>
                <span className="md-line-content">
                  {line.map((token, key) => (
                    <span key={key} {...getTokenProps({ token })} />
                  ))}
                </span>
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  );
}

export function Markdown({ markdown, accent }: Props) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...rest }) {
            const text = String(children ?? '').replace(/\n$/, '');
            const isBlock = /language-/.test(className ?? '') || text.includes('\n');
            if (!isBlock) {
              return (
                <code className="md-inline-code mono" {...rest}>
                  {text}
                </code>
              );
            }
            const lang = /language-(\w+)/.exec(className ?? '')?.[1];
            return <CodeBlock code={text} lang={lang} accent={accent} />;
          },
          pre({ children }) {
            return <>{children}</>;
          },
          a({ href, children }) {
            const external = href?.startsWith('http');
            return (
              <a className="md-link" href={href} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined}>
                {children}
              </a>
            );
          },
          img({ src, alt }) {
            // 书稿中的图片使用相对仓库根目录的路径（如 ../code/chapter05/docs/x.png），
            // 构建时由 Vite 从仓库根目录取件，这里把路径改写成站点内的静态资源地址。
            const raw = String(src ?? '');
            // 只读书稿引用的两类资源：仓库内的 code/ 图片（构建时复制到产物），以及站点 public/ 内的图
            const mapped = raw.startsWith('../code/')
              ? `${import.meta.env.BASE_URL}${raw.replace('../', '')}`
              : raw.startsWith('../site/public/')
                ? `${import.meta.env.BASE_URL}${raw.replace('../site/public/', '')}`
                : raw;
            return (
              <figure className="md-figure">
                <img className="md-img" src={mapped} alt={alt ?? ''} loading="lazy" />
                {alt && <figcaption className="md-figcaption">{alt}</figcaption>}
              </figure>
            );
          },
          table({ children }) {
            return (
              <div className="md-table-wrap">
                <table>{children}</table>
              </div>
            );
          },
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
