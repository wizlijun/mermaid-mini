import type {
  CanvasOp,
  DiagramAdapter,
  EdgeInfo,
  NodeEdgeIndex,
  NodeInfo,
  SourcePatch,
  SourceRange
} from '../types';
import { flowchartLikeDom } from '../domAdapters';

function isCommentLine(line: string): boolean {
  return /^\s*%%/.test(line);
}

function isHeaderLine(line: string): boolean {
  return /^\s*architecture(?:-beta)?\b/.test(line);
}

// Matches: (service|group|junction) id [(icon)[(label)]] [in parentId]
const DECLARATION_RE =
  /^\s*(service|group|junction)\s+([\w-]+)(?:\(([^)]*)\)(?:\[([^\]]*)\])?)?(?:\s+in\s+([\w-]+))?\s*$/;

// Matches port-based edges: fromId:port arrow port:toId
const EDGE_RE = /^\s*([\w-]+):([TBLR])\s*(--|-->|<-->|---)\s*([TBLR]):([\w-]+)\s*$/;

const ARROW_TO_TYPE: Record<string, string> = {
  '--': 'line',
  '-->': 'arrow',
  '<-->': 'bidirectional'
};

const TYPE_TO_ARROW: Record<string, string> = {
  arrow: '-->',
  bidirectional: '<-->',
  line: '--'
};

function deleteLineRange(line: number): SourceRange {
  return { endCol: 0, endLine: line + 1, startCol: 0, startLine: line };
}

function detectIndent(source: string, headerLineNo: number): string {
  const lines = source.split('\n');
  for (let i = headerLineNo; i < lines.length; i++) {
    const m = lines[i].match(/^(\s+)\S/);
    if (m) return m[1];
  }
  return '    ';
}

interface ParsedDeclaration {
  icon: string | null;
  id: string;
  kind: 'group' | 'junction' | 'service';
  label: string | null;
  parentGroup: string | null;
}

function parseDeclaration(line: string): ParsedDeclaration | null {
  const m = line.match(DECLARATION_RE);
  if (!m) return null;
  return {
    icon: m[3] ?? null,
    id: m[2],
    kind: m[1] as 'group' | 'junction' | 'service',
    label: m[4] ?? null,
    parentGroup: m[5] ?? null
  };
}

interface ParsedEdge {
  arrow: string;
  edgeType: string;
  fromId: string;
  fromPort: string;
  toId: string;
  toPort: string;
}

function parseEdge(line: string): ParsedEdge | null {
  const m = line.match(EDGE_RE);
  if (!m) return null;
  const arrow = m[3];
  return {
    arrow,
    edgeType: ARROW_TO_TYPE[arrow] ?? 'line',
    fromId: m[1],
    fromPort: m[2],
    toId: m[5],
    toPort: m[4]
  };
}

export const architectureAdapter: DiagramAdapter = {
  buildPatch(source: string, op: CanvasOp): SourcePatch[] {
    const index = this.extractIndex(source);
    const indent = detectIndent(source, index.diagramHeaderRange.startLine);
    const lines = source.split('\n');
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

    switch (op.type) {
      case 'createEdge': {
        return [
          {
            description: `createEdge ${op.fromId}->${op.toId}`,
            range: insertRange,
            replacement: `${trailingNewline}${indent}${op.fromId}:R --> L:${op.toId}\n`
          }
        ];
      }
      case 'createNodeAndEdge': {
        const icon = op.newNodeShape || 'server';
        return [
          {
            description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
            range: insertRange,
            replacement:
              `${trailingNewline}` +
              `${indent}service ${op.newNodeId}(${icon})[${op.newNodeLabel}]\n` +
              `${indent}${op.fromId}:R --> L:${op.newNodeId}\n`
          }
        ];
      }
      case 'deleteEdge': {
        const edge = index.edges.find((e) => e.edgeId === op.edgeId);
        if (!edge) throw new Error(`deleteEdge: edgeId ${op.edgeId} not found`);
        return [
          {
            description: `deleteEdge ${op.edgeId}`,
            range: deleteLineRange(edge.lineRange.startLine),
            replacement: ''
          }
        ];
      }
      case 'deleteNode': {
        const node = index.nodes.get(op.nodeId);
        if (!node) throw new Error(`deleteNode: nodeId ${op.nodeId} not found`);
        const linesToDelete = new Set<number>();
        linesToDelete.add(node.declarationRange.startLine);
        for (const r of node.referencedAtRanges) linesToDelete.add(r.startLine);
        for (const e of index.edges) {
          if (e.fromId === op.nodeId || e.toId === op.nodeId) {
            linesToDelete.add(e.lineRange.startLine);
          }
        }
        return [...linesToDelete]
          .sort((a, b) => b - a)
          .map((ln) => ({
            description: `deleteNode ${op.nodeId} — line ${ln}`,
            range: deleteLineRange(ln),
            replacement: ''
          }));
      }
      case 'renameLabel': {
        const node = index.nodes.get(op.nodeId);
        if (!node) throw new Error(`renameLabel: nodeId ${op.nodeId} not found`);
        const lineText = lines[node.declarationRange.startLine - 1];
        // Replace [label] substring; if none exists, append it
        const newLineText = lineText.includes('[')
          ? lineText.replace(/\[[^\]]*\]/, `[${op.newLabel}]`)
          : lineText.trimEnd() + `[${op.newLabel}]`;
        return [
          {
            description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
            range: {
              endCol: lineText.length,
              endLine: node.declarationRange.startLine,
              startCol: 0,
              startLine: node.declarationRange.startLine
            },
            replacement: newLineText
          }
        ];
      }
      case 'changeShape': {
        const node = index.nodes.get(op.nodeId);
        if (!node) throw new Error(`changeShape: nodeId ${op.nodeId} not found`);
        const lineText = lines[node.declarationRange.startLine - 1];
        // Replace (icon) substring; if none, append before any [label]
        const newLineText = lineText.includes('(')
          ? lineText.replace(/\([^)]*\)/, `(${op.newShape})`)
          : lineText
              .replace(/(\[[^\]]*\])/, `(${op.newShape})$1`)
              .replace(/([\w-]+)\s*$/, `$1(${op.newShape})`);
        return [
          {
            description: `changeShape ${op.nodeId} -> ${op.newShape}`,
            range: {
              endCol: lineText.length,
              endLine: node.declarationRange.startLine,
              startCol: 0,
              startLine: node.declarationRange.startLine
            },
            replacement: newLineText
          }
        ];
      }
      case 'changeEdgeType': {
        const edge = index.edges.find((e) => e.edgeId === op.edgeId);
        if (!edge) throw new Error(`changeEdgeType: edgeId ${op.edgeId} not found`);
        const newArrow = TYPE_TO_ARROW[op.newType];
        if (!newArrow) throw new Error(`changeEdgeType: unknown edge type ${op.newType}`);
        const lineText = lines[edge.lineRange.startLine - 1];
        const arrowMatch = lineText.match(/<-->|-->|--|---/);
        if (!arrowMatch || arrowMatch.index === undefined) {
          throw new Error(`changeEdgeType: no arrow found on edge line`);
        }
        const startCol = arrowMatch.index;
        const endCol = startCol + arrowMatch[0].length;
        return [
          {
            description: `changeEdgeType ${op.edgeId} -> ${op.newType}`,
            range: {
              endCol,
              endLine: edge.lineRange.startLine,
              startCol,
              startLine: edge.lineRange.startLine
            },
            replacement: newArrow
          }
        ];
      }
      case 'addEdgeLabel':
        throw new Error('edge labels not supported in architecture');
      default:
        throw new Error(`architectureAdapter: op '${(op as CanvasOp).type}' not implemented yet`);
    }
  },

  category: 'graph',
  diagramType: 'architecture',
  dom: flowchartLikeDom,

  extractIndex(source: string): NodeEdgeIndex {
    const lines = source.split('\n');
    const nodes = new Map<string, NodeInfo>();
    const edges: EdgeInfo[] = [];
    const edgeCounts = new Map<string, number>();
    let headerRange: SourceRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
    let lastNonEmptyLine = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNo = i + 1;
      if (line.trim().length > 0) lastNonEmptyLine = lineNo;
      if (isCommentLine(line)) continue;
      if (isHeaderLine(line)) {
        headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
        continue;
      }

      // Try declaration first
      const decl = parseDeclaration(line);
      if (decl) {
        const range: SourceRange = {
          endCol: line.length,
          endLine: lineNo,
          startCol: 0,
          startLine: lineNo
        };
        if (!nodes.has(decl.id)) {
          nodes.set(decl.id, {
            declarationRange: range,
            id: decl.id,
            label: decl.label ?? decl.id,
            referencedAtRanges: [],
            shape: decl.icon ?? 'server'
          });
        }
        continue;
      }

      // Try edge
      const edge = parseEdge(line);
      if (edge) {
        // Register bare node refs if not already declared
        for (const id of [edge.fromId, edge.toId]) {
          if (!nodes.has(id)) {
            const idIdx = line.indexOf(id);
            const range: SourceRange = {
              endCol: idIdx + id.length,
              endLine: lineNo,
              startCol: idIdx,
              startLine: lineNo
            };
            nodes.set(id, {
              declarationRange: range,
              id,
              label: id,
              referencedAtRanges: [],
              shape: 'server'
            });
          }
        }

        const key = `${edge.fromId}->${edge.toId}`;
        const idx = edgeCounts.get(key) ?? 0;
        edgeCounts.set(key, idx + 1);
        edges.push({
          edgeId: `${key}#${idx}`,
          edgeType: edge.edgeType,
          fromId: edge.fromId,
          label: null,
          lineRange: { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo },
          toId: edge.toId
        });
      }
    }

    return {
      diagramHeaderRange: headerRange,
      edges,
      insertionPointLine: lastNonEmptyLine + 1,
      nodes
    };
  },

  getEdgeTypes() {
    return [
      { displayName: 'Arrow', key: 'arrow', syntax: '-->' },
      { displayName: 'Bidirectional', key: 'bidirectional', syntax: '<-->' },
      { displayName: 'Line', key: 'line', syntax: '--' }
    ];
  },

  getNodeShapes() {
    return [
      { displayName: 'Cloud', key: 'cloud' },
      { displayName: 'Database', key: 'database' },
      { displayName: 'Disk', key: 'disk' },
      { displayName: 'Internet', key: 'internet' },
      { displayName: 'Server', key: 'server' }
    ];
  }
};
