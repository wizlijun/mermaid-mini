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

// ---------------------------------------------------------------------------
// Internal parse structures
// ---------------------------------------------------------------------------

interface JourneyNodeMeta {
  /** 'section' | 'task' */
  kind: 'section' | 'task';
  /** 1-indexed source line where this node is declared */
  lineNo: number;
  /** For tasks: the id of the section node they belong to */
  sectionId?: string;
}

// We extend the basic NodeInfo with journey-specific metadata via a side map.
const metaMap = new WeakMap<NodeInfo, JourneyNodeMeta>();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Slugify a section name into a stable node id */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function isHeaderLine(line: string): boolean {
  return /^\s*journey\b/.test(line);
}

function isTitleLine(line: string): boolean {
  return /^\s*title\b/.test(line);
}

/** Returns section name or null */
function parseSectionLine(line: string): null | string {
  const m = line.match(/^\s*section\s+(.+?)\s*$/);
  return m ? m[1].trim() : null;
}

/**
 * Parse a task line: `  Make tea: 5: Me` or `  Do work: 1: Me, Cat`
 * Returns { label, score, actors } or null if it doesn't match.
 */
function parseTaskLine(line: string): { actors: string; label: string; score: string } | null {
  const trimmed = line.trim();
  // Must not start with a keyword
  if (/^(journey|title|section)\b/.test(trimmed)) return null;
  if (!trimmed.includes(':')) return null;
  const colonIdx = trimmed.indexOf(':');
  const label = trimmed.slice(0, colonIdx).trim();
  if (!label) return null;
  const rest = trimmed.slice(colonIdx + 1);
  const secondColon = rest.indexOf(':');
  let score: string;
  let actors: string;
  if (secondColon === -1) {
    score = rest.trim();
    actors = '';
  } else {
    score = rest.slice(0, secondColon).trim();
    actors = rest.slice(secondColon + 1).trim();
  }
  return { actors, label, score };
}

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
  const edges: EdgeInfo[] = [];
  const edgeCounts = new Map<string, number>();
  let headerRange: SourceRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
  let lastNonEmptyLine = 0;

  /** Id of the current section node (or '' for none) */
  let currentSectionId = '';

  function addNode(id: string, label: string, shape: string, lineNo: number): NodeInfo {
    const range: SourceRange = {
      endCol: lines[lineNo - 1].length,
      endLine: lineNo,
      startCol: 0,
      startLine: lineNo
    };
    const node: NodeInfo = {
      declarationRange: range,
      id,
      label,
      referencedAtRanges: [],
      shape
    };
    nodes.set(id, node);
    return node;
  }

  function addEdge(fromId: string, toId: string, lineNo: number, edgeType = 'tree'): void {
    const key = `${fromId}->${toId}`;
    const idx = edgeCounts.get(key) ?? 0;
    edgeCounts.set(key, idx + 1);
    const lineText = lines[lineNo - 1];
    edges.push({
      edgeId: `${key}#${idx}`,
      edgeType,
      fromId,
      label: null,
      lineRange: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
      toId
    });
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    if (line.trim().length > 0) lastNonEmptyLine = lineNo;

    if (isHeaderLine(line)) {
      headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
      continue;
    }

    if (isTitleLine(line)) continue;

    const sectionName = parseSectionLine(line);
    if (sectionName !== null) {
      const sectionId = slugify(sectionName);
      const node = addNode(sectionId, sectionName, 'section', lineNo);
      metaMap.set(node, { kind: 'section', lineNo });
      currentSectionId = sectionId;
      continue;
    }

    const taskParsed = parseTaskLine(line);
    if (taskParsed && line.trim().length > 0) {
      const { label } = taskParsed;
      const taskId = `t_${lineNo}`;

      const taskNode = addNode(taskId, label, 'task', lineNo);
      metaMap.set(taskNode, { kind: 'task', lineNo, sectionId: currentSectionId });

      if (currentSectionId) {
        addEdge(currentSectionId, taskId, lineNo);
      }

      continue;
    }
  }

  return {
    diagramHeaderRange: headerRange,
    edges,
    insertionPointLine: lastNonEmptyLine + 1,
    nodes
  };
}

// ---------------------------------------------------------------------------
// buildPatch helpers
// ---------------------------------------------------------------------------

function buildPatch(source: string, op: CanvasOp): SourcePatch[] {
  // Unsupported ops first
  if (
    op.type === 'addEdgeLabel' ||
    op.type === 'changeEdgeType' ||
    op.type === 'changeShape' ||
    op.type === 'createEdge' ||
    op.type === 'deleteEdge'
  ) {
    throw new Error(`userJourney adapter: op '${op.type}' not supported in userJourney`);
  }

  const index = extractIndex(source);
  const lines = source.split('\n');
  const indent = detectIndent(source);

  switch (op.type) {
    // ------------------------------------------------------------------
    case 'createNodeAndEdge': {
      const parentId = op.fromId;
      const parentNode = index.nodes.get(parentId);
      if (!parentNode) throw new Error(`createNodeAndEdge: parentId '${parentId}' not found`);

      const meta = metaMap.get(parentNode);
      const label = op.newNodeLabel || 'New task';

      if (meta?.kind === 'section') {
        // Find all task lines in this section and insert after the last one,
        // or directly after the section line if there are no tasks.
        const sectionLineNo = meta.lineNo;

        // Find the last task line belonging to this section
        let lastTaskLineNo = sectionLineNo;
        for (const [, node] of index.nodes) {
          const nm = metaMap.get(node);
          if (nm?.kind === 'task' && nm.sectionId === parentId) {
            if (nm.lineNo > lastTaskLineNo) lastTaskLineNo = nm.lineNo;
          }
        }

        // Insert after lastTaskLineNo
        const insertAfterLine = lastTaskLineNo;
        return [
          {
            description: `createNodeAndEdge: append task '${label}' to section '${parentId}'`,
            range: {
              endCol: 0,
              endLine: insertAfterLine + 1,
              startCol: 0,
              startLine: insertAfterLine + 1
            },
            replacement: `${indent}${indent}${label}: 3: Me\n`
          }
        ];
      }

      // Fallback: append at end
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
          description: `createNodeAndEdge: append '${label}'`,
          range: insertRange,
          replacement: `${trailingNewline}${indent}${indent}${label}: 3: Me\n`
        }
      ];
    }

    // ------------------------------------------------------------------
    case 'deleteNode': {
      const nodeId = op.nodeId;
      const node = index.nodes.get(nodeId);
      if (!node) throw new Error(`deleteNode: nodeId '${nodeId}' not found`);

      const meta = metaMap.get(node);

      if (meta?.kind === 'task') {
        // Delete the task line
        return [
          {
            description: `deleteNode: delete task line '${nodeId}'`,
            range: deleteLineRange(meta.lineNo),
            replacement: ''
          }
        ];
      }

      if (meta?.kind === 'section') {
        // Delete the section line and all task lines that belong to this section
        const sectionLineNo = meta.lineNo;
        const taskLineNos: number[] = [];
        for (const [, n] of index.nodes) {
          const nm = metaMap.get(n);
          if (nm?.kind === 'task' && nm.sectionId === nodeId) {
            taskLineNos.push(nm.lineNo);
          }
        }
        // Collect all line numbers to delete (descending for correct multi-patch order)
        const allLineNos = [sectionLineNo, ...taskLineNos].sort((a, b) => b - a);
        return allLineNos.map((ln) => ({
          description: `deleteNode: delete section '${nodeId}' — line ${ln}`,
          range: deleteLineRange(ln),
          replacement: ''
        }));
      }

      throw new Error(`deleteNode: unknown node kind for '${nodeId}'`);
    }

    // ------------------------------------------------------------------
    case 'renameLabel': {
      const nodeId = op.nodeId;
      const node = index.nodes.get(nodeId);
      if (!node) throw new Error(`renameLabel: nodeId '${nodeId}' not found`);

      const meta = metaMap.get(node);
      const newLabel = op.newLabel;

      if (meta?.kind === 'task') {
        // Rewrite the task label (text before first colon), preserving score+actors
        const lineNo = meta.lineNo;
        const lineText = lines[lineNo - 1];
        const colonIdx = lineText.indexOf(':');
        if (colonIdx === -1) throw new Error(`renameLabel: cannot parse task line`);
        const leadingWhitespace = lineText.match(/^(\s*)/)?.[1] ?? '';
        const rest = lineText.slice(colonIdx);
        return [
          {
            description: `renameLabel: task '${nodeId}' -> '${newLabel}'`,
            range: {
              endCol: lineText.length,
              endLine: lineNo,
              startCol: 0,
              startLine: lineNo
            },
            replacement: `${leadingWhitespace}${newLabel}${rest}`
          }
        ];
      }

      if (meta?.kind === 'section') {
        // Rewrite the section line
        const lineNo = meta.lineNo;
        const lineText = lines[lineNo - 1];
        const m = lineText.match(/^(\s*section\s+)(.+?)\s*$/);
        if (m) {
          return [
            {
              description: `renameLabel: section '${nodeId}' -> '${newLabel}'`,
              range: {
                endCol: lineText.length,
                endLine: lineNo,
                startCol: 0,
                startLine: lineNo
              },
              replacement: `${m[1]}${newLabel}`
            }
          ];
        }
        // Fallback
        const indentMatch = lineText.match(/^(\s*)/);
        const lineIndent = indentMatch ? indentMatch[1] : '';
        return [
          {
            description: `renameLabel: section '${nodeId}' -> '${newLabel}'`,
            range: {
              endCol: lineText.length,
              endLine: lineNo,
              startCol: 0,
              startLine: lineNo
            },
            replacement: `${lineIndent}section ${newLabel}`
          }
        ];
      }

      throw new Error(`renameLabel: unknown node kind for '${nodeId}'`);
    }

    default:
      throw new Error(`userJourney adapter: op '${(op as CanvasOp).type}' not implemented`);
  }
}

// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------

export const userJourneyAdapter: DiagramAdapter = {
  buildPatch,

  canConnectArbitrary() {
    return false;
  },

  category: 'tree',

  diagramType: 'journey',
  dom: flowchartLikeDom,

  extractIndex,

  getAddChildOp(parentId: string): CanvasOp {
    return {
      fromId: parentId,
      newNodeId: `${parentId}__new`,
      newNodeLabel: 'New task',
      newNodeShape: 'task',
      type: 'createNodeAndEdge'
    };
  },

  getEdgeTypes() {
    return [{ displayName: 'Group', key: 'tree', syntax: 'indent' }];
  },

  getNodeShapes() {
    return [
      { displayName: 'Section', key: 'section' },
      { displayName: 'Task', key: 'task' }
    ];
  }
};
