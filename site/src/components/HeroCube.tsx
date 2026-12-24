/**
 * 首页视觉：一个由"字节"立方体堆成的旋转晶格，
 * 光束沿 Z 轴扫过、随机若干格闪现青色——暗示一帧帧执行的指令流。
 * three.js 实时渲染，暂停在不可见时释放 GPU。
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const SIZE = 7; // 7×7×7 晶格
const SPACING = 1.06;

export function HeroCube() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 无 WebGL（无 GPU 的服务器 / 禁用硬件加速的浏览器）时退回 D3 驱动的 SVG 线框晶格，
    // 避免 WebGLRenderer 构造抛错把整个 React 树打断。
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      renderer = null;
    }
    if (!renderer) return HeroLatticeFallback(host, reduced);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    camera.position.set(0, 0, 22);

    // 立方体实例
    const geometry = new THREE.BoxGeometry(0.62, 0.62, 0.62);
    const total = SIZE * SIZE * SIZE;
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.InstancedMesh(geometry, material, total);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const colors = new Float32Array(total * 3);
    const base = new THREE.Color('#123245');
    const cyan = new THREE.Color('#46e0d0');
    const pink = new THREE.Color('#ff6fb5');
    const violet = new THREE.Color('#a78bfa');
    const positions: THREE.Vector3[] = [];
    const instanceColors: THREE.Color[] = [];

    let i = 0;
    for (let x = 0; x < SIZE; x++) {
      for (let y = 0; y < SIZE; y++) {
        for (let z = 0; z < SIZE; z++) {
          const p = new THREE.Vector3((x - (SIZE - 1) / 2) * SPACING, (y - (SIZE - 1) / 2) * SPACING, (z - (SIZE - 1) / 2) * SPACING);
          positions.push(p);
          const c = base.clone();
          colors[i * 3] = c.r;
          colors[i * 3 + 1] = c.g;
          colors[i * 3 + 2] = c.b;
          instanceColors.push(c);
          i++;
        }
      }
    }
    geometry.setAttribute('color', new THREE.InstancedBufferAttribute(colors, 3));
    material.vertexColors = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);

    // 只保留外壳 + 少量内部体，让晶格更透气
    const shells: number[] = [];
    for (let i = 0; i < total; i++) {
      const p = positions[i];
      const ax = Math.abs(p.x), ay = Math.abs(p.y), az = Math.abs(p.z);
      const maxAxis = Math.max(ax, ay, az);
      if (maxAxis > (SIZE - 1) / 2 * SPACING - 0.6 || i % 11 === 0) shells.push(i);
    }

    const dummy = new THREE.Object3D();
    const scratch = new THREE.Color();
    const visibleIdx = shells;
    const count = visibleIdx.length;
    const visible = new THREE.InstancedMesh(geometry, material, count);
    visible.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    visible.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    scene.add(visible);

    // 扫过的光带（半透明平面）
    const bandGeo = new THREE.PlaneGeometry(14, 14);
    const bandMat = new THREE.MeshBasicMaterial({ color: '#46e0d0', transparent: true, opacity: 0.06, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const band = new THREE.Mesh(bandGeo, bandMat);
    scene.add(band);

    const group = new THREE.Group();
    group.add(visible);
    group.add(band);
    scene.add(group);

    // 立方体带有一点随机"心跳"，让每次运行不同
    const phase = new Float32Array(count).map(() => Math.random() * Math.PI * 2);
    const speed = new Float32Array(count).map(() => 0.6 + Math.random() * 1.2);
    const accentPick = new Float32Array(count).map(() => Math.random());

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    host.appendChild(renderer.domElement);
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let visibleOnScreen = true;
    const io = new IntersectionObserver(([e]) => {
      visibleOnScreen = e.isIntersecting;
    });
    io.observe(host);

    const clock = new THREE.Clock();
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visibleOnScreen) return;
      const t = clock.getElapsedTime();

      // 光带沿 Z 轴往返扫动
      const bandZ = Math.sin(t * 0.55) * 7.2;
      band.position.z = bandZ;
      bandMat.opacity = 0.05 + 0.03 * Math.sin(t * 2.1);

      for (let k = 0; k < count; k++) {
        const idx = visibleIdx[k];
        const p = positions[idx];
        dummy.position.copy(p);
        const wave = Math.sin(t * speed[k] + phase[k]) * 0.5 + 0.5;
        const nearBand = Math.exp(-Math.pow(p.z - bandZ, 2) / 2.4);
        const s = 0.55 + 0.35 * wave * (0.5 + nearBand);
        dummy.scale.setScalar(reduced ? 0.8 : s);
        dummy.rotation.set(0, 0, Math.floor((p.x * 7 + p.y * 13) % 2) * Math.PI / 2);
        dummy.updateMatrix();
        visible.setMatrixAt(k, dummy.matrix);

        // 颜色：底色 → 光带附近变青/粉/紫
        const lift = Math.max(nearBand * 0.85, wave * wave * 0.18);
        const accent = accentPick[k] > 0.72 ? cyan : accentPick[k] > 0.46 ? pink : violet;
        scratch.copy(base).lerp(accent, Math.min(1, lift));
        visible.setColorAt(k, scratch);
      }
      visible.instanceMatrix.needsUpdate = true;
      if (visible.instanceColor) visible.instanceColor.needsUpdate = true;

      group.rotation.y = t * 0.16;
      group.rotation.x = Math.sin(t * 0.22) * 0.18 + 0.2;
      group.rotation.z = Math.sin(t * 0.13) * 0.05;

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      geometry.dispose();
      material.dispose();
      bandGeo.dispose();
      bandMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div className="hero-cube" ref={hostRef} aria-hidden />;
}

/**
 * 纯 SVG 版晶格：与 three.js 版同一套几何与运动学，用透视投影手算成 2D。
 * 浏览器禁用硬件加速、或服务器端截图环境没有 WebGL 时，首页仍有活体视觉而非空白。
 */
function HeroLatticeFallback(host: HTMLElement, reduced: boolean): () => void {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.style.display = 'block';
  host.appendChild(svg);

  const PAD = ((SIZE - 1) / 2) * SPACING;
  const points: Array<{ x: number; y: number; z: number; phase: number; speed: number; accent: number }> = [];
  for (let x = 0; x < SIZE; x++) {
    for (let y = 0; y < SIZE; y++) {
      for (let z = 0; z < SIZE; z++) {
        const px = (x - (SIZE - 1) / 2) * SPACING;
        const py = (y - (SIZE - 1) / 2) * SPACING;
        const pz = (z - (SIZE - 1) / 2) * SPACING;
        const maxAxis = Math.max(Math.abs(px), Math.abs(py), Math.abs(pz));
        if (maxAxis <= PAD - 0.6 && (x * 31 + y * 17 + z * 7) % 11 !== 0) continue;
        points.push({ x: px, y: py, z: pz, phase: Math.random() * Math.PI * 2, speed: 0.6 + Math.random() * 1.2, accent: Math.random() });
      }
    }
  }

  const ACCENTS = ['#46e0d0', '#ff6fb5', '#a78bfa'];
  const cells = points.map((p) => {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('width', '3.2');
    r.setAttribute('height', '3.2');
    r.setAttribute('rx', '1');
    r.setAttribute('fill', '#123245');
    const el = document.createElementNS(NS, 'g');
    el.appendChild(r);
    svg.appendChild(el);
    return { el, r, p };
  });

  const size = () => ({ w: host.clientWidth || 640, h: host.clientHeight || 440 });
  let dim = size();
  const ro = new ResizeObserver(() => { dim = size(); });
  ro.observe(host);

  let onScreen = true;
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
  io.observe(host);

  const t0 = performance.now();
  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (!onScreen) return;
    const t = reduced ? 0 : (performance.now() - t0) / 1000;
    const { w, h } = dim;
    const cx = w / 2;
    const cy = h / 2;
    const CAM = 20; // 视点距离（世界单位）
    const FOCAL = Math.min(w, h) * 0.62; // 把整座晶格铺到画面约 2/3
    const ry = t * 0.16;
    const rx = Math.sin(t * 0.22) * 0.18 + 0.2;
    const bandZ = Math.sin(t * 0.55) * 7.2;

    for (const c of cells) {
      const p = c.p;
      // 绕 Y 再绕 X 旋转（与 three.js 版一致）
      const x1 = p.x * Math.cos(ry) + p.z * Math.sin(ry);
      const z1 = -p.x * Math.sin(ry) + p.z * Math.cos(ry);
      const y2 = p.y * Math.cos(rx) - z1 * Math.sin(rx);
      const z2 = p.y * Math.sin(rx) + z1 * Math.cos(rx);
      const depth = CAM + z2;
      const sx = cx + (x1 * FOCAL) / depth;
      const sy = cy + (y2 * FOCAL) / depth;
      const wave = Math.sin(t * p.speed + p.phase) * 0.5 + 0.5;
      const nearBand = Math.exp(-Math.pow(z2 - bandZ, 2) / 2.4);
      const s = 0.62 + 0.38 * wave * (0.5 + nearBand);
      const edge = (0.34 * FOCAL) / depth * s; // 立方体在屏幕上的边长
      const alpha = Math.min(1, 0.16 + Math.max(nearBand * 0.9, wave * wave * 0.3) * 0.9);
      const color = ACCENTS[p.accent > 0.72 ? 0 : p.accent > 0.46 ? 1 : 2];
      c.el.setAttribute('transform', `translate(${sx.toFixed(2)},${sy.toFixed(2)})`);
      c.r.setAttribute('width', edge.toFixed(2));
      c.r.setAttribute('height', edge.toFixed(2));
      c.r.setAttribute('rx', (edge * 0.22).toFixed(2));
      c.r.setAttribute('fill', color);
      c.r.setAttribute('opacity', alpha.toFixed(3));
    }
  };
  tick();

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    svg.remove();
  };
}
