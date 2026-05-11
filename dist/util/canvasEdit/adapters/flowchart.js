import { flowchartLikeDom } from '../domAdapters';
// Order matters: longer delimiters before shorter ones to avoid mis-matching.
const SHAPE_DELIMITERS = [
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
const FLOWCHART_KEYWORDS = new Set([
    'class',
    'classDef',
    'click',
    'direction',
    'end',
    'flowchart',
    'graph',
    'linkStyle',
    'style',
    'subgraph'
]);
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
function isHeaderLine(line) {
    return /^\s*(flowchart|graph)\b/.test(line);
}
function parseNodeRefsInLine(line) {
    const refs = [];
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
        if (FLOWCHART_KEYWORDS.has(id)) {
            break; // skip the rest of this line — it's a directive, not a node declaration
        }
        const afterId = line.slice(idEnd);
        let label = null;
        let shape = null;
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
        while (i < line.length && !/[A-Za-z_]/.test(line[i]))
            i++;
    }
    return refs;
}
// Order matters: longer/more-specific patterns before shorter/more-general ones.
const EDGE_PATTERNS = [
    { regex: /<-+>/, type: 'bidirectional' },
    { regex: /={2,}>/, type: 'thick' },
    { regex: /-\.-+>/, type: 'dotted' },
    { regex: /-{2,}>/, type: 'arrow' },
    { regex: /-{3,}/, type: 'line' }
];
function parseEdgeOnLine(line) {
    const refs = parseNodeRefsInLine(line);
    if (refs.length < 2)
        return null;
    // Strip pipe-label spans so they don't appear as node refs.
    // e.g. "    A -->|Yes| B" — the region after refs[0] may contain |...|
    // We scan forward from refs[0].endCol, skip any |...| region, then
    // take the next ref as toId.
    const afterFrom = line.slice(refs[0].endCol);
    const pipeLabelMatch = afterFrom.match(/\|"?([^|"]+)"?\|/);
    let label = null;
    let pipeLabelEndInLine = refs[0].endCol;
    if (pipeLabelMatch && pipeLabelMatch.index !== undefined) {
        label = pipeLabelMatch[1];
        pipeLabelEndInLine = refs[0].endCol + pipeLabelMatch.index + pipeLabelMatch[0].length;
    }
    // Find the toId ref: first ref whose startCol is at or after end of pipe label.
    const toRef = refs.find((r, idx) => idx > 0 && r.startCol >= pipeLabelEndInLine);
    if (!toRef)
        return null;
    const between = line.slice(refs[0].endCol, toRef.startCol);
    let edgeType = null;
    const cleanBetween = between.replace(/\|"?[^|"]+"?\|/g, '');
    for (const { regex, type } of EDGE_PATTERNS) {
        if (regex.test(cleanBetween)) {
            edgeType = type;
            break;
        }
    }
    if (edgeType === null)
        return null;
    return { edgeType, fromId: refs[0].id, label, toId: toRef.id };
}
// Order matters: longer delimiters before shorter ones to avoid mis-matching.
const SHAPE_TO_DELIMS = {
    asymmetric: ['>', ']'],
    circle: ['((', '))'],
    cylinder: ['[(', ')]'],
    diamond: ['{', '}'],
    hexagon: ['{{', '}}'],
    rect: ['[', ']'],
    round: ['(', ')'],
    stadium: ['([', '])'],
    subroutine: ['[[', ']]']
};
function formatNode(id, label, shape) {
    const delims = SHAPE_TO_DELIMS[shape];
    if (!delims)
        return id;
    return `${id}${delims[0]}${label}${delims[1]}`;
}
const EDGE_TYPE_TO_OP = {
    arrow: '-->',
    bidirectional: '<-->',
    dotted: '-.->',
    line: '---',
    thick: '==>'
};
function deleteLineRange(line) {
    return { endCol: 0, endLine: line + 1, startCol: 0, startLine: line };
}
function detectIndent(source, headerLineNo) {
    const lines = source.split('\n');
    for (let i = headerLineNo; i < lines.length; i++) {
        const m = lines[i].match(/^(\s+)\S/);
        if (m)
            return m[1];
    }
    return '    ';
}
export const flowchartAdapter = {
    buildPatch(source, op) {
        const index = this.extractIndex(source);
        const indent = detectIndent(source, index.diagramHeaderRange.startLine);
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
                return [
                    {
                        description: `createEdge ${op.fromId}->${op.toId}`,
                        range: insertRange,
                        replacement: `${trailingNewline}${indent}${op.fromId} --> ${op.toId}\n`
                    }
                ];
            }
            case 'createNodeAndEdge': {
                const newNodeStr = formatNode(op.newNodeId, op.newNodeLabel, op.newNodeShape);
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
                        range: insertRange,
                        replacement: `${trailingNewline}${indent}${op.fromId} --> ${newNodeStr}\n`
                    }
                ];
            }
            case 'deleteEdge': {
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
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`deleteNode: nodeId ${op.nodeId} not found`);
                const linesToDelete = new Set();
                linesToDelete.add(node.declarationRange.startLine);
                for (const r of node.referencedAtRanges)
                    linesToDelete.add(r.startLine);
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
                if (!node)
                    throw new Error(`renameLabel: nodeId ${op.nodeId} not found`);
                const newText = formatNode(op.nodeId, op.newLabel, node.shape);
                return [
                    {
                        description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
                        range: node.declarationRange,
                        replacement: newText
                    }
                ];
            }
            case 'changeShape': {
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`changeShape: nodeId ${op.nodeId} not found`);
                const newText = formatNode(op.nodeId, node.label, op.newShape);
                return [
                    {
                        description: `changeShape ${op.nodeId} -> ${op.newShape}`,
                        range: node.declarationRange,
                        replacement: newText
                    }
                ];
            }
            case 'changeEdgeType': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`changeEdgeType: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                const newOp = EDGE_TYPE_TO_OP[op.newType];
                if (!newOp)
                    throw new Error(`unknown edge type ${op.newType}`);
                const arrowMatch = lineText.match(/<-+>|=+>|-\.-+>|-{2,}>|-{3,}/);
                if (!arrowMatch)
                    throw new Error(`no arrow operator found on edge line`);
                const startCol = arrowMatch.index ?? 0;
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
                        replacement: newOp
                    }
                ];
            }
            case 'addEdgeLabel': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`addEdgeLabel: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                // Match arrow + optional existing label, replace with arrow|newLabel|
                const arrowMatch = lineText.match(/(<-+>|=+>|-\.-+>|-{2,}>|-{3,})(\|[^|]+\|)?/);
                if (!arrowMatch)
                    throw new Error(`no arrow operator found on edge line`);
                const arrowStart = arrowMatch.index ?? 0;
                const arrowEnd = arrowStart + arrowMatch[0].length;
                return [
                    {
                        description: `addEdgeLabel ${op.edgeId} -> "${op.label}"`,
                        range: {
                            endCol: arrowEnd,
                            endLine: edge.lineRange.startLine,
                            startCol: arrowStart,
                            startLine: edge.lineRange.startLine
                        },
                        replacement: `${arrowMatch[1]}|${op.label}|`
                    }
                ];
            }
            default:
                throw new Error(`flowchart adapter: op '${op.type}' not implemented yet`);
        }
    },
    category: 'graph',
    diagramType: 'flowchart-v2',
    dom: flowchartLikeDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        const edgeCounts = new Map();
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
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
            const refs = parseNodeRefsInLine(line);
            for (const ref of refs) {
                const range = {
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
                }
                else if (ref.label !== null && existing.label === existing.id) {
                    existing.label = ref.label;
                    existing.shape = ref.shape ?? existing.shape;
                    existing.referencedAtRanges.push(existing.declarationRange);
                    existing.declarationRange = range;
                }
                else {
                    existing.referencedAtRanges.push(range);
                }
            }
            const edge = parseEdgeOnLine(line);
            if (edge) {
                const key = `${edge.fromId}->${edge.toId}`;
                const idx = edgeCounts.get(key) ?? 0;
                edgeCounts.set(key, idx + 1);
                edges.push({
                    edgeId: `${key}#${idx}`,
                    edgeType: edge.edgeType,
                    fromId: edge.fromId,
                    label: edge.label,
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
            { displayName: 'Dotted Arrow', key: 'dotted', syntax: '-.->' },
            { displayName: 'Line', key: 'line', syntax: '---' },
            { displayName: 'Thick Arrow', key: 'thick', syntax: '==>' }
        ];
    },
    getNodeShapes() {
        return [
            { displayName: 'Asymmetric', key: 'asymmetric' },
            { displayName: 'Circle', key: 'circle' },
            { displayName: 'Cylinder', key: 'cylinder' },
            { displayName: 'Diamond', key: 'diamond' },
            { displayName: 'Hexagon', key: 'hexagon' },
            { displayName: 'Rectangle', key: 'rect' },
            { displayName: 'Rounded', key: 'round' },
            { displayName: 'Stadium', key: 'stadium' },
            { displayName: 'Subroutine', key: 'subroutine' }
        ];
    }
};
