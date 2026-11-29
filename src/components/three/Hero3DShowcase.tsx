import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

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

export function Hero3DShowcase() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [webglUnavailable, setWebglUnavailable] = useState(false);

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
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 520;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x171918, 0.045);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(2.4, 1.5, 6.2);
    camera.lookAt(0, 0.25, 0);

    // Studio environment reflections (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xdce6f2, 0x1b1f1c, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.4);
    keyLight.position.set(4.5, 6.0, 4.5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 20;
      const d = 4;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xb7d96c, 1.6);
    rimLight.position.set(-4.5, 3.0, -3.5);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 3.2, 4, 2.2);
      softbox.position.set(2.8, 3.4, 3.6);
      softbox.lookAt(0, 0.3, 0);
      scene.add(softbox);
    }

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };

    // PBR Materials with distinct roughness/metalness contrast
    const obsidianMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x191b1a,
        roughness: 0.42,
        metalness: 0.25,
      })
    );
    const brushedMetalMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x8f948e,
        roughness: 0.18,
        metalness: 0.94,
        anisotropy: 0.8,
        clearcoat: 0.25,
      })
    );
    const darkAnodizedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a2e2a,
        roughness: 0.28,
        metalness: 0.82,
      })
    );
    const limeRibbonMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xb7d96c,
        roughness: 0.16,
        metalness: 0.72,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
      })
    );
    const opticalGlassMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xdff2e4,
        roughness: 0.05,
        metalness: 0.05,
        ior: 1.54,
        thickness: 1.2,
        clearcoat: 1.0,
        transmission: isSoftwareGl ? 0 : 0.9,
        transparent: true,
        opacity: isSoftwareGl ? 0.38 : 1.0,
      })
    );

    // Composite 9-part Cinema Camera & Sculptural Ribbons Group
    const heroGroup = new THREE.Group();
    heroGroup.position.set(0, 0.2, 0);
    scene.add(heroGroup);

    const cameraRig = new THREE.Group();
    heroGroup.add(cameraRig);

    // Part 1: Beveled main camera chassis
    const bodyShape = new THREE.Shape();
    const bw = 1.15;
    const bh = 0.75;
    const br = 0.12;
    bodyShape.moveTo(-bw + br, -bh);
    bodyShape.lineTo(bw - br, -bh);
    bodyShape.quadraticCurveTo(bw, -bh, bw, -bh + br);
    bodyShape.lineTo(bw, bh - br);
    bodyShape.quadraticCurveTo(bw, bh, bw - br, bh);
    bodyShape.lineTo(-bw + br, bh);
    bodyShape.quadraticCurveTo(-bw, bh, -bw, bh - br);
    bodyShape.lineTo(-bw, -bh + br);
    bodyShape.quadraticCurveTo(-bw, -bh, -bw + br, -bh);

    const bodyGeo = trackGeo(
      new THREE.ExtrudeGeometry(bodyShape, {
        depth: 0.85,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.05,
        bevelSegments: 4,
      })
    );
    bodyGeo.center();
    const bodyMesh = new THREE.Mesh(bodyGeo, obsidianMat);
    bodyMesh.castShadow = !isSoftwareGl;
    bodyMesh.receiveShadow = !isSoftwareGl;
    cameraRig.add(bodyMesh);

    // Part 2: Brushed titanium top deck plate
    const topPlateGeo = trackGeo(new THREE.BoxGeometry(2.15, 0.12, 0.78));
    const topPlate = new THREE.Mesh(topPlateGeo, brushedMetalMat);
    topPlate.position.set(0, 0.78, 0);
    topPlate.castShadow = !isSoftwareGl;
    cameraRig.add(topPlate);

    // Part 3: EVF / Rangefinder prism housing
    const evfGeo = trackGeo(new THREE.BoxGeometry(0.86, 0.34, 0.62));
    const evfMesh = new THREE.Mesh(evfGeo, darkAnodizedMat);
    evfMesh.position.set(-0.08, 0.96, -0.04);
    evfMesh.castShadow = !isSoftwareGl;
    cameraRig.add(evfMesh);

    // Part 4: Knurled exposure & shutter dials
    const dialProfile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.19, 0),
      new THREE.Vector2(0.19, 0.14),
      new THREE.Vector2(0.16, 0.17),
      new THREE.Vector2(0, 0.17),
    ];
    const dialGeo = trackGeo(new THREE.LatheGeometry(dialProfile, 32));
    const dialRight = new THREE.Mesh(dialGeo, brushedMetalMat);
    dialRight.position.set(0.72, 0.83, 0.05);
    cameraRig.add(dialRight);

    const shutterButtonGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 0.08, 24));
    const shutterBtn = new THREE.Mesh(shutterButtonGeo, limeRibbonMat);
    shutterBtn.position.set(0.72, 1.01, 0.05);
    cameraRig.add(shutterBtn);

    // Part 5: Ergonomic right handgrip
    const gripGeo = trackGeo(new THREE.CapsuleGeometry(0.24, 0.88, 8, 16));
    const gripMesh = new THREE.Mesh(gripGeo, obsidianMat);
    gripMesh.position.set(1.04, -0.05, 0.24);
    cameraRig.add(gripMesh);

    // Part 6: Stepped cinema lens barrel (LatheGeometry)
    const lensPoints = [
      new THREE.Vector2(0.56, 0),
      new THREE.Vector2(0.64, 0.02),
      new THREE.Vector2(0.64, 0.34),
      new THREE.Vector2(0.68, 0.36),
      new THREE.Vector2(0.68, 0.72),
      new THREE.Vector2(0.62, 0.75),
      new THREE.Vector2(0.66, 0.98),
      new THREE.Vector2(0.58, 1.05),
      new THREE.Vector2(0.52, 1.05),
      new THREE.Vector2(0.52, 0.82),
    ];
    const lensGeo = trackGeo(new THREE.LatheGeometry(lensPoints, 48));
    lensGeo.rotateX(Math.PI / 2);
    const lensBarrel = new THREE.Mesh(lensGeo, darkAnodizedMat);
    lensBarrel.position.set(-0.08, -0.02, 0.42);
    lensBarrel.castShadow = !isSoftwareGl;
    cameraRig.add(lensBarrel);

    // Part 7: Anodized Muted Lime precision focus collar ring
    const ringGeo = trackGeo(new THREE.TorusGeometry(0.665, 0.028, 16, 48));
    const limeFocusRing = new THREE.Mesh(ringGeo, limeRibbonMat);
    limeFocusRing.position.set(-0.08, -0.02, 0.98);
    cameraRig.add(limeFocusRing);

    // Part 8: Optical glass front lens element
    const glassGeo = trackGeo(new THREE.SphereGeometry(0.53, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.35));
    glassGeo.rotateX(Math.PI / 2);
    const frontGlass = new THREE.Mesh(glassGeo, opticalGlassMat);
    frontGlass.position.set(-0.08, -0.02, 1.02);
    cameraRig.add(frontGlass);

    // Inner aperture backing
    const irisGeo = trackGeo(new THREE.RingGeometry(0.18, 0.48, 9));
    const irisMesh = new THREE.Mesh(irisGeo, obsidianMat);
    irisMesh.position.set(-0.08, -0.02, 1.24);
    cameraRig.add(irisMesh);

    cameraRig.rotation.set(0.08, -0.38, -0.03);

    // Part 9: Sculptural orbital ribbons & floating precision spheres
    const ribbonGroup = new THREE.Group();
    heroGroup.add(ribbonGroup);

    const curveLime = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-2.1, -0.65, -0.6),
        new THREE.Vector3(-1.1, -1.05, 1.35),
        new THREE.Vector3(1.4, -0.75, 1.55),
        new THREE.Vector3(2.2, 0.45, 0.2),
        new THREE.Vector3(0.9, 1.35, -1.2),
        new THREE.Vector3(-1.6, 0.8, -1.1),
      ],
      true
    );
    const ribbonLimeGeo = trackGeo(new THREE.TubeGeometry(curveLime, 120, 0.055, 16, true));
    const ribbonLime = new THREE.Mesh(ribbonLimeGeo, limeRibbonMat);
    ribbonLime.castShadow = !isSoftwareGl;
    ribbonGroup.add(ribbonLime);

    const curveMetal = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(2.0, -0.4, -0.9),
        new THREE.Vector3(0.6, 1.45, 1.1),
        new THREE.Vector3(-1.8, 0.9, 0.9),
        new THREE.Vector3(-1.9, -0.8, -0.8),
      ],
      true
    );
    const ribbonMetalGeo = trackGeo(new THREE.TubeGeometry(curveMetal, 96, 0.035, 12, true));
    const ribbonMetal = new THREE.Mesh(ribbonMetalGeo, brushedMetalMat);
    ribbonGroup.add(ribbonMetal);

    // Floating accent spheres
    const orbGeo = trackGeo(new THREE.SphereGeometry(0.16, 28, 28));
    const orbPositions: Array<[number, number, number, number, THREE.Material]> = [
      [-1.75, 1.15, 0.6, 1.0, brushedMetalMat],
      [1.85, -0.95, 0.7, 0.75, limeRibbonMat],
      [1.55, 1.18, -0.85, 0.65, brushedMetalMat],
    ];
    const orbs: THREE.Mesh[] = [];
    for (const [x, y, z, scale, mat] of orbPositions) {
      const m = new THREE.Mesh(orbGeo, mat);
      m.position.set(x, y, z);
      m.scale.setScalar(scale);
      ribbonGroup.add(m);
      orbs.push(m);
    }

    // Contact grounding shadow plane (y = -1.45)
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
      grad.addColorStop(0, 'rgba(0,0,0,0.55)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 256, 256);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    shadowTex.colorSpace = THREE.SRGBColorSpace;
    const shadowPlaneGeo = trackGeo(new THREE.PlaneGeometry(5.5, 5.5));
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    const shadowPlaneMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.7,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.position.y = -1.45;
    scene.add(shadowPlane);

    // Pre-allocate animation state (zero GC in loop)
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function handlePointerMove(e: PointerEvent) {
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerRef.current.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    function handleResize() {
      if (!container || disposed) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }

    const resizeObserver = new ResizeObserver(handleResize);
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
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      if (!prefersReducedMotion) {
        const targetRotY = pointerRef.current.x * 0.22;
        const targetRotX = -pointerRef.current.y * 0.12;
        heroGroup.rotation.y = THREE.MathUtils.damp(heroGroup.rotation.y, targetRotY, 4.5, delta);
        heroGroup.rotation.x = THREE.MathUtils.damp(heroGroup.rotation.x, targetRotX, 4.5, delta);

        cameraRig.position.y = Math.sin(elapsed * 0.9) * 0.06;
        ribbonGroup.rotation.y = elapsed * 0.16;
        ribbonGroup.rotation.z = Math.sin(elapsed * 0.45) * 0.06;
        orbs.forEach((orb, idx) => {
          orb.position.y += Math.sin(elapsed * 1.4 + idx * 1.8) * 0.0012;
        });
      }

      renderer.render(scene, camera);

      if (prefersReducedMotion) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    const onContextRestored = () => {
      if (!disposed) tick();
    };

    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      shadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full min-h-[360px] lg:min-h-[520px] select-none">
      <div ref={mountRef} className="w-full h-full" aria-hidden="true" />
      {webglUnavailable && (
        <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-[#1E2025] border border-white/10 p-8 text-center">
          <div className="max-w-xs space-y-2">
            <div className="mx-auto h-20 w-20 rounded-full border-4 border-[#315BDB]/70 bg-[#16181C] flex items-center justify-center">
              <div className="h-8 w-8 rounded-full bg-[#315BDB]/25 border border-[#315BDB]" />
            </div>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#C5C8CE]">3D optical stage ready on WebGL2 devices.</p>
          </div>
        </div>
      )}
    </div>
  );
}
