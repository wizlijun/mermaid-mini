import { flowchartLikeDom } from '../domAdapters';
const ID_PATTERN = /[A-Za-z_][\w-]*/;
const STATE_KEYWORDS = new Set([
    'as',
    'class',
    'classDef',
    'click',
    'direction',
    'link',
    'note',
    'state',
    'stateDiagram',
    'stateDiagram-v2'
]);
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
function isHeaderLine(line) {
    return /^\s*stateDiagram(?:-v2)?\b/.test(line);
}
function parseNodeRefsInLine(line) {
    const refs = [];
    let i = 0;
    while (i < line.length) {
        // Check for [*] pseudo-state before trying the ID regex
        if (line.slice(i, i + 3) === '[*]') {
            refs.push({ endCol: i + 3, id: '[*]', label: '[*]', shape: 'default', startCol: i });
            i += 3;
            // Skip non-id chars
            while (i < line.length && !/[A-Za-z_[]/.test(line[i]))
                i++;
            continue;
        }
        const tail = line.slice(i);
        const idMatch = tail.match(ID_PATTERN);
        if (!idMatch || idMatch.index !== 0) {
            i++;
            continue;
        }
        const id = idMatch[0];
        const idEnd = i + id.length;
        if (STATE_KEYWORDS.has(id)) {
            if (id === 'state') {
                // 'state' introduces a declaration — skip the keyword itself and continue
                // to capture the following identifier (e.g. `state Composite { ... }`)
                i = idEnd;
                while (i < line.length && !/[A-Za-z_[]/.test(line[i]))
                    i++;
                continue;
            }
            break; // other directives: skip rest of line
        }
        refs.push({ endCol: idEnd, id, label: null, shape: 'default', startCol: i });
        i = idEnd;
        // Skip until next id-like char or [*]
        while (i < line.length && !/[A-Za-z_[]/.test(line[i]))
            i++;
    }
    return refs;
}
function parseEdgeOnLine(line) {
    if (!line.includes('-->'))
        return null;
    const refs = parseNodeRefsInLine(line);
    if (refs.length < 2)
        return null;
    const fromRef = refs[0];
    const toRef = refs[1];
    const between = line.slice(fromRef.endCol, toRef.startCol);
    if (!between.includes('-->'))
        return null;
    // Extract label: text after " : " following the toId
    const afterTo = line.slice(toRef.endCol);
    const colonMatch = afterTo.match(/\s*:\s*(.*)/);
    const label = colonMatch ? colonMatch[1].trim() || null : null;
    return { edgeType: 'arrow', fromId: fromRef.id, label, toId: toRef.id };
}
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
export const stateAdapter = {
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
                // State diagrams only have one shape — just emit `from --> newId`
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
                        range: insertRange,
                        replacement: `${trailingNewline}${indent}${op.fromId} --> ${op.newNodeId}\n`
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
                if (op.nodeId === '[*]')
                    throw new Error('cannot rename/delete pseudo state [*]');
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
                if (op.nodeId === '[*]')
                    throw new Error('cannot rename/delete pseudo state [*]');
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`renameLabel: nodeId ${op.nodeId} not found`);
                // Produce `Id : newLabel` form at the declaration range
                const newText = `${op.nodeId} : ${op.newLabel}`;
                return [
                    {
                        description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
                        range: node.declarationRange,
                        replacement: newText
                    }
                ];
            }
            case 'changeShape':
                // State diagrams only have one shape; no-op (or could throw)
                throw new Error(`stateAdapter: op 'changeShape' not applicable to state diagrams`);
            case 'changeEdgeType':
                throw new Error(`stateAdapter: op 'changeEdgeType' not applicable to state diagrams`);
            case 'addEdgeLabel': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`addEdgeLabel: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                // Replace existing label or append after toId
                const colonIdx = lineText.indexOf(' : ');
                if (colonIdx !== -1) {
                    const endCol = lineText.length;
                    return [
                        {
                            description: `addEdgeLabel ${op.edgeId} -> "${op.label}"`,
                            range: {
                                endCol,
                                endLine: edge.lineRange.startLine,
                                startCol: colonIdx,
                                startLine: edge.lineRange.startLine
                            },
                            replacement: ` : ${op.label}`
                        }
                    ];
                }
                return [
                    {
                        description: `addEdgeLabel ${op.edgeId} -> "${op.label}"`,
                        range: {
                            endCol: lineText.length,
                            endLine: edge.lineRange.startLine,
                            startCol: lineText.length,
                            startLine: edge.lineRange.startLine
                        },
                        replacement: ` : ${op.label}`
                    }
                ];
            }
            default:
                throw new Error(`stateAdapter: op '${op.type}' not implemented yet`);
        }
    },
    category: 'graph',
    diagramType: 'stateDiagram',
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
                        shape: ref.shape ?? 'default'
                    });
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
        return [{ displayName: 'Transition', key: 'arrow', syntax: '-->' }];
    },
    getNodeShapes() {
        return [{ displayName: 'State', key: 'default' }];
    }
};
