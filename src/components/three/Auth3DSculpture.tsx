import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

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

export function Auth3DSculpture() {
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

    const width = container.clientWidth || 480;
    const height = container.clientHeight || 600;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x24262b, 0.05);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.4, 5.4);
    camera.lookAt(0, 0, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xf6f3ed, 0x24262b, 0.9);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff5e4, 2.2);
    key.position.set(3.5, 4.5, 4.0);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x315bdb, 1.8);
    rim.position.set(-4.0, -1.5, -2.5);
    scene.add(rim);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const brushedSteel = new THREE.MeshPhysicalMaterial({
      color: 0xa6abb5,
      roughness: 0.16,
      metalness: 0.95,
      anisotropy: 0.85,
      clearcoat: 0.3,
    });
    const darkObsidian = new THREE.MeshStandardMaterial({
      color: 0x24262b,
      roughness: 0.38,
      metalness: 0.45,
    });
    const cobaltAccent = new THREE.MeshPhysicalMaterial({
      color: 0x315bdb,
      roughness: 0.18,
      metalness: 0.68,
      clearcoat: 0.9,
    });
    materials.push(brushedSteel, darkObsidian, cobaltAccent);

    const sculpture = new THREE.Group();
    scene.add(sculpture);

    // Outer interlocking brushed steel ring
    const outerGeo = new THREE.TorusGeometry(1.38, 0.22, 32, 96);
    geometries.push(outerGeo);
    const outerRing = new THREE.Mesh(outerGeo, brushedSteel);
    outerRing.rotation.set(0.35, 0.4, 0);
    sculpture.add(outerRing);

    // Inner matte obsidian ring
    const innerGeo = new THREE.TorusGeometry(0.92, 0.14, 28, 84);
    geometries.push(innerGeo);
    const innerRing = new THREE.Mesh(innerGeo, darkObsidian);
    innerRing.rotation.set(-0.5, 0.2, 0.3);
    sculpture.add(innerRing);

    // Lime orbital ribbon
    const ribbonCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-1.5, -0.5, 0.5),
        new THREE.Vector3(0, -1.25, 0.9),
        new THREE.Vector3(1.5, 0.2, 0.2),
        new THREE.Vector3(0.4, 1.35, -0.7),
        new THREE.Vector3(-1.2, 0.8, -0.4),
      ],
      true
    );
    const ribbonGeo = new THREE.TubeGeometry(ribbonCurve, 96, 0.045, 14, true);
    geometries.push(ribbonGeo);
    const ribbon = new THREE.Mesh(ribbonGeo, cobaltAccent);
    sculpture.add(ribbon);

    // Center faceted prism core
    const coreGeo = new THREE.OctahedronGeometry(0.42, 0);
    geometries.push(coreGeo);
    const core = new THREE.Mesh(coreGeo, brushedSteel);
    sculpture.add(core);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = container.clientWidth || 480;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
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
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const elapsed = clock.getElapsedTime();

      if (!prefersReducedMotion) {
        outerRing.rotation.y = 0.4 + elapsed * 0.22;
        outerRing.rotation.x = 0.35 + Math.sin(elapsed * 0.4) * 0.12;
        innerRing.rotation.z = 0.3 - elapsed * 0.28;
        ribbon.rotation.y = -elapsed * 0.15;
        core.rotation.y = elapsed * 0.35;
        core.rotation.x = elapsed * 0.2;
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
  }, []);

  return <div ref={mountRef} className="w-full h-full min-h-[320px]" aria-hidden="true" />;
}
