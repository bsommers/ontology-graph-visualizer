export {
  DEFAULT_MODEL_LIMITS,
  ONTOLOGY_TIERS,
  classifyEdge,
  collectSceneWarnings,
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
  DEFAULT_SEARCH_FILTER,
  MAX_VISIBLE_SEARCH_MATCHES,
  getMatchWindowStart,
  stepMatchIndex,
  extractDistinctPredicates,
  filterSceneEntities,
  isSearchFilterActive,
} from "./model/searchFilter";
export type {
  SceneSearchFilter,
  SceneSearchResult,
  SearchJumpTarget,
} from "./model/searchFilter";

export {
  addNodeToKnowledgeGraph,
  addOrReplaceTierModule,
  composeStack,
  createKnowledgeGraph,
  extractStackFromDocument,
  linkStackNodes,
  makeUniqueId,
  removeTierModule,
  reorderTierModule,
  slugifyId,
  swapFoundationModule,
  unlinkStackEdge,
} from "./model/stackComposer";
export type {
  AddKnowledgeGraphNodeInput,
  ComposedStackResult,
  CreateKnowledgeGraphInput,
  LinkStackNodesInput,
  NodeOffsetXZ,
  OntologyLayerModule,
  OntologyStackState,
  StackMutationResult,
} from "./model/stackComposer";

export {
  applyEditorOp,
  applyTransaction,
  createEdge,
  createNode,
  createSubgraph,
  deleteEdge,
  deleteNode,
  deleteSubgraph,
  previewDeleteNodeImpact,
  previewDeleteSubgraphImpact,
  removeEdgeMetadata,
  removeNodeProperty,
  setEdgeMetadata,
  setNodeConstraints,
  setNodeProperty,
  updateEdge,
  updateModuleMeta,
  updateNode,
  updateStackMeta,
  updateSubgraph,
} from "./model/editorCommands";
export type {
  CreateEdgeInput,
  CreateNodeInput,
  CreateSubgraphInput,
  DeleteImpactPreview,
  DeletePolicy,
  EdgeMetadataValue,
  EditorCommandOptions,
  EditorMutationResult,
  EditorOp,
  NodePropertyValue,
  StackMutationFailure,
  StackMutationSuccess,
  UpdateEdgePatch,
  UpdateModuleMetaPatch,
  UpdateNodePatch,
  UpdateStackMetaPatch,
  UpdateSubgraphPatch,
} from "./model/editorCommands";

export {
  DEFAULT_COALESCE_WINDOW_MS,
  DEFAULT_HISTORY_MAX_DEPTH,
  breakHistoryCoalesce,
  canRedo,
  canUndo,
  createEditorHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from "./model/editorHistory";
export type {
  EditorHistoryState,
  HistoryEntry,
  PushHistoryOptions,
} from "./model/editorHistory";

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
  buildSaasDevOpsDocument,
  buildSaasDevOpsStack,
  createBfo2020FoundationModule,
  createSaasDevOpsTier2Modules,
  createSaasDevOpsTier3Modules,
  createSaasDevOpsTier4Modules,
} from "./ingest/saasDevOpsStack";
export { parseOntologyModule } from "./ingest/moduleLoader";
export type {
  ParseOntologyModuleOptions,
  ParsedModuleBundle,
} from "./ingest/moduleLoader";
export {
  ONTOLOGY_STACK_PRESETS,
  TIER1_FOUNDATION_CATALOG,
  TIER2_MIDDLE_CATALOG,
  TIER3_DOMAIN_CATALOG,
  buildDefaultOntologyStack,
} from "./ingest/ontologyCatalog";
export type {
  CatalogModuleEntry,
  StackPresetEntry,
} from "./ingest/ontologyCatalog";
export {
  dumpStack,
  loadStackFromString,
  saveStackToJson,
} from "./ingest/stackIo";
export type {
  DumpStackOptions,
  OntologyStackBundle,
  StackDumpFormat,
} from "./ingest/stackIo";
export {
  DEFAULT_MAX_BLANK_NODE_DEPTH,
  OGV_NAMESPACE,
  parseTurtleSubset,
  turtleLoader,
} from "./ingest/turtleLoader";

export {
  DEFAULT_LAYOUT_CONFIG,
  computePlaneThicknessBounds,
  computePlateElevations,
  computeSceneLayout,
  interpolatePlateElevations,
  routeEdgeBezier,
} from "./layout/plateTreeLayout";
export type {
  CloudLayoutMode,
  LayoutConfig,
  PlaneShape,
  PlaneThicknessBounds,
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
  BackdropMode,
  PointerToolMode,
  RendererAdapter,
  RendererCallbacks,
  RendererMetrics,
  RendererMountOptions,
  RendererThemeTokens,
} from "./scene/rendererAdapter";
