export { getAdapterFor, listSupportedDiagramTypes } from './adapters/registry';
export {
  flowchartLikeDom,
  gitGraphDom,
  noopDom,
  sankeyDom,
  sequenceLikeDom,
  wardleyDom
} from './domAdapters';
export {
  canvasEditStore,
  createCanvasEditStore,
  type AnchorSide,
  type CanvasEditState,
  type CanvasEditStore,
  type DragInfo,
  type DragState,
  type Selection,
  type SelectionItem
} from './canvasEditStore';
export { handleDragRelease, type HandleDragReleaseArgs } from './orchestrator';
export { applyPatches } from './sourcePatch';
export {
  getEdgeBoundingRect,
  getEdgeMidpoint,
  getNodeBoundingRect,
  type ViewportRect
} from './svgGeometry';
export {
  extractEdgeIdFromSvgElement,
  extractNodeIdFromSvgElement,
  findEdgeIdAtPoint,
  findNodeElements,
  findNodeIdAtPoint,
  getNodeAnchors,
  type AnchorPosition
} from './svgHelpers';
export type {
  CanvasOp,
  DiagramAdapter,
  DomAdapter,
  EdgeInfo,
  EdgeTypeKey,
  EdgeTypeOption,
  NodeEdgeIndex,
  NodeInfo,
  ShapeKey,
  ShapeOption,
  SourcePatch,
  SourceRange
} from './types';
