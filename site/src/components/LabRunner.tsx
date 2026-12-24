/**
 * LabRunner：按 labId 懒加载对应实验组件。
 * 章节页内嵌与实验室全屏页共用同一份实现。
 */
import { Suspense, lazy } from 'react';
import type { LabId } from '../lib/book';

const modules = {
  pipeline: () => import('../demos/PipelineLab'),
  ast: () => import('../demos/AstLab'),
  isa: () => import('../demos/IsaLab'),
  bytecode: () => import('../demos/BytecodeLab'),
  vm: () => import('../demos/VmLab'),
  obfuscator: () => import('../demos/ObfuscatorLab'),
  perf: () => import('../demos/PerfLab'),
  calculator: () => import('../demos/CalculatorLab'),
  rewrite: () => import('../demos/RewriteLab'),
  cfg: () => import('../demos/CfgLab'),
  vm3d: () => import('../demos/Vm3DLab'),
  integrity: () => import('../demos/IntegrityLab'),
};

const registry = {
  pipeline: lazy(modules.pipeline),
  ast: lazy(modules.ast),
  isa: lazy(modules.isa),
  bytecode: lazy(modules.bytecode),
  vm: lazy(modules.vm),
  obfuscator: lazy(modules.obfuscator),
  perf: lazy(modules.perf),
  calculator: lazy(modules.calculator),
  rewrite: lazy(modules.rewrite),
  cfg: lazy(modules.cfg),
  vm3d: lazy(modules.vm3d),
  integrity: lazy(modules.integrity),
};

export function LabRunner({ labId, embedded = false }: { labId: LabId; embedded?: boolean }) {
  const Cmp = registry[labId];
  if (!Cmp) return <div className="lab-loading">实验不存在</div>;
  return (
    <Suspense fallback={<div className="lab-loading"><span className="lab-loading-dot" />载入实验模块…</div>}>
      <Cmp embedded={embedded} />
    </Suspense>
  );
}
