// src/lib/util/canvasEdit/adapters/pie.ts
//
// Pie chart adapter for canvasEdit.
//
// Pie syntax:
//   pie title Pets
//       "Dogs" : 386
//       "Cats" : 85
//       "Rats" : 15
//
// Each quoted data row is a "slice" node.
// Node IDs use a synthetic prefix: p_<lineNo> (1-indexed).
// No edges — this diagram has no graph/edge semantics.

import type {
  CanvasOp,
  DiagramAdapter,
  NodeEdgeIndex,
  NodeInfo,
  SourcePatch,
  SourceRange
} from '../types';
import { noopDom } from '../domAdapters';

// ---------------------------------------------------------------------------
// Internal structures
// ---------------------------------------------------------------------------

interface PieNodeMeta {
  /** 1-indexed source line where this row appears */
  lineNo: number;
  /** The numeric value part (as raw string) */
  value: string;
}

const metaMap = new WeakMap<NodeInfo, PieNodeMeta>();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isHeaderLine(line: string): boolean {
  return /^\s*pie\b/.test(line);
}

function isKeywordLine(line: string): boolean {
  return /^\s*(pie|title|showData)\b/.test(line);
}

/**
 * Parse a data row: `    "Label" : 386`
 * Returns { label, value } or null.
 */
function parseDataRow(line: string): { label: string; value: string } | null {
  const m = line.match(/^\s*"([^"]+)"\s*:\s*(\S+)/);
  if (!m) return null;
  return { label: m[1], value: m[2] };
}

/** Delete line `lineNo` (1-indexed) and its trailing newline */
function deleteLineRange(lineNo: number): SourceRange {
  return { endCol: 0, endLine: lineNo + 1, startCol: 0, startLine: lineNo };
}

function detectIndent(source: string): string {
  const lines = source.split('\n');
  for (const line of lines) {
    const m = line.match(/^(\s+)\S/);
    if (m) return m[1];
  }
  return '    ';
}

// ---------------------------------------------------------------------------
// extractIndex
// ---------------------------------------------------------------------------

function extractIndex(source: string): NodeEdgeIndex {
  const lines = source.split('\n');
  const nodes = new Map<string, NodeInfo>();

  let headerRange: SourceRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
  let lastNonEmptyLine = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    if (line.trim().length > 0) lastNonEmptyLine = lineNo;

    if (isHeaderLine(line)) {
      headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
      continue;
    }

    if (isKeywordLine(line)) continue;

    const row = parseDataRow(line);
    if (row) {
      const id = `p_${lineNo}`;
      const range: SourceRange = {
        endCol: line.length,
        endLine: lineNo,
        startCol: 0,
        startLine: lineNo
      };
      const node: NodeInfo = {
        declarationRange: range,
        id,
        label: row.label,
        referencedAtRanges: [],
        shape: 'slice'
      };
      nodes.set(id, node);
      metaMap.set(node, { lineNo, value: row.value });
    }
  }

  return {
    diagramHeaderRange: headerRange,
    edges: [],
    insertionPointLine: lastNonEmptyLine + 1,
    nodes
  };
}

// ---------------------------------------------------------------------------
// buildPatch
// ---------------------------------------------------------------------------

function buildPatch(source: string, op: CanvasOp): SourcePatch[] {
  // Unsupported ops
  if (
    op.type === 'addEdgeLabel' ||
    op.type === 'changeEdgeType' ||
    op.type === 'changeShape' ||
    op.type === 'createEdge' ||
    op.type === 'deleteEdge'
  ) {
    throw new Error(`pie adapter: op '${op.type}' not supported`);
  }

  const index = extractIndex(source);
  const lines = source.split('\n');
  const indent = detectIndent(source);

  switch (op.type) {
    // ------------------------------------------------------------------
    case 'createNodeAndEdge': {
      const label = op.newNodeLabel || 'New';
      const sourceEndsWithNewline = source.endsWith('\n');
      const trailingNewline = sourceEndsWithNewline ? '' : '\n';
      const lastLine = lines.length;
      const insertRange: SourceRange = sourceEndsWithNewline
        ? { endCol: 0, endLine: lastLine, startCol: 0, startLine: lastLine }
        : {
            endCol: lines[lastLine - 1].length,
            endLine: lastLine,
            startCol: lines[lastLine - 1].length,
            startLine: lastLine
          };
      return [
        {
          description: `createNodeAndEdge: append slice '${label}'`,
          range: insertRange,
          replacement: `${trailingNewline}${indent}"${label}" : 1`
        }
      ];
    }

    // ------------------------------------------------------------------
    case 'deleteNode': {
      const node = index.nodes.get(op.nodeId);
      if (!node) throw new Error(`deleteNode: nodeId '${op.nodeId}' not found`);

      const meta = metaMap.get(node);
      if (!meta) throw new Error(`deleteNode: no metadata for '${op.nodeId}'`);

      return [
        {
          description: `deleteNode: delete slice '${op.nodeId}'`,
          range: deleteLineRange(meta.lineNo),
          replacement: ''
        }
      ];
    }

    // ------------------------------------------------------------------
    case 'renameLabel': {
      const node = index.nodes.get(op.nodeId);
      if (!node) throw new Error(`renameLabel: nodeId '${op.nodeId}' not found`);

      const meta = metaMap.get(node);
      if (!meta) throw new Error(`renameLabel: no metadata for '${op.nodeId}'`);

      const lineText = lines[meta.lineNo - 1];
      // Replace only the quoted label portion
      const newLineText = lineText.replace(/^(\s*)"[^"]+"/, `$1"${op.newLabel}"`);

      return [
        {
          description: `renameLabel: slice '${op.nodeId}' -> '${op.newLabel}'`,
          range: {
            endCol: lineText.length,
            endLine: meta.lineNo,
            startCol: 0,
            startLine: meta.lineNo
          },
          replacement: newLineText
        }
      ];
    }

    default:
      throw new Error(`pie adapter: op '${(op as CanvasOp).type}' not implemented`);
  }
}

// ---------------------------------------------------------------------------
// Adapter export (keys in alphabetical order per sort-keys ESLint rule)
// ---------------------------------------------------------------------------

export const pieAdapter: DiagramAdapter = {
  buildPatch,

  canConnectArbitrary(): boolean {
    return false;
  },

  category: 'tree',

  diagramType: 'pie',
  dom: noopDom,

  extractIndex,

  getEdgeTypes() {
    return [];
  },

  getNodeShapes() {
    return [{ displayName: 'Slice', key: 'slice' }];
  }
};
