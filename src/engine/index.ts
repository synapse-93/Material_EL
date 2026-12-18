export * from "./schema";
export { filterMaterials, summarizeActiveConstraints } from "./filter";
export {
  ASHBY_PRESET_EXPRESSIONS,
  computeAshbyIndex,
  describeAshbyFormula,
  resolveAshbyExpression,
} from "./ashby";
export { rankWithTOPSIS } from "./topsis";
export { extractSortedParetoFrontier, flagParetoFrontier } from "./pareto";
export {
  buildCustomRequest,
  buildPresetRequest,
  COMPONENT_PRESETS,
  runMaterialPrediction,
  type PresetDescriptor,
} from "./orchestrator";
export {
  profileToFeaGeometry,
  runClosedFormFea,
  type ClosedFormEquation,
  type ConductivityTempPoint,
  type ElectricalConductorTelemetry,
  type FailureMode,
  type FeaGeometryMode,
  type FeaInput,
  type FeaResult,
  type StressStrainPoint,
} from "./fea-mechanics";
export {
  scaleHex8Solution,
  solveHex8VoxelFea,
  type Hex8BaseSolution,
  type Hex8BoundaryConditions,
  type Hex8ScaledEvaluation,
  type Hex8SolveInput,
  type LoadDirectionMode,
  type SupportPresetMode,
  type VoxelResolution,
} from "./hex8-solver";
export {
  BUILTIN_GEOMETRIES,
  computeSignedVolumeCm3,
  createBuiltInMeshAsset,
  exportGeometryToStlFile,
  normalizeGeometryToAsset,
  parseUploadedMeshFile,
  rescaleAssetLength,
  type BuiltInGeometryMeta,
  type LoadedMeshAsset,
} from "./mesh-utils";
export { hex8FeaClient } from "./fea-client";
