import { sankeyDom } from '../domAdapters';
const HEADER_RE = /^\s*sankey(?:-beta)?\b/;
function isHeaderLine(line) {
    return HEADER_RE.test(line);
}
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
/** Split a CSV row into exactly 3 tokens. Returns null if fewer than 3 tokens. */
function parseCsvRow(line) {
    const trimmed = line.trim();
    if (trimmed.length === 0)
        return null;
    // Simple comma split — spec says labels are comma-delimited (no quoted commas for v1)
    const parts = trimmed.split(',');
    if (parts.length < 3)
        return null;
    const from = parts[0].trim();
    const to = parts[1].trim();
    // Value is everything after the second comma (handles edge case of commas in value)
    const value = parts.slice(2).join(',').trim();
    if (from.length === 0 || to.length === 0 || value.length === 0)
        return null;
    return { from, to, value };
}
function deleteLineRange(line) {
    return { endCol: 0, endLine: line + 1, startCol: 0, startLine: line };
}
export const sankeyAdapter = {
    buildPatch(source, op) {
        const lines = source.split('\n');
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
        switch (op.type) {
            case 'createEdge': {
                // fromId and toId ARE the labels in sankey
                return [
                    {
                        description: `createEdge ${op.fromId}->${op.toId}`,
                        range: insertRange,
                        replacement: `${trailingNewline}${op.fromId},${op.toId},1\n`
                    }
                ];
            }
            case 'createNodeAndEdge': {
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
                        range: insertRange,
                        replacement: `${trailingNewline}${op.fromId},${op.newNodeLabel},1\n`
                    }
                ];
            }
            case 'deleteEdge': {
                const index = this.extractIndex(source);
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`deleteEdge: edgeId ${op.edgeId} not found`);
                return [
                    {
                        description: `deleteEdge ${op.edgeId}`,
                        range: deleteLineRange(edge.lineRange.startLine),
                        replacement: ''
                    }
                ];
            }
            case 'deleteNode': {
                // Delete every CSV row where nodeId appears as from or to
                const linesToDelete = new Set();
                for (let i = 0; i < lines.length; i++) {
                    const lineNo = i + 1;
                    if (isHeaderLine(lines[i]) || isCommentLine(lines[i]))
                        continue;
                    const row = parseCsvRow(lines[i]);
                    if (!row)
                        continue;
                    if (row.from === op.nodeId || row.to === op.nodeId) {
                        linesToDelete.add(lineNo);
                    }
                }
                if (linesToDelete.size === 0) {
                    throw new Error(`deleteNode: nodeId "${op.nodeId}" not found`);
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
                // Replace the label (nodeId == label in sankey) everywhere it appears in from or to columns
                const patches = [];
                let found = false;
                for (let i = 0; i < lines.length; i++) {
                    const lineNo = i + 1;
                    if (isHeaderLine(lines[i]) || isCommentLine(lines[i]))
                        continue;
                    const row = parseCsvRow(lines[i]);
                    if (!row)
                        continue;
                    const fromMatches = row.from === op.nodeId;
                    const toMatches = row.to === op.nodeId;
                    if (!fromMatches && !toMatches)
                        continue;
                    found = true;
                    const newFrom = fromMatches ? op.newLabel : row.from;
                    const newTo = toMatches ? op.newLabel : row.to;
                    const newLine = `${newFrom},${newTo},${row.value}`;
                    patches.push({
                        description: `renameLabel "${op.nodeId}" -> "${op.newLabel}" on line ${lineNo}`,
                        range: {
                            endCol: lines[i].length,
                            endLine: lineNo,
                            startCol: 0,
                            startLine: lineNo
                        },
                        replacement: newLine
                    });
                }
                if (!found)
                    throw new Error(`renameLabel: nodeId "${op.nodeId}" not found`);
                return patches;
            }
            case 'changeShape':
                throw new Error(`sankeyAdapter: op 'changeShape' not applicable — sankey has only one node type`);
            case 'changeEdgeType':
                throw new Error(`sankeyAdapter: op 'changeEdgeType' not applicable — sankey has only one edge type (flow)`);
            case 'addEdgeLabel':
                throw new Error(`sankeyAdapter: op 'addEdgeLabel' not applicable — use renameLabel to change the weight value`);
            default:
                throw new Error(`sankeyAdapter: op '${op.type}' not implemented yet`);
        }
    },
    canConnectArbitrary() {
        return true;
    },
    category: 'graph',
    diagramType: 'sankey',
    dom: sankeyDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        const edgeCounts = new Map();
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
        function registerNode(label, lineNo, startCol, endCol) {
            const range = { endCol, endLine: lineNo, startCol, startLine: lineNo };
            const existing = nodes.get(label);
            if (!existing) {
                nodes.set(label, {
                    declarationRange: range,
                    id: label,
                    label,
                    referencedAtRanges: [],
                    shape: 'default'
                });
            }
            else {
                existing.referencedAtRanges.push(range);
            }
        }
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lineNo = i + 1;
            if (line.trim().length > 0)
                lastNonEmptyLine = lineNo;
            if (isCommentLine(line))
                continue;
            if (isHeaderLine(line)) {
                headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
                continue;
            }
            const row = parseCsvRow(line);
            if (!row)
                continue;
            // Compute column positions for from and to labels within the raw line
            const trimmed = line.trimStart();
            const leadingSpaces = line.length - trimmed.length;
            const fromStart = leadingSpaces;
            const fromEnd = fromStart + row.from.length;
            // to starts after "from,"
            const toStart = fromEnd + 1; // +1 for comma
            const toEnd = toStart + row.to.length;
            registerNode(row.from, lineNo, fromStart, fromEnd);
            registerNode(row.to, lineNo, toStart, toEnd);
            const key = `${row.from}->${row.to}`;
            const idx = edgeCounts.get(key) ?? 0;
            edgeCounts.set(key, idx + 1);
            edges.push({
                edgeId: `${key}#${idx}`,
                edgeType: 'flow',
                fromId: row.from,
                label: row.value,
                lineRange: { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                toId: row.to
            });
        }
        return {
            diagramHeaderRange: headerRange,
            edges,
            insertionPointLine: lastNonEmptyLine + 1,
            nodes
        };
    },
    getEdgeTypes() {
        return [{ displayName: 'Flow', key: 'flow', syntax: ',' }];
    },
    getNodeShapes() {
        return [{ displayName: 'Default', key: 'default' }];
    }
};
