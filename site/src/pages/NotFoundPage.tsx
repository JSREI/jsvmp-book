import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="chapter-missing">
      <span className="eyebrow">404 · NOT FOUND</span>
      <h1 style={{ fontSize: 40 }}>这条指令没有对应地址</h1>
      <p style={{ color: 'var(--text-dim)' }}>PC 越界了。回到入口点重新开始吧。</p>
      <div style={{ display: 'flex', gap: 10 }}>
        <Link to="/" className="btn btn-primary">
          回首页
        </Link>
        <Link to="/labs" className="btn">
          打开实验室
        </Link>
      </div>
    </div>
  );
}
