import { memo, useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RotateCcw } from "lucide-react";
import type {
  Hex8ScaledEvaluation,
  LoadedMeshAsset,
  MaterialRecord,
} from "../engine";

export type BcPickMode = "orbit" | "support" | "load";

interface CadStressViewportProps {
  bayLabel: string;
  material: MaterialRecord;
  meshAsset: LoadedMeshAsset;
  evaluation: Hex8ScaledEvaluation | null;
  isSolving: boolean;
  matchScorePct?: number;
  deformationScale: number;
  showFeMesh: boolean;
  pickMode: BcPickMode;
  onPickPoint?: (mode: "support" | "load", pointMm: [number, number, number]) => void;
  heightClass?: string;
}

const COLOR_STOPS: ReadonlyArray<{ t: number; r: number; g: number; b: number }> = [
  { t: 0.0, r: 0.145, g: 0.388, b: 0.922 }, // #2563EB Cobalt
  { t: 0.25, r: 0.024, g: 0.714, b: 0.831 }, // #06B6D4 Cyan
  { t: 0.5, r: 0.063, g: 0.725, b: 0.506 }, // #10B981 Emerald
  { t: 0.78, r: 0.961, g: 0.62, b: 0.043 }, // #F59E0B Amber
  { t: 1.0, r: 0.937, g: 0.267, b: 0.267 }, // #EF4444 Laser Crimson
];

function sampleVonMisesRgb(ratio: number, out: [number, number, number]): void {
  const c = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  for (let i = 0; i < COLOR_STOPS.length - 1; i++) {
    const a = COLOR_STOPS[i];
    const b = COLOR_STOPS[i + 1];
    if (c <= b.t) {
      const f = (c - a.t) / Math.max(b.t - a.t, 1e-6);
      out[0] = a.r + (b.r - a.r) * f;
      out[1] = a.g + (b.g - a.g) * f;
      out[2] = a.b + (b.b - a.b) * f;
      return;
    }
  }
  const last = COLOR_STOPS[COLOR_STOPS.length - 1];
  out[0] = last.r;
  out[1] = last.g;
  out[2] = last.b;
}

export const CadStressViewport = memo(function CadStressViewport({
  bayLabel,
  material,
  meshAsset,
  evaluation,
  isSolving,
  matchScorePct,
  deformationScale,
  showFeMesh,
  pickMode,
  onPickPoint,
  heightClass = "h-[310px]",
}: CadStressViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pickModeRef = useRef<BcPickMode>(pickMode);
  const onPickPointRef = useRef(onPickPoint);
  const meshAssetRef = useRef(meshAsset);
  pickModeRef.current = pickMode;
  onPickPointRef.current = onPickPoint;
  meshAssetRef.current = meshAsset;

  const sceneRefs = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    meshGroup: THREE.Group;
    surfaceMesh: THREE.Mesh | null;
    wireframeLines: THREE.LineSegments | null;
    bcGroup: THREE.Group;
    loadVisualGroup: THREE.Group;
    loadArrowDirVec: THREE.Vector3;
    loadAnchorVertexIndex: number;
    hoverMarker: THREE.Mesh;
    failureBeacon: THREE.Mesh;
    sceneScale: number;
    maxDimMm: number;
    lastW: number;
    lastH: number;
    orbit: { theta: number; phi: number; radius: number };
    updateCamera: () => void;
    requestRender: () => void;
    failureActive: boolean;
    peakVertexIndex: number;
  } | null>(null);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#050810");

    const width = Math.max(Math.round(container.clientWidth), 240);
    const height = Math.max(Math.round(container.clientHeight), 220);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 120);
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Photorealistic studio softbox IBL reflection map
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Multi-point KeyShot-style calibration studio lighting + soft contact shadow
    scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x0f172a, 0.65));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(5.5, 8.5, 6.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-6.0, 3.5, -5.5);
    scene.add(rimLight);

    const bounceLight = new THREE.DirectionalLight(0xfde68a, 0.35);
    bounceLight.position.set(2.0, -5.0, 3.0);
    scene.add(bounceLight);

    // Soft shadow-catching studio floor + precision reference grid
    const shadowFloorGeo = new THREE.PlaneGeometry(16, 16);
    const shadowFloorMat = new THREE.ShadowMaterial({
      color: 0x000000,
      opacity: 0.42,
    });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = -1.64;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    const grid = new THREE.GridHelper(12, 24, 0x1e3a5f, 0x0f1a2d);
    grid.position.y = -1.65;
    scene.add(grid);

    const meshGroup = new THREE.Group();
    scene.add(meshGroup);

    const bcGroup = new THREE.Group();
    meshGroup.add(bcGroup);

    const loadVisualGroup = new THREE.Group();
    meshGroup.add(loadVisualGroup);

    // Live 3D hover target marker for Place Support (cyan) / Place Load (orange)
    const hoverGeo = new THREE.SphereGeometry(0.115, 18, 14);
    const hoverMat = new THREE.MeshBasicMaterial({
      color: 0xff4d00,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    const hoverMarker = new THREE.Mesh(hoverGeo, hoverMat);
    hoverMarker.visible = false;
    meshGroup.add(hoverMarker);

    // Peak stress failure beacon (hidden when SAFE)
    const beaconGeo = new THREE.SphereGeometry(0.15, 20, 16);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xff2a00,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });
    const failureBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    failureBeacon.visible = false;
    meshGroup.add(failureBeacon);

    const orbit = { theta: 0.56, phi: 1.15, radius: 6.4 };
    let needsRender = true;
    const requestRender = () => {
      needsRender = true;
    };

    const updateCamera = () => {
      const sinPhi = Math.sin(orbit.phi);
      camera.position.set(
        orbit.radius * sinPhi * Math.sin(orbit.theta),
        orbit.radius * Math.cos(orbit.phi),
        orbit.radius * sinPhi * Math.cos(orbit.theta)
      );
      camera.lookAt(0, -0.05, 0);
      requestRender();
    };
    updateCamera();

    const state = {
      renderer,
      scene,
      camera,
      meshGroup,
      surfaceMesh: null as THREE.Mesh | null,
      wireframeLines: null as THREE.LineSegments | null,
      bcGroup,
      loadVisualGroup,
      loadArrowDirVec: new THREE.Vector3(0, -1, 0),
      loadAnchorVertexIndex: -1,
      hoverMarker,
      failureBeacon,
      sceneScale: 0.02,
      maxDimMm: 180,
      lastW: width,
      lastH: height,
      orbit,
      updateCamera,
      requestRender,
      failureActive: false,
      peakVertexIndex: -1,
    };
    sceneRefs.current = state;

    // Orbit drag + click-to-pick raycasting (maps deformed hit back to exact undeformed mesh coords)
    let dragging = false;
    let downX = 0;
    let downY = 0;
    let prevX = 0;
    let prevY = 0;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const raycastSurface = (ev: PointerEvent) => {
      if (!state.surfaceMesh) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(state.surfaceMesh, false);
      return hits.length > 0 ? hits[0] : null;
    };

    const extractUndeformedMm = (hit: THREE.Intersection): [number, number, number] => {
      const basePos = meshAssetRef.current.positions;
      if (hit.face && basePos.length >= 9) {
        const ia = hit.face.a * 3;
        const ib = hit.face.b * 3;
        const ic = hit.face.c * 3;
        if (ic + 2 < basePos.length) {
          // Use triangle centroid in undeformed mm coordinates (immune to 25× visual deformation!)
          return [
            (basePos[ia] + basePos[ib] + basePos[ic]) / 3,
            (basePos[ia + 1] + basePos[ib + 1] + basePos[ic + 1]) / 3,
            (basePos[ia + 2] + basePos[ib + 2] + basePos[ic + 2]) / 3,
          ];
        }
      }
      const inv = 1 / Math.max(state.sceneScale, 1e-6);
      return [hit.point.x * inv, hit.point.y * inv, hit.point.z * inv];
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      dragging = true;
      downX = ev.clientX;
      downY = ev.clientY;
      prevX = ev.clientX;
      prevY = ev.clientY;
      renderer.domElement.setPointerCapture(ev.pointerId);
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (dragging) {
        const dx = ev.clientX - prevX;
        const dy = ev.clientY - prevY;
        prevX = ev.clientX;
        prevY = ev.clientY;
        orbit.theta -= dx * 0.0085;
        orbit.phi = Math.max(0.2, Math.min(Math.PI - 0.2, orbit.phi - dy * 0.0085));
        updateCamera();
        return;
      }

      if (pickModeRef.current !== "orbit") {
        const hit = raycastSurface(ev);
        if (hit) {
          hoverMat.color.setHex(
            pickModeRef.current === "support" ? 0x38bdf8 : 0xff4d00
          );
          hoverMarker.position.copy(hit.point);
          hoverMarker.visible = true;
          requestRender();
        } else if (hoverMarker.visible) {
          hoverMarker.visible = false;
          requestRender();
        }
      } else if (hoverMarker.visible) {
        hoverMarker.visible = false;
        requestRender();
      }
    };
    const onPointerLeave = () => {
      if (hoverMarker.visible) {
        hoverMarker.visible = false;
        requestRender();
      }
    };
    const releaseDrag = (ev: PointerEvent) => {
      dragging = false;
      if (renderer.domElement.hasPointerCapture(ev.pointerId)) {
        renderer.domElement.releasePointerCapture(ev.pointerId);
      }
    };
    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      releaseDrag(ev);

      if (
        moved < 6 &&
        pickModeRef.current !== "orbit" &&
        state.surfaceMesh &&
        onPickPointRef.current
      ) {
        const hit = raycastSurface(ev);
        if (hit) {
          hoverMarker.visible = false;
          requestRender();
          onPickPointRef.current(
            pickModeRef.current,
            extractUndeformedMm(hit)
          );
        }
      }
    };
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      orbit.radius = Math.max(2.8, Math.min(13.5, orbit.radius + ev.deltaY * 0.005));
      updateCamera();
    };
    const onContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    const onContextRestored = () => {
      requestRender();
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", releaseDrag);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.round(entry.contentRect.width), 160);
        const h = Math.max(Math.round(entry.contentRect.height), 160);
        if (Math.abs(w - state.lastW) <= 1 && Math.abs(h - state.lastH) <= 1) {
          continue;
        }
        state.lastW = w;
        state.lastH = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        renderer.render(scene, camera);
        needsRender = false;
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (state.failureActive && state.failureBeacon.visible) {
        const pulse = 1 + 0.3 * Math.sin(performance.now() * 0.009);
        state.failureBeacon.scale.setScalar(pulse);
        needsRender = true;
      }
      if (needsRender) {
        renderer.render(scene, camera);
        needsRender = false;
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", releaseDrag);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      renderer.domElement.removeEventListener("wheel", onWheel);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      hoverGeo.dispose();
      hoverMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      shadowFloorGeo.dispose();
      shadowFloorMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      sceneRefs.current = null;
    };
  }, []);

  // Rebuild base surface mesh whenever meshAsset changes
  useEffect(() => {
    const state = sceneRefs.current;
    if (!state) return;

    if (state.surfaceMesh) {
      state.meshGroup.remove(state.surfaceMesh);
      state.surfaceMesh.geometry.dispose();
      (state.surfaceMesh.material as THREE.Material).dispose();
      state.surfaceMesh = null;
    }

    const maxDimMm = Math.max(
      meshAsset.boundsMm.size[0],
      meshAsset.boundsMm.size[1],
      meshAsset.boundsMm.size[2],
      10
    );
    const sceneScale = 4.3 / maxDimMm;
    state.sceneScale = sceneScale;
    state.maxDimMm = maxDimMm;
    state.peakVertexIndex = -1;

    const geom = new THREE.BufferGeometry();
    const posCopy = new Float32Array(meshAsset.positions.length);
    for (let i = 0; i < meshAsset.positions.length; i++) {
      posCopy[i] = meshAsset.positions[i] * sceneScale;
    }
    const vertCount = Math.floor(posCopy.length / 3);
    const colors = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      colors[i * 3] = 0.22;
      colors[i * 3 + 1] = 0.44;
      colors[i * 3 + 2] = 0.82;
    }

    geom.setAttribute("position", new THREE.BufferAttribute(posCopy, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.24,
      clearcoat: 0.42,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.05,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    state.meshGroup.add(mesh);
    state.surfaceMesh = mesh;
    state.requestRender();
  }, [meshAsset]);

  // Rebuild Hex8 FE wireframe + BC markers whenever base solution changes
  const baseSol = evaluation?.base ?? null;
  useEffect(() => {
    const state = sceneRefs.current;
    if (!state) return;

    if (state.wireframeLines) {
      state.meshGroup.remove(state.wireframeLines);
      state.wireframeLines.geometry.dispose();
      (state.wireframeLines.material as THREE.Material).dispose();
      state.wireframeLines = null;
    }

    while (state.bcGroup.children.length > 0) {
      const child = state.bcGroup.children.pop()!;
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
        else if (m) m.dispose();
      });
    }

    while (state.loadVisualGroup.children.length > 0) {
      const child = state.loadVisualGroup.children.pop()!;
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
        else if (m) m.dispose();
      });
    }

    if (!baseSol || baseSol.surfaceDispRef.length !== meshAsset.positions.length) {
      state.loadAnchorVertexIndex = -1;
      state.requestRender();
      return;
    }
    const sc = state.sceneScale;

    // Cache nearest surface vertex to peakStressPoint AND loadCentroid so markers track deformation
    const [px, py, pz] = baseSol.peakStressPoint;
    const [lx, ly, lz] = baseSol.loadCentroid;
    const basePos = meshAsset.positions;
    const vertCount = Math.floor(basePos.length / 3);
    let bestPeakV = -1;
    let bestPeakD2 = Infinity;
    let bestLoadV = -1;
    let bestLoadD2 = Infinity;
    for (let v = 0; v < vertCount; v++) {
      const vx = basePos[v * 3];
      const vy = basePos[v * 3 + 1];
      const vz = basePos[v * 3 + 2];
      const pd2 = (vx - px) ** 2 + (vy - py) ** 2 + (vz - pz) ** 2;
      if (pd2 < bestPeakD2) {
        bestPeakD2 = pd2;
        bestPeakV = v;
      }
      const ld2 = (vx - lx) ** 2 + (vy - ly) ** 2 + (vz - lz) ** 2;
      if (ld2 < bestLoadD2) {
        bestLoadD2 = ld2;
        bestLoadV = v;
      }
    }
    state.peakVertexIndex = bestPeakV;
    state.loadAnchorVertexIndex = bestLoadV;

    // 1. Hex8 Voxel Wireframe Overlay ("Show FE Mesh")
    const wireCoords = new Float32Array(baseSol.wireframePositions.length);
    for (let i = 0; i < wireCoords.length; i++) {
      wireCoords[i] = baseSol.wireframePositions[i] * sc;
    }
    const wireGeom = new THREE.BufferGeometry();
    wireGeom.setAttribute("position", new THREE.BufferAttribute(wireCoords, 3));
    const wireMat = new THREE.LineBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.28,
    });
    const wireLines = new THREE.LineSegments(wireGeom, wireMat);
    wireLines.visible = showFeMesh;
    state.meshGroup.add(wireLines);
    state.wireframeLines = wireLines;

    // 2. Blue Fixed-Support Clamp Pins
    const markerPts = baseSol.fixedMarkerPositions;
    const pinCount = Math.floor(markerPts.length / 3);
    if (pinCount > 0) {
      const pinGeo = new THREE.SphereGeometry(0.068, 10, 8);
      const pinMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.7,
        roughness: 0.25,
      });
      const inst = new THREE.InstancedMesh(pinGeo, pinMat, pinCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < pinCount; i++) {
        dummy.position.set(
          markerPts[i * 3] * sc,
          markerPts[i * 3 + 1] * sc,
          markerPts[i * 3 + 2] * sc
        );
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      state.bcGroup.add(inst);
    }

    // 3. Signal Amber 3D Load Target Pad + Directional Force Arrow (moves with deformed surface)
    const [dx, dy, dz] = baseSol.loadArrowDir;
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    state.loadArrowDirVec.copy(dir);

    const padGeo = new THREE.SphereGeometry(0.095, 14, 12);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.7,
      roughness: 0.25,
    });
    const padMesh = new THREE.Mesh(padGeo, padMat);
    state.loadVisualGroup.add(padMesh);

    const arrowLen = 0.92;
    const localOrigin = dir.clone().multiplyScalar(-arrowLen * 1.02);
    const arrow = new THREE.ArrowHelper(dir, localOrigin, arrowLen, 0xf59e0b, 0.26, 0.16);
    state.loadVisualGroup.add(arrow);

    state.loadVisualGroup.position.set(lx * sc, ly * sc, lz * sc);
    state.requestRender();
  }, [baseSol, meshAsset]);

  // Toggle FE wireframe visibility instantly
  useEffect(() => {
    const state = sceneRefs.current;
    if (state?.wireframeLines) {
      state.wireframeLines.visible = showFeMesh;
      state.requestRender();
    }
  }, [showFeMesh]);

  // 60 FPS Linear Deformation & Von Mises Vertex Color Update (NO PCG re-solve)
  useEffect(() => {
    const state = sceneRefs.current;
    if (!state || !state.surfaceMesh || !evaluation) return;

    const geom = state.surfaceMesh.geometry;
    const posAttr = geom.getAttribute("position") as THREE.BufferAttribute;
    const colAttr = geom.getAttribute("color") as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    const basePos = meshAsset.positions;
    const dispRef = evaluation.base.surfaceDispRef;
    const stressRef = evaluation.base.surfaceStressRef;
    const vertCount = Math.floor(basePos.length / 3);

    if (dispRef.length !== basePos.length || posArr.length !== basePos.length) {
      return;
    }

    const sc = state.sceneScale;
    const yieldMpa = Math.max(evaluation.effectiveYieldMpa, 1);

    // Smooth C∞ asymptotic clamp via tanh so crossing high load/temp/scale never snaps or explodes vertices
    const rawVisualDispMm = Number.isFinite(evaluation.maxDisplacementMm)
      ? Math.max(0, evaluation.maxDisplacementMm * deformationScale)
      : 0;
    const maxAllowedVisualMm = state.maxDimMm * 0.34;
    const smoothVisualDispMm =
      rawVisualDispMm > 1e-6
        ? maxAllowedVisualMm * Math.tanh(rawVisualDispMm / maxAllowedVisualMm)
        : 0;
    const clampRatio =
      rawVisualDispMm > 1e-6 ? smoothVisualDispMm / rawVisualDispMm : 1.0;

    const rawDispMult = evaluation.dispScale * deformationScale * clampRatio;
    const effectiveDispMult = Number.isFinite(rawDispMult) ? rawDispMult : 0;
    const safeStressScale = Number.isFinite(evaluation.stressScale)
      ? evaluation.stressScale
      : 0;

    const isThermalFail = evaluation.failureMode === "THERMAL_SOFTENING";
    const rgb: [number, number, number] = [0, 0, 0];

    for (let v = 0; v < vertCount; v++) {
      const i3 = v * 3;
      const dx = dispRef[i3];
      const dy = dispRef[i3 + 1];
      const dz = dispRef[i3 + 2];

      const nx = (basePos[i3] + (Number.isFinite(dx) ? dx * effectiveDispMult : 0)) * sc;
      const ny = (basePos[i3 + 1] + (Number.isFinite(dy) ? dy * effectiveDispMult : 0)) * sc;
      const nz = (basePos[i3 + 2] + (Number.isFinite(dz) ? dz * effectiveDispMult : 0)) * sc;

      posArr[i3] = nx;
      posArr[i3 + 1] = ny;
      posArr[i3 + 2] = nz;

      const vm = (Number.isFinite(stressRef[v]) ? stressRef[v] : 0) * safeStressScale;
      const ratio = vm / yieldMpa;
      sampleVonMisesRgb(ratio, rgb);

      if (isThermalFail) {
        colArr[i3] = Math.min(1, rgb[0] * 0.55 + 0.52);
        colArr[i3 + 1] = rgb[1] * 0.45 + 0.14;
        colArr[i3 + 2] = rgb[2] * 0.25;
      } else {
        colArr[i3] = rgb[0];
        colArr[i3 + 1] = rgb[1];
        colArr[i3 + 2] = rgb[2];
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    geom.computeVertexNormals();
    geom.computeBoundingSphere();

    // Keep 3D Load Vector + target pad locked onto the deformed load point
    if (state.loadAnchorVertexIndex >= 0 && state.loadAnchorVertexIndex < vertCount) {
      const li3 = state.loadAnchorVertexIndex * 3;
      state.loadVisualGroup.position.set(
        posArr[li3],
        posArr[li3 + 1],
        posArr[li3 + 2]
      );
    }

    // Update failure beacon position (locked onto deformed peak vertex so it never detaches!)
    const failed = evaluation.failureMode !== "SAFE";
    state.failureActive = failed;
    state.failureBeacon.visible = failed;
    if (failed) {
      if (state.peakVertexIndex >= 0 && state.peakVertexIndex < vertCount) {
        const pi3 = state.peakVertexIndex * 3;
        state.failureBeacon.position.set(
          posArr[pi3],
          posArr[pi3 + 1],
          posArr[pi3 + 2]
        );
      } else {
        const [px, py, pz] = evaluation.base.peakStressPoint;
        state.failureBeacon.position.set(px * sc, py * sc, pz * sc);
      }
    }

    state.requestRender();
  }, [evaluation, meshAsset, deformationScale]);

  const handleResetView = () => {
    const state = sceneRefs.current;
    if (!state) return;
    state.orbit.theta = 0.56;
    state.orbit.phi = 1.15;
    state.orbit.radius = 6.4;
    state.updateCamera();
  };

  const failureMode = evaluation?.failureMode ?? "SAFE";
  const badge = (() => {
    switch (failureMode) {
      case "BRITTLE_FRACTURE":
        return {
          text: "BRITTLE FRACTURE",
          cls: "border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]",
        };
      case "DUCTILE_YIELD":
        return {
          text: "DUCTILE YIELD",
          cls: "border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE68A]",
        };
      case "THERMAL_SOFTENING":
        return {
          text: "THERMAL SOFTENING",
          cls: "border-[#FF4D00] bg-[#FF4D00]/20 text-[#FDBA74]",
        };
      default:
        return {
          text: "STRUCTURAL SAFE",
          cls: "border-[#10B981]/60 bg-[#10B981]/15 text-[#6EE7B7]",
        };
    }
  })();

  const cursorClass =
    pickMode === "support" || pickMode === "load"
      ? "cursor-crosshair"
      : "cursor-grab active:cursor-grabbing";

  return (
    <div className="relative overflow-hidden rounded-[14px] border border-[rgba(148,179,224,0.16)] bg-[#050810] text-[#F1F5FB] shadow-[0_24px_60px_-28px_rgba(0,0,0,0.75)]">
      {/* Top-Left HUD: Bay ID + Verdict Stamp + Material Name */}
      <div className="pointer-events-none absolute top-3.5 left-4 z-10 max-w-[66%] space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono-num rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-[#CBD5E1] backdrop-blur-sm">
            {bayLabel}
          </span>
          <span
            className={`font-mono-num rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-[0.03em] backdrop-blur-sm ${badge.cls}`}
          >
            {badge.text}
          </span>
          {isSolving && (
            <span className="font-mono-num animate-pulse rounded-full bg-[#22D3EE] px-2 py-0.5 text-[10px] font-bold text-[#04101D]">
              Solving…
            </span>
          )}
        </div>
        <div className="font-display truncate text-[15px] font-semibold tracking-[-0.01em] text-white">
          {material.name}
        </div>
      </div>

      {/* Top-Right HUD: Match Score % + E_eff + Reset Orbit */}
      <div className="absolute top-3.5 right-4 z-10 flex items-center gap-2.5">
        <div className="pointer-events-none text-right font-mono-num text-[10.5px] leading-snug text-[#94A3B8]">
          {matchScorePct !== undefined && (
            <div>
              Match{" "}
              <span className="font-semibold text-[#22D3EE]">
                {matchScorePct.toFixed(0)}%
              </span>
            </div>
          )}
          <div>
            E_eff{" "}
            <span className="text-[#E2E8F0]">
              {(evaluation?.effectiveModulusGpa ?? material.youngs_modulus_gpa).toFixed(1)}{" "}
              GPa
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleResetView}
          title="Reset 3D camera"
          className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/50 text-[#CBD5E1] backdrop-blur-sm transition hover:border-[#22D3EE] hover:text-white active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Pick-Mode Instruction Pill */}
      {pickMode !== "orbit" && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#22D3EE]/70 bg-[#050810]/90 px-3.5 py-1 text-[11px] font-semibold text-[#67E8F9] backdrop-blur-md">
          {pickMode === "support"
            ? "Click anywhere on the 3D part to pin Fixed Support · Esc to cancel"
            : "Click anywhere on the 3D part to place Load Point · Esc to cancel"}
        </div>
      )}

      {/* Critical Failure Alert Strip */}
      {evaluation && failureMode !== "SAFE" && pickMode === "orbit" && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#F43F5E]/70 bg-[#4C0519]/90 px-3 py-1 font-mono-num text-[10.5px] font-semibold text-[#FDA4AF] backdrop-blur-md">
          {failureMode === "THERMAL_SOFTENING"
            ? `T_op (${evaluation.operatingTempC} °C) > T_max (${material.max_service_temp_c} °C)`
            : `Von Mises exceeded σ_y,eff (${evaluation.effectiveYieldMpa.toFixed(1)} MPa)`}
        </div>
      )}

      {/* Three.js Canvas Mount */}
      <div
        ref={mountRef}
        className={`w-full touch-none select-none ${heightClass} ${cursorClass}`}
      />

      {/* Bottom Live Hex8 Telemetry HUD Strip */}
      <div className="grid grid-cols-5 divide-x divide-white/10 border-t border-white/10 bg-[#080D17]/95 px-2 py-2.5 font-mono-num">
        <HudCell
          label="σ_v Max"
          value={evaluation ? `${evaluation.maxVonMisesMpa.toFixed(1)} MPa` : "—"}
          alert={
            Boolean(evaluation) &&
            evaluation!.maxVonMisesMpa > evaluation!.effectiveYieldMpa
          }
        />
        <HudCell
          label="δ_max"
          value={
            evaluation ? `${evaluation.maxDisplacementMm.toFixed(2)} mm` : "—"
          }
          accent
        />
        <HudCell
          label="Part Mass"
          value={evaluation ? `${evaluation.partMassG.toFixed(1)} g` : "—"}
        />
        <HudCell
          label="Safety FoS"
          value={
            evaluation
              ? evaluation.fos >= 99
                ? "99+"
                : evaluation.fos.toFixed(2)
              : "—"
          }
          alert={Boolean(evaluation) && evaluation!.fos < 1.0}
          good={Boolean(evaluation) && evaluation!.fos >= 1.5}
        />
        <HudCell
          label="Yield Load"
          value={
            evaluation
              ? evaluation.yieldLoadN >= 9999
                ? ">9.9 kN"
                : `${evaluation.yieldLoadN.toFixed(0)} N`
              : "—"
          }
        />
      </div>
    </div>
  );
});

function HudCell({
  label,
  value,
  alert,
  good,
  accent,
}: {
  label: string;
  value: string;
  alert?: boolean;
  good?: boolean;
  accent?: boolean;
}) {
  const color = alert
    ? "text-[#F87171]"
    : good
      ? "text-[#34D399]"
      : accent
        ? "text-[#38BDF8]"
        : "text-white";
  return (
    <div className="px-2">
      <div className="text-[8.5px] font-semibold tracking-[0.06em] text-[#71717A] uppercase">
        {label}
      </div>
      <div className={`mt-0.5 truncate text-[11.5px] font-bold ${color}`}>
        {value}
      </div>
    </div>
  );
}
