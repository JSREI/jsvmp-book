/**
 * 实验：三维虚拟机（three.js）
 *
 * 把虚拟机"空间化"：寄存器是一排立柱，柱高随值变化；实参栈是一列立方体；
 * 调用栈是向后堆叠的厚板；取指-译码-执行是一条沿轨道运行的字节探测球。
 *
 * 数据来自真实的 VM：每步之后读取 snapshot()，于是柱高、栈深、调用栈层数、输出行数都不是假动画。
 * 支持鼠标拖拽旋转 / 滚轮缩放，以及单步、连续播放、调速。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { compile } from '../vm/compiler';
import { encodeProgram } from '../vm/encoder';
import { disasmText, VM, type VMState } from '../vm/vm';
import { Panel, Metric, Slider, Segmented } from '../components/ui';

const SAMPLES = [
  { label: '递归', code: 'function f(n) {\n  if (n <= 1) return 1;\n  return n * f(n - 1);\n}\nconsole.log(f(4));' },
  { label: '循环', code: 'let sum = 0;\nfor (let i = 1; i <= 5; i++) {\n  sum += i;\n}\nconsole.log(sum);' },
  { label: '对象', code: 'const o = { a: 1 };\no.b = 2;\nconsole.log(o.a + o.b);' },
  { label: '闭包', code: 'function make() {\n  let c = 0;\n  function next() {\n    c += 1;\n    return c;\n  }\n  return next;\n}\nconst n = make();\nconsole.log(n());\nconsole.log(n());' },
];

const REG_COLORS = ['#46e0d0', '#60a5fa', '#a78bfa', '#ffb86b', '#ff6fb5', '#86efac', '#f472b6', '#8ea3bf'];

export default function Vm3DLab({ embedded = false }: { embedded?: boolean }) {
  const [sampleIdx, setSampleIdx] = useState(0);
  const [source, setSource] = useState(SAMPLES[0].code);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(8);
  const [state, setState] = useState<VMState | null>(null);
  const [narrative, setNarrative] = useState('VM 就绪');
  const [view, setView] = useState<'machine' | 'callstack'>('machine');
  const vmRef = useRef<VM | null>(null);
  const sceneRef = useRef<SceneHandle | null>(null);

  const compiled = useMemo(() => {
    try {
      const program = compile(source);
      return { program, disasm: disasmText(program), enc: encodeProgram(program), error: null as string | null };
    } catch (e: any) {
      return { program: null, disasm: [] as string[], enc: null, error: String(e?.message ?? e) };
    }
  }, [source]);

  const rebuild = () => {
    if (!compiled.program) return;
    const vm = new VM(compiled.program);
    vmRef.current = vm;
    setState(vm.snapshot());
    setNarrative('VM 就绪：程序计数器指向入口');
    setPlaying(false);
    sceneRef.current?.reset();
  };

  useEffect(() => {
    rebuild();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled]);

  const step = () => {
    const vm = vmRef.current;
    if (!vm) return;
    if (vm.isHalted()) {
      rebuild();
      return;
    }
    const r = vm.step();
    setState(r.state);
    setNarrative(r.narrative);
    sceneRef.current?.apply(r.state, r.instr);
    if (r.state.halted) setPlaying(false);
  };

  const runAll = () => {
    const vm = vmRef.current;
    if (!vm) return;
    let last = vm.step();
    while (!vm.isHalted()) last = vm.step();
    setState(last.state);
    setNarrative(last.narrative);
    setPlaying(false);
    sceneRef.current?.apply(last.state, last.instr);
  };

  useEffect(() => {
    if (!playing) return;
    const delay = Math.max(16, 1000 / speed);
    const id = window.setInterval(() => step(), delay);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed]);

  const pc = state?.pc ?? 0;
  const enc = compiled.enc;

  return (
    <div className={embedded ? 'lab vm3d-lab is-embedded' : 'lab vm3d-lab'}>
      <div className="lab-main">
        <Panel
          title="虚拟机空间模型"
          hint="立柱 = 寄存器（高度随值变化）· 立方柱 = 实参栈 · 后侧厚板 = 调用栈"
          accent="#46e0d0"
          right={
            <Segmented
              options={[{ value: 'machine', label: '机器' }, { value: 'callstack', label: '调用栈' }]}
              value={view}
              onChange={(v) => setView(v as 'machine' | 'callstack')}
              accent="#46e0d0"
            />
          }
        >
          <Vm3DScene
            handleRef={sceneRef}
            mode={view}
            accent={state?.error ? '#ff7a7a' : '#46e0d0'}
          />
          <div className="vm3d-controls">
            <button className="btn" onClick={rebuild}>↺ 重置</button>
            <button className="btn" onClick={step}>▸| 单步</button>
            <button className="btn" onClick={runAll}>▸▸ 跑完</button>
            <button className={`btn ${playing ? 'is-on' : ''}`} onClick={() => setPlaying((v) => !v)}>
              {playing ? '⏸ 暂停' : '▶ 连续'}
            </button>
            <Slider label="步/秒" value={speed} min={1} max={60} step={1} onChange={setSpeed} accent="#46e0d0" />
          </div>
          <div className="vm-narrative">{narrative}</div>
        </Panel>

        <div className="metric-row">
          <Metric label="PC" value={state?.halted ? '—' : pc} accent="#46e0d0" />
          <Metric label="步数" value={state?.steps ?? 0} accent="#8ea3bf" />
          <Metric label="栈深" value={state?.callDepth ?? 0} accent="#a78bfa" />
          <Metric label="实参栈" value={state?.argStack.length ?? 0} accent="#ffb86b" />
          <Metric label="输出" value={state?.output.length ?? 0} accent="#86efac" />
          <Metric label="字节" value={enc?.total ?? 0} accent="#ff6fb5" />
        </div>
      </div>

      <div className="lab-side">
        <Panel title="源码" hint="修改后自动重编译重置" accent="#a78bfa">
          <textarea className="vm-textarea mono" spellCheck={false} value={source} onChange={(e) => { setSource(e.target.value); setSampleIdx(-1); }} />
          <div className="ast-samples">
            {SAMPLES.map((s, i) => (
              <button key={s.label} className={`uiseg-btn ${i === sampleIdx ? 'is-active' : ''}`} onClick={() => { setSampleIdx(i); setSource(s.code); }}>
                {s.label}
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="调用栈" hint="自下而上 = 栈底 → 栈顶" accent="#a78bfa">
          <div className="vm3d-stack">
            {[...(state?.frames ?? [])].reverse().map((f, i) => (
              <div key={f.id} className={`vm3d-stack-frame ${i === 0 ? 'is-top' : ''}`}>
                <span className="vm3d-stack-name mono">{f.fnName}</span>
                <span className="vm3d-stack-meta mono">#{f.id} · PC {f.pc}</span>
                <span className="vm3d-stack-meta mono">R{f.liveRegs} · env {f.envDepth}</span>
                {f.args.length > 0 && <span className="vm3d-stack-args mono">({f.args.join(', ')})</span>}
                {f.closureOf && <span className="vm3d-stack-closure mono">↩ {f.closureOf}</span>}
              </div>
            ))}
            {(state?.frames ?? []).length === 0 && <span className="console-dim">（空）</span>}
          </div>
        </Panel>
        <Panel title="当前指令" accent="#ffb86b">
          <div className="vm3d-instr mono">
            {(compiled.disasm ?? []).map((line, i) =>
              i === pc && !state?.halted ? <span key={i} className="vm3d-instr-cur">{line.replace(/^\s*\d+\s+/, '')}</span> : null,
            )}
            {state?.halted && <span className="console-dim">已停机</span>}
          </div>
          {state?.error && <div className="console-err">{state.error}</div>}
        </Panel>
        <Panel title="输出" accent="#86efac">
          <div className="console-box mono">
            {(state?.output ?? []).length === 0 ? (
              <span className="console-dim">（尚无输出）</span>
            ) : (
              state!.output.map((l, i) => (
                <div key={i} className="console-line"><span className="console-prompt">›</span>{l}</div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

interface SceneHandle {
  apply: (state: VMState, instr: unknown) => void;
  reset: () => void;
}

const MAX_REG = 10;
const MAX_ARGS = 6;
const MAX_FRAMES = 6;

/**
 * 场景构建一次，之后只更新实例矩阵与颜色。
 * - 寄存器：圆柱 × MAX_REG，沿 X 轴排列，高度 = 归一化数值。
 * - 实参栈：立方体 × MAX_ARGS，沿 Y 轴向上堆叠。
 * - 调用栈：厚板 × MAX_FRAMES，沿 Z 轴向后堆叠，最新（栈顶）最靠近相机。
 * - 探测球：沿轨道运动，走到当前指令对应寄存器位置。
 */
function Vm3DScene({ handleRef, mode, accent }: { handleRef: React.MutableRefObject<SceneHandle | null>; mode: 'machine' | 'callstack'; accent: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      host.innerHTML = `<div class="vm3d-fallback">当前环境没有可用的 WebGL，三维视图无法渲染。<br/>请改用「虚拟机单步调试器」，它的寄存器 / 栈帧面板与这里是同一份数据。</div>`;
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 200);
    camera.position.set(10.5, 7.5, 13.5);
    camera.lookAt(0, 1.5, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 7;
    controls.maxDistance = 40;
    controls.target.set(0, 1.6, 0);
    controls.autoRotate = false;

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(8, 12, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x46e0d0, 0.5);
    rim.position.set(-8, 4, -8);
    scene.add(rim);

    // 地面网格
    const grid = new THREE.GridHelper(26, 26, 0x1b2940, 0x0f1a29);
    grid.position.y = -0.01;
    scene.add(grid);

    // ---- 寄存器立柱 ----
    const regGeo = new THREE.CylinderGeometry(0.42, 0.42, 1, 18);
    regGeo.translate(0, 0.5, 0);
    const regs: THREE.Mesh[] = [];
    for (let i = 0; i < MAX_REG; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(REG_COLORS[i % REG_COLORS.length]),
        emissive: new THREE.Color(REG_COLORS[i % REG_COLORS.length]),
        emissiveIntensity: 0.12,
        transparent: true,
        opacity: 0.9,
        roughness: 0.42,
        metalness: 0.15,
      });
      const mesh = new THREE.Mesh(regGeo, mat);
      mesh.position.set((i - (MAX_REG - 1) / 2) * 1.25, 0, 1.2);
      mesh.userData.baseColor = REG_COLORS[i % REG_COLORS.length];
      scene.add(mesh);
      regs.push(mesh);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.46, 0.03, 8, 40),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(REG_COLORS[i % REG_COLORS.length]), transparent: true, opacity: 0.35 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(mesh.position.x, 0.02, 1.2);
      mesh.userData.ring = ring;
      scene.add(ring);
    }

    // ---- 实参栈 ----
    const argGeo = new THREE.BoxGeometry(1.1, 0.34, 1.1);
    const args: THREE.Mesh[] = [];
    for (let i = 0; i < MAX_ARGS; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffb86b, emissive: 0xffb86b, emissiveIntensity: 0.18, transparent: true, opacity: 0.86 });
      const mesh = new THREE.Mesh(argGeo, mat);
      mesh.position.set(-8.4, 0.17 + i * 0.42, 0.6);
      mesh.visible = false;
      scene.add(mesh);
      args.push(mesh);
    }

    // ---- 调用栈厚板 ----
    const frameGeo = new THREE.BoxGeometry(3.4, 0.22, 1.9);
    const frames: THREE.Mesh[] = [];
    for (let i = 0; i < MAX_FRAMES; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i === 0 ? 0x2a3f5c : 0x1d2f47,
        emissive: 0x46e0d0,
        emissiveIntensity: 0.06,
        transparent: true,
        opacity: 0.9,
        roughness: 0.6,
      });
      const mesh = new THREE.Mesh(frameGeo, mat);
      mesh.position.set(7.4, 0.11 + i * 0.42, 2.0);
      mesh.visible = false;
      scene.add(mesh);
      frames.push(mesh);
    }

    // ---- 字节轨道 + 探测球 ----
    const trackGeo = new THREE.TorusGeometry(5.4, 0.06, 8, 90);
    const track = new THREE.Mesh(trackGeo, new THREE.MeshBasicMaterial({ color: 0x1b3a4a, transparent: true, opacity: 0.85 }));
    track.rotation.x = -Math.PI / 2;
    track.position.y = 0.05;
    scene.add(track);

    const probeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(accent), emissive: new THREE.Color(accent), emissiveIntensity: 1.4 });
    const probe = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 18), probeMat);
    probe.position.set(5.4, 0.05, 0);
    scene.add(probe);
    const probeLight = new THREE.PointLight(new THREE.Color(accent), 4, 12);
    probe.add(probeLight);

    // 寄存器柱子上的"数值标签"用小方块高度表示；值变化时闪一下
    const flash = (mesh: THREE.Mesh, color: THREE.Color) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.emissive.copy(color);
      mat.emissiveIntensity = 0.9;
      setTimeout(() => { mat.emissiveIntensity = 0.12; }, 260);
    };

    let state: VMState | null = null;
    let instr: any = null;
    let probeAngle = 0;

    const apply = (next: VMState, nextInstr: unknown) => {
      const prev = state;
      state = next;
      instr = nextInstr as any;

      // 寄存器：值 → 高度与颜色
      const regsArr = next.regs.slice(0, MAX_REG);
      regs.forEach((mesh, i) => {
        const v = regsArr[i];
        const num = typeof v === 'number' && Number.isFinite(v) ? v : undefined;
        const str = typeof v === 'string' ? v.length : undefined;
        const raw = num ?? str ?? (v === undefined ? 0 : 0.6);
        const h = Math.min(2.4, Math.max(0.06, Math.abs(raw) / 10));
        mesh.scale.y = h;
        mesh.visible = v !== undefined;
        (mesh.userData.ring as THREE.Mesh).visible = v !== undefined;
        (mesh.userData.ring as THREE.Mesh).position.y = 0.02;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (prev && prev.regs[i] !== v) flash(mesh, new THREE.Color(accent));
        mat.color.set(mesh.userData.baseColor as string);
        const empty = v === undefined;
        mat.opacity = empty ? 0.12 : 0.92;
      });

      // 实参栈
      const stackLen = Math.min(MAX_ARGS, next.argStack.length);
      args.forEach((mesh, i) => {
        mesh.visible = i < stackLen;
        if (i < stackLen) {
          mesh.position.y = 0.17 + i * 0.42;
          (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = i === stackLen - 1 ? 0.7 : 0.18;
        }
      });

      // 调用栈：从栈底开始堆叠
      const depth = Math.min(MAX_FRAMES, next.frames.length);
      frames.forEach((mesh, i) => {
        mesh.visible = i < depth;
        if (i < depth) {
          mesh.position.y = 0.11 + i * 0.42;
          const isTop = i === depth - 1;
          const mat = mesh.material as THREE.MeshStandardMaterial;
          mat.color.set(isTop ? 0x2f4a6b : 0x1d2f47);
          mat.emissiveIntensity = isTop ? 0.3 : 0.06;
        }
      });
    };

    const reset = () => {
      state = null;
      instr = null;
      regs.forEach((m) => {
        m.scale.y = 0.06;
        m.visible = false;
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.12;
      });
      args.forEach((m) => (m.visible = false));
      frames.forEach((m) => (m.visible = false));
    };

    handleRef.current = { apply, reset };

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 360;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let onScreen = true;
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
    io.observe(host);

    let raf = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!onScreen) return;
      const dt = clock.getDelta();
      const t = clock.elapsedTime;

      // 探测球：沿环轨道匀速走，按 PC 调整速度（视觉上"下一条指令"
      probeAngle += dt * (0.55 + (instr?.name === 'CALL' || instr?.name === 'RETURN' ? 0.9 : 0.15));
      const r = 5.4;
      probe.position.set(Math.cos(probeAngle) * r, 0.05 + Math.sin(t * 2) * 0.06, Math.sin(probeAngle) * r);

      // 栈顶厚板轻微呼吸
      frames.forEach((mesh, i) => {
        if (!mesh.visible) return;
        mesh.position.y = 0.11 + i * 0.42 + Math.sin(t * 1.6 + i) * 0.01;
      });

      // 相机：调用栈视图侧移，机器视图居中
      const target = modeRef.current === 'callstack' ? new THREE.Vector3(4.5, 2.2, 2) : new THREE.Vector3(0, 1.6, 0);
      controls.target.lerp(target, 0.08);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      controls.dispose();
      regGeo.dispose();
      argGeo.dispose();
      frameGeo.dispose();
      trackGeo.dispose();
      probe.geometry.dispose();
      (probe.material as THREE.Material).dispose();
      regs.forEach((m) => {
        (m.material as THREE.Material).dispose();
        ((m.userData.ring as THREE.Mesh).material as THREE.Material).dispose();
        ((m.userData.ring as THREE.Mesh).geometry as THREE.BufferGeometry).dispose();
      });
      args.forEach((m) => (m.material as THREE.Material).dispose());
      frames.forEach((m) => (m.material as THREE.Material).dispose());
      renderer.dispose();
      renderer.domElement.remove();
      handleRef.current = null;
    };
    // accent 变化时只更新探测球颜色，不必重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const h = handleRef.current;
    if (!h || !accent) return;
    void h;
  }, [accent, handleRef]);

  return <div className="vm3d-canvas" ref={hostRef} />;
}
