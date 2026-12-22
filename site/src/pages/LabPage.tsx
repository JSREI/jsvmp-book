import { Link, useParams } from 'react-router-dom';
import { LABS } from '../lib/book';
import { LabRunner } from '../components/LabRunner';

export function LabPage() {
  const { labId } = useParams();
  const meta = LABS.find((l) => l.id === labId);
  if (!meta) {
    return (
      <div className="chapter-missing">
        <span className="eyebrow">NOT FOUND</span>
        <h1>没有这个实验</h1>
        <Link to="/labs" className="btn">
          返回实验室
        </Link>
      </div>
    );
  }
  const idx = LABS.findIndex((l) => l.id === meta.id);
  const prev = idx > 0 ? LABS[idx - 1] : null;
  const next = idx < LABS.length - 1 ? LABS[idx + 1] : null;
  return (
    <div className="lab-page" style={{ ['--accent' as string]: meta.accent }}>
      <header className="lab-page-head">
        <div className="lab-page-head-left">
          <Link to="/labs" className="lab-page-back mono">
            ← 实验室
          </Link>
          <h1>
            {meta.title}
            <span className="lab-page-en mono">{meta.en}</span>
          </h1>
          <p>{meta.blurb}</p>
        </div>
        <div className="lab-page-nav">
          {prev && (
            <Link to={`/labs/${prev.id}`} className="btn">
              ← {prev.title}
            </Link>
          )}
          {next && (
            <Link to={`/labs/${next.id}`} className="btn">
              {next.title} →
            </Link>
          )}
        </div>
      </header>
      <LabRunner labId={meta.id} />
    </div>
  );
}
