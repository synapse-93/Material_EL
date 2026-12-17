import type { LoadedMeshAsset } from "./mesh-utils";
import type {
  Hex8BaseSolution,
  Hex8BoundaryConditions,
  VoxelResolution,
} from "./hex8-solver";
import type { FeaWorkerRequest, FeaWorkerResponse } from "./fea-worker";

const REF_LOAD_N = 100;
const REF_MODULUS_MPA = 70000; // 70 GPa reference; exact linear scaling to any E_eff(T)

function makeCacheKey(
  meshId: string,
  resolution: VoxelResolution,
  bc: Hex8BoundaryConditions,
  poissonRatio: number
): string {
  const fp = bc.fixedPoint
    ? bc.fixedPoint.map((v) => v.toFixed(1)).join(",")
    : "auto";
  const lp = bc.loadPoint
    ? bc.loadPoint.map((v) => v.toFixed(1)).join(",")
    : "auto";
  const nuKey = (Math.round(poissonRatio * 50) / 50).toFixed(2);
  return `${meshId}|r${resolution}|${bc.supportPreset}|${bc.loadDirection}|f:${fp}|l:${lp}|nu:${nuKey}`;
}

class Hex8FeaWorkerClient {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private pending = new Map<
    number,
    {
      resolve: (sol: Hex8BaseSolution) => void;
      reject: (err: Error) => void;
      cacheKey: string;
    }
  >();
  private cache = new Map<string, Hex8BaseSolution>();
  private inFlightByKey = new Map<string, Promise<Hex8BaseSolution>>();

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL("./fea-worker.ts", import.meta.url), {
        type: "module",
      });
      this.worker.onmessage = (event: MessageEvent<FeaWorkerResponse>) => {
        const msg = event.data;
        const entry = this.pending.get(msg.requestId);
        if (!entry) return;
        this.pending.delete(msg.requestId);
        this.inFlightByKey.delete(entry.cacheKey);

        if (msg.ok) {
          // Keep cache bounded to 24 recent solves
          if (this.cache.size >= 24) {
            const oldestKey = this.cache.keys().next().value;
            if (oldestKey) this.cache.delete(oldestKey);
          }
          this.cache.set(entry.cacheKey, msg.solution);
          entry.resolve(msg.solution);
        } else {
          entry.reject(new Error(msg.error));
        }
      };
      this.worker.onerror = (ev) => {
        const err = new Error(ev.message || "FEA Worker crashed");
        for (const [, p] of this.pending) {
          p.reject(err);
        }
        this.pending.clear();
        this.inFlightByKey.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
    return this.worker;
  }

  public getCached(
    meshId: string,
    resolution: VoxelResolution,
    bc: Hex8BoundaryConditions,
    poissonRatio: number
  ): Hex8BaseSolution | null {
    return this.cache.get(makeCacheKey(meshId, resolution, bc, poissonRatio)) ?? null;
  }

  public solve(
    asset: LoadedMeshAsset,
    resolution: VoxelResolution,
    bc: Hex8BoundaryConditions,
    poissonRatio: number
  ): Promise<Hex8BaseSolution> {
    const cacheKey = makeCacheKey(asset.id, resolution, bc, poissonRatio);
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return Promise.resolve(cached);
    }

    const existing = this.inFlightByKey.get(cacheKey);
    if (existing) {
      return existing;
    }

    const worker = this.getWorker();
    const requestId = this.nextRequestId++;

    const promise = new Promise<Hex8BaseSolution>((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject, cacheKey });

      // Clone buffers for zero-copy worker transfer while keeping asset buffers intact
      const triCopy = new Float32Array(asset.triangles);
      const posCopy = new Float32Array(asset.positions);

      const req: FeaWorkerRequest = {
        requestId,
        payload: {
          triangles: triCopy,
          surfacePositions: posCopy,
          resolution,
          youngsModulusMpa: REF_MODULUS_MPA,
          poissonRatio: Math.round(poissonRatio * 50) / 50,
          refLoadN: REF_LOAD_N,
          boundaryConditions: bc,
          meshVolumeCm3: asset.volumeCm3,
        },
      };

      worker.postMessage(req, [triCopy.buffer, posCopy.buffer]);
    });

    this.inFlightByKey.set(cacheKey, promise);
    return promise;
  }
}

export const hex8FeaClient = new Hex8FeaWorkerClient();
