import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * Interactive 3D WebGL Hero Sculpture for the AeroMat Landing Page.
 * Renders a precision structural rotor-ring / torus-knot stress lattice with
 * live breathing Von Mises thermal-cyan-to-amber stress wave & mouse parallax.
 */
export function HeroShowcaseCanvas() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 6.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Photorealistic studio environment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Studio photonic lighting
    scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(5, 6, 6);
    scene.add(key);

    const cyanRim = new THREE.DirectionalLight(0x22d3ee, 1.6);
    cyanRim.position.set(-6, 2, -4);
    scene.add(cyanRim);

    const warmBounce = new THREE.PointLight(0xf59e0b, 1.1, 14);
    warmBounce.position.set(3.2, -2.5, 2.5);
    scene.add(warmBounce);

    const rig = new THREE.Group();
    scene.add(rig);

    // Primary engineered torus-knot structural manifold with vertex Von Mises gradient
    const knotGeo = new THREE.TorusKnotGeometry(1.38, 0.36, 200, 32, 2, 3);
    const pos = knotGeo.getAttribute("position");
    const basePos = new Float32Array(pos.array.length);
    basePos.set(pos.array as Float32Array);
    const colors = new Float32Array(pos.count * 3);
    knotGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const knotMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.2,
      metalness: 0.38,
      clearcoat: 0.7,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.25,
    });
    const knotMesh = new THREE.Mesh(knotGeo, knotMat);
    rig.add(knotMesh);

    // Precision FEA wireframe lattice shell around the sculpture
    const wireGeo = new THREE.TorusKnotGeometry(1.39, 0.37, 96, 14, 2, 3);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    rig.add(wireMesh);

    // Calibrated orbital measurement rings
    const ringGeo = new THREE.RingGeometry(2.25, 2.275, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    });
    const ringA = new THREE.Mesh(ringGeo, ringMat);
    ringA.rotation.x = Math.PI * 0.42;
    ringA.rotation.y = 0.2;
    rig.add(ringA);

    const ringB = new THREE.Mesh(ringGeo, ringMat.clone());
    (ringB.material as THREE.MeshBasicMaterial).opacity = 0.12;
    ringB.scale.setScalar(1.18);
    ringB.rotation.x = -Math.PI * 0.36;
    ringB.rotation.z = 0.5;
    rig.add(ringB);

    // Smooth mouse parallax tracking
    let targetRotX = 0.18;
    let targetRotY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      targetRotY = nx * 0.48;
      targetRotX = 0.18 + ny * 0.28;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let lastW = width;
    let lastH = height;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.round(entry.contentRect.width), 240);
        const h = Math.max(Math.round(entry.contentRect.height), 240);
        if (Math.abs(w - lastW) <= 1 && Math.abs(h - lastH) <= 1) continue;
        lastW = w;
        lastH = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    ro.observe(container);

    // Color ramp: deep cobalt -> cyan -> emerald -> amber -> crimson
    const stops = [
      [0.09, 0.24, 0.68],
      [0.08, 0.72, 0.88],
      [0.06, 0.76, 0.56],
      [0.96, 0.62, 0.08],
      [0.95, 0.25, 0.37],
    ];

    const colAttr = knotGeo.getAttribute("color") as THREE.BufferAttribute;
    const colArr = colAttr.array as Float32Array;

    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const t = (now - start) * 0.001;

      // Animate live traveling Von Mises stress wave along the 3D manifold
      for (let i = 0; i < pos.count; i++) {
        const bx = basePos[i * 3];
        const by = basePos[i * 3 + 1];
        const bz = basePos[i * 3 + 2];
        const wave =
          0.5 +
          0.32 * Math.sin(bx * 1.45 - t * 1.35 + by * 0.9) +
          0.22 * Math.cos(bz * 1.7 + t * 0.9);
        const c = Math.max(0, Math.min(0.999, wave));
        const scaled = c * (stops.length - 1);
        const idx = Math.floor(scaled);
        const frac = scaled - idx;
        const a = stops[idx];
        const b = stops[Math.min(idx + 1, stops.length - 1)];
        colArr[i * 3] = a[0] + (b[0] - a[0]) * frac;
        colArr[i * 3 + 1] = a[1] + (b[1] - a[1]) * frac;
        colArr[i * 3 + 2] = a[2] + (b[2] - a[2]) * frac;
      }
      colAttr.needsUpdate = true;

      knotMesh.rotation.y = t * 0.24;
      knotMesh.rotation.x = Math.sin(t * 0.3) * 0.12;
      wireMesh.rotation.copy(knotMesh.rotation);
      ringA.rotation.z = t * 0.08;
      ringB.rotation.z = -t * 0.06;

      rig.rotation.y += (targetRotY - rig.rotation.y) * 0.05;
      rig.rotation.x += (targetRotX - rig.rotation.x) * 0.05;

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      ro.disconnect();
      knotGeo.dispose();
      knotMat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      (ringB.material as THREE.Material).dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="h-full w-full min-h-[380px] select-none lg:min-h-[520px]"
      aria-label="Interactive 3D Von Mises stress manifold visualization"
    />
  );
}
