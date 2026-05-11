import { noopDom } from '../domAdapters';
const metaMap = new WeakMap();
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*xychart(?:-beta)?\b/.test(line);
}
function parseTitleLine(line) {
    const m = line.match(/^\s*title\s+"?([^"]+)"?\s*$/);
    return m ? m[1].trim() : null;
}
function parseXAxisLine(line) {
    const m = line.match(/^\s*x-axis\s+(.+)$/);
    return m ? m[1].trim() : null;
}
function parseYAxisLine(line) {
    const m = line.match(/^\s*y-axis\s+(.+)$/);
    return m ? m[1].trim() : null;
}
function parseSeriesLine(line) {
    const m = line.match(/^\s*(bar|line)\s+(\[.+\])\s*$/);
    if (!m)
        return null;
    return { data: m[2].trim(), kind: m[1] };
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
        const titleText = parseTitleLine(line);
        if (titleText !== null) {
            addNode('title', titleText, 'title', lineNo, { kind: 'title', lineNo });
            continue;
        }
        const xAxisText = parseXAxisLine(line);
        if (xAxisText !== null) {
            addNode('x-axis', xAxisText, 'axis', lineNo, { kind: 'x-axis', lineNo });
            continue;
        }
        const yAxisText = parseYAxisLine(line);
        if (yAxisText !== null) {
            addNode('y-axis', yAxisText, 'axis', lineNo, { kind: 'y-axis', lineNo });
            continue;
        }
        const seriesParsed = parseSeriesLine(line);
        if (seriesParsed !== null) {
            // If duplicate bar/line, last occurrence wins (simple approach)
            addNode(seriesParsed.kind, seriesParsed.data, 'series', lineNo, {
                kind: seriesParsed.kind,
                lineNo
            });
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
        op.type === 'createNodeAndEdge' ||
        op.type === 'deleteEdge' ||
        op.type === 'deleteNode') {
        throw new Error(`xychart adapter: op '${op.type}' not supported`);
    }
    const index = extractIndex(source);
    const lines = source.split('\n');
    switch (op.type) {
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
            const range = {
                endCol: lineText.length,
                endLine: lineNo,
                startCol: 0,
                startLine: lineNo
            };
            if (meta.kind === 'title') {
                // Preserve quoting style
                const m = lineText.match(/^(\s*title\s+)("?)([^"]+)("?)\s*$/);
                if (!m)
                    throw new Error(`renameLabel: cannot parse title line`);
                return [
                    {
                        description: `renameLabel: title -> '${op.newLabel}'`,
                        range,
                        replacement: `${m[1]}${m[2]}${op.newLabel}${m[4]}`
                    }
                ];
            }
            if (meta.kind === 'x-axis') {
                const m = lineText.match(/^(\s*x-axis\s+)(.+)$/);
                if (!m)
                    throw new Error(`renameLabel: cannot parse x-axis line`);
                return [
                    {
                        description: `renameLabel: x-axis -> '${op.newLabel}'`,
                        range,
                        replacement: `${m[1]}${op.newLabel}`
                    }
                ];
            }
            if (meta.kind === 'y-axis') {
                const m = lineText.match(/^(\s*y-axis\s+)(.+)$/);
                if (!m)
                    throw new Error(`renameLabel: cannot parse y-axis line`);
                return [
                    {
                        description: `renameLabel: y-axis -> '${op.newLabel}'`,
                        range,
                        replacement: `${m[1]}${op.newLabel}`
                    }
                ];
            }
            if (meta.kind === 'bar' || meta.kind === 'line') {
                // Replace the data array with newLabel (the whole content after `bar `/`line `)
                const m = lineText.match(/^(\s*(?:bar|line)\s+)(.+)$/);
                if (!m)
                    throw new Error(`renameLabel: cannot parse series line`);
                return [
                    {
                        description: `renameLabel: ${meta.kind} series -> '${op.newLabel}'`,
                        range,
                        replacement: `${m[1]}${op.newLabel}`
                    }
                ];
            }
            throw new Error(`renameLabel: unknown node kind for '${nodeId}'`);
        }
        default:
            throw new Error(`xychart adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------
export const xychartAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'xychart',
    dom: noopDom,
    extractIndex,
    getEdgeTypes() {
        return [];
    },
    getNodeShapes() {
        return [
            { displayName: 'Axis', key: 'axis' },
            { displayName: 'Series', key: 'series' },
            { displayName: 'Title', key: 'title' }
        ];
    }
};
