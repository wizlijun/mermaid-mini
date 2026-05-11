// src/lib/util/canvasEdit/types.ts

export interface DomAdapter {
  /** CSS selector for finding all node elements in the SVG */
  nodeSelector: string;
  /** CSS selector for finding all edge elements — null if this diagram has no edges */
  edgeSelector: string | null;
  /**
   * Given an SVG element (typically a node group or one of its descendants
   * after closest() walk-up), return the user-level node id or null.
   */
  extractNodeId(el: Element): string | null;
  /**
   * Given an SVG element matching edgeSelector, return the user-level edge id
   * ('fromId->toId#index') or null. Should return null if edgeSelector is null.
   */
  extractEdgeId(el: Element): string | null;
}

export interface SourceRange {
  startLine: number; // 1-indexed
  endLine: number; // 1-indexed, inclusive
  startCol: number; // 0-indexed
  endCol: number; // 0-indexed, exclusive
}

export interface SourcePatch {
  range: SourceRange;
  replacement: string;
  description: string;
}

export type ShapeKey = string; // adapter-defined, e.g. 'rect' | 'round' | 'diamond' for flowchart
export type EdgeTypeKey = string; // adapter-defined, e.g. 'arrow' | 'dotted' | 'thick'

export interface NodeInfo {
  id: string;
  label: string;
  shape: ShapeKey;
  declarationRange: SourceRange;
  referencedAtRanges: SourceRange[];
}

export interface EdgeInfo {
  edgeId: string; // format: "fromId->toId#index"
  fromId: string;
  toId: string;
  edgeType: EdgeTypeKey;
  label: string | null;
  lineRange: SourceRange;
}

export interface NodeEdgeIndex {
  nodes: Map<string, NodeInfo>;
  edges: EdgeInfo[];
  diagramHeaderRange: SourceRange;
  insertionPointLine: number; // 1-indexed line where new content should be appended
}

export type CanvasOp =
  | { type: 'createEdge'; fromId: string; toId: string }
  | {
      type: 'createNodeAndEdge';
      fromId: string;
      newNodeId: string;
      newNodeLabel: string;
      newNodeShape: ShapeKey;
    }
  | { type: 'deleteNode'; nodeId: string }
  | { type: 'deleteEdge'; edgeId: string }
  | { type: 'renameLabel'; nodeId: string; newLabel: string }
  | { type: 'changeShape'; nodeId: string; newShape: ShapeKey }
  | { type: 'changeEdgeType'; edgeId: string; newType: EdgeTypeKey }
  | { type: 'addEdgeLabel'; edgeId: string; label: string };

export interface ShapeOption {
  key: ShapeKey;
  displayName: string;
  iconHint?: string; // optional icon identifier for the shape menu
}

export interface EdgeTypeOption {
  key: EdgeTypeKey;
  displayName: string;
  syntax: string; // e.g. '-->', '-.->', '==>' for display
}

export type DiagramCategory = 'graph' | 'tree' | 'sequence';

export interface DiagramAdapter {
  diagramType: string; // matches mermaid's detected diagramType
  category: DiagramCategory;
  extractIndex(source: string): NodeEdgeIndex;
  buildPatch(source: string, op: CanvasOp): SourcePatch[];
  getNodeShapes(): ShapeOption[];
  getEdgeTypes(): EdgeTypeOption[];

  // v2/v3 hooks (optional)
  canConnectArbitrary?(): boolean;
  getAddChildOp?(parentId: string): CanvasOp;

  /** Optional DOM hit-testing contract. Defaults to flowchart-like DOM when omitted. */
  dom?: DomAdapter;

  /**
   * Optional intelligent click interpreter for diagrams whose rendered text is
   * a COMPUTED display value (e.g. pie's "82%" → calculated from source's `: 386`).
   * Given the clicked SVG element, the visible text, and the current source,
   * return the actual substring in `source` to edit, plus its default new
   * value. Return null to fall back to plain visible-text replacement.
   */
  interpretClickedText?(
    el: Element,
    visibleText: string,
    source: string
  ): {
    oldText: string;
    defaultNewText: string;
  } | null;
}
