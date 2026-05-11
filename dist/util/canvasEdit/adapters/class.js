import { flowchartLikeDom } from '../domAdapters';
// Keywords that must not be treated as node identifiers.
const CLASS_KEYWORDS = new Set([
    'callback',
    'class',
    'classDiagram',
    'click',
    'cssClass',
    'direction',
    'link',
    'note'
]);
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
function isHeaderLine(line) {
    return /^\s*classDiagram\b/.test(line);
}
// Order matters: longer/more-specific patterns before shorter/more-general ones.
const EDGE_PATTERNS = [
    { regex: /<\|--/, type: 'inheritance' },
    { regex: /<\|\.\./, type: 'realization' }, // <|..
    { regex: /\*--/, type: 'composition' },
    { regex: /o--/, type: 'aggregation' },
    { regex: /\.\.\|>/, type: 'realization' }, // ..|>
    { regex: /\.\.>/, type: 'dependency' },
    { regex: /-->/, type: 'association' },
    { regex: /--/, type: 'link' }
];
/** Extract up to two class-name identifiers from a line that contains an edge operator. */
function parseEdgeOnLine(line) {
    // Find the edge operator first so we can split left/right cleanly.
    let opMatch = null;
    let opType = null;
    for (const { regex, type } of EDGE_PATTERNS) {
        const m = line.match(regex);
        if (m) {
            opMatch = m;
            opType = type;
            break;
        }
    }
    if (!opMatch || opType === null || opMatch.index === undefined)
        return null;
    const opStart = opMatch.index;
    const opEnd = opStart + opMatch[0].length;
    const leftPart = line.slice(0, opStart).trim();
    const rightPart = line.slice(opEnd).trim();
    // Extract identifiers, stripping any cardinality quoted/unquoted labels like "1" or "0..*"
    const idRe = /[A-Za-z_]\w*/g;
    const leftIds = [...leftPart.matchAll(idRe)].map((m) => m[0]);
    const fromId = leftIds[leftIds.length - 1]; // last word on left side
    if (!fromId || CLASS_KEYWORDS.has(fromId))
        return null;
    // Right side may have: ClassName : optional label
    const colonIdx = rightPart.indexOf(':');
    const rightBeforeColon = colonIdx !== -1 ? rightPart.slice(0, colonIdx).trim() : rightPart;
    const edgeLabelText = colonIdx !== -1 ? rightPart.slice(colonIdx + 1).trim() : null;
    const rightIds = [...rightBeforeColon.matchAll(idRe)].map((m) => m[0]);
    const toId = rightIds[0]; // first word on right side
    if (!toId || CLASS_KEYWORDS.has(toId))
        return null;
    return {
        edgeLabel: edgeLabelText && edgeLabelText.length > 0 ? edgeLabelText : null,
        edgeType: opType,
        fromId,
        toId
    };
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
/** Rescan source to find the block end line for a `class Foo { ... }` declaration.
 *  Returns the 1-indexed line number of the closing `}`, or startLine if not found. */
function findBlockEndLine(lines, blockStartLine) {
    for (let i = blockStartLine; i < lines.length; i++) {
        if (/^\s*\}/.test(lines[i]))
            return i + 1; // 1-indexed
    }
    return blockStartLine + 1; // fallback: just the opening line
}
export const classAdapter = {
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
                // Class diagrams have only one shape; ignore newNodeShape.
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
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`deleteNode: nodeId ${op.nodeId} not found`);
                const linesToDelete = new Set();
                // If the node has a block declaration (`class Foo { ... }`), delete the whole block.
                const declLine = lines[node.declarationRange.startLine - 1];
                if (/^\s*class\s+\w+\s*\{/.test(declLine)) {
                    const blockEnd = findBlockEndLine(lines, node.declarationRange.startLine - 1);
                    for (let ln = node.declarationRange.startLine; ln <= blockEnd; ln++) {
                        linesToDelete.add(ln);
                    }
                }
                else {
                    linesToDelete.add(node.declarationRange.startLine);
                }
                for (const r of node.referencedAtRanges)
                    linesToDelete.add(r.startLine);
                for (const e of index.edges) {
                    if (e.fromId === op.nodeId || e.toId === op.nodeId) {
                        linesToDelete.add(e.lineRange.startLine);
                    }
                }
                // Also delete inline attribute lines: `NodeId : something`
                for (let i = 0; i < lines.length; i++) {
                    const ln = i + 1;
                    const m = lines[i].match(/^\s*(\w+)\s*:/);
                    if (m && m[1] === op.nodeId) {
                        // Make sure it's NOT an edge line (edge lines contain an operator)
                        const hasEdgeOp = EDGE_PATTERNS.some(({ regex }) => regex.test(lines[i]));
                        if (!hasEdgeOp)
                            linesToDelete.add(ln);
                    }
                }
                // Produce patches: for contiguous block ranges, merge; for single lines, use deleteLineRange.
                // Build sorted list and emit individual line deletions (reverse order for correctness).
                const sortedLines = [...linesToDelete].sort((a, b) => b - a);
                return sortedLines.map((ln) => ({
                    description: `deleteNode ${op.nodeId} — line ${ln}`,
                    range: deleteLineRange(ln),
                    replacement: ''
                }));
            }
            case 'renameLabel': {
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`renameLabel: nodeId ${op.nodeId} not found`);
                const declLine = lines[node.declarationRange.startLine - 1];
                // If this is a block declaration, replace the class name in `class Foo {`
                if (/^\s*class\s+\w+\s*\{/.test(declLine)) {
                    const newDeclLine = declLine.replace(/^(\s*class\s+)\w+(\s*\{)/, `$1${op.newLabel}$2`);
                    return [
                        {
                            description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
                            range: {
                                endCol: declLine.length,
                                endLine: node.declarationRange.startLine,
                                startCol: 0,
                                startLine: node.declarationRange.startLine
                            },
                            replacement: newDeclLine
                        }
                    ];
                }
                // Bare node (only appeared in edges) — no dedicated declaration line to rewrite.
                // Just return a no-op patch at the declaration location (known limitation).
                return [
                    {
                        description: `renameLabel ${op.nodeId} -> "${op.newLabel}" (bare ref — no rename)`,
                        range: {
                            endCol: node.declarationRange.endCol,
                            endLine: node.declarationRange.endLine,
                            startCol: node.declarationRange.startCol,
                            startLine: node.declarationRange.startLine
                        },
                        replacement: op.newLabel
                    }
                ];
            }
            case 'changeShape':
                throw new Error(`classAdapter: op 'changeShape' not applicable — class diagrams have only one shape`);
            case 'changeEdgeType': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`changeEdgeType: edgeId ${op.edgeId} not found`);
                const newEdgeOption = this.getEdgeTypes().find((et) => et.key === op.newType);
                if (!newEdgeOption)
                    throw new Error(`changeEdgeType: unknown edge type ${op.newType}`);
                const lineText = lines[edge.lineRange.startLine - 1];
                // Find the existing operator span
                let opMatch = null;
                for (const { regex } of EDGE_PATTERNS) {
                    const m = lineText.match(regex);
                    if (m) {
                        opMatch = m;
                        break;
                    }
                }
                if (!opMatch || opMatch.index === undefined) {
                    throw new Error(`changeEdgeType: no edge operator found on line`);
                }
                const startCol = opMatch.index;
                const endCol = startCol + opMatch[0].length;
                return [
                    {
                        description: `changeEdgeType ${op.edgeId} -> ${op.newType}`,
                        range: {
                            endCol,
                            endLine: edge.lineRange.startLine,
                            startCol,
                            startLine: edge.lineRange.startLine
                        },
                        replacement: newEdgeOption.syntax
                    }
                ];
            }
            case 'addEdgeLabel': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`addEdgeLabel: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                const colonIdx = lineText.indexOf(' : ');
                if (colonIdx !== -1) {
                    return [
                        {
                            description: `addEdgeLabel ${op.edgeId} -> "${op.label}"`,
                            range: {
                                endCol: lineText.length,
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
                throw new Error(`classAdapter: op '${op.type}' not implemented yet`);
        }
    },
    category: 'graph',
    diagramType: 'classDiagram',
    dom: flowchartLikeDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        const edgeCounts = new Map();
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
        /** Register a node id if not already seen; track all occurrence ranges. */
        function registerNode(id, range) {
            if (CLASS_KEYWORDS.has(id))
                return;
            const existing = nodes.get(id);
            if (!existing) {
                nodes.set(id, {
                    declarationRange: range,
                    id,
                    label: id,
                    referencedAtRanges: [],
                    shape: 'default'
                });
            }
            else {
                existing.referencedAtRanges.push(range);
            }
        }
        let i = 0;
        while (i < lines.length) {
            const line = lines[i];
            const lineNo = i + 1;
            if (line.trim().length > 0)
                lastNonEmptyLine = lineNo;
            if (isCommentLine(line)) {
                i++;
                continue;
            }
            if (isHeaderLine(line)) {
                headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
                i++;
                continue;
            }
            // Block declaration: `class Foo {`
            const blockMatch = line.match(/^\s*class\s+(\w+)\s*\{/);
            if (blockMatch) {
                const classId = blockMatch[1];
                if (!CLASS_KEYWORDS.has(classId)) {
                    const declRange = {
                        endCol: line.length,
                        endLine: lineNo,
                        startCol: 0,
                        startLine: lineNo
                    };
                    // Scan ahead to find closing `}`
                    let j = i + 1;
                    while (j < lines.length && !/^\s*\}/.test(lines[j])) {
                        if (lines[j].trim().length > 0)
                            lastNonEmptyLine = j + 1;
                        j++;
                    }
                    // j is now the index of the `}` line (or past end)
                    if (j < lines.length && lines[j].trim().length > 0)
                        lastNonEmptyLine = j + 1;
                    const existing = nodes.get(classId);
                    if (!existing) {
                        nodes.set(classId, {
                            declarationRange: declRange,
                            id: classId,
                            label: classId,
                            referencedAtRanges: [],
                            shape: 'default'
                        });
                    }
                    else {
                        // Upgrade to block declaration (has richer range info)
                        existing.referencedAtRanges.push(existing.declarationRange);
                        existing.declarationRange = declRange;
                    }
                    // Skip to line after `}`
                    i = j + 1;
                    continue;
                }
            }
            // Inline attribute: `Foo : +int age`  — NOT an edge
            const inlineAttrMatch = line.match(/^\s*(\w+)\s*:/);
            if (inlineAttrMatch) {
                const hasEdgeOp = EDGE_PATTERNS.some(({ regex }) => regex.test(line));
                if (!hasEdgeOp) {
                    // Metadata line — don't register as node, don't parse as edge
                    i++;
                    continue;
                }
            }
            // Edge line
            const edge = parseEdgeOnLine(line);
            if (edge) {
                // Register both endpoints as nodes (bare refs)
                const fromRange = {
                    endCol: line.indexOf(edge.fromId) + edge.fromId.length,
                    endLine: lineNo,
                    startCol: line.indexOf(edge.fromId),
                    startLine: lineNo
                };
                const toIdxInLine = line.lastIndexOf(edge.toId);
                const toRange = {
                    endCol: toIdxInLine + edge.toId.length,
                    endLine: lineNo,
                    startCol: toIdxInLine,
                    startLine: lineNo
                };
                registerNode(edge.fromId, fromRange);
                registerNode(edge.toId, toRange);
                const key = `${edge.fromId}->${edge.toId}`;
                const idx = edgeCounts.get(key) ?? 0;
                edgeCounts.set(key, idx + 1);
                edges.push({
                    edgeId: `${key}#${idx}`,
                    edgeType: edge.edgeType,
                    fromId: edge.fromId,
                    label: edge.edgeLabel,
                    lineRange: { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                    toId: edge.toId
                });
            }
            i++;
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
            { displayName: 'Association', key: 'association', syntax: '-->' },
            { displayName: 'Inheritance', key: 'inheritance', syntax: '<|--' },
            { displayName: 'Composition', key: 'composition', syntax: '*--' },
            { displayName: 'Aggregation', key: 'aggregation', syntax: 'o--' },
            { displayName: 'Dependency', key: 'dependency', syntax: '..>' },
            { displayName: 'Realization', key: 'realization', syntax: '..|>' },
            { displayName: 'Link', key: 'link', syntax: '--' }
        ];
    },
    getNodeShapes() {
        return [{ displayName: 'Class', key: 'default' }];
    }
};
