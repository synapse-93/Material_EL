import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BuiltInGeometryId } from "./schema";

export interface BuiltInGeometryMeta {
  id: BuiltInGeometryId;
  label: string;
  shortLabel: string;
  defaultLengthMm: number;
  defaultLoadDirection: "-Y" | "+X" | "-Z" | "internal_pressure";
  defaultSupportPreset: "min_x" | "both_x" | "bottom_y";
  description: string;
}

export const BUILTIN_GEOMETRIES: BuiltInGeometryMeta[] = [
  {
    id: "rotor_arm",
    label: "UAV Rotor Arm Boom",
    shortLabel: "Rotor Arm",
    defaultLengthMm: 220,
    defaultLoadDirection: "-Y",
    defaultSupportPreset: "min_x",
    description: "Hollow cylindrical cantilever boom with root flange & motor ring",
  },
  {
    id: "pressurized_pipe",
    label: "Pressurized Water Pipe",
    shortLabel: "Water Pipe",
    defaultLengthMm: 180,
    defaultLoadDirection: "internal_pressure",
    defaultSupportPreset: "both_x",
    description: "Flanged cylindrical pressure conduit (radial hoop expansion)",
  },
  {
    id: "motor_mount",
    label: "4-Bolt Motor Firewall",
    shortLabel: "Motor Mount",
    defaultLengthMm: 84,
    defaultLoadDirection: "-Y",
    defaultSupportPreset: "min_x",
    description: "Machined firewall bracket with shaft bore & mounting lug",
  },
  {
    id: "landing_skid",
    label: "Curved C-Arch Skid",
    shortLabel: "Landing Skid",
    defaultLengthMm: 165,
    defaultLoadDirection: "-Y",
    defaultSupportPreset: "bottom_y",
    description: "Arched impact undercarriage strut with ground pads",
  },
  {
    id: "i_beam",
    label: "Structural I-Beam Girder",
    shortLabel: "I-Beam",
    defaultLengthMm: 200,
    defaultLoadDirection: "-Y",
    defaultSupportPreset: "min_x",
    description: "Flanged wide-web bending girder under tip transverse load",
  },
  {
    id: "astm_dogbone",
    label: "ASTM D638 Tensile Coupon",
    shortLabel: "ASTM Coupon",
    defaultLengthMm: 165,
    defaultLoadDirection: "+X",
    defaultSupportPreset: "min_x",
    description: "Standard tensile dog-bone test specimen (uniaxial pull)",
  },
  {
    id: "electrical_conductor",
    label: "230W Power Bus / Cable",
    shortLabel: "230W Cable",
    defaultLengthMm: 160,
    defaultLoadDirection: "+X",
    defaultSupportPreset: "min_x",
    description: "Cylindrical high-current conductor core with crimped lugs",
  },
];

export interface LoadedMeshAsset {
  id: string;
  name: string;
  source: "builtin" | "uploaded";
  builtinId?: BuiltInGeometryId;
  geometry: THREE.BufferGeometry;
  triangleCount: number;
  boundsMm: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  volumeCm3: number;
  triangles: Float32Array;
  positions: Float32Array;
  defaultLoadDirection: "-Y" | "+X" | "-Z" | "internal_pressure";
  defaultSupportPreset: "min_x" | "both_x" | "bottom_y";
}

function stripToPositionOnly(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geom.index ? geom.toNonIndexed() : geom.clone();
  const pos = nonIndexed.getAttribute("position");
  const clean = new THREE.BufferGeometry();
  clean.setAttribute("position", pos.clone());
  return clean;
}

function mergeCleanGeometries(
  parts: THREE.BufferGeometry[]
): THREE.BufferGeometry {
  const stripped = parts.map(stripToPositionOnly);
  const merged = mergeGeometries(stripped, false);
  for (const s of stripped) s.dispose();
  if (!merged) {
    throw new Error("Failed to merge procedural CAD geometry.");
  }
  return merged;
}

export function computeSignedVolumeCm3(triangles: Float32Array): number {
  let vol6 = 0;
  for (let i = 0; i < triangles.length; i += 9) {
    const x0 = triangles[i];
    const y0 = triangles[i + 1];
    const z0 = triangles[i + 2];
    const x1 = triangles[i + 3];
    const y1 = triangles[i + 4];
    const z1 = triangles[i + 5];
    const x2 = triangles[i + 6];
    const y2 = triangles[i + 7];
    const z2 = triangles[i + 8];

    const cx = y1 * z2 - z1 * y2;
    const cy = z1 * x2 - x1 * z2;
    const cz = x1 * y2 - y1 * x2;
    vol6 += x0 * cx + y0 * cy + z0 * cz;
  }
  return Math.abs(vol6) / 6000; // mm^3 -> cm^3
}

export function normalizeGeometryToAsset(
  rawGeometry: THREE.BufferGeometry,
  options: {
    id: string;
    name: string;
    source: "builtin" | "uploaded";
    builtinId?: BuiltInGeometryId;
    targetLengthMm: number;
    defaultLoadDirection?: "-Y" | "+X" | "-Z" | "internal_pressure";
    defaultSupportPreset?: "min_x" | "both_x" | "bottom_y";
  }
): LoadedMeshAsset {
  const geom = stripToPositionOnly(rawGeometry);
  geom.computeBoundingBox();
  const box = geom.boundingBox;
  if (!box || box.isEmpty()) {
    throw new Error("Uploaded mesh has empty geometry.");
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 1e-6);
  const targetLen = Math.max(20, Math.min(2000, options.targetLengthMm));
  const scale = targetLen / maxDim;

  geom.translate(-center.x, -center.y, -center.z);
  geom.scale(scale, scale, scale);
  geom.computeBoundingBox();
  geom.computeVertexNormals();

  const finalBox = geom.boundingBox!;
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);

  const posAttr = geom.getAttribute("position") as THREE.BufferAttribute;
  const positions = new Float32Array(posAttr.array as Float32Array);
  const triangles = new Float32Array(positions);
  const triangleCount = Math.floor(positions.length / 9);
  const volumeCm3 = computeSignedVolumeCm3(triangles);

  return {
    id: options.id,
    name: options.name,
    source: options.source,
    builtinId: options.builtinId,
    geometry: geom,
    triangleCount,
    boundsMm: {
      min: [finalBox.min.x, finalBox.min.y, finalBox.min.z],
      max: [finalBox.max.x, finalBox.max.y, finalBox.max.z],
      size: [finalSize.x, finalSize.y, finalSize.z],
    },
    volumeCm3,
    triangles,
    positions,
    defaultLoadDirection: options.defaultLoadDirection ?? "-Y",
    defaultSupportPreset: options.defaultSupportPreset ?? "min_x",
  };
}

export function rescaleAssetLength(
  asset: LoadedMeshAsset,
  newLengthMm: number
): LoadedMeshAsset {
  return normalizeGeometryToAsset(asset.geometry, {
    id: `${asset.id.split("@")[0]}@${Math.round(newLengthMm)}`,
    name: asset.name,
    source: asset.source,
    builtinId: asset.builtinId,
    targetLengthMm: newLengthMm,
    defaultLoadDirection: asset.defaultLoadDirection,
    defaultSupportPreset: asset.defaultSupportPreset,
  });
}

function makeHollowTubeX(
  length: number,
  outerRadius: number,
  innerRadius: number,
  curveSegments = 36,
  bevelSize = 0.8
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
  if (innerRadius > 0.5 && innerRadius < outerRadius - 0.8) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const safeBevel =
    bevelSize > 0
      ? Math.min(
          bevelSize,
          (outerRadius - Math.max(0, innerRadius)) * 0.28,
          length * 0.12
        )
      : 0;
  const extrudeDepth = Math.max(1, length - safeBevel * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: safeBevel > 0.05,
    bevelThickness: safeBevel,
    bevelSize: safeBevel * 0.85,
    bevelSegments: 2,
    curveSegments,
    steps: Math.max(10, Math.round(length / 9)),
  });
  geom.translate(0, 0, -extrudeDepth / 2);
  geom.rotateY(Math.PI / 2);
  return geom;
}

function makeRoundedPlateShape(w: number, h: number, r: number): THREE.Shape {
  const rr = Math.min(r, w * 0.45, h * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + rr, -h / 2);
  s.lineTo(w / 2 - rr, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + rr);
  s.lineTo(w / 2, h / 2 - rr);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - rr, h / 2);
  s.lineTo(-w / 2 + rr, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - rr);
  s.lineTo(-w / 2, -h / 2 + rr);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + rr, -h / 2);
  return s;
}

function makeBoltedFlangeX(
  thickness: number,
  outerRadius: number,
  innerRadius: number,
  boltCount: number,
  boltCircleR: number,
  boltHoleR: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
  if (innerRadius > 0.5) {
    const bore = new THREE.Path();
    bore.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
    shape.holes.push(bore);
  }
  for (let i = 0; i < boltCount; i++) {
    const ang = (i / boltCount) * Math.PI * 2;
    const hole = new THREE.Path();
    hole.absarc(
      Math.cos(ang) * boltCircleR,
      Math.sin(ang) * boltCircleR,
      boltHoleR,
      0,
      Math.PI * 2,
      true
    );
    shape.holes.push(hole);
  }
  const bevel = Math.min(1.0, thickness * 0.15);
  const depth = Math.max(1, thickness - bevel * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 36,
    steps: 2,
  });
  geom.translate(0, 0, -depth / 2);
  geom.rotateY(Math.PI / 2);
  return geom;
}

function buildRotorArmRaw(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Main precision hollow carbon boom (L = 220, Do = 26, Di = 16)
  parts.push(makeHollowTubeX(220, 13, 8, 40, 0.7));

  // CNC chamfered root clamp housing with 4 corner mounting ears at -X
  const rootShape = makeRoundedPlateShape(36, 36, 7);
  const rootBore = new THREE.Path();
  rootBore.absarc(0, 0, 8, 0, Math.PI * 2, true);
  rootShape.holes.push(rootBore);
  for (const [bx, by] of [
    [-12.5, -12.5],
    [-12.5, 12.5],
    [12.5, -12.5],
    [12.5, 12.5],
  ]) {
    const h = new THREE.Path();
    h.absarc(bx, by, 2.6, 0, Math.PI * 2, true);
    rootShape.holes.push(h);
  }
  const rootClamp = new THREE.ExtrudeGeometry(rootShape, {
    depth: 16,
    bevelEnabled: true,
    bevelThickness: 1.4,
    bevelSize: 1.2,
    bevelSegments: 3,
    curveSegments: 24,
    steps: 2,
  });
  rootClamp.translate(0, 0, -8);
  rootClamp.rotateY(Math.PI / 2);
  rootClamp.translate(-100, 0, 0);
  parts.push(rootClamp);

  // Tapered root transition collar
  const rootNeck = makeHollowTubeX(16, 16, 8, 36, 1.0);
  rootNeck.translate(-86, 0, 0);
  parts.push(rootNeck);

  // Mid-span wire-guide reinforcement ring
  const midRing = makeHollowTubeX(10, 15.2, 8, 36, 0.9);
  midRing.translate(8, 0, 0);
  parts.push(midRing);

  // Tip brushless motor mount flange with 4 stator bolt holes at +X
  const motorMount = makeBoltedFlangeX(14, 22, 8.5, 4, 15.5, 2.4);
  motorMount.translate(101, 0, 0);
  parts.push(motorMount);

  return mergeCleanGeometries(parts);
}

function buildPressurizedPipeRaw(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Main smooth Schedule-40 pressure conduit (L = 180, Do = 42, Di = 26)
  parts.push(makeHollowTubeX(180, 21, 13, 44, 0.8));

  // Tapered weld-neck reinforcement hubs
  const leftNeck = makeHollowTubeX(16, 24.5, 13, 40, 1.2);
  leftNeck.translate(-74, 0, 0);
  parts.push(leftNeck);

  const rightNeck = makeHollowTubeX(16, 24.5, 13, 40, 1.2);
  rightNeck.translate(74, 0, 0);
  parts.push(rightNeck);

  // ANSI-style 6-bolt flanged collars on both ends
  const leftFlange = makeBoltedFlangeX(11, 32, 13, 6, 26.2, 2.7);
  leftFlange.translate(-84.5, 0, 0);
  parts.push(leftFlange);

  const rightFlange = makeBoltedFlangeX(11, 32, 13, 6, 26.2, 2.7);
  rightFlange.translate(84.5, 0, 0);
  parts.push(rightFlange);

  return mergeCleanGeometries(parts);
}

function buildMotorMountRaw(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const L = 86;
  const W = 68;
  const plateShape = makeRoundedPlateShape(L, W, 10);

  // Central motor shaft bore
  const centerHole = new THREE.Path();
  centerHole.absarc(10, 0, 11, 0, Math.PI * 2, true);
  plateShape.holes.push(centerHole);

  // 4 mounting bolt holes around shaft bore
  const boltOffsets: Array<[number, number]> = [
    [-12, -18],
    [-12, 18],
    [30, -18],
    [30, 18],
  ];
  for (const [bx, bz] of boltOffsets) {
    const hole = new THREE.Path();
    hole.absarc(bx, bz, 4.0, 0, Math.PI * 2, true);
    plateShape.holes.push(hole);
  }

  const plate = new THREE.ExtrudeGeometry(plateShape, {
    depth: 9,
    bevelEnabled: true,
    bevelThickness: 1.3,
    bevelSize: 1.2,
    bevelSegments: 3,
    curveSegments: 24,
    steps: 2,
  });
  plate.translate(0, 0, -4.5);
  plate.rotateX(-Math.PI / 2);
  parts.push(plate);

  // Raised machined bearing collar ring around central shaft bore
  const bossShape = new THREE.Shape();
  bossShape.absarc(10, 0, 15.5, 0, Math.PI * 2, false);
  const bossHole = new THREE.Path();
  bossHole.absarc(10, 0, 11, 0, Math.PI * 2, true);
  bossShape.holes.push(bossHole);
  const boss = new THREE.ExtrudeGeometry(bossShape, {
    depth: 4.5,
    bevelEnabled: true,
    bevelThickness: 0.7,
    bevelSize: 0.7,
    bevelSegments: 2,
    curveSegments: 32,
  });
  boss.rotateX(-Math.PI / 2);
  boss.translate(0, 4.5, 0);
  parts.push(boss);

  // Chamfered vertical firewall clamp rib at -X
  const lugShape = makeRoundedPlateShape(W, 26, 5);
  const lug = new THREE.ExtrudeGeometry(lugShape, {
    depth: 10,
    bevelEnabled: true,
    bevelThickness: 1.1,
    bevelSize: 1.0,
    bevelSegments: 2,
    curveSegments: 16,
  });
  lug.translate(0, 0, -5);
  lug.rotateY(Math.PI / 2);
  lug.translate(-L / 2 + 6, 4.5, 0);
  parts.push(lug);

  return mergeCleanGeometries(parts);
}

function buildLandingSkidRaw(): THREE.BufferGeometry {
  const span = 165;
  const half = span / 2;
  const archH = 44;
  const thick = 11;
  const footLen = 24;

  const shape = new THREE.Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(-half, thick);
  shape.lineTo(-half + footLen, thick);
  shape.quadraticCurveTo(-half + footLen + 8, archH, -22, archH);
  shape.lineTo(22, archH);
  shape.quadraticCurveTo(half - footLen - 8, archH, half - footLen, thick);
  shape.lineTo(half, thick);
  shape.lineTo(half, 0);
  shape.lineTo(half - footLen - 6, 0);
  shape.quadraticCurveTo(half - footLen - 16, archH - thick, 20, archH - thick);
  shape.lineTo(-20, archH - thick);
  shape.quadraticCurveTo(
    -half + footLen + 16,
    archH - thick,
    -half + footLen + 6,
    0
  );
  shape.closePath();

  const arch = new THREE.ExtrudeGeometry(shape, {
    depth: 22,
    bevelEnabled: true,
    bevelThickness: 1.4,
    bevelSize: 1.2,
    bevelSegments: 3,
    curveSegments: 28,
    steps: 2,
  });
  arch.translate(0, -archH / 2, -11);

  // Chamfered top fuselage mounting saddle block
  const saddleShape = makeRoundedPlateShape(32, 11, 3);
  const saddle = new THREE.ExtrudeGeometry(saddleShape, {
    depth: 26,
    bevelEnabled: true,
    bevelThickness: 1.2,
    bevelSize: 1.0,
    bevelSegments: 2,
    curveSegments: 16,
  });
  saddle.translate(0, archH / 2 + 3.5, -13);

  return mergeCleanGeometries([arch, saddle]);
}

function buildIBeamRaw(): THREE.BufferGeometry {
  // Filleted wide-flange structural I-section in YZ plane extruded along X (L = 200 mm)
  const h = 36;
  const b = 28;
  const tf = 6.2;
  const tw = 6.0;
  const rf = 3.2; // smooth web-to-flange fillet radius

  const shape = new THREE.Shape();
  shape.moveTo(-b / 2, -h / 2);
  shape.lineTo(b / 2, -h / 2);
  shape.lineTo(b / 2, -h / 2 + tf);
  shape.lineTo(tw / 2 + rf, -h / 2 + tf);
  shape.quadraticCurveTo(tw / 2, -h / 2 + tf, tw / 2, -h / 2 + tf + rf);
  shape.lineTo(tw / 2, h / 2 - tf - rf);
  shape.quadraticCurveTo(tw / 2, h / 2 - tf, tw / 2 + rf, h / 2 - tf);
  shape.lineTo(b / 2, h / 2 - tf);
  shape.lineTo(b / 2, h / 2);
  shape.lineTo(-b / 2, h / 2);
  shape.lineTo(-b / 2, h / 2 - tf);
  shape.lineTo(-tw / 2 - rf, h / 2 - tf);
  shape.quadraticCurveTo(-tw / 2, h / 2 - tf, -tw / 2, h / 2 - tf - rf);
  shape.lineTo(-tw / 2, -h / 2 + tf + rf);
  shape.quadraticCurveTo(-tw / 2, -h / 2 + tf, -tw / 2 - rf, -h / 2 + tf);
  shape.lineTo(-b / 2, -h / 2 + tf);
  shape.closePath();

  const beam = new THREE.ExtrudeGeometry(shape, {
    depth: 198,
    bevelEnabled: true,
    bevelThickness: 0.9,
    bevelSize: 0.7,
    bevelSegments: 2,
    curveSegments: 16,
    steps: 24,
  });
  beam.translate(0, 0, -99);
  beam.rotateY(Math.PI / 2);
  return beam;
}

function buildAstmDogboneRaw(): THREE.BufferGeometry {
  const halfL = 82.5;
  const gripHalfW = 13;
  const gaugeHalfW = 7;
  const gripEnd = 48;
  const gaugeEnd = 30;

  const shape = new THREE.Shape();
  shape.moveTo(-halfL, -gripHalfW);
  shape.lineTo(-gripEnd, -gripHalfW);
  shape.bezierCurveTo(
    -gripEnd + 7,
    -gripHalfW,
    -gaugeEnd - 7,
    -gaugeHalfW,
    -gaugeEnd,
    -gaugeHalfW
  );
  shape.lineTo(gaugeEnd, -gaugeHalfW);
  shape.bezierCurveTo(
    gaugeEnd + 7,
    -gaugeHalfW,
    gripEnd - 7,
    -gripHalfW,
    gripEnd,
    -gripHalfW
  );
  shape.lineTo(halfL, -gripHalfW);
  shape.lineTo(halfL, gripHalfW);
  shape.lineTo(gripEnd, gripHalfW);
  shape.bezierCurveTo(
    gripEnd - 7,
    gripHalfW,
    gaugeEnd + 7,
    gaugeHalfW,
    gaugeEnd,
    gaugeHalfW
  );
  shape.lineTo(-gaugeEnd, gaugeHalfW);
  shape.bezierCurveTo(
    -gaugeEnd - 7,
    gaugeHalfW,
    -gripEnd + 7,
    gripHalfW,
    -gripEnd,
    gripHalfW
  );
  shape.lineTo(-halfL, gripHalfW);
  shape.closePath();

  const coupon = new THREE.ExtrudeGeometry(shape, {
    depth: 8.4,
    bevelEnabled: true,
    bevelThickness: 0.9,
    bevelSize: 0.8,
    bevelSegments: 3,
    curveSegments: 24,
    steps: 2,
  });
  coupon.translate(0, 0, -4.2);
  coupon.rotateX(-Math.PI / 2);
  return coupon;
}

function makeRingTerminalLugX(side: -1 | 1): THREE.BufferGeometry {
  // Realistic rounded ring-tongue copper terminal paddle with central bolt eyelet
  const s = new THREE.Shape();
  const r = 10.5;
  const stem = 12;
  if (side === 1) {
    s.moveTo(-stem, -7.5);
    s.lineTo(0, -r);
    s.absarc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    s.lineTo(-stem, 7.5);
    s.closePath();
  } else {
    s.moveTo(stem, 7.5);
    s.lineTo(0, r);
    s.absarc(0, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
    s.lineTo(stem, -7.5);
    s.closePath();
  }
  const eye = new THREE.Path();
  eye.absarc(0, 0, 4.4, 0, Math.PI * 2, true);
  s.holes.push(eye);

  const pad = new THREE.ExtrudeGeometry(s, {
    depth: 4.5,
    bevelEnabled: true,
    bevelThickness: 0.7,
    bevelSize: 0.6,
    bevelSegments: 2,
    curveSegments: 28,
  });
  pad.translate(0, 0, -2.25);
  pad.rotateX(-Math.PI / 2);
  return pad;
}

function buildElectricalConductorRaw(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Precision solid copper conductor core along X (L = 136, D = 13)
  parts.push(makeHollowTubeX(136, 6.5, 0, 36, 0.5));

  // Left & Right crimped strain-relief barrel ferrules
  const ferruleL = makeHollowTubeX(18, 9.2, 0, 32, 0.9);
  ferruleL.translate(-64, 0, 0);
  parts.push(ferruleL);

  const ferruleR = makeHollowTubeX(18, 9.2, 0, 32, 0.9);
  ferruleR.translate(64, 0, 0);
  parts.push(ferruleR);

  // Left & Right ring-tongue crimped bolt terminal lugs
  const lugL = makeRingTerminalLugX(-1);
  lugL.translate(-82, 0, 0);
  parts.push(lugL);

  const lugR = makeRingTerminalLugX(1);
  lugR.translate(82, 0, 0);
  parts.push(lugR);

  return mergeCleanGeometries(parts);
}

export function createBuiltInMeshAsset(
  builtinId: BuiltInGeometryId,
  customLengthMm?: number
): LoadedMeshAsset {
  const meta =
    BUILTIN_GEOMETRIES.find((g) => g.id === builtinId) ?? BUILTIN_GEOMETRIES[5];
  let raw: THREE.BufferGeometry;

  switch (builtinId) {
    case "rotor_arm":
      raw = buildRotorArmRaw();
      break;
    case "pressurized_pipe":
      raw = buildPressurizedPipeRaw();
      break;
    case "motor_mount":
      raw = buildMotorMountRaw();
      break;
    case "landing_skid":
      raw = buildLandingSkidRaw();
      break;
    case "i_beam":
      raw = buildIBeamRaw();
      break;
    case "electrical_conductor":
      raw = buildElectricalConductorRaw();
      break;
    case "astm_dogbone":
    default:
      raw = buildAstmDogboneRaw();
      break;
  }

  const targetLen = customLengthMm ?? meta.defaultLengthMm;
  const asset = normalizeGeometryToAsset(raw, {
    id: `builtin:${builtinId}@${Math.round(targetLen)}`,
    name: meta.label,
    source: "builtin",
    builtinId,
    targetLengthMm: targetLen,
    defaultLoadDirection: meta.defaultLoadDirection,
    defaultSupportPreset: meta.defaultSupportPreset,
  });
  raw.dispose();
  return asset;
}

export async function parseUploadedMeshFile(
  file: File,
  targetLengthMm = 150
): Promise<LoadedMeshAsset> {
  const lower = file.name.toLowerCase();
  let rawGeom: THREE.BufferGeometry;

  if (lower.endsWith(".stl")) {
    const buffer = await file.arrayBuffer();
    const loader = new STLLoader();
    rawGeom = loader.parse(buffer);
  } else if (lower.endsWith(".obj")) {
    const text = await file.text();
    const loader = new OBJLoader();
    const group = loader.parse(text);
    const meshes: THREE.BufferGeometry[] = [];
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry) {
          const clone = mesh.geometry.clone();
          mesh.updateMatrixWorld(true);
          clone.applyMatrix4(mesh.matrixWorld);
          meshes.push(clone);
        }
      }
    });
    if (meshes.length === 0) {
      throw new Error("No mesh triangles found inside uploaded .OBJ file.");
    }
    rawGeom = mergeCleanGeometries(meshes);
    for (const m of meshes) m.dispose();
  } else {
    throw new Error("Unsupported format. Please upload a .STL or .OBJ mesh.");
  }

  const asset = normalizeGeometryToAsset(rawGeom, {
    id: `upload:${file.name}:${file.size}@${Math.round(targetLengthMm)}`,
    name: file.name,
    source: "uploaded",
    targetLengthMm,
    defaultLoadDirection: "-Y",
    defaultSupportPreset: "min_x",
  });
  rawGeom.dispose();
  return asset;
}

export function exportGeometryToStlFile(
  geometry: THREE.BufferGeometry,
  filename: string
): void {
  const exporter = new STLExporter();
  const tempMesh = new THREE.Mesh(geometry);
  const stl = exporter.parse(tempMesh, { binary: true });
  const bytes = new Uint8Array(stl.buffer, stl.byteOffset, stl.byteLength);
  const blob = new Blob([bytes.slice().buffer], {
    type: "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".stl") ? filename : `${filename}.stl`;
  a.click();
  URL.revokeObjectURL(url);
}
