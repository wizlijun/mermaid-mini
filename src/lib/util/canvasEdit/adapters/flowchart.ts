import type { DiagramAdapter, NodeEdgeIndex, NodeInfo, SourceRange } from '../types';

// Order matters: longer delimiters before shorter ones to avoid mis-matching.
const SHAPE_DELIMITERS: { open: string; close: string; shape: string }[] = [
  { open: '([', close: '])', shape: 'stadium' },
  { open: '[[', close: ']]', shape: 'subroutine' },
  { open: '[(', close: ')]', shape: 'cylinder' },
  { open: '((', close: '))', shape: 'circle' },
  { open: '{{', close: '}}', shape: 'hexagon' },
  { open: '[', close: ']', shape: 'rect' },
  { open: '(', close: ')', shape: 'round' },
  { open: '{', close: '}', shape: 'diamond' },
  { open: '>', close: ']', shape: 'asymmetric' }
];

const ID_PATTERN = /[A-Za-z_][\w-]*/;

function isCommentLine(line: string): boolean {
  return /^\s*%%/.test(line);
}

function isHeaderLine(line: string): boolean {
  return /^\s*(flowchart|graph)\b/.test(line);
}

interface ParsedNodeRef {
  endCol: number;
  id: string;
  label: string | null;
  shape: string | null;
  startCol: number;
}

function parseNodeRefsInLine(line: string): ParsedNodeRef[] {
  const refs: ParsedNodeRef[] = [];
  let i = 0;
  while (i < line.length) {
    const tail = line.slice(i);
    const idMatch = tail.match(ID_PATTERN);
    if (!idMatch || idMatch.index !== 0) {
      i++;
      continue;
    }
    const id = idMatch[0];
    const idEnd = i + id.length;
    const afterId = line.slice(idEnd);

    let label: string | null = null;
    let shape: string | null = null;
    let endCol = idEnd;

    for (const { open, close, shape: sh } of SHAPE_DELIMITERS) {
      if (afterId.startsWith(open)) {
        const closeIdx = afterId.indexOf(close, open.length);
        if (closeIdx !== -1) {
          label = afterId.slice(open.length, closeIdx);
          shape = sh;
          endCol = idEnd + closeIdx + close.length;
          break;
        }
      }
    }

    refs.push({ endCol, id, label, shape, startCol: i });
    i = endCol;
    while (i < line.length && !/[A-Za-z_]/.test(line[i])) i++;
  }
  return refs;
}

export const flowchartAdapter: DiagramAdapter = {
  buildPatch(): never {
    throw new Error('Not implemented yet — see Task 5+');
  },

  category: 'graph',
  diagramType: 'flowchart-v2',

  extractIndex(source: string): NodeEdgeIndex {
    const lines = source.split('\n');
    const nodes = new Map<string, NodeInfo>();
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

      const refs = parseNodeRefsInLine(line);
      for (const ref of refs) {
        const range: SourceRange = {
          endCol: ref.endCol,
          endLine: lineNo,
          startCol: ref.startCol,
          startLine: lineNo
        };
        const existing = nodes.get(ref.id);
        if (!existing) {
          nodes.set(ref.id, {
            declarationRange: range,
            id: ref.id,
            label: ref.label ?? ref.id,
            referencedAtRanges: [],
            shape: ref.shape ?? 'rect'
          });
        } else if (ref.label !== null && existing.label === existing.id) {
          existing.label = ref.label;
          existing.shape = ref.shape ?? existing.shape;
          existing.referencedAtRanges.push(existing.declarationRange);
          existing.declarationRange = range;
        } else {
          existing.referencedAtRanges.push(range);
        }
      }
    }

    return {
      diagramHeaderRange: headerRange,
      edges: [],
      insertionPointLine: lastNonEmptyLine + 1,
      nodes
    };
  },

  getEdgeTypes() {
    return [];
  },

  getNodeShapes() {
    return [];
  }
};
