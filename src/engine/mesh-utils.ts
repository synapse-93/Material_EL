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
  curveSegments = 24
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
  if (innerRadius > 0.5 && innerRadius < outerRadius - 0.5) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
    curveSegments,
    steps: Math.max(8, Math.round(length / 10)),
  });
  // Extrude is along +Z [0..length]. Rotate so it runs along +X [-length/2..+length/2]
  geom.translate(0, 0, -length / 2);
  geom.rotateY(Math.PI / 2);
  return geom;
}

function buildRotorArmRaw(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Main hollow boom (L = 220, Do = 26, Di = 15)
  parts.push(makeHollowTubeX(220, 13, 7.5, 24));

  // Root clamp flange block at -X
  const rootFlange = new THREE.BoxGeometry(18, 36, 36, 2, 4, 4);
  rootFlange.translate(-101, 0, 0);
  parts.push(rootFlange);

  // Tip motor mount collar at +X
  const tipRing = makeHollowTubeX(20, 19, 8.5, 24);
  tipRing.translate(100, 0, 0);
  parts.push(tipRing);

  return mergeCleanGeometries(parts);
}

function buildPressurizedPipeRaw(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Main pressure pipe (L = 180, Do = 42, Di = 26)
  parts.push(makeHollowTubeX(180, 21, 13, 28));

  // Left & Right flanged collars
  const leftFlange = makeHollowTubeX(14, 30, 13, 28);
  leftFlange.translate(-83, 0, 0);
  parts.push(leftFlange);

  const rightFlange = makeHollowTubeX(14, 30, 13, 28);
  rightFlange.translate(83, 0, 0);
  parts.push(rightFlange);

  return mergeCleanGeometries(parts);
}

function buildMotorMountRaw(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Main machined firewall plate in XY extruded along Z -> then rotated into XZ plane (X=length)
  const plateShape = new THREE.Shape();
  const L = 84;
  const W = 68;
  const r = 8;
  plateShape.moveTo(-L / 2 + r, -W / 2);
  plateShape.lineTo(L / 2 - r, -W / 2);
  plateShape.quadraticCurveTo(L / 2, -W / 2, L / 2, -W / 2 + r);
  plateShape.lineTo(L / 2, W / 2 - r);
  plateShape.quadraticCurveTo(L / 2, W / 2, L / 2 - r, W / 2);
  plateShape.lineTo(-L / 2 + r, W / 2);
  plateShape.quadraticCurveTo(-L / 2, W / 2, -L / 2, W / 2 - r);
  plateShape.lineTo(-L / 2, -W / 2 + r);
  plateShape.quadraticCurveTo(-L / 2, -W / 2, -L / 2 + r, -W / 2);

  // Central motor shaft hole shifted slightly toward loaded end (+X)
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
    hole.absarc(bx, bz, 4.2, 0, Math.PI * 2, true);
    plateShape.holes.push(hole);
  }

  const plate = new THREE.ExtrudeGeometry(plateShape, {
    depth: 11,
    bevelEnabled: false,
    curveSegments: 16,
    steps: 2,
  });
  plate.translate(0, 0, -5.5);
  plate.rotateX(-Math.PI / 2); // now lies flat in XZ, thickness along Y
  parts.push(plate);

  // Rear vertical firewall clamp lug at -X
  const lug = new THREE.BoxGeometry(12, 26, W, 2, 3, 4);
  lug.translate(-L / 2 + 6, 4, 0);
  parts.push(lug);

  return mergeCleanGeometries(parts);
}

function buildLandingSkidRaw(): THREE.BufferGeometry {
  // Closed 2D C-arch strut profile in XY plane, extruded along Z for width 24 mm
  const span = 165;
  const half = span / 2;
  const archH = 44;
  const thick = 11;
  const footLen = 22;

  const shape = new THREE.Shape();
  // Outer contour from left foot pad bottom-left clockwise
  shape.moveTo(-half, 0);
  shape.lineTo(-half, thick);
  shape.lineTo(-half + footLen, thick);
  shape.quadraticCurveTo(-half + footLen + 8, archH, -22, archH);
  shape.lineTo(22, archH);
  shape.quadraticCurveTo(half - footLen - 8, archH, half - footLen, thick);
  shape.lineTo(half, thick);
  shape.lineTo(half, 0);
  // Inner arch bottom contour back to start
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
    depth: 24,
    bevelEnabled: false,
    curveSegments: 18,
    steps: 2,
  });
  arch.translate(0, -archH / 2, -12);

  // Top fuselage mounting saddle block centered on crown
  const saddle = new THREE.BoxGeometry(30, 12, 28, 3, 2, 2);
  saddle.translate(0, archH / 2 + 4, 0);

  return mergeCleanGeometries([arch, saddle]);
}

function buildIBeamRaw(): THREE.BufferGeometry {
  // Classic structural I-section in YZ plane extruded along X (length 200 mm)
  const h = 36;
  const b = 26;
  const tf = 6.5;
  const tw = 6.5;

  const shape = new THREE.Shape();
  shape.moveTo(-b / 2, -h / 2);
  shape.lineTo(b / 2, -h / 2);
  shape.lineTo(b / 2, -h / 2 + tf);
  shape.lineTo(tw / 2, -h / 2 + tf);
  shape.lineTo(tw / 2, h / 2 - tf);
  shape.lineTo(b / 2, h / 2 - tf);
  shape.lineTo(b / 2, h / 2);
  shape.lineTo(-b / 2, h / 2);
  shape.lineTo(-b / 2, h / 2 - tf);
  shape.lineTo(-tw / 2, h / 2 - tf);
  shape.lineTo(-tw / 2, -h / 2 + tf);
  shape.lineTo(-b / 2, -h / 2 + tf);
  shape.closePath();

  const beam = new THREE.ExtrudeGeometry(shape, {
    depth: 200,
    bevelEnabled: false,
    steps: 18,
  });
  beam.translate(0, 0, -100);
  beam.rotateY(Math.PI / 2);
  return beam;
}

function buildAstmDogboneRaw(): THREE.BufferGeometry {
  // ASTM D638 Type I Tensile Coupon: L = 165, grip W = 26, gauge W = 14, thickness = 10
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
    depth: 10,
    bevelEnabled: false,
    curveSegments: 14,
    steps: 2,
  });
  coupon.translate(0, 0, -5);
  coupon.rotateX(-Math.PI / 2); // flat in XZ, thickness along Y
  return coupon;
}

function buildElectricalConductorRaw(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Solid cylindrical conductor core along X (L = 160, D = 14)
  const core = makeHollowTubeX(160, 7, 0, 22);
  parts.push(core);

  // Left & Right crimped terminal lugs
  const lugL = new THREE.BoxGeometry(22, 16, 20, 2, 2, 2);
  lugL.translate(-74, 0, 0);
  parts.push(lugL);

  const lugR = new THREE.BoxGeometry(22, 16, 20, 2, 2, 2);
  lugR.translate(74, 0, 0);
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
