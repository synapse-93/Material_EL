import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { RotateCcw } from "lucide-react";
import type { FeaGeometryMode, FeaResult } from "../engine";

interface CadStressViewportProps {
  bayLabel: string;
  bayRole: "winner" | "challenger";
  fea: FeaResult;
  topsisScore?: number;
  expanded?: boolean;
  onRegisterStlExporter?: (fn: (() => void) | null) => void;
}

const COLOR_STOPS: Array<{ t: number; color: THREE.Color }> = [
  { t: 0.0, color: new THREE.Color("#2563EB") }, // Cobalt
  { t: 0.28, color: new THREE.Color("#06B6D4") }, // Cyan
  { t: 0.55, color: new THREE.Color("#10B981") }, // Emerald
  { t: 0.8, color: new THREE.Color("#F59E0B") }, // Amber
  { t: 1.0, color: new THREE.Color("#EF4444") }, // Laser Crimson
];

const _tmpColor = new THREE.Color();

function sampleVonMisesColor(ratio: number, target: THREE.Color): THREE.Color {
  const clamped = Math.max(0, Math.min(1, ratio));
  for (let i = 0; i < COLOR_STOPS.length - 1; i++) {
    const a = COLOR_STOPS[i];
    const b = COLOR_STOPS[i + 1];
    if (clamped >= a.t && clamped <= b.t) {
      const f = (clamped - a.t) / Math.max(1e-6, b.t - a.t);
      return target.copy(a.color).lerp(b.color, f);
    }
  }
  return target.copy(COLOR_STOPS[COLOR_STOPS.length - 1].color);
}

interface DeformableMeshRecord {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  axisMin: number;
  axisMax: number;
  axis: "x" | "arch" | "plate";
  /** For brittle fracture splitting */
  splitThreshold?: number;
}

function createDeformableMesh(
  geometry: THREE.BufferGeometry,
  axis: "x" | "arch" | "plate",
  axisMin: number,
  axisMax: number,
  splitThreshold?: number,
  opacity = 1
): DeformableMeshRecord {
  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const count = posAttr.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = 0.145;
    colors[i * 3 + 1] = 0.388;
    colors[i * 3 + 2] = 0.921;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.38,
    roughness: 0.34,
    side: THREE.DoubleSide,
    transparent: opacity < 1,
    opacity,
  });

  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  return {
    mesh,
    basePositions: new Float32Array(posAttr.array as Float32Array),
    axisMin,
    axisMax,
    axis,
    splitThreshold,
  };
}

function buildParametricCadAssembly(
  mode: FeaGeometryMode,
  wallThicknessMm: number
): {
  rootGroup: THREE.Group;
  deformables: DeformableMeshRecord[];
  fracturePlaneMesh: THREE.Mesh;
  saddleMesh: THREE.Mesh | null;
} {
  const rootGroup = new THREE.Group();
  const deformables: DeformableMeshRecord[] = [];
  const tScale = Math.max(0.5, Math.min(2.2, wallThicknessMm / 2.5));
  let saddleMesh: THREE.Mesh | null = null;

  // Emissive crimson fracture cross-section marker (shown only on BRITTLE_FRACTURE)
  const fractureGeo =
    mode === "landing_skid"
      ? new THREE.CircleGeometry(0.16, 24)
      : new THREE.RingGeometry(0.14, 0.3, 32);
  const fractureMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const fracturePlaneMesh = new THREE.Mesh(fractureGeo, fractureMat);
  fracturePlaneMesh.rotation.y = Math.PI / 2;
  fracturePlaneMesh.position.set(-1.72, 0, 0);
  fracturePlaneMesh.visible = false;
  rootGroup.add(fracturePlaneMesh);

  if (mode === "rotor_arm") {
    // 1. Fixed root clamp flange (machined bulkhead)
    const flangeGeo = new THREE.BoxGeometry(0.32, 1.15, 0.95);
    flangeGeo.translate(-2.12, 0, 0);
    const flangeMat = new THREE.MeshStandardMaterial({
      color: 0x2a2e36,
      metalness: 0.65,
      roughness: 0.35,
    });
    const flange = new THREE.Mesh(flangeGeo, flangeMat);
    rootGroup.add(flange);

    // 2. Reinforcement collar at root
    const collarGeo = new THREE.CylinderGeometry(0.36, 0.38, 0.35, 32, 4);
    collarGeo.rotateZ(-Math.PI / 2);
    collarGeo.translate(-1.82, 0, 0);
    const collarRec = createDeformableMesh(collarGeo, "x", -2.0, 2.2, 0.08);
    deformables.push(collarRec);
    rootGroup.add(collarRec.mesh);

    // 3. Main hollow cylindrical rotor boom (high-res axial segments for smooth bending)
    const outerRadius = 0.28 + tScale * 0.03;
    const innerRadius = Math.max(0.12, outerRadius - 0.04 * tScale - 0.03);
    const boomOuter = new THREE.CylinderGeometry(
      outerRadius,
      outerRadius,
      4.0,
      36,
      48,
      true
    );
    boomOuter.rotateZ(-Math.PI / 2);
    boomOuter.translate(0.1, 0, 0);
    const boomRec = createDeformableMesh(boomOuter, "x", -1.9, 2.1, 0.07);
    deformables.push(boomRec);
    rootGroup.add(boomRec.mesh);

    const boomInner = new THREE.CylinderGeometry(
      innerRadius,
      innerRadius,
      4.0,
      28,
      32,
      true
    );
    boomInner.rotateZ(-Math.PI / 2);
    boomInner.translate(0.1, 0, 0);
    const innerRec = createDeformableMesh(boomInner, "x", -1.9, 2.1, 0.07);
    deformables.push(innerRec);
    rootGroup.add(innerRec.mesh);

    // 4. Concentric motor-mount ring + stator hub at tip
    const tipRingGeo = new THREE.TorusGeometry(0.46, 0.075, 16, 36);
    tipRingGeo.rotateX(Math.PI / 2);
    tipRingGeo.translate(2.12, 0, 0);
    const tipRingRec = createDeformableMesh(tipRingGeo, "x", -1.9, 2.6, 0.07);
    deformables.push(tipRingRec);
    rootGroup.add(tipRingRec.mesh);

    const tipBossGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.24, 24, 2);
    tipBossGeo.translate(2.12, 0.02, 0);
    const tipBossRec = createDeformableMesh(tipBossGeo, "x", -1.9, 2.6, 0.07);
    deformables.push(tipBossRec);
    rootGroup.add(tipBossRec.mesh);

    fracturePlaneMesh.position.set(-1.62, 0, 0);
  } else if (mode === "landing_skid") {
    // Two seamless half-arches meeting at the crown so brittle fracture splits cleanly with zero stretched seam triangles
    const segsHalf = 22;
    const leftPts: THREE.Vector3[] = [];
    const rightPts: THREE.Vector3[] = [];
    for (let i = 0; i <= segsHalf; i++) {
      const thetaL = -Math.PI * 0.48 + (i / segsHalf) * (Math.PI * 0.48);
      leftPts.push(
        new THREE.Vector3(Math.sin(thetaL) * 1.95, Math.cos(thetaL) * 1.15 - 0.35, 0)
      );
      const thetaR = (i / segsHalf) * (Math.PI * 0.48);
      rightPts.push(
        new THREE.Vector3(Math.sin(thetaR) * 1.95, Math.cos(thetaR) * 1.15 - 0.35, 0)
      );
    }
    const tubeRadius = 0.1 + tScale * 0.032;
    const leftGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(leftPts),
      32,
      tubeRadius,
      18,
      false
    );
    const rightGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(rightPts),
      32,
      tubeRadius,
      18,
      false
    );
    const leftRec = createDeformableMesh(leftGeo, "arch", -2.0, 2.0, 0.5);
    const rightRec = createDeformableMesh(rightGeo, "arch", -2.0, 2.0, 0.5);
    deformables.push(leftRec, rightRec);
    rootGroup.add(leftRec.mesh, rightRec.mesh);

    // Top fuselage saddle bracket (tracks crown deflection dynamically!)
    const saddleGeo = new THREE.BoxGeometry(0.62, 0.2, 0.48);
    const saddleMat = new THREE.MeshStandardMaterial({
      color: 0x2a2e36,
      metalness: 0.65,
      roughness: 0.35,
    });
    saddleMesh = new THREE.Mesh(saddleGeo, saddleMat);
    saddleMesh.position.set(0, 0.84, 0);
    rootGroup.add(saddleMesh);

    // Ground contact rail pads
    const padL = new THREE.BoxGeometry(0.52, 0.12, 0.72);
    padL.translate(-1.92, -0.35, 0);
    const padLRec = createDeformableMesh(padL, "arch", -2.2, 2.2, 0.5);
    deformables.push(padLRec);
    rootGroup.add(padLRec.mesh);

    const padR = new THREE.BoxGeometry(0.52, 0.12, 0.72);
    padR.translate(1.92, -0.35, 0);
    const padRRec = createDeformableMesh(padR, "arch", -2.2, 2.2, 0.5);
    deformables.push(padRRec);
    rootGroup.add(padRRec.mesh);

    fracturePlaneMesh.position.set(0.02, 0.78, 0);
    fracturePlaneMesh.rotation.set(0, Math.PI / 2, 0);
  } else if (mode === "motor_mount") {
    // Machined firewall plate with 4 chamfered bolt bosses and central stator bore
    const h = 0.14 + tScale * 0.08;
    const plateGeo = new THREE.BoxGeometry(2.6, h, 2.6, 26, 2, 26);
    const plateRec = createDeformableMesh(plateGeo, "plate", -1.3, 1.3, 0.18);
    deformables.push(plateRec);
    rootGroup.add(plateRec.mesh);

    // Central stator bore collar
    const boreRing = new THREE.TorusGeometry(0.55, 0.09, 14, 32);
    boreRing.rotateX(Math.PI / 2);
    boreRing.translate(0, h * 0.65, 0);
    const boreRec = createDeformableMesh(boreRing, "plate", -1.3, 1.3, 0.18);
    deformables.push(boreRec);
    rootGroup.add(boreRec.mesh);

    // 4 chamfered bolt bosses
    const bossCoords: Array<[number, number]> = [
      [-0.85, -0.85],
      [0.85, -0.85],
      [-0.85, 0.85],
      [0.85, 0.85],
    ];
    for (const [bx, bz] of bossCoords) {
      const bossGeo = new THREE.CylinderGeometry(0.18, 0.22, h + 0.18, 16);
      bossGeo.translate(bx, 0.08, bz);
      const bossRec = createDeformableMesh(bossGeo, "plate", -1.3, 1.3, 0.18);
      deformables.push(bossRec);
      rootGroup.add(bossRec.mesh);
    }

    fracturePlaneMesh.position.set(-0.65, 0, 0);
  } else if (mode === "fuselage_frame" || mode === "electronics_bay") {
    // Ribbed aerospace structural chassis deck with perimeter stiffener rails
    const h = 0.12 + tScale * 0.06;
    const deckGeo = new THREE.BoxGeometry(3.8, h, 2.3, 38, 2, 24);
    const deckRec = createDeformableMesh(deckGeo, "plate", -1.9, 1.9, 0.45);
    deformables.push(deckRec);
    rootGroup.add(deckRec.mesh);

    // Longitudinal stiffening stringers
    for (const zOff of [-0.95, 0, 0.95]) {
      const railGeo = new THREE.BoxGeometry(3.75, h * 1.45, 0.14, 36, 2, 2);
      railGeo.translate(0, h * 0.8, zOff);
      const railRec = createDeformableMesh(railGeo, "plate", -1.9, 1.9, 0.45);
      deformables.push(railRec);
      rootGroup.add(railRec.mesh);
    }

    // Transverse ribs
    for (const xOff of [-1.2, 0, 1.2]) {
      const ribGeo = new THREE.BoxGeometry(0.14, h * 1.35, 2.2, 2, 2, 20);
      ribGeo.translate(xOff, h * 0.72, 0);
      const ribRec = createDeformableMesh(ribGeo, "plate", -1.9, 1.9, 0.45);
      deformables.push(ribRec);
      rootGroup.add(ribRec.mesh);
    }

    fracturePlaneMesh.position.set(0, 0, 0);
  } else {
    // electrical_conductor: 7-strand braided conductor core + cutaway insulation jacket
    const strandRadius = 0.065 + tScale * 0.018;
    const offsets: Array<[number, number]> = [
      [0, 0],
      [strandRadius * 2.05, 0],
      [-strandRadius * 2.05, 0],
      [strandRadius * 1.02, strandRadius * 1.78],
      [-strandRadius * 1.02, strandRadius * 1.78],
      [strandRadius * 1.02, -strandRadius * 1.78],
      [-strandRadius * 1.02, -strandRadius * 1.78],
    ];

    for (const [oy, oz] of offsets) {
      const strandGeo = new THREE.CylinderGeometry(
        strandRadius,
        strandRadius,
        4.2,
        14,
        36
      );
      strandGeo.rotateZ(-Math.PI / 2);
      strandGeo.translate(0.1, oy, oz);
      const sRec = createDeformableMesh(strandGeo, "x", -2.0, 2.2, 0.15);
      deformables.push(sRec);
      rootGroup.add(sRec.mesh);
    }

    // Cutaway outer dielectric jacket on left half
    const jacketGeo = new THREE.CylinderGeometry(
      strandRadius * 3.6,
      strandRadius * 3.6,
      1.85,
      32,
      16,
      true
    );
    jacketGeo.rotateZ(-Math.PI / 2);
    jacketGeo.translate(-1.05, 0, 0);
    const jacketMat = new THREE.MeshStandardMaterial({
      color: 0x3b3f47,
      roughness: 0.65,
      metalness: 0.08,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    rootGroup.add(new THREE.Mesh(jacketGeo, jacketMat));

    fracturePlaneMesh.position.set(-0.2, 0, 0);
  }

  return { rootGroup, deformables, fracturePlaneMesh, saddleMesh };
}

function applyFeaDeformationAndColors(
  deformables: DeformableMeshRecord[],
  fracturePlaneMesh: THREE.Mesh,
  saddleMesh: THREE.Mesh | null,
  fea: FeaResult,
  timeSec: number,
  breakProgress: number
): void {
  const isBrittleBreak = fea.failure_mode === "BRITTLE_FRACTURE";
  const isDuctileYield = fea.failure_mode === "DUCTILE_YIELD";
  const isThermalFail = fea.failure_mode === "THERMAL_SOFTENING";

  fracturePlaneMesh.visible = isBrittleBreak && breakProgress > 0.05;

  // Map true millimeter deflection into visually clear CAD displacement (capped smoothly)
  const rawVisualDeflect = Math.min(1.15, Math.pow(fea.max_deflection_mm, 0.62) * 0.14);
  const thermalSag = isThermalFail
    ? 0.35 + 0.04 * Math.sin(timeSec * 5.2)
    : 0;
  const maxVisualDrop = Math.min(1.45, rawVisualDeflect + thermalSag);
  const peakStressRatio = fea.max_stress_mpa / Math.max(0.1, fea.effective_yield_mpa);

  // Keep landing-skid saddle flush with crown deflection (no floating block)
  if (saddleMesh) {
    const crownDrop = isBrittleBreak
      ? 0.24 * breakProgress
      : maxVisualDrop * 0.75;
    saddleMesh.position.y = 0.84 - crownDrop;
    fracturePlaneMesh.position.y = 0.78 - crownDrop;
  }

  for (const rec of deformables) {
    const posAttr = rec.mesh.geometry.attributes
      .position as THREE.BufferAttribute;
    const colAttr = rec.mesh.geometry.attributes
      .color as THREE.BufferAttribute;
    const base = rec.basePositions;
    const span = Math.max(1e-5, rec.axisMax - rec.axisMin);
    const splitS = rec.splitThreshold ?? 0.08;

    for (let i = 0; i < posAttr.count; i++) {
      const ix = i * 3;
      const bx = base[ix];
      const by = base[ix + 1];
      const bz = base[ix + 2];

      const s = Math.max(0, Math.min(1, (bx - rec.axisMin) / span));
      let nx = bx;
      let ny = by;
      let nz = bz;
      let localStressRatio = 0;

      if (rec.axis === "x") {
        // Cantilever Euler-Bernoulli shape: 0.5 * s^2 * (3 - s)
        const curveShape = 0.5 * s * s * (3 - s);
        if (isBrittleBreak && s > splitS) {
          // Physical root fracture split: outer segment shears off & pivots downward
          const pivotX = rec.axisMin + splitS * span;
          const dx = bx - pivotX;
          const dy = by;
          const breakAngle = -0.34 * breakProgress;
          const cosA = Math.cos(breakAngle);
          const sinA = Math.sin(breakAngle);
          nx = pivotX + dx * cosA - dy * sinA + 0.14 * breakProgress;
          ny = dx * sinA + dy * cosA - 0.18 * breakProgress;
        } else if (isDuctileYield && s > splitS) {
          // Permanent plastic hinge kink at root
          const kDist = (s - splitS) / (1 - splitS);
          ny = by - maxVisualDrop * curveShape - 0.52 * kDist;
        } else {
          ny = by - maxVisualDrop * curveShape;
        }

        // Peak bending stress at clamped root (s = 0), tapering linearly to tip
        const distFactor = Math.max(0.08, 1 - s * 0.92);
        const outerFiberBoost = 0.78 + 0.25 * Math.min(1, Math.abs(by) / 0.3);
        localStressRatio = peakStressRatio * distFactor * outerFiberBoost;
      } else if (rec.axis === "arch") {
        // C-arch compression: crown drops & legs splay outward
        const crownFactor = Math.max(0, Math.cos((s - 0.5) * Math.PI));
        if (isBrittleBreak) {
          // Clean symmetric crown split between left half (bx <= 0) and right half (bx > 0)
          const side = bx >= 0 ? 1 : -1;
          nx = bx + side * 0.14 * breakProgress;
          ny =
            by -
            0.26 * breakProgress * crownFactor -
            (side > 0 ? 0.12 * breakProgress : 0);
        } else {
          ny = by - maxVisualDrop * 0.75 * crownFactor;
          nx = bx * (1 + maxVisualDrop * 0.07);
        }
        localStressRatio = peakStressRatio * (0.28 + 0.72 * crownFactor);
      } else {
        // Clamped plate / motor mount bowl deflection
        const radial = Math.min(1, Math.hypot(bx, bz) / (span * 0.52));
        const bowl = Math.pow(Math.max(0, 1 - radial * radial), 1.4);
        if (isBrittleBreak && s > splitS) {
          ny = by - 0.35 * breakProgress * (s - splitS);
          nx = bx + 0.08 * breakProgress;
        } else {
          ny = by - maxVisualDrop * 0.65 * bowl;
        }
        // Hotspots near clamped bolt bosses & center load
        const edgePeak = 0.4 + 0.6 * (1 - Math.abs(radial - 0.65));
        localStressRatio = peakStressRatio * edgePeak;
      }

      // Electrical conductor Joule heat override
      if (fea.electrical && fea.electrical.joule_loss_w > 0) {
        const thermalGlow = fea.electrical.joule_loss_w / 10.0;
        localStressRatio = Math.max(localStressRatio, thermalGlow);
      }

      // Thermal softening amber-crimson shimmer
      if (isThermalFail) {
        const shimmer = 0.84 + 0.16 * Math.sin(timeSec * 6.0 + bx * 2.4);
        localStressRatio = Math.max(localStressRatio, shimmer);
      }

      posAttr.setXYZ(i, nx, ny, nz);
      sampleVonMisesColor(localStressRatio, _tmpColor);
      colAttr.setXYZ(i, _tmpColor.r, _tmpColor.g, _tmpColor.b);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    rec.mesh.geometry.computeVertexNormals();
  }
}

export function CadStressViewport({
  bayLabel,
  bayRole,
  fea,
  topsisScore,
  expanded = false,
  onRegisterStlExporter,
}: CadStressViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const feaRef = useRef<FeaResult>(fea);
  feaRef.current = fea;

  const orbitRef = useRef({
    theta: 0.42,
    phi: 1.18,
    radius: 5.5,
    targetTheta: 0.42,
    targetPhi: 1.18,
    targetRadius: 5.5,
    isDragging: false,
    lastX: 0,
    lastY: 0,
  });

  const sceneAssemblyRef = useRef<THREE.Group | null>(null);
  const [resetTick, setResetTick] = useState(0);

  // Trigger subtle fracture flash pulse when transitioning into failure
  const isFailed = fea.failure_mode !== "SAFE";

  useEffect(() => {
    if (!onRegisterStlExporter) return;
    const exporterFn = () => {
      const target = sceneAssemblyRef.current;
      if (!target) return;
      const exporter = new STLExporter();
      const stlString = exporter.parse(target, { binary: false });
      const blob = new Blob([stlString], { type: "application/sla" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeName = feaRef.current.material_id.replace(/[^a-z0-9_-]/gi, "_");
      a.href = url;
      a.download = `aeromat_${feaRef.current.geometry_mode}_${safeName}.stl`;
      a.click();
      URL.revokeObjectURL(url);
    };
    onRegisterStlExporter(exporterFn);
    return () => onRegisterStlExporter(null);
  }, [onRegisterStlExporter]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 460;
    const height = container.clientHeight || 270;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0F1114");

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Precision dark studio 3-point lighting
    const hemi = new THREE.HemisphereLight(0xf5f7fa, 0x181c22, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(4.5, 6.5, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.65);
    rimLight.position.set(-5.0, 2.5, -4.5);
    scene.add(rimLight);

    const underFill = new THREE.DirectionalLight(0xf97316, 0.2);
    underFill.position.set(0, -4, 3);
    scene.add(underFill);

    // Calibrated obsidian floor grid
    const grid = new THREE.GridHelper(10, 20, 0x262b35, 0x191d24);
    grid.position.y = -1.25;
    scene.add(grid);

    // Build initial parametric CAD mesh
    const { rootGroup, deformables, fracturePlaneMesh, saddleMesh } =
      buildParametricCadAssembly(
        feaRef.current.geometry_mode,
        feaRef.current.wall_thickness_mm
      );
    scene.add(rootGroup);
    sceneAssemblyRef.current = rootGroup;

    // ResizeObserver for responsive fluid containers
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, entry.contentRect.width);
        const h = Math.max(140, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Smooth 60 FPS loop
    let animId = 0;
    let breakProgress = feaRef.current.failure_mode === "BRITTLE_FRACTURE" ? 1 : 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const currentFea = feaRef.current;

      // Smooth exponential spring damping for brittle fracture drop
      const targetBreak =
        currentFea.failure_mode === "BRITTLE_FRACTURE" ? 1.0 : 0.0;
      breakProgress += (targetBreak - breakProgress) * Math.min(1, dt * 9.5);

      applyFeaDeformationAndColors(
        deformables,
        fracturePlaneMesh,
        saddleMesh,
        currentFea,
        elapsed,
        breakProgress
      );

      // Smooth damped orbit camera
      const orb = orbitRef.current;
      orb.theta += (orb.targetTheta - orb.theta) * Math.min(1, dt * 12);
      orb.phi += (orb.targetPhi - orb.phi) * Math.min(1, dt * 12);
      orb.radius += (orb.targetRadius - orb.radius) * Math.min(1, dt * 12);

      camera.position.set(
        orb.radius * Math.sin(orb.phi) * Math.sin(orb.theta),
        orb.radius * Math.cos(orb.phi) + 0.15,
        orb.radius * Math.sin(orb.phi) * Math.cos(orb.theta)
      );
      camera.lookAt(0, -0.08, 0);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      sceneAssemblyRef.current = null;
      for (const d of deformables) {
        d.mesh.geometry.dispose();
        (d.mesh.material as THREE.Material).dispose();
      }
      fracturePlaneMesh.geometry.dispose();
      (fracturePlaneMesh.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, [fea.geometry_mode, Math.round(fea.wall_thickness_mm * 2), resetTick]);

  // Pointer orbit controls (with pointer capture per emil-design-eng)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const orb = orbitRef.current;
    orb.isDragging = true;
    orb.lastX = e.clientX;
    orb.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const orb = orbitRef.current;
    if (!orb.isDragging) return;
    const dx = e.clientX - orb.lastX;
    const dy = e.clientY - orb.lastY;
    orb.lastX = e.clientX;
    orb.lastY = e.clientY;
    orb.targetTheta -= dx * 0.009;
    orb.targetPhi = Math.max(0.35, Math.min(2.35, orb.targetPhi - dy * 0.008));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    orbitRef.current.isDragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    orbitRef.current.targetRadius = Math.max(
      3.2,
      Math.min(8.5, orbitRef.current.targetRadius + e.deltaY * 0.003)
    );
  };

  const resetCamera = () => {
    orbitRef.current.targetTheta = 0.42;
    orbitRef.current.targetPhi = 1.18;
    orbitRef.current.targetRadius = 5.5;
    setResetTick((n) => n + 1);
  };

  const statusMeta: Record<
    FeaResult["failure_mode"],
    { label: string; badgeClass: string }
  > = {
    SAFE: {
      label: "STRUCTURAL SAFE",
      badgeClass:
        "border-[#10B981]/60 bg-[#10B981]/15 text-[#34D399]",
    },
    BRITTLE_FRACTURE: {
      label: "BRITTLE FRACTURE",
      badgeClass:
        "border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5] animate-pulse",
    },
    DUCTILE_YIELD: {
      label: "DUCTILE YIELD",
      badgeClass:
        "border-[#F59E0B] bg-[#F59E0B]/20 text-[#FCD34D] animate-pulse",
    },
    THERMAL_SOFTENING: {
      label: "THERMAL FAILURE",
      badgeClass:
        "border-[#FF4D00] bg-[#FF4D00]/20 text-[#FDBA74] animate-pulse",
    },
  };

  const badge = statusMeta[fea.failure_mode];

  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-[4px] border bg-[#0F1114] transition-colors duration-200 ${
        isFailed
          ? "border-[#FF4D00]/80 shadow-[inset_0_0_24px_rgba(255,77,0,0.14)]"
          : "border-[#2A2D34]"
      }`}
    >
      {/* Top HUD Bar */}
      <div className="z-10 flex items-start justify-between gap-2 border-b border-[#1E222A] bg-[#0F1114]/95 px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`font-mono-num rounded-[3px] border px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.06em] uppercase ${
                bayRole === "winner"
                  ? "border-[#06B6D4]/50 bg-[#06B6D4]/10 text-[#67E8F9]"
                  : "border-[#57585C]/60 bg-[#1E222A] text-[#D4D3CC]"
              }`}
            >
              {bayLabel}
            </span>
            <span
              className={`font-mono-num rounded-[3px] border px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.05em] uppercase ${badge.badgeClass}`}
            >
              {badge.label}
            </span>
          </div>
          <h3 className="mt-1 truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#F2F1EC]">
            {fea.material_name}
          </h3>
        </div>

        <div className="flex shrink-0 items-start gap-2 text-right">
          <div className="font-mono-num text-[10px] leading-[1.35] text-[#9CA3AF]">
            {topsisScore !== undefined && (
              <div>
                TOPSIS:{" "}
                <span className="font-semibold text-[#F2F1EC]">
                  {topsisScore.toFixed(3)}
                </span>
              </div>
            )}
            <div>
              E_eff:{" "}
              <span className="text-[#F2F1EC]">
                {fea.effective_modulus_gpa.toFixed(1)} GPa
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={resetCamera}
            title="Reset 3D camera orbit"
            className="flex h-6 w-6 items-center justify-center rounded-[3px] border border-[#2A2D34] bg-[#171A20] text-[#9CA3AF] transition hover:border-[#F2F1EC]/40 hover:text-[#F2F1EC] active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* 3D WebGL Canvas + Laser-Etched Left Calibration Ticks */}
      <div className="relative flex-1">
        {/* Laser-etched bezel ruler ticks */}
        <div
          className="pointer-events-none absolute top-2 bottom-2 left-0 z-10 flex w-2.5 flex-col justify-between py-2"
          aria-hidden="true"
        >
          {Array.from({ length: 13 }).map((_, idx) => (
            <span
              key={idx}
              className={`block h-[1px] ${
                idx % 4 === 0 ? "w-2.5 bg-[#525763]" : "w-1.5 bg-[#2A2E38]"
              }`}
            />
          ))}
        </div>

        {/* Failure Alert Overlay Banner inside Viewport */}
        {isFailed && (
          <div className="pointer-events-none absolute top-2.5 right-3 left-5 z-10 flex justify-center">
            <span className="font-mono-num rounded-[3px] border border-[#EF4444]/60 bg-[#1A0D0E]/90 px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-[#FCA5A5]">
              {fea.failure_mode === "THERMAL_SOFTENING"
                ? `THERMAL LIMIT EXCEEDED (T_max = ${fea.max_service_temp_c} °C)`
                : `ROOT YIELD EXCEEDED (σ_y,eff = ${fea.effective_yield_mpa.toFixed(1)} MPa)`}
            </span>
          </div>
        )}

        <div
          ref={mountRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          className={`w-full cursor-grab select-none active:cursor-grabbing ${
            expanded ? "h-[360px]" : "h-[248px]"
          }`}
        />

        {/* Drag hint micro-label */}
        <span className="font-mono-num pointer-events-none absolute right-2.5 bottom-2 z-10 text-[9px] tracking-[0.04em] text-[#525763] uppercase">
          Drag Orbit · Scroll Zoom
        </span>
      </div>

      {/* Bottom Live Telemetry HUD Readouts (tabular-nums, zero horizontal jitter) */}
      <div className="z-10 grid grid-cols-5 divide-x divide-[#1E222A] border-t border-[#1E222A] bg-[#0B0D10] px-1 py-2">
        {fea.electrical ? (
          <>
            <HudMetric
              label="P_LOSS"
              value={`${fea.electrical.joule_loss_w.toFixed(2)} W`}
              tone={fea.electrical.joule_loss_w > 5 ? "danger" : "safe"}
            />
            <HudMetric
              label="RESIST."
              value={
                fea.electrical.resistance_ohm < 1
                  ? `${(fea.electrical.resistance_ohm * 1000).toFixed(1)} mΩ`
                  : `${fea.electrical.resistance_ohm.toFixed(1)} Ω`
              }
              tone="neutral"
            />
            <HudMetric
              label="MASS/M"
              value={`${fea.mass_g.toFixed(1)} g`}
              tone="neutral"
            />
            <HudMetric
              label="EFF."
              value={`${fea.electrical.efficiency_pct.toFixed(1)}%`}
              tone={fea.electrical.efficiency_pct < 95 ? "danger" : "safe"}
            />
            <HudMetric
              label="ΔV"
              value={`${(fea.electrical.voltage_drop_v * 1000).toFixed(0)} mV`}
              tone="neutral"
            />
          </>
        ) : (
          <>
            <HudMetric
              label="σ_max"
              value={`${fea.max_stress_mpa.toFixed(1)} MPa`}
              tone={fea.fos < 1 ? "danger" : "neutral"}
            />
            <HudMetric
              label="δ_max"
              value={
                fea.failure_mode === "BRITTLE_FRACTURE"
                  ? "SNAPPED"
                  : `${fea.max_deflection_mm.toFixed(2)} mm`
              }
              tone={fea.failure_mode === "BRITTLE_FRACTURE" ? "danger" : "cyan"}
            />
            <HudMetric
              label="MASS"
              value={`${fea.mass_g.toFixed(1)} g`}
              tone="neutral"
            />
            <HudMetric
              label="FoS"
              value={fea.fos >= 99 ? "99+" : fea.fos.toFixed(2)}
              tone={
                fea.fos < 1
                  ? "danger"
                  : fea.fos < 1.5
                    ? "warn"
                    : "safe"
              }
            />
            <HudMetric
              label="BURST"
              value={`${fea.burst_load_n.toFixed(0)} N`}
              tone={fea.fos < 1 ? "danger" : "neutral"}
            />
          </>
        )}
      </div>
    </div>
  );
}

function HudMetric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "neutral" | "safe" | "warn" | "danger" | "cyan";
}) {
  const valueColor =
    tone === "danger"
      ? "text-[#F87171]"
      : tone === "warn"
        ? "text-[#FBBF24]"
        : tone === "safe"
          ? "text-[#34D399]"
          : tone === "cyan"
            ? "text-[#38BDF8]"
            : "text-[#F2F1EC]";

  return (
    <div className="px-2 text-left">
      <div className="font-mono-num text-[9px] tracking-[0.05em] text-[#6B7280]">
        {label}
      </div>
      <div
        className={`font-mono-num mt-0.5 truncate text-[11.5px] font-semibold ${valueColor}`}
      >
        {value}
      </div>
    </div>
  );
}
