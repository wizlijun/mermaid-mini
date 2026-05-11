// src/lib/util/canvasEdit/adapters/radar.ts
//
// Radar chart adapter for canvasEdit.
//
// Radar syntax:
//   radar
//       title Strength chart
//       "Speed" : 80
//       "Power" : 90
//       "Stamina" : 70
//
// Each quoted data row is an "axis" node.
// Node IDs use a synthetic prefix: r_<lineNo> (1-indexed).
// No edges — this diagram has no graph/edge semantics.
import { noopDom } from '../domAdapters';
const metaMap = new WeakMap();
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*radar\b/.test(line);
}
function isKeywordLine(line) {
    return /^\s*(radar|title)\b/.test(line);
}
/**
 * Parse a data row: `    "Label" : 80`
 * Returns { label, value } or null.
 */
function parseDataRow(line) {
    const m = line.match(/^\s*"([^"]+)"\s*:\s*(\S+)/);
    if (!m)
        return null;
    return { label: m[1], value: m[2] };
}
/** Delete line `lineNo` (1-indexed) and its trailing newline */
function deleteLineRange(lineNo) {
    return { endCol: 0, endLine: lineNo + 1, startCol: 0, startLine: lineNo };
}
function detectIndent(source) {
    const lines = source.split('\n');
    for (const line of lines) {
        const m = line.match(/^(\s+)\S/);
        if (m)
            return m[1];
    }
    return '    ';
}
// ---------------------------------------------------------------------------
// extractIndex
// ---------------------------------------------------------------------------
function extractIndex(source) {
    const lines = source.split('\n');
    const nodes = new Map();
    let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
    let lastNonEmptyLine = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNo = i + 1;
        if (line.trim().length > 0)
            lastNonEmptyLine = lineNo;
        if (isHeaderLine(line)) {
            headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
            continue;
        }
        if (isKeywordLine(line))
            continue;
        const row = parseDataRow(line);
        if (row) {
            const id = `r_${lineNo}`;
            const range = {
                endCol: line.length,
                endLine: lineNo,
                startCol: 0,
                startLine: lineNo
            };
            const node = {
                declarationRange: range,
                id,
                label: row.label,
                referencedAtRanges: [],
                shape: 'axis'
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
function buildPatch(source, op) {
    // Unsupported ops
    if (op.type === 'addEdgeLabel' ||
        op.type === 'changeEdgeType' ||
        op.type === 'changeShape' ||
        op.type === 'createEdge' ||
        op.type === 'deleteEdge') {
        throw new Error(`radar adapter: op '${op.type}' not supported`);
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
            const insertRange = sourceEndsWithNewline
                ? { endCol: 0, endLine: lastLine, startCol: 0, startLine: lastLine }
                : {
                    endCol: lines[lastLine - 1].length,
                    endLine: lastLine,
                    startCol: lines[lastLine - 1].length,
                    startLine: lastLine
                };
            return [
                {
                    description: `createNodeAndEdge: append axis '${label}'`,
                    range: insertRange,
                    replacement: `${trailingNewline}${indent}"${label}" : 1`
                }
            ];
        }
        // ------------------------------------------------------------------
        case 'deleteNode': {
            const node = index.nodes.get(op.nodeId);
            if (!node)
                throw new Error(`deleteNode: nodeId '${op.nodeId}' not found`);
            const meta = metaMap.get(node);
            if (!meta)
                throw new Error(`deleteNode: no metadata for '${op.nodeId}'`);
            return [
                {
                    description: `deleteNode: delete axis '${op.nodeId}'`,
                    range: deleteLineRange(meta.lineNo),
                    replacement: ''
                }
            ];
        }
        // ------------------------------------------------------------------
        case 'renameLabel': {
            const node = index.nodes.get(op.nodeId);
            if (!node)
                throw new Error(`renameLabel: nodeId '${op.nodeId}' not found`);
            const meta = metaMap.get(node);
            if (!meta)
                throw new Error(`renameLabel: no metadata for '${op.nodeId}'`);
            const lineText = lines[meta.lineNo - 1];
            // Replace only the quoted label portion
            const newLineText = lineText.replace(/^(\s*)"[^"]+"/, `$1"${op.newLabel}"`);
            return [
                {
                    description: `renameLabel: axis '${op.nodeId}' -> '${op.newLabel}'`,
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
            throw new Error(`radar adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export (keys in alphabetical order per sort-keys ESLint rule)
// ---------------------------------------------------------------------------
export const radarAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'radar',
    dom: noopDom,
    extractIndex,
    getEdgeTypes() {
        return [];
    },
    getNodeShapes() {
        return [{ displayName: 'Axis', key: 'axis' }];
    }
};
