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

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
