import type { MaterialRecord } from "./schema";
import type { FailureMode, StressStrainPoint } from "./fea-mechanics";

export type LoadDirectionMode = "-Y" | "+X" | "-Z" | "internal_pressure";
export type SupportPresetMode = "min_x" | "both_x" | "bottom_y";
export type VoxelResolution = 18 | 24 | 28;

export interface Hex8BoundaryConditions {
  supportPreset: SupportPresetMode;
  loadDirection: LoadDirectionMode;
  fixedPoint: [number, number, number] | null;
  loadPoint: [number, number, number] | null;
}

export interface Hex8SolveInput {
  triangles: Float32Array;
  surfacePositions: Float32Array;
  resolution: VoxelResolution;
  youngsModulusMpa: number;
  poissonRatio: number;
  refLoadN: number;
  boundaryConditions: Hex8BoundaryConditions;
  meshVolumeCm3?: number;
}

export interface Hex8BaseSolution {
  elementCount: number;
  nodeCount: number;
  voxelSizeMm: number;
  iterations: number;
  residual: number;
  converged: boolean;
  solveTimeMs: number;
  refLoadN: number;
  refYoungsModulusMpa: number;
  poissonRatio: number;
  volumeCm3: number;
  maxVonMisesRefMpa: number;
  maxDispRefMm: number;
  /** Per-surface-vertex displacement at reference load & E (3 floats per vertex) */
  surfaceDispRef: Float32Array;
  /** Per-surface-vertex Von Mises stress at reference load (1 float per vertex, MPa) */
  surfaceStressRef: Float32Array;
  /** Exterior Hex8 voxel wireframe edges for "Show FE Mesh" (6 floats per segment) */
  wireframePositions: Float32Array;
  /** World coordinates of fixed support sample markers (3 floats per point) */
  fixedMarkerPositions: Float32Array;
  /** World centroid of loaded nodes + unit direction vector for 3D load arrow */
  loadCentroid: [number, number, number];
  loadArrowDir: [number, number, number];
  peakStressPoint: [number, number, number];
  droppedDisconnectedVoxels: number;
}

export interface Hex8ScaledEvaluation {
  material: MaterialRecord;
  base: Hex8BaseSolution;
  appliedLoadN: number;
  operatingTempC: number;
  stressScale: number;
  dispScale: number;
  effectiveModulusGpa: number;
  effectiveYieldMpa: number;
  maxVonMisesMpa: number;
  maxDisplacementMm: number;
  partMassG: number;
  fos: number;
  yieldLoadN: number;
  failureMode: FailureMode;
  stressStrainCurve: StressStrainPoint[];
  operatingPoint: StressStrainPoint;
}

const GAUSS_PT = 1 / Math.sqrt(3);

/**
 * Exact 2x2x2 Gauss-integrated 24x24 stiffness matrix for an isotropic linear-elastic
 * cubic Hex8 brick element of edge length `h` (mm), Young's modulus `E` (MPa), Poisson `nu`.
 * Node ordering:
 * 0:(0,0,0) 1:(1,0,0) 2:(1,1,0) 3:(0,1,0)
 * 4:(0,0,1) 5:(1,0,1) 6:(1,1,1) 7:(0,1,1)
 */
const HEX8_CORNERS: ReadonlyArray<[number, number, number]> = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];

function buildConstitutiveMatrix(E: number, nu: number): Float64Array {
  const clampedNu = Math.max(0.05, Math.min(0.47, nu));
  const c = E / ((1 + clampedNu) * (1 - 2 * clampedNu));
  const lam = c * clampedNu;
  const diag = c * (1 - clampedNu);
  const G = E / (2 * (1 + clampedNu));
  const D = new Float64Array(36);
  D[0] = diag; D[1] = lam; D[2] = lam;
  D[6] = lam; D[7] = diag; D[8] = lam;
  D[12] = lam; D[13] = lam; D[14] = diag;
  D[21] = G;
  D[28] = G;
  D[35] = G;
  return D;
}

function buildBMatrixAt(
  xi: number,
  eta: number,
  zeta: number,
  h: number,
  outB: Float64Array
): void {
  outB.fill(0);
  const invJ = 2 / h;
  for (let a = 0; a < 8; a++) {
    const [sx, sy, sz] = HEX8_CORNERS[a];
    const dNdx = 0.125 * sx * (1 + sy * eta) * (1 + sz * zeta) * invJ;
    const dNdy = 0.125 * (1 + sx * xi) * sy * (1 + sz * zeta) * invJ;
    const dNdz = 0.125 * (1 + sx * xi) * (1 + sy * eta) * sz * invJ;
    const c = a * 3;
    // Row 0: exx = du/dx
    outB[0 * 24 + c] = dNdx;
    // Row 1: eyy = dv/dy
    outB[1 * 24 + c + 1] = dNdy;
    // Row 2: ezz = dw/dz
    outB[2 * 24 + c + 2] = dNdz;
    // Row 3: gxy = du/dy + dv/dx
    outB[3 * 24 + c] = dNdy;
    outB[3 * 24 + c + 1] = dNdx;
    // Row 4: gyz = dv/dz + dw/dy
    outB[4 * 24 + c + 1] = dNdz;
    outB[4 * 24 + c + 2] = dNdy;
    // Row 5: gzx = du/dz + dw/dx
    outB[5 * 24 + c] = dNdz;
    outB[5 * 24 + c + 2] = dNdx;
  }
}

function buildHex8ElementMatrices(
  E: number,
  nu: number,
  h: number
): { Ke: Float64Array; DB0: Float64Array } {
  const D = buildConstitutiveMatrix(E, nu);
  const Ke = new Float64Array(24 * 24);
  const B = new Float64Array(6 * 24);
  const DB = new Float64Array(6 * 24);
  const detJ = (h * 0.5) ** 3;
  const gp = [-GAUSS_PT, GAUSS_PT];

  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        buildBMatrixAt(gp[ix], gp[iy], gp[iz], h, B);
        // DB = D * B (6x24)
        for (let r = 0; r < 6; r++) {
          const rOff = r * 24;
          const dOff = r * 6;
          for (let col = 0; col < 24; col++) {
            let sum = 0;
            for (let k = 0; k < 6; k++) {
              const dVal = D[dOff + k];
              if (dVal !== 0) sum += dVal * B[k * 24 + col];
            }
            DB[rOff + col] = sum;
          }
        }
        // Ke += detJ * B^T * DB
        for (let i = 0; i < 24; i++) {
          const iRow = i * 24;
          for (let j = i; j < 24; j++) {
            let sum = 0;
            for (let r = 0; r < 6; r++) {
              const bVal = B[r * 24 + i];
              if (bVal !== 0) sum += bVal * DB[r * 24 + j];
            }
            const contrib = sum * detJ;
            Ke[iRow + j] += contrib;
            if (j !== i) Ke[j * 24 + i] += contrib;
          }
        }
      }
    }
  }

  // Element-center DB0 matrix for Cauchy stress recovery at (0,0,0)
  const B0 = new Float64Array(6 * 24);
  const DB0 = new Float64Array(6 * 24);
  buildBMatrixAt(0, 0, 0, h, B0);
  for (let r = 0; r < 6; r++) {
    for (let col = 0; col < 24; col++) {
      let sum = 0;
      for (let k = 0; k < 6; k++) {
        const dVal = D[r * 6 + k];
        if (dVal !== 0) sum += dVal * B0[k * 24 + col];
      }
      DB0[r * 24 + col] = sum;
    }
  }

  return { Ke, DB0 };
}

/**
 * Ray-triangle intersection along +Z (vertical column at (px, py)).
 * Returns z-hit coordinate if ray crosses triangle interior, or NaN.
 */
function intersectRayZ(
  px: number,
  py: number,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number
): number {
  // 2D barycentric in XY plane
  const dx1 = x1 - x0;
  const dy1 = y1 - y0;
  const dx2 = x2 - x0;
  const dy2 = y2 - y0;
  const det = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(det) < 1e-12) return Number.NaN;

  const invDet = 1 / det;
  const qx = px - x0;
  const qy = py - y0;
  const u = (qx * dy2 - qy * dx2) * invDet;
  if (u < -1e-7 || u > 1 + 1e-7) return Number.NaN;
  const v = (dx1 * qy - dy1 * qx) * invDet;
  if (v < -1e-7 || u + v > 1 + 1e-7) return Number.NaN;

  return z0 + u * (z1 - z0) + v * (z2 - z0);
}

interface VoxelGridResult {
  nx: number;
  ny: number;
  nz: number;
  h: number;
  originX: number;
  originY: number;
  originZ: number;
  solid: Uint8Array;
  activeCount: number;
  droppedDisconnectedVoxels: number;
}

function voxelizeTriangles(
  triangles: Float32Array,
  resolution: number
): VoxelGridResult {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < triangles.length; i += 3) {
    const x = triangles[i];
    const y = triangles[i + 1];
    const z = triangles[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const spanX = Math.max(maxX - minX, 1e-3);
  const spanY = Math.max(maxY - minY, 1e-3);
  const spanZ = Math.max(maxZ - minZ, 1e-3);
  const maxSpan = Math.max(spanX, spanY, spanZ);

  const h = maxSpan / resolution;
  const nx = Math.max(2, Math.ceil(spanX / h));
  const ny = Math.max(2, Math.ceil(spanY / h));
  const nz = Math.max(2, Math.ceil(spanZ / h));

  // Center grid cleanly over bounding box
  const originX = 0.5 * (minX + maxX) - 0.5 * nx * h;
  const originY = 0.5 * (minY + maxY) - 0.5 * ny * h;
  const originZ = 0.5 * (minZ + maxZ) - 0.5 * nz * h;

  const totalCells = nx * ny * nz;
  const solid = new Uint8Array(totalCells);

  // Build XY spatial bins of triangle indices for fast column scanline parity
  const xyCellBuckets: number[][] = Array.from({ length: nx * ny }, () => []);
  const triCount = Math.floor(triangles.length / 9);
  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    const tMinX = Math.min(triangles[o], triangles[o + 3], triangles[o + 6]);
    const tMaxX = Math.max(triangles[o], triangles[o + 3], triangles[o + 6]);
    const tMinY = Math.min(triangles[o + 1], triangles[o + 4], triangles[o + 7]);
    const tMaxY = Math.max(triangles[o + 1], triangles[o + 4], triangles[o + 7]);

    const ix0 = Math.max(0, Math.floor((tMinX - originX) / h));
    const ix1 = Math.min(nx - 1, Math.floor((tMaxX - originX) / h));
    const iy0 = Math.max(0, Math.floor((tMinY - originY) / h));
    const iy1 = Math.min(ny - 1, Math.floor((tMaxY - originY) / h));

    for (let iy = iy0; iy <= iy1; iy++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        xyCellBuckets[iy * nx + ix].push(t);
      }
    }
  }

  // Jittered slight ray offset avoids hitting exact shared mesh edges
  const rayOffsets: ReadonlyArray<[number, number]> = [
    [0.5013, 0.5017],
    [0.2731, 0.7289],
    [0.7317, 0.2719],
  ];

  const hits: number[] = [];
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const bucket = xyCellBuckets[iy * nx + ix];
      if (bucket.length === 0) continue;

      for (let r = 0; r < rayOffsets.length; r++) {
        const px = originX + (ix + rayOffsets[r][0]) * h;
        const py = originY + (iy + rayOffsets[r][1]) * h;
        hits.length = 0;

        for (let b = 0; b < bucket.length; b++) {
          const o = bucket[b] * 9;
          const zHit = intersectRayZ(
            px,
            py,
            triangles[o],
            triangles[o + 1],
            triangles[o + 2],
            triangles[o + 3],
            triangles[o + 4],
            triangles[o + 5],
            triangles[o + 6],
            triangles[o + 7],
            triangles[o + 8]
          );
          if (!Number.isNaN(zHit)) {
            hits.push(zHit);
          }
        }

        if (hits.length >= 2) {
          hits.sort((a, b) => a - b);
          // Deduplicate coincident vertex/edge hits
          const cleanHits: number[] = [hits[0]];
          for (let k = 1; k < hits.length; k++) {
            if (hits[k] - cleanHits[cleanHits.length - 1] > 1e-4) {
              cleanHits.push(hits[k]);
            }
          }
          for (let k = 0; k + 1 < cleanHits.length; k += 2) {
            const zA = cleanHits[k];
            const zB = cleanHits[k + 1];
            const iz0 = Math.max(0, Math.floor((zA - originZ) / h));
            const iz1 = Math.min(nz - 1, Math.floor((zB - originZ) / h));
            for (let iz = iz0; iz <= iz1; iz++) {
              const cz = originZ + (iz + 0.5) * h;
              if (cz >= zA - 0.15 * h && cz <= zB + 0.15 * h) {
                solid[(iz * ny + iy) * nx + ix] += 1;
              }
            }
          }
        }
      }
    }
  }

  // Majority vote (at least 1 of 3 rays or >= 2 for thick solids)
  let rawSolidCount = 0;
  for (let i = 0; i < totalCells; i++) {
    if (solid[i] >= 2) {
      solid[i] = 1;
      rawSolidCount++;
    } else {
      solid[i] = 0;
    }
  }

  // Fallback for ultra-thin open/non-watertight uploaded STLs: mark triangle-occupied cells
  if (rawSolidCount < 16) {
    for (let t = 0; t < triCount; t++) {
      const o = t * 9;
      const samples: Array<[number, number, number]> = [
        [triangles[o], triangles[o + 1], triangles[o + 2]],
        [triangles[o + 3], triangles[o + 4], triangles[o + 5]],
        [triangles[o + 6], triangles[o + 7], triangles[o + 8]],
        [
          (triangles[o] + triangles[o + 3] + triangles[o + 6]) / 3,
          (triangles[o + 1] + triangles[o + 4] + triangles[o + 7]) / 3,
          (triangles[o + 2] + triangles[o + 5] + triangles[o + 8]) / 3,
        ],
      ];
      for (const [sx, sy, sz] of samples) {
        const ix = Math.max(0, Math.min(nx - 1, Math.floor((sx - originX) / h)));
        const iy = Math.max(0, Math.min(ny - 1, Math.floor((sy - originY) / h)));
        const iz = Math.max(0, Math.min(nz - 1, Math.floor((sz - originZ) / h)));
        const idx = (iz * ny + iy) * nx + ix;
        if (solid[idx] === 0) {
          solid[idx] = 1;
          rawSolidCount++;
        }
      }
    }
  }

  // Keep ONLY largest 6-connected component so floating STL debris never makes [K] singular
  const visited = new Int32Array(totalCells);
  const queue = new Int32Array(totalCells);
  let bestCompId = 0;
  let bestCompSize = 0;
  let compId = 0;
  const totalBeforeClean = rawSolidCount;

  for (let i = 0; i < totalCells; i++) {
    if (solid[i] === 0 || visited[i] !== 0) continue;
    compId++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = compId;

    while (head < tail) {
      const curr = queue[head++];
      const ix = curr % nx;
      const rem = (curr - ix) / nx;
      const iy = rem % ny;
      const iz = (rem - iy) / ny;

      const neighbors: number[] = [];
      if (ix > 0) neighbors.push(curr - 1);
      if (ix + 1 < nx) neighbors.push(curr + 1);
      if (iy > 0) neighbors.push(curr - nx);
      if (iy + 1 < ny) neighbors.push(curr + nx);
      if (iz > 0) neighbors.push(curr - nx * ny);
      if (iz + 1 < nz) neighbors.push(curr + nx * ny);

      for (let n = 0; n < neighbors.length; n++) {
        const nb = neighbors[n];
        if (solid[nb] === 1 && visited[nb] === 0) {
          visited[nb] = compId;
          queue[tail++] = nb;
        }
      }
    }

    if (tail > bestCompSize) {
      bestCompSize = tail;
      bestCompId = compId;
    }
  }

  let activeCount = 0;
  for (let i = 0; i < totalCells; i++) {
    if (visited[i] === bestCompId && bestCompId > 0) {
      solid[i] = 1;
      activeCount++;
    } else {
      solid[i] = 0;
    }
  }

  return {
    nx,
    ny,
    nz,
    h,
    originX,
    originY,
    originZ,
    solid,
    activeCount,
    droppedDisconnectedVoxels: Math.max(0, totalBeforeClean - activeCount),
  };
}

/**
 * Pure 3D Linear-Elastic Hex8 Voxel FEA Solver (Element-by-Element Jacobi PCG).
 * Safe to run in both Web Workers and Node.js unit benchmarks.
 */
export function solveHex8VoxelFea(input: Hex8SolveInput): Hex8BaseSolution {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const {
    triangles,
    surfacePositions,
    resolution,
    youngsModulusMpa,
    poissonRatio,
    refLoadN,
    boundaryConditions,
  } = input;

  const grid = voxelizeTriangles(triangles, resolution);
  const { nx, ny, nz, h, originX, originY, originZ, solid, activeCount } = grid;

  if (activeCount === 0) {
    throw new Error("Voxelizer produced 0 active solid elements for mesh.");
  }

  // Assign compact node indices for corners of active voxels
  const nxp = nx + 1;
  const nyp = ny + 1;
  const nzp = nz + 1;
  const gridNodeToCompact = new Int32Array(nxp * nyp * nzp).fill(-1);
  const elemNodes = new Int32Array(activeCount * 8);
  const elemGridIdx = new Int32Array(activeCount);
  const cellToElemIdx = new Int32Array(nx * ny * nz).fill(-1);

  const nodeCoordsList: number[] = [];
  let nodeCount = 0;
  let eIdx = 0;

  const cornerOffsets: ReadonlyArray<[number, number, number]> = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ];

  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const cIdx = (iz * ny + iy) * nx + ix;
        if (solid[cIdx] === 0) continue;

        elemGridIdx[eIdx] = cIdx;
        cellToElemIdx[cIdx] = eIdx;
        const eOff = eIdx * 8;

        for (let c = 0; c < 8; c++) {
          const gx = ix + cornerOffsets[c][0];
          const gy = iy + cornerOffsets[c][1];
          const gz = iz + cornerOffsets[c][2];
          const gNode = (gz * nyp + gy) * nxp + gx;
          let nid = gridNodeToCompact[gNode];
          if (nid === -1) {
            nid = nodeCount++;
            gridNodeToCompact[gNode] = nid;
            nodeCoordsList.push(
              originX + gx * h,
              originY + gy * h,
              originZ + gz * h
            );
          }
          elemNodes[eOff + c] = nid;
        }
        eIdx++;
      }
    }
  }

  const nodeCoords = new Float32Array(nodeCoordsList);
  const ndof = nodeCount * 3;

  // Determine active node coordinate bounds
  let nMinX = Infinity, nMaxX = -Infinity;
  let nMinY = Infinity, nMaxY = -Infinity;
  let nMinZ = Infinity, nMaxZ = -Infinity;
  for (let n = 0; n < nodeCount; n++) {
    const x = nodeCoords[n * 3];
    const y = nodeCoords[n * 3 + 1];
    const z = nodeCoords[n * 3 + 2];
    if (x < nMinX) nMinX = x;
    if (x > nMaxX) nMaxX = x;
    if (y < nMinY) nMinY = y;
    if (y > nMaxY) nMaxY = y;
    if (z < nMinZ) nMinZ = z;
    if (z > nMaxZ) nMaxZ = z;
  }
  const nSpanX = Math.max(nMaxX - nMinX, h);
  const nSpanY = Math.max(nMaxY - nMinY, h);
  const nSpanZ = Math.max(nMaxZ - nMinZ, h);
  const maxSpan = Math.max(nSpanX, nSpanY, nSpanZ);

  // ==================== BOUNDARY CONDITIONS ====================
  const isFixedNode = new Uint8Array(nodeCount);
  const fixedIndices: number[] = [];

  if (boundaryConditions.fixedPoint) {
    const [fx, fy, fz] = boundaryConditions.fixedPoint;
    const rad = Math.max(h * 1.85, maxSpan * 0.11);
    const rad2 = rad * rad;
    for (let n = 0; n < nodeCount; n++) {
      const dx = nodeCoords[n * 3] - fx;
      const dy = nodeCoords[n * 3 + 1] - fy;
      const dz = nodeCoords[n * 3 + 2] - fz;
      if (dx * dx + dy * dy + dz * dz <= rad2) {
        isFixedNode[n] = 1;
        fixedIndices.push(n);
      }
    }
  } else if (boundaryConditions.supportPreset === "both_x") {
    const tol = Math.max(h * 0.75, nSpanX * 0.04);
    for (let n = 0; n < nodeCount; n++) {
      const x = nodeCoords[n * 3];
      if (x <= nMinX + tol || x >= nMaxX - tol) {
        isFixedNode[n] = 1;
        fixedIndices.push(n);
      }
    }
  } else if (boundaryConditions.supportPreset === "bottom_y") {
    const tol = Math.max(h * 0.75, nSpanY * 0.08);
    for (let n = 0; n < nodeCount; n++) {
      const y = nodeCoords[n * 3 + 1];
      if (y <= nMinY + tol) {
        isFixedNode[n] = 1;
        fixedIndices.push(n);
      }
    }
  } else {
    // Default cantilever fixed support on min-X face
    const tol = Math.max(h * 0.55, nSpanX * 0.03);
    for (let n = 0; n < nodeCount; n++) {
      if (nodeCoords[n * 3] <= nMinX + tol) {
        isFixedNode[n] = 1;
        fixedIndices.push(n);
      }
    }
  }

  // Fallback if custom fixed point missed mesh
  if (fixedIndices.length < 4) {
    const sorted = Array.from({ length: nodeCount }, (_, i) => i).sort((a, b) => {
      if (boundaryConditions.fixedPoint) {
        const [fx, fy, fz] = boundaryConditions.fixedPoint;
        const da =
          (nodeCoords[a * 3] - fx) ** 2 +
          (nodeCoords[a * 3 + 1] - fy) ** 2 +
          (nodeCoords[a * 3 + 2] - fz) ** 2;
        const db =
          (nodeCoords[b * 3] - fx) ** 2 +
          (nodeCoords[b * 3 + 1] - fy) ** 2 +
          (nodeCoords[b * 3 + 2] - fz) ** 2;
        return da - db;
      }
      return nodeCoords[a * 3] - nodeCoords[b * 3];
    });
    const take = Math.min(Math.max(8, Math.floor(nodeCount * 0.04)), sorted.length);
    for (let i = 0; i < take; i++) {
      const n = sorted[i];
      if (!isFixedNode[n]) {
        isFixedNode[n] = 1;
        fixedIndices.push(n);
      }
    }
  }

  // Build force vector b (size ndof)
  const b = new Float64Array(ndof);
  const loadedNodes: number[] = [];
  let loadArrowDir: [number, number, number] = [0, -1, 0];

  if (boundaryConditions.loadDirection === "internal_pressure" && !boundaryConditions.loadPoint) {
    // Identify interior cavity boundary nodes around centerline (y=midY, z=midZ)
    const midY = 0.5 * (nMinY + nMaxY);
    const midZ = 0.5 * (nMinZ + nMaxZ);
    const maxR = 0.5 * Math.min(nSpanY, nSpanZ);
    const innerThreshold = maxR * 0.78;

    for (let n = 0; n < nodeCount; n++) {
      if (isFixedNode[n]) continue;
      const dy = nodeCoords[n * 3 + 1] - midY;
      const dz = nodeCoords[n * 3 + 2] - midZ;
      const r = Math.hypot(dy, dz);
      if (r > h * 0.25 && r <= innerThreshold) {
        loadedNodes.push(n);
      }
    }

    if (loadedNodes.length === 0) {
      // Fallback: apply radial outward load on middle X nodes
      for (let n = 0; n < nodeCount; n++) {
        if (!isFixedNode[n]) loadedNodes.push(n);
      }
    }

    // Total outward radial force magnitude = refLoadN * 6 (so pressure load scales noticeably on pipes)
    const fPerNode = (refLoadN * 4) / Math.max(1, loadedNodes.length);
    for (let i = 0; i < loadedNodes.length; i++) {
      const n = loadedNodes[i];
      const dy = nodeCoords[n * 3 + 1] - midY;
      const dz = nodeCoords[n * 3 + 2] - midZ;
      const r = Math.max(Math.hypot(dy, dz), 1e-4);
      b[n * 3 + 1] += (dy / r) * fPerNode;
      b[n * 3 + 2] += (dz / r) * fPerNode;
    }
    loadArrowDir = [0, 1, 0];
  } else {
    if (boundaryConditions.loadDirection === "+X") loadArrowDir = [1, 0, 0];
    else if (boundaryConditions.loadDirection === "-Z") loadArrowDir = [0, 0, -1];
    else loadArrowDir = [0, -1, 0];

    if (boundaryConditions.loadPoint) {
      const [lx, ly, lz] = boundaryConditions.loadPoint;
      const rad = Math.max(h * 1.85, maxSpan * 0.11);
      const rad2 = rad * rad;
      for (let n = 0; n < nodeCount; n++) {
        if (isFixedNode[n]) continue;
        const dx = nodeCoords[n * 3] - lx;
        const dy = nodeCoords[n * 3 + 1] - ly;
        const dz = nodeCoords[n * 3 + 2] - lz;
        if (dx * dx + dy * dy + dz * dz <= rad2) {
          loadedNodes.push(n);
        }
      }
    } else if (boundaryConditions.supportPreset === "bottom_y") {
      // Arch crown top center load
      const midX = 0.5 * (nMinX + nMaxX);
      const tolY = Math.max(h * 1.1, nSpanY * 0.12);
      const tolX = Math.max(h * 1.5, nSpanX * 0.14);
      for (let n = 0; n < nodeCount; n++) {
        if (isFixedNode[n]) continue;
        if (
          nodeCoords[n * 3 + 1] >= nMaxY - tolY &&
          Math.abs(nodeCoords[n * 3] - midX) <= tolX
        ) {
          loadedNodes.push(n);
        }
      }
    } else {
      // Standard tip load on max-X face
      const tol = Math.max(h * 0.6, nSpanX * 0.04);
      for (let n = 0; n < nodeCount; n++) {
        if (isFixedNode[n]) continue;
        if (nodeCoords[n * 3] >= nMaxX - tol) {
          loadedNodes.push(n);
        }
      }
    }

    // Fallback: pick nearest non-fixed nodes to loadPoint (or farthest from fixed centroid when auto)
    if (loadedNodes.length < 2) {
      let cx = 0, cy = 0, cz = 0;
      for (const fn of fixedIndices) {
        cx += nodeCoords[fn * 3];
        cy += nodeCoords[fn * 3 + 1];
        cz += nodeCoords[fn * 3 + 2];
      }
      cx /= Math.max(1, fixedIndices.length);
      cy /= Math.max(1, fixedIndices.length);
      cz /= Math.max(1, fixedIndices.length);

      const freeNodes: number[] = [];
      for (let n = 0; n < nodeCount; n++) {
        if (!isFixedNode[n]) freeNodes.push(n);
      }

      freeNodes.sort((a, b) => {
        if (boundaryConditions.loadPoint) {
          const [lx, ly, lz] = boundaryConditions.loadPoint;
          const da =
            (nodeCoords[a * 3] - lx) ** 2 +
            (nodeCoords[a * 3 + 1] - ly) ** 2 +
            (nodeCoords[a * 3 + 2] - lz) ** 2;
          const db =
            (nodeCoords[b * 3] - lx) ** 2 +
            (nodeCoords[b * 3 + 1] - ly) ** 2 +
            (nodeCoords[b * 3 + 2] - lz) ** 2;
          return da - db;
        }
        const da =
          (nodeCoords[a * 3] - cx) ** 2 +
          (nodeCoords[a * 3 + 1] - cy) ** 2 +
          (nodeCoords[a * 3 + 2] - cz) ** 2;
        const db =
          (nodeCoords[b * 3] - cx) ** 2 +
          (nodeCoords[b * 3 + 1] - cy) ** 2 +
          (nodeCoords[b * 3 + 2] - cz) ** 2;
        return db - da;
      });

      const take = Math.min(Math.max(6, Math.floor(nodeCount * 0.025)), freeNodes.length);
      for (let i = 0; i < take; i++) {
        if (!loadedNodes.includes(freeNodes[i])) {
          loadedNodes.push(freeNodes[i]);
        }
      }
    }

    const fPerNode = refLoadN / Math.max(1, loadedNodes.length);
    for (let i = 0; i < loadedNodes.length; i++) {
      const n = loadedNodes[i];
      b[n * 3] += loadArrowDir[0] * fPerNode;
      b[n * 3 + 1] += loadArrowDir[1] * fPerNode;
      b[n * 3 + 2] += loadArrowDir[2] * fPerNode;
    }
  }

  // Compute load centroid for 3D orange force arrow (preserve exact user-clicked loadPoint!)
  let lcx = 0, lcy = 0, lcz = 0;
  for (let i = 0; i < loadedNodes.length; i++) {
    const n = loadedNodes[i];
    lcx += nodeCoords[n * 3];
    lcy += nodeCoords[n * 3 + 1];
    lcz += nodeCoords[n * 3 + 2];
  }
  const loadCentroid: [number, number, number] = boundaryConditions.loadPoint
    ? [
        boundaryConditions.loadPoint[0],
        boundaryConditions.loadPoint[1],
        boundaryConditions.loadPoint[2],
      ]
    : loadedNodes.length > 0
      ? [lcx / loadedNodes.length, lcy / loadedNodes.length, lcz / loadedNodes.length]
      : [nMaxX, 0.5 * (nMinY + nMaxY), 0.5 * (nMinZ + nMaxZ)];

  // ==================== HEX8 STIFFNESS & EbE-PCG SOLVER ====================
  const { Ke, DB0 } = buildHex8ElementMatrices(youngsModulusMpa, poissonRatio, h);

  // Assemble diagonal Jacobi preconditioner
  const diag = new Float64Array(ndof);
  const keDiag = new Float64Array(24);
  for (let i = 0; i < 24; i++) keDiag[i] = Ke[i * 24 + i];

  for (let e = 0; e < activeCount; e++) {
    const eOff = e * 8;
    for (let a = 0; a < 8; a++) {
      const nid = elemNodes[eOff + a];
      const dOff = nid * 3;
      const kOff = a * 3;
      diag[dOff] += keDiag[kOff];
      diag[dOff + 1] += keDiag[kOff + 1];
      diag[dOff + 2] += keDiag[kOff + 2];
    }
  }

  const invDiag = new Float64Array(ndof);
  for (let n = 0; n < nodeCount; n++) {
    const dOff = n * 3;
    if (isFixedNode[n]) {
      b[dOff] = 0;
      b[dOff + 1] = 0;
      b[dOff + 2] = 0;
      invDiag[dOff] = 0;
      invDiag[dOff + 1] = 0;
      invDiag[dOff + 2] = 0;
    } else {
      invDiag[dOff] = diag[dOff] > 1e-12 ? 1 / diag[dOff] : 0;
      invDiag[dOff + 1] = diag[dOff + 1] > 1e-12 ? 1 / diag[dOff + 1] : 0;
      invDiag[dOff + 2] = diag[dOff + 2] > 1e-12 ? 1 / diag[dOff + 2] : 0;
    }
  }

  // Pre-allocate PCG buffers
  const u = new Float64Array(ndof);
  const r = new Float64Array(b);
  const z = new Float64Array(ndof);
  const p = new Float64Array(ndof);
  const Ap = new Float64Array(ndof);
  const pe = new Float64Array(24);
  const ape = new Float64Array(24);

  let bNorm2 = 0;
  for (let i = 0; i < ndof; i++) bNorm2 += b[i] * b[i];
  const bNorm = Math.sqrt(bNorm2);

  let rzOld = 0;
  for (let i = 0; i < ndof; i++) {
    z[i] = invDiag[i] * r[i];
    p[i] = z[i];
    rzOld += r[i] * z[i];
  }

  const maxIter = 360;
  const tol = 1e-4;
  let iterations = 0;
  let relResidual = bNorm > 0 ? 1 : 0;
  let converged = bNorm === 0;

  if (bNorm > 1e-15) {
    for (let iter = 1; iter <= maxIter; iter++) {
      iterations = iter;
      Ap.fill(0);

      // Matrix-free Element-by-Element mat-vec: Ap = K * p
      for (let e = 0; e < activeCount; e++) {
        const eOff = e * 8;
        for (let a = 0; a < 8; a++) {
          const dOff = elemNodes[eOff + a] * 3;
          const kOff = a * 3;
          pe[kOff] = p[dOff];
          pe[kOff + 1] = p[dOff + 1];
          pe[kOff + 2] = p[dOff + 2];
        }

        for (let row = 0; row < 24; row++) {
          const rOff = row * 24;
          let sum = 0;
          for (let col = 0; col < 24; col++) {
            sum += Ke[rOff + col] * pe[col];
          }
          ape[row] = sum;
        }

        for (let a = 0; a < 8; a++) {
          const nid = elemNodes[eOff + a];
          if (isFixedNode[nid]) continue;
          const dOff = nid * 3;
          const kOff = a * 3;
          Ap[dOff] += ape[kOff];
          Ap[dOff + 1] += ape[kOff + 1];
          Ap[dOff + 2] += ape[kOff + 2];
        }
      }

      let pAp = 0;
      for (let i = 0; i < ndof; i++) pAp += p[i] * Ap[i];
      if (pAp <= 1e-24) break;

      const alpha = rzOld / pAp;
      let rNorm2 = 0;
      let rzNew = 0;
      for (let i = 0; i < ndof; i++) {
        u[i] += alpha * p[i];
        const ri = r[i] - alpha * Ap[i];
        r[i] = ri;
        rNorm2 += ri * ri;
        const zi = invDiag[i] * ri;
        z[i] = zi;
        rzNew += ri * zi;
      }

      relResidual = Math.sqrt(rNorm2) / bNorm;
      if (relResidual <= tol) {
        converged = true;
        break;
      }

      const beta = rzNew / Math.max(rzOld, 1e-30);
      for (let i = 0; i < ndof; i++) {
        p[i] = z[i] + beta * p[i];
      }
      rzOld = rzNew;
    }
  }

  // ==================== CAUCHY & VON MISES STRESS RECOVERY ====================
  const nodalStressSum = new Float64Array(nodeCount);
  const nodalStressCnt = new Uint16Array(nodeCount);
  let maxVonMisesRefMpa = 0;
  let peakElemCenter: [number, number, number] = [0, 0, 0];

  const ue = new Float64Array(24);
  for (let e = 0; e < activeCount; e++) {
    const eOff = e * 8;
    for (let a = 0; a < 8; a++) {
      const dOff = elemNodes[eOff + a] * 3;
      const kOff = a * 3;
      ue[kOff] = u[dOff];
      ue[kOff + 1] = u[dOff + 1];
      ue[kOff + 2] = u[dOff + 2];
    }

    let sxx = 0, syy = 0, szz = 0, sxy = 0, syz = 0, szx = 0;
    for (let col = 0; col < 24; col++) {
      const uv = ue[col];
      if (uv === 0) continue;
      sxx += DB0[0 * 24 + col] * uv;
      syy += DB0[1 * 24 + col] * uv;
      szz += DB0[2 * 24 + col] * uv;
      sxy += DB0[3 * 24 + col] * uv;
      syz += DB0[4 * 24 + col] * uv;
      szx += DB0[5 * 24 + col] * uv;
    }

    const vm = Math.sqrt(
      0.5 *
        ((sxx - syy) ** 2 +
          (syy - szz) ** 2 +
          (szz - sxx) ** 2 +
          6 * (sxy * sxy + syz * syz + szx * szx))
    );

    if (Number.isFinite(vm)) {
      if (vm > maxVonMisesRefMpa) {
        maxVonMisesRefMpa = vm;
        const cIdx = elemGridIdx[e];
        const ix = cIdx % nx;
        const rem = (cIdx - ix) / nx;
        const iy = rem % ny;
        const iz = (rem - iy) / ny;
        peakElemCenter = [
          originX + (ix + 0.5) * h,
          originY + (iy + 0.5) * h,
          originZ + (iz + 0.5) * h,
        ];
      }
      for (let a = 0; a < 8; a++) {
        const nid = elemNodes[eOff + a];
        nodalStressSum[nid] += vm;
        nodalStressCnt[nid] += 1;
      }
    }
  }

  const nodalVonMises = new Float32Array(nodeCount);
  let maxDispRefMm = 0;
  for (let n = 0; n < nodeCount; n++) {
    nodalVonMises[n] =
      nodalStressCnt[n] > 0 ? nodalStressSum[n] / nodalStressCnt[n] : 0;
    const dOff = n * 3;
    const dm = Math.hypot(u[dOff], u[dOff + 1], u[dOff + 2]);
    if (Number.isFinite(dm) && dm > maxDispRefMm) {
      maxDispRefMm = dm;
    }
  }

  // ==================== TRILINEAR INTERPOLATION ONTO SURFACE MESH ====================
  const vertCount = Math.floor(surfacePositions.length / 3);
  const surfaceDispRef = new Float32Array(vertCount * 3);
  const surfaceStressRef = new Float32Array(vertCount);

  for (let v = 0; v < vertCount; v++) {
    const vx = surfacePositions[v * 3];
    const vy = surfacePositions[v * 3 + 1];
    const vz = surfacePositions[v * 3 + 2];

    const gx = (vx - originX) / h;
    const gy = (vy - originY) / h;
    const gz = (vz - originZ) / h;

    let ix = Math.max(0, Math.min(nx - 1, Math.floor(gx)));
    let iy = Math.max(0, Math.min(ny - 1, Math.floor(gy)));
    let iz = Math.max(0, Math.min(nz - 1, Math.floor(gz)));

    let elemIdx = cellToElemIdx[(iz * ny + iy) * nx + ix];
    if (elemIdx === -1) {
      // Search 3x3x3 neighborhood for nearest active solid voxel
      let bestDist2 = Infinity;
      for (let dz = -2; dz <= 2; dz++) {
        const nzIdx = iz + dz;
        if (nzIdx < 0 || nzIdx >= nz) continue;
        for (let dy = -2; dy <= 2; dy++) {
          const nyIdx = iy + dy;
          if (nyIdx < 0 || nyIdx >= ny) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const nxIdx = ix + dx;
            if (nxIdx < 0 || nxIdx >= nx) continue;
            const candidate = cellToElemIdx[(nzIdx * ny + nyIdx) * nx + nxIdx];
            if (candidate === -1) continue;
            const d2 =
              (nxIdx + 0.5 - gx) ** 2 +
              (nyIdx + 0.5 - gy) ** 2 +
              (nzIdx + 0.5 - gz) ** 2;
            if (d2 < bestDist2) {
              bestDist2 = d2;
              elemIdx = candidate;
              ix = nxIdx;
              iy = nyIdx;
              iz = nzIdx;
            }
          }
        }
      }
    }

    if (elemIdx === -1) continue;

    const tx = Math.max(0, Math.min(1, gx - ix));
    const ty = Math.max(0, Math.min(1, gy - iy));
    const tz = Math.max(0, Math.min(1, gz - iz));

    const w000 = (1 - tx) * (1 - ty) * (1 - tz);
    const w100 = tx * (1 - ty) * (1 - tz);
    const w110 = tx * ty * (1 - tz);
    const w010 = (1 - tx) * ty * (1 - tz);
    const w001 = (1 - tx) * (1 - ty) * tz;
    const w101 = tx * (1 - ty) * tz;
    const w111 = tx * ty * tz;
    const w011 = (1 - tx) * ty * tz;
    const weights = [w000, w100, w110, w010, w001, w101, w111, w011];

    const eOff = elemIdx * 8;
    let ux = 0, uy = 0, uz = 0, vm = 0;
    for (let a = 0; a < 8; a++) {
      const nid = elemNodes[eOff + a];
      const wt = weights[a];
      ux += wt * u[nid * 3];
      uy += wt * u[nid * 3 + 1];
      uz += wt * u[nid * 3 + 2];
      vm += wt * nodalVonMises[nid];
    }

    surfaceDispRef[v * 3] = ux;
    surfaceDispRef[v * 3 + 1] = uy;
    surfaceDispRef[v * 3 + 2] = uz;
    surfaceStressRef[v] = vm;
  }

  // ==================== EXTERIOR FE MESH WIREFRAME EDGES ====================
  // Emit boundary face edges of active voxels so "Show FE Mesh" renders real Hex8 elements
  const wireList: number[] = [];
  const pushEdge = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number
  ) => {
    wireList.push(x0, y0, z0, x1, y1, z1);
  };

  for (let e = 0; e < activeCount; e++) {
    const cIdx = elemGridIdx[e];
    const ix = cIdx % nx;
    const rem = (cIdx - ix) / nx;
    const iy = rem % ny;
    const iz = (rem - iy) / ny;

    const x0 = originX + ix * h;
    const y0 = originY + iy * h;
    const z0 = originZ + iz * h;
    const x1 = x0 + h;
    const y1 = y0 + h;
    const z1 = z0 + h;

    // Only emit edges on exposed boundary faces to keep rendering crisp at 60 FPS
    if (iz === 0 || solid[cIdx - nx * ny] === 0) {
      pushEdge(x0, y0, z0, x1, y0, z0);
      pushEdge(x1, y0, z0, x1, y1, z0);
      pushEdge(x1, y1, z0, x0, y1, z0);
      pushEdge(x0, y1, z0, x0, y0, z0);
    }
    if (iz === nz - 1 || solid[cIdx + nx * ny] === 0) {
      pushEdge(x0, y0, z1, x1, y0, z1);
      pushEdge(x1, y0, z1, x1, y1, z1);
      pushEdge(x1, y1, z1, x0, y1, z1);
      pushEdge(x0, y1, z1, x0, y0, z1);
    }
    if (iy === 0 || solid[cIdx - nx] === 0) {
      pushEdge(x0, y0, z0, x0, y0, z1);
      pushEdge(x1, y0, z0, x1, y0, z1);
    }
    if (iy === ny - 1 || solid[cIdx + nx] === 0) {
      pushEdge(x0, y1, z0, x0, y1, z1);
      pushEdge(x1, y1, z0, x1, y1, z1);
    }
    if (ix === 0 || solid[cIdx - 1] === 0) {
      pushEdge(x0, y0, z0, x0, y1, z0);
      pushEdge(x0, y0, z1, x0, y1, z1);
    }
    if (ix === nx - 1 || solid[cIdx + 1] === 0) {
      pushEdge(x1, y0, z0, x1, y1, z0);
      pushEdge(x1, y0, z1, x1, y1, z1);
    }
  }

  // Downsample fixed support markers to <= 36 crisp pins
  const markerStride = Math.max(1, Math.ceil(fixedIndices.length / 36));
  const markerList: number[] = [];
  for (let i = 0; i < fixedIndices.length; i += markerStride) {
    const fn = fixedIndices[i];
    markerList.push(nodeCoords[fn * 3], nodeCoords[fn * 3 + 1], nodeCoords[fn * 3 + 2]);
  }

  const voxelVolCm3 = (activeCount * h * h * h) / 1000;
  const volumeCm3 =
    input.meshVolumeCm3 && input.meshVolumeCm3 > voxelVolCm3 * 0.2
      ? input.meshVolumeCm3
      : voxelVolCm3;

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    elementCount: activeCount,
    nodeCount,
    voxelSizeMm: h,
    iterations,
    residual: relResidual,
    converged,
    solveTimeMs: Math.max(1, Math.round(t1 - t0)),
    refLoadN,
    refYoungsModulusMpa: youngsModulusMpa,
    poissonRatio,
    volumeCm3,
    maxVonMisesRefMpa,
    maxDispRefMm,
    surfaceDispRef,
    surfaceStressRef,
    wireframePositions: new Float32Array(wireList),
    fixedMarkerPositions: new Float32Array(markerList),
    loadCentroid,
    loadArrowDir,
    peakStressPoint: peakElemCenter,
    droppedDisconnectedVoxels: grid.droppedDisconnectedVoxels,
  };
}

/**
 * Instant 60 FPS linear elasticity scaling + thermal derating + failure evaluation.
 * Avoids re-running PCG whenever the user drags Load or Temperature sliders.
 */
export function scaleHex8Solution(
  base: Hex8BaseSolution,
  material: MaterialRecord,
  appliedLoadN: number,
  operatingTempC: number
): Hex8ScaledEvaluation {
  const safeLoad = Math.max(0, appliedLoadN);

  // Thermal derating above 70% of T_max
  const onsetT = material.max_service_temp_c * 0.7;
  let thermalFactor = 1.0;
  if (operatingTempC > onsetT) {
    const excessRatio =
      (operatingTempC - onsetT) / Math.max(material.max_service_temp_c - onsetT, 1);
    if (operatingTempC <= material.max_service_temp_c) {
      thermalFactor = Math.max(0.65, 1.0 - 0.35 * excessRatio);
    } else {
      const over =
        (operatingTempC - material.max_service_temp_c) /
        Math.max(material.max_service_temp_c * 0.35, 25);
      thermalFactor = Math.max(0.15, 0.65 * Math.exp(-over * 1.6));
    }
  }

  const effectiveModulusGpa = material.youngs_modulus_gpa * thermalFactor;
  const effectiveModulusMpa = Math.max(effectiveModulusGpa * 1000, 1);
  const effectiveYieldMpa = material.yield_strength_mpa * thermalFactor;

  const stressScale = safeLoad / Math.max(base.refLoadN, 1e-6);
  const dispScale =
    stressScale * (base.refYoungsModulusMpa / effectiveModulusMpa);

  const maxVonMisesMpa = base.maxVonMisesRefMpa * stressScale;
  const maxDisplacementMm = base.maxDispRefMm * dispScale;
  const partMassG = base.volumeCm3 * material.density_g_cm3;

  const fos =
    maxVonMisesMpa > 1e-6
      ? effectiveYieldMpa / maxVonMisesMpa
      : 99.9;

  const yieldLoadN =
    base.maxVonMisesRefMpa > 1e-6
      ? (effectiveYieldMpa / base.maxVonMisesRefMpa) * base.refLoadN
      : 99999;

  let failureMode: FailureMode = "SAFE";
  if (operatingTempC > material.max_service_temp_c) {
    failureMode = "THERMAL_SOFTENING";
  } else if (fos < 1.0) {
    failureMode =
      material.elongation_at_break_pct < 5.0
        ? "BRITTLE_FRACTURE"
        : "DUCTILE_YIELD";
  }

  // 40-point coupled Engineering Stress–Strain curve + live operating point
  const yieldStrainPct = (effectiveYieldMpa / effectiveModulusMpa) * 100;
  const fractureStrainPct = Math.max(
    yieldStrainPct * 1.15,
    Math.min(material.elongation_at_break_pct, 18)
  );
  const isBrittle = material.elongation_at_break_pct < 5.0;
  const utsMpa = isBrittle ? effectiveYieldMpa * 1.03 : effectiveYieldMpa * 1.18;

  const curve: StressStrainPoint[] = [];
  const elasticSteps = 16;
  for (let i = 0; i <= elasticSteps; i++) {
    const frac = i / elasticSteps;
    curve.push({
      strain_pct: Number((yieldStrainPct * frac).toFixed(4)),
      stress_mpa: Number((effectiveYieldMpa * frac).toFixed(2)),
    });
  }
  const plasticSteps = 23;
  for (let i = 1; i <= plasticSteps; i++) {
    const frac = i / plasticSteps;
    const strain = yieldStrainPct + (fractureStrainPct - yieldStrainPct) * frac;
    const stress = isBrittle
      ? effectiveYieldMpa + (utsMpa - effectiveYieldMpa) * frac
      : effectiveYieldMpa +
        (utsMpa - effectiveYieldMpa) * Math.sin(frac * Math.PI * 0.78);
    curve.push({
      strain_pct: Number(strain.toFixed(4)),
      stress_mpa: Number(Math.max(0, stress).toFixed(2)),
    });
  }

  const opStrainPct =
    maxVonMisesMpa <= effectiveYieldMpa
      ? (maxVonMisesMpa / effectiveModulusMpa) * 100
      : Math.min(
          fractureStrainPct,
          yieldStrainPct +
            (fractureStrainPct - yieldStrainPct) *
              Math.min(1, (maxVonMisesMpa - effectiveYieldMpa) / Math.max(effectiveYieldMpa, 1))
        );

  return {
    material,
    base,
    appliedLoadN: safeLoad,
    operatingTempC,
    stressScale,
    dispScale,
    effectiveModulusGpa,
    effectiveYieldMpa,
    maxVonMisesMpa,
    maxDisplacementMm,
    partMassG,
    fos,
    yieldLoadN,
    failureMode,
    stressStrainCurve: curve,
    operatingPoint: {
      strain_pct: Number(opStrainPct.toFixed(4)),
      stress_mpa: Number(Math.min(maxVonMisesMpa, utsMpa * 1.08).toFixed(2)),
    },
  };
}
