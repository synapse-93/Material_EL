import {
  solveHex8VoxelFea,
  type Hex8BaseSolution,
  type Hex8SolveInput,
} from "./hex8-solver";

export interface FeaWorkerRequest {
  requestId: number;
  payload: Hex8SolveInput;
}

export type FeaWorkerResponse =
  | {
      requestId: number;
      ok: true;
      solution: Hex8BaseSolution;
    }
  | {
      requestId: number;
      ok: false;
      error: string;
    };

interface WorkerScopeLike {
  onmessage: ((event: MessageEvent<FeaWorkerRequest>) => void) | null;
  postMessage: (message: FeaWorkerResponse, transfer?: Transferable[]) => void;
}

const ctx = self as unknown as WorkerScopeLike;

ctx.onmessage = (event: MessageEvent<FeaWorkerRequest>) => {
  const { requestId, payload } = event.data;
  try {
    const solution = solveHex8VoxelFea(payload);
    const response: FeaWorkerResponse = {
      requestId,
      ok: true,
      solution,
    };
    ctx.postMessage(response, [
      solution.surfaceDispRef.buffer,
      solution.surfaceStressRef.buffer,
      solution.wireframePositions.buffer,
      solution.fixedMarkerPositions.buffer,
    ]);
  } catch (err) {
    const response: FeaWorkerResponse = {
      requestId,
      ok: false,
      error: err instanceof Error ? err.message : "Hex8 FEA worker error",
    };
    ctx.postMessage(response);
  }
};
