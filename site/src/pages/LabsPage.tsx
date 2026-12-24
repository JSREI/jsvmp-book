import { Link } from 'react-router-dom';
import { LABS } from '../lib/book';
import { SectionHead } from './HomePage';

export function LabsPage() {
  return (
    <div className="labs-page">
      <header className="labs-head">
        <span className="eyebrow">LABORATORY · 实验室</span>
        <h1>把虚拟机拆开来看</h1>
        <p>
          这里没有录好的动画，只有活的实现。十二个实验都直接复用书中同款的编译器、编码器和解释器；
          改动源码、切换参数，看到的就是它真实的样子——包括它出错的样子。
        </p>
      </header>
      <div className="labs-grid">
        {LABS.map((l, i) => (
          <Link key={l.id} to={`/labs/${l.id}`} className="labs-card" style={{ ['--accent' as string]: l.accent }}>
            <span className="labs-card-index mono">{String(i + 1).padStart(2, '0')}</span>
            <span className="labs-card-dot" />
            <h3>{l.title}</h3>
            <span className="labs-card-en mono">{l.en}</span>
            <p>{l.blurb}</p>
            <span className="labs-card-go mono">打开实验 →</span>
          </Link>
        ))}
      </div>
      <section className="labs-footnote">
        <SectionHead eyebrow="HOW IT WORKS" title="这不是演示外壳" />
        <p>
          实验里的编译器基于 acorn 把真实 JavaScript 编成自定义指令；编码器把指令写成变长字节；
          解释器按栈帧执行指令并维护作用域链。全部实现位于站点的
          <code className="md-inline-code mono">src/vm/</code> 目录，并配有单元测试。
        </p>
      </section>
    </div>
  );
}
