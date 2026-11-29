import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { TemplateCategory } from '../../types/database';

interface EmptyStage3DProps {
  variant?: TemplateCategory | 'studio';
  height?: number;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function EmptyStage3D({ variant = 'studio', height = 168 }: EmptyStage3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const width = container.clientWidth || 260;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);
    camera.position.set(0, 0.35, 4.1);
    camera.lookAt(0, 0, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xfff5e4, 2.0);
    key.position.set(3, 4, 3);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x315bdb, 1.6);
    rim.position.set(-3, -1, -2);
    scene.add(rim);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const steel = new THREE.MeshPhysicalMaterial({
      color: 0xa6abb5,
      roughness: 0.2,
      metalness: 0.9,
      clearcoat: 0.3,
    });
    const obsidian = new THREE.MeshStandardMaterial({
      color: 0x24262b,
      roughness: 0.36,
      metalness: 0.5,
    });
    const lime = new THREE.MeshPhysicalMaterial({
      color: 0x315bdb,
      roughness: 0.22,
      metalness: 0.65,
      clearcoat: 0.85,
    });
    materials.push(steel, obsidian, lime);

    const group = new THREE.Group();
    scene.add(group);

    if (variant === 'photography') {
      const ringGeo = new THREE.TorusGeometry(0.9, 0.12, 24, 64);
      const lensGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.24, 36);
      geometries.push(ringGeo, lensGeo);
      group.add(new THREE.Mesh(ringGeo, steel));
      const lens = new THREE.Mesh(lensGeo, obsidian);
      lens.rotation.x = Math.PI / 2;
      group.add(lens);
    } else if (variant === 'videography') {
      const frameGeo = new THREE.BoxGeometry(1.45, 0.88, 0.14);
      const reelGeo = new THREE.TorusGeometry(0.32, 0.06, 16, 48);
      geometries.push(frameGeo, reelGeo);
      group.add(new THREE.Mesh(frameGeo, obsidian));
      const reel = new THREE.Mesh(reelGeo, lime);
      reel.position.set(0.55, 0.52, 0.15);
      group.add(reel);
    } else if (variant === 'brand_identity') {
      const prismGeo = new THREE.OctahedronGeometry(0.75, 0);
      const orbitGeo = new THREE.TorusGeometry(1.05, 0.05, 16, 64);
      geometries.push(prismGeo, orbitGeo);
      group.add(new THREE.Mesh(prismGeo, obsidian));
      const orbit = new THREE.Mesh(orbitGeo, lime);
      orbit.rotation.x = 1.1;
      group.add(orbit);
    } else if (variant === 'web_design_dev') {
      const slateGeo = new THREE.BoxGeometry(1.35, 0.9, 0.08);
      const mobileGeo = new THREE.BoxGeometry(0.42, 0.72, 0.1);
      geometries.push(slateGeo, mobileGeo);
      group.add(new THREE.Mesh(slateGeo, steel));
      const mobile = new THREE.Mesh(mobileGeo, lime);
      mobile.position.set(0.58, -0.15, 0.22);
      group.add(mobile);
    } else {
      const torusGeo = new THREE.TorusKnotGeometry(0.58, 0.16, 72, 16);
      const ringGeo = new THREE.TorusGeometry(1.05, 0.04, 16, 64);
      geometries.push(torusGeo, ringGeo);
      group.add(new THREE.Mesh(torusGeo, steel));
      const ring = new THREE.Mesh(ringGeo, lime);
      ring.rotation.x = 0.9;
      group.add(ring);
    }

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = container.clientWidth || 260;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    });
    resizeObserver.observe(container);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 90);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const t = clock.getElapsedTime();
      if (!prefersReducedMotion) {
        group.rotation.y = t * 0.45;
        group.rotation.x = Math.sin(t * 0.6) * 0.14;
      }
      renderer.render(scene, camera);
      if (prefersReducedMotion) return;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [height, variant]);

  return (
    <div
      ref={mountRef}
      style={{ height }}
      className="w-full flex items-center justify-center"
      aria-hidden="true"
    />
  );
}
