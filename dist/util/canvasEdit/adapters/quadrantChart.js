import { noopDom } from '../domAdapters';
const metaMap = new WeakMap();
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const KEYWORDS = new Set(['quadrantChart', 'title', 'x-axis', 'y-axis']);
function isHeaderLine(line) {
    return /^\s*quadrantChart\b/.test(line);
}
function isKeywordLine(line) {
    const trimmed = line.trim();
    return KEYWORDS.has(trimmed.split(/\s+/)[0]) || /^\s*quadrantChart\b/.test(line);
}
/**
 * Parse a quadrant label line: `quadrant-N text`
 * Returns { n, text } or null.
 */
function parseQuadrantLine(line) {
    const m = line.match(/^\s*quadrant-([1-4])\s+(.+)$/);
    if (!m)
        return null;
    return { n: parseInt(m[1], 10), text: m[2].trim() };
}
/**
 * Parse a data point line: `  Name: [x, y]`
 * Returns { name } or null.
 */
function parseDataPointLine(line) {
    // Must match: optional indent, name (no colon), colon, space, [x, y]
    const m = line.match(/^\s*([^:]+):\s*\[\s*[\d.]+\s*,\s*[\d.]+\s*\]\s*$/);
    if (!m)
        return null;
    // Exclude keyword lines that happen to contain a colon (e.g. x-axis)
    const trimmed = line.trim();
    if (KEYWORDS.has(trimmed.split(/[\s:]/)[0]))
        return null;
    return { name: m[1].trim() };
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
    let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
    let lastNonEmptyLine = 0;
    function addNode(id, label, shape, lineNo, meta) {
        const lineText = lines[lineNo - 1];
        const range = {
            endCol: lineText.length,
            endLine: lineNo,
            startCol: 0,
            startLine: lineNo
        };
        const node = {
            declarationRange: range,
            id,
            label,
            referencedAtRanges: [],
            shape
        };
        nodes.set(id, node);
        metaMap.set(node, meta);
        return node;
    }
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
        const quadrantParsed = parseQuadrantLine(line);
        if (quadrantParsed !== null) {
            const { n, text } = quadrantParsed;
            const id = `q${n}`;
            addNode(id, text, 'quadrant', lineNo, { kind: 'quadrant', lineNo, quadrantN: n });
            continue;
        }
        const dpParsed = parseDataPointLine(line);
        if (dpParsed !== null) {
            const id = `dp_${lineNo}`;
            addNode(id, dpParsed.name, 'datapoint', lineNo, { kind: 'datapoint', lineNo });
            continue;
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
    if (op.type === 'addEdgeLabel' ||
        op.type === 'changeEdgeType' ||
        op.type === 'changeShape' ||
        op.type === 'createEdge' ||
        op.type === 'deleteEdge') {
        throw new Error(`quadrantChart adapter: op '${op.type}' not supported`);
    }
    const index = extractIndex(source);
    const lines = source.split('\n');
    const indent = detectIndent(source);
    switch (op.type) {
        // ------------------------------------------------------------------
        case 'createNodeAndEdge': {
            // Append a new data point at the end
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
                    description: 'createNodeAndEdge: append new data point',
                    range: insertRange,
                    replacement: `${trailingNewline}${indent}New Point: [0.5, 0.5]\n`
                }
            ];
        }
        // ------------------------------------------------------------------
        case 'deleteNode': {
            const nodeId = op.nodeId;
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`deleteNode: nodeId '${nodeId}' not found`);
            const meta = metaMap.get(node);
            if (!meta)
                throw new Error(`deleteNode: no metadata for '${nodeId}'`);
            if (meta.kind !== 'datapoint') {
                throw new Error(`deleteNode: only data point nodes can be deleted (got kind '${meta.kind}')`);
            }
            return [
                {
                    description: `deleteNode: delete data point '${nodeId}' on line ${meta.lineNo}`,
                    range: deleteLineRange(meta.lineNo),
                    replacement: ''
                }
            ];
        }
        // ------------------------------------------------------------------
        case 'renameLabel': {
            const nodeId = op.nodeId;
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`renameLabel: nodeId '${nodeId}' not found`);
            const meta = metaMap.get(node);
            if (!meta)
                throw new Error(`renameLabel: no metadata for '${nodeId}'`);
            const lineNo = meta.lineNo;
            const lineText = lines[lineNo - 1];
            if (meta.kind === 'datapoint') {
                // Replace name before the colon: `  OldName: [x, y]`
                const m = lineText.match(/^(\s*)([^:]+)(:.*)$/);
                if (!m)
                    throw new Error(`renameLabel: cannot parse data point line`);
                return [
                    {
                        description: `renameLabel: data point '${nodeId}' -> '${op.newLabel}'`,
                        range: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                        replacement: `${m[1]}${op.newLabel}${m[3]}`
                    }
                ];
            }
            if (meta.kind === 'quadrant') {
                // Replace text after `quadrant-N `
                const m = lineText.match(/^(\s*quadrant-[1-4]\s+)(.*)$/);
                if (!m)
                    throw new Error(`renameLabel: cannot parse quadrant line`);
                return [
                    {
                        description: `renameLabel: quadrant '${nodeId}' -> '${op.newLabel}'`,
                        range: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                        replacement: `${m[1]}${op.newLabel}`
                    }
                ];
            }
            throw new Error(`renameLabel: unknown node kind for '${nodeId}'`);
        }
        default:
            throw new Error(`quadrantChart adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------
export const quadrantChartAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'quadrantChart',
    dom: noopDom,
    extractIndex,
    getEdgeTypes() {
        return [];
    },
    getNodeShapes() {
        return [
            { displayName: 'Data Point', key: 'datapoint' },
            { displayName: 'Quadrant', key: 'quadrant' }
        ];
    }
};
