export {
  DEFAULT_MODEL_LIMITS,
  ONTOLOGY_TIERS,
  classifyEdge,
  getNodeDetail,
  isCrossTierEdge,
  validateGraphModel,
  validateSceneDocument,
} from "./model/ontologyGraph";
export type {
  EdgeRelationKind,
  ModelLimits,
  NodeDetailSnapshot,
  NodeKind,
  OntologyEdge,
  OntologyGraphModel,
  OntologyNode,
  OntologySceneDocument,
  OntologyTier,
  SceneValidationResult,
  SubgraphDescriptor,
  TierSpec,
  TreeOrientation,
  ValidationErrorCode,
  ValidationIssue,
  ValidationResult,
} from "./model/ontologyGraph";

export {
  DEFAULT_INGEST_LIMITS,
  jsonIrLoader,
  parseJsonIr,
  sanitizeExternalUri,
} from "./ingest/loader";
export type {
  IngestLimits,
  OntologyLoaderContract,
  ParseResult,
} from "./ingest/loader";
export { buildHospitalitySampleDocument } from "./ingest/hospitalitySample";

export {
  DEFAULT_LAYOUT_CONFIG,
  computePlateElevations,
  computeSceneLayout,
  interpolatePlateElevations,
} from "./layout/plateTreeLayout";
export type {
  LayoutConfig,
  PlateGeometry,
  PositionedNode,
  RoutedEdge,
  SceneLayoutResult,
  SubgraphRegionGeometry,
  Vec3,
} from "./layout/plateTreeLayout";

export {
  CLICK_DRAG_THRESHOLD_PX,
  CameraController,
  DEFAULT_CAMERA_BOUNDS,
  isPointerClick,
} from "./scene/cameraContract";
export type {
  CameraBounds,
  CameraPose,
  CameraPreset,
  HitResult,
  SelectionState,
  WorldCameraTransform,
} from "./scene/cameraContract";

export type {
  RendererAdapter,
  RendererCallbacks,
  RendererMetrics,
  RendererMountOptions,
  RendererThemeTokens,
} from "./scene/rendererAdapter";
