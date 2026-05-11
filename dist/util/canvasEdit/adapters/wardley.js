// src/lib/util/canvasEdit/adapters/wardley.ts
//
// Wardley map adapter for canvasEdit.
//
// Wardley syntax (mermaid 11):
//   wardley
//   title Tea Shop
//   component customer [0.79, 0.94]
//   component cup of tea [0.7, 0.69]
//   customer -> cup of tea
//
// Nodes:  `component NAME [x, y]`  — id = NAME (spaces preserved), label = NAME
// Edges:  `from -> to`             — direct arrow between component names
// Keywords: wardley, title, component, note
import { wardleyDom } from '../domAdapters';
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*wardley\b/.test(line);
}
function isKeyword(trimmed) {
    return /^(wardley|title|note)\b/.test(trimmed);
}
/** Parse `component NAME [x, y]`. Returns { name } or null. */
function parseComponentLine(line) {
    const m = line.match(/^\s*component\s+(.+?)\s*\[[\d.,\s]+\]/);
    if (!m)
        return null;
    return { name: m[1].trim() };
}
/** Parse `from -> to`. Returns { from, to } or null. */
function parseEdgeLine(line) {
    // Must NOT be a component or keyword line
    const trimmed = line.trim();
    if (!trimmed || isKeyword(trimmed) || /^component\b/.test(trimmed))
        return null;
    const m = trimmed.match(/^(.+?)\s*->\s*(.+)$/);
    if (!m)
        return null;
    return { from: m[1].trim(), to: m[2].trim() };
}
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
    const edges = [];
    const edgeCounts = new Map();
    let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
    let lastNonEmptyLine = 0;
    // First pass: collect component nodes
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNo = i + 1;
        if (line.trim().length > 0)
            lastNonEmptyLine = lineNo;
        if (isHeaderLine(line)) {
            headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
            continue;
        }
        const comp = parseComponentLine(line);
        if (comp !== null) {
            const id = comp.name;
            const node = {
                declarationRange: {
                    endCol: line.length,
                    endLine: lineNo,
                    startCol: 0,
                    startLine: lineNo
                },
                id,
                label: comp.name,
                referencedAtRanges: [],
                shape: 'component'
            };
            nodes.set(id, node);
        }
    }
    // Second pass: collect edges (component ids now known)
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNo = i + 1;
        const edgeParsed = parseEdgeLine(line);
        if (edgeParsed !== null) {
            const { from, to } = edgeParsed;
            // Only create edges between known components
            if (nodes.has(from) && nodes.has(to)) {
                const key = `${from}->${to}`;
                const idx = edgeCounts.get(key) ?? 0;
                edgeCounts.set(key, idx + 1);
                edges.push({
                    edgeId: `${key}#${idx}`,
                    edgeType: 'link',
                    fromId: from,
                    label: null,
                    lineRange: {
                        endCol: line.length,
                        endLine: lineNo,
                        startCol: 0,
                        startLine: lineNo
                    },
                    toId: to
                });
            }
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
// buildPatch
// ---------------------------------------------------------------------------
function buildPatch(source, op) {
    if (op.type === 'addEdgeLabel' || op.type === 'changeEdgeType' || op.type === 'changeShape') {
        throw new Error(`wardley adapter: op '${op.type}' not supported`);
    }
    const lines = source.split('\n');
    const lastLine = lines.length;
    const indent = detectIndent(source);
    switch (op.type) {
        // -----------------------------------------------------------------------
        case 'createNodeAndEdge': {
            const newId = op.newNodeId || 'newComponent';
            const label = op.newNodeLabel || newId;
            const fromId = op.fromId;
            const sourceEndsWithNewline = source.endsWith('\n');
            const trailingNewline = sourceEndsWithNewline ? '' : '\n';
            const insertRange = sourceEndsWithNewline
                ? { endCol: 0, endLine: lastLine, startCol: 0, startLine: lastLine }
                : {
                    endCol: lines[lastLine - 1].length,
                    endLine: lastLine,
                    startCol: lines[lastLine - 1].length,
                    startLine: lastLine
                };
            // Append component declaration + edge from parent
            const componentLine = `${indent}component ${label} [0.5, 0.5]`;
            const edgeLine = fromId ? `${indent}${fromId} -> ${label}` : '';
            const addition = edgeLine
                ? `${trailingNewline}${componentLine}\n${edgeLine}\n`
                : `${trailingNewline}${componentLine}\n`;
            return [
                {
                    description: `createNodeAndEdge: append wardley component '${label}'`,
                    range: insertRange,
                    replacement: addition
                }
            ];
        }
        // -----------------------------------------------------------------------
        case 'createEdge': {
            const { fromId, toId } = op;
            const index = extractIndex(source);
            if (!index.nodes.has(fromId))
                throw new Error(`wardley adapter createEdge: fromId '${fromId}' not found`);
            if (!index.nodes.has(toId))
                throw new Error(`wardley adapter createEdge: toId '${toId}' not found`);
            const sourceEndsWithNewline = source.endsWith('\n');
            const trailingNewline = sourceEndsWithNewline ? '' : '\n';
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
                    description: `createEdge: ${fromId} -> ${toId}`,
                    range: insertRange,
                    replacement: `${trailingNewline}${indent}${fromId} -> ${toId}\n`
                }
            ];
        }
        // -----------------------------------------------------------------------
        case 'deleteNode': {
            const nodeId = op.nodeId;
            const index = extractIndex(source);
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`wardley adapter deleteNode: nodeId '${nodeId}' not found`);
            const componentLineNo = node.declarationRange.startLine;
            // Find all edge lines referencing this component (as source or target)
            const edgeLineNos = [];
            for (const edge of index.edges) {
                if (edge.fromId === nodeId || edge.toId === nodeId) {
                    edgeLineNos.push(edge.lineRange.startLine);
                }
            }
            // Delete in descending order to preserve line numbers
            const allLineNos = [componentLineNo, ...edgeLineNos].sort((a, b) => b - a);
            const seen = new Set();
            const patches = [];
            for (const lineNo of allLineNos) {
                if (seen.has(lineNo))
                    continue;
                seen.add(lineNo);
                patches.push({
                    description: `deleteNode: remove wardley component '${nodeId}' — line ${lineNo}`,
                    range: deleteLineRange(lineNo),
                    replacement: ''
                });
            }
            return patches;
        }
        // -----------------------------------------------------------------------
        case 'deleteEdge': {
            const edgeId = op.edgeId;
            const index = extractIndex(source);
            const edge = index.edges.find((e) => e.edgeId === edgeId);
            if (!edge)
                throw new Error(`wardley adapter deleteEdge: edgeId '${edgeId}' not found`);
            return [
                {
                    description: `deleteEdge: remove '${edgeId}'`,
                    range: deleteLineRange(edge.lineRange.startLine),
                    replacement: ''
                }
            ];
        }
        // -----------------------------------------------------------------------
        case 'renameLabel': {
            const nodeId = op.nodeId;
            const index = extractIndex(source);
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`wardley adapter renameLabel: nodeId '${nodeId}' not found`);
            const lineNo = node.declarationRange.startLine;
            const lineText = lines[lineNo - 1];
            // Replace name between `component ` and ` [`
            const newLine = lineText.replace(/^(\s*component\s+)(.+?)(\s*\[)/, `$1${op.newLabel}$3`);
            return [
                {
                    description: `renameLabel: wardley component '${nodeId}' -> '${op.newLabel}'`,
                    range: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                    replacement: newLine
                }
            ];
        }
        default:
            throw new Error(`wardley adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------
export const wardleyAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return true;
    },
    category: 'graph',
    diagramType: 'wardley',
    dom: wardleyDom,
    extractIndex,
    getEdgeTypes() {
        return [{ displayName: 'Link', key: 'link', syntax: '->' }];
    },
    getNodeShapes() {
        return [{ displayName: 'Component', key: 'component' }];
    }
};
