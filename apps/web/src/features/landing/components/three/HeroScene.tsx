'use client';
import { useEffect, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { DeviceTier } from '../../hooks/useDeviceCapabilities';

export interface HeroSceneProps {
  variant?: 'hero' | 'closing';
  tier: DeviceTier;
  maxDpr: number;
  reduced: boolean;
  /** 0 → 1 scroll progress written by the parent's ScrollTrigger (no React re-render). */
  progressRef?: MutableRefObject<number>;
  onReady?: () => void;
  className?: string;
}

/* Nabdew symbol, traced from public/brand/symbol-primary.svg (viewBox 0 0 84 64). */
const S = 1 / 24;
const p = (x: number, y: number): [number, number] => [(x - 32) * S, -(y - 36) * S];

function archShape() {
  const shape = new THREE.Shape();
  shape.moveTo(...p(8, 56));
  shape.lineTo(...p(8, 33));
  shape.bezierCurveTo(...p(8, 18), ...p(18, 8), ...p(32, 8));
  shape.bezierCurveTo(...p(46, 8), ...p(56, 18), ...p(56, 32));
  shape.lineTo(...p(56, 56));
  shape.lineTo(...p(42, 56));
  shape.lineTo(...p(42, 32));
  shape.bezierCurveTo(...p(42, 26), ...p(38, 22), ...p(32, 22));
  shape.bezierCurveTo(...p(26, 22), ...p(22, 26), ...p(22, 32));
  shape.lineTo(...p(22, 56));
  shape.closePath();
  return shape;
}

function starShape() {
  const pts: [number, number][] = [
    [65, 1], [68, 9], [76, 12], [68, 15], [65, 23], [62, 15], [54, 12], [62, 9]
  ];
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => {
    const sx = (x - 65) * S * 1.6;
    const sy = -(y - 12) * S * 1.6;
    if (i === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  });
  shape.closePath();
  return shape;
}

/**
 * Decorative WebGL brand sculpture: the extruded Nabdew arch, the lime launch star and orbital rings.
 * Product UI stays in the DOM; nothing here carries content. Pauses offscreen and in hidden tabs,
 * adapts its pixel ratio to measured frame time, renders a single still frame for reduced motion,
 * and disposes every GPU resource on unmount.
 */
export default function HeroScene({ variant = 'hero', tier, maxDpr, reduced, progressRef, onReady, className = '' }: HeroSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: tier !== 'low', powerPreference: tier === 'high' ? 'high-performance' : 'low-power' });
    } catch {
      return undefined;
    }
    let dpr = Math.max(0.75, maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0, 11);

    // Soft directional lighting: warm lime key, sage fill, cool rim.
    scene.add(new THREE.HemisphereLight(0xf4f8e8, 0x0b241d, 1.25));
    const key = new THREE.DirectionalLight(0xf2ffd0, 2.6);
    key.position.set(4, 6, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fc3a8, 1.8);
    rim.position.set(-6, -2, -3);
    scene.add(rim);

    const disposables: { dispose: () => void }[] = [];
    const track = <T extends { dispose: () => void }>(x: T) => {
      disposables.push(x);
      return x;
    };

    const rig = new THREE.Group();
    const sculpture = new THREE.Group();
    rig.add(sculpture);
    scene.add(rig);

    const bevelSegments = tier === 'high' ? 5 : tier === 'medium' ? 3 : 2;
    const archGeo = track(
      new THREE.ExtrudeGeometry(archShape(), { depth: 0.42, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments, curveSegments: tier === 'low' ? 12 : 28 })
    );
    archGeo.center();
    const archMat = track(
      tier === 'high'
        ? new THREE.MeshPhysicalMaterial({ color: 0xdde9dd, roughness: 0.28, metalness: 0.08, clearcoat: 0.6, clearcoatRoughness: 0.35 })
        : new THREE.MeshStandardMaterial({ color: 0xdde9dd, roughness: 0.32, metalness: 0.08 })
    );
    const arch = new THREE.Mesh(archGeo, archMat);
    sculpture.add(arch);

    const starGeo = track(new THREE.ExtrudeGeometry(starShape(), { depth: 0.22, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.03, bevelSegments: 2 }));
    starGeo.center();
    const starMat = track(new THREE.MeshStandardMaterial({ color: 0xd5f45b, emissive: 0x4d5c12, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.15 }));
    const star = new THREE.Mesh(starGeo, starMat);
    star.position.set(1.35, 1.25, 0.35);
    sculpture.add(star);

    // Orbital rings with small travelling "orders".
    const ringMatA = track(new THREE.MeshBasicMaterial({ color: 0xd5f45b, transparent: true, opacity: 0.55 }));
    const ringMatB = track(new THREE.MeshBasicMaterial({ color: 0x9cbfa9, transparent: true, opacity: 0.32 }));
    const ringA = new THREE.Mesh(track(new THREE.TorusGeometry(2.35, 0.011, 8, 160)), ringMatA);
    ringA.rotation.set(1.18, 0.18, 0.3);
    const ringB = new THREE.Mesh(track(new THREE.TorusGeometry(2.95, 0.008, 8, 160)), ringMatB);
    ringB.rotation.set(1.42, -0.42, -0.2);
    rig.add(ringA, ringB);

    const beadGeo = track(new THREE.SphereGeometry(0.075, 20, 16));
    const beadMats = [0xd5f45b, 0xc96a47, 0xf7f8f0].map(c => track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: 0.12 })));
    const beads = beadMats.map((m, i) => {
      const bead = new THREE.Mesh(beadGeo, m);
      (i === 1 ? ringB : ringA).add(bead);
      return { mesh: bead, radius: i === 1 ? 2.95 : 2.35, speed: 0.22 + i * 0.07, phase: i * 2.1 };
    });

    // Dust particles (scaled by device tier).
    const dustCount = tier === 'high' ? 220 : tier === 'medium' ? 110 : 0;
    let dust: THREE.Points | null = null;
    if (dustCount) {
      const positions = new Float32Array(dustCount * 3);
      let seed = 7;
      const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < dustCount; i++) {
        positions[i * 3] = (rand() - 0.5) * 12;
        positions[i * 3 + 1] = (rand() - 0.5) * 8;
        positions[i * 3 + 2] = (rand() - 0.5) * 6 - 1;
      }
      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = track(new THREE.PointsMaterial({ color: 0xdde9dd, size: 0.022, transparent: true, opacity: 0.55, depthWrite: false }));
      dust = new THREE.Points(geo, mat);
      scene.add(dust);
    }

    // Layout: the sculpture sits right-of-centre on wide hero screens, centred elsewhere.
    const layout = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const wide = camera.aspect > 1.15;
      if (variant === 'closing') {
        rig.position.set(wide ? 4.8 : 0, wide ? -0.3 : 1.4, -1.6);
        rig.scale.setScalar(wide ? 0.82 : 0.7);
      } else {
        rig.position.set(wide ? 2.35 : 0, wide ? 0.1 : 1.6, -0.5);
        rig.scale.setScalar(wide ? 1.12 : 0.78);
      }
    };
    const ro = new ResizeObserver(() => {
      layout();
      if (reduced) renderer.render(scene, camera);
    });
    ro.observe(host);
    layout();

    // Pointer-responsive perspective (smoothed).
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    let frame = 0;
    let visible = true;
    let dead = false;
    let last = 0;
    let elapsed = 0;
    let announced = false;
    let samples = 0;
    let sampleTime = 0;

    const update = (dt: number) => {
      elapsed += dt;
      pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3.2);
      pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3.2);
      const progress = progressRef?.current ?? 0;
      sculpture.rotation.y = -0.38 + Math.sin(elapsed * 0.35) * 0.12 + pointer.x * 0.35 + progress * 1.1;
      sculpture.rotation.x = 0.08 + pointer.y * 0.18 + progress * 0.35;
      sculpture.position.y = Math.sin(elapsed * 0.8) * 0.06 - progress * 0.6;
      star.rotation.z = elapsed * 0.5;
      star.rotation.y = Math.sin(elapsed * 0.7) * 0.6;
      ringA.rotation.z = 0.3 + elapsed * 0.05;
      ringB.rotation.z = -0.2 - elapsed * 0.035;
      beads.forEach(b => {
        const a = b.phase + elapsed * b.speed;
        b.mesh.position.set(Math.cos(a) * b.radius, Math.sin(a) * b.radius, 0);
      });
      if (dust) dust.rotation.y = elapsed * 0.015;
      camera.position.x = pointer.x * 0.35;
      camera.position.y = -pointer.y * 0.22;
      camera.lookAt(rig.position.x * 0.4, rig.position.y * 0.3, 0);
    };

    const draw = (time: number) => {
      frame = 0;
      if (dead || !visible || document.hidden) return;
      const dt = last ? Math.min((time - last) / 1000, 0.05) : 1 / 60;
      last = time;
      update(dt);
      renderer.render(scene, camera);
      if (!announced) {
        announced = true;
        readyRef.current?.();
      }
      // Adaptive resolution: drop the pixel ratio if we can't hold ~45fps.
      samples += 1;
      sampleTime += dt;
      if (samples === 90) {
        const avg = sampleTime / samples;
        if (avg > 1 / 45 && dpr > 0.75) {
          dpr = Math.max(0.75, dpr - 0.25);
          renderer.setPixelRatio(dpr);
          layout();
        }
        samples = 0;
        sampleTime = 0;
      }
      frame = requestAnimationFrame(draw);
    };

    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    };
    const start = () => {
      if (dead || reduced) return;
      if (visible && !document.hidden && !frame) frame = requestAnimationFrame(draw);
    };

    if (reduced) {
      update(0);
      renderer.render(scene, camera);
      readyRef.current?.();
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else stop();
      },
      { threshold: 0 }
    );
    io.observe(host);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVisibility);
    const onLost = (e: Event) => {
      e.preventDefault();
      stop();
    };
    const onRestored = () => start();
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);
    start();

    return () => {
      dead = true;
      stop();
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      disposables.forEach(d => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [variant, tier, maxDpr, reduced, progressRef]);

  return <div ref={hostRef} className={`scene-host ${className}`} aria-hidden="true" />;
}
