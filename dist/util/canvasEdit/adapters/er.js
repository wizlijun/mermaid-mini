import { flowchartLikeDom } from '../domAdapters';
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
function isHeaderLine(line) {
    return /^\s*erDiagram\b/.test(line);
}
// Order matters: more-specific patterns first.
const EDGE_PATTERNS = [
    { regex: /\|\|--\|\|/, type: 'one-to-one' },
    { regex: /\|\|--o\{/, type: 'one-to-many' },
    { regex: /\}o--o\{/, type: 'many-to-many' },
    { regex: /\|\|--\|\{/, type: 'identifying' },
    { regex: /\|\|\.\.o\{/, type: 'non-identifying' }
];
// Regex capturing left cardinality, line type, right cardinality.
const EDGE_OPERATOR_REGEX = /(\|o|\|\||\}o|\}\|)(--|\.\.)(o\||\|\||o\{|\|\{)/;
const EDGE_TYPE_TO_OPERATOR = {
    identifying: '||--|{',
    'many-to-many': '}o--o{',
    'non-identifying': '||..o{',
    'one-to-many': '||--o{',
    'one-to-one': '||--||'
};
// ER entity names may contain hyphens: e.g. LINE-ITEM
const ENTITY_NAME_RE = /[A-Za-z_][\w-]*/;
function parseEdgeOnLine(line) {
    const opMatch = line.match(EDGE_OPERATOR_REGEX);
    if (!opMatch || opMatch.index === undefined)
        return null;
    const opStart = opMatch.index;
    const opEnd = opStart + opMatch[0].length;
    const leftPart = line.slice(0, opStart).trim();
    const rightPart = line.slice(opEnd).trim();
    // Left entity is the last word on the left side
    const leftMatches = [...leftPart.matchAll(new RegExp(ENTITY_NAME_RE.source, 'g'))];
    const fromId = leftMatches.length > 0 ? leftMatches[leftMatches.length - 1][0] : null;
    if (!fromId)
        return null;
    // Right side: EntityName : optional label
    const colonIdx = rightPart.indexOf(':');
    const rightBeforeColon = colonIdx !== -1 ? rightPart.slice(0, colonIdx).trim() : rightPart.trim();
    const labelText = colonIdx !== -1 ? rightPart.slice(colonIdx + 1).trim() : null;
    const rightMatch = rightBeforeColon.match(ENTITY_NAME_RE);
    const toId = rightMatch ? rightMatch[0] : null;
    if (!toId)
        return null;
    const operator = opMatch[0];
    let edgeType = 'custom';
    for (const { regex, type } of EDGE_PATTERNS) {
        if (regex.test(operator)) {
            edgeType = type;
            break;
        }
    }
    return {
        edgeType,
        fromId,
        label: labelText && labelText.length > 0 ? labelText : null,
        operator,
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
/** Find the 1-indexed closing `}` line for a block starting at blockStartIndex (0-indexed). */
function findBlockEndLine(lines, blockStartIndex) {
    for (let i = blockStartIndex + 1; i < lines.length; i++) {
        if (/^\s*\}/.test(lines[i]))
            return i + 1; // 1-indexed
    }
    return blockStartIndex + 1; // fallback: just the opening line (1-indexed)
}
export const erAdapter = {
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
                        replacement: `${trailingNewline}${indent}${op.fromId} ||--o{ ${op.toId}\n`
                    }
                ];
            }
            case 'createNodeAndEdge': {
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
                        range: insertRange,
                        replacement: `${trailingNewline}${indent}${op.fromId} ||--o{ ${op.newNodeId}\n`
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
                // If the declaration line is a block declaration `EntityName {`, delete entire block.
                const declLineText = lines[node.declarationRange.startLine - 1];
                if (/^\s*[\w][\w-]*\s*\{/.test(declLineText)) {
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
                const declLineText = lines[node.declarationRange.startLine - 1];
                // Block declaration: replace entity name in `EntityName {` line
                if (/^\s*[\w][\w-]*\s*\{/.test(declLineText)) {
                    const newDeclLine = declLineText.replace(/^(\s*)[\w][\w-]*(\s*\{)/, `$1${op.newLabel}$2`);
                    return [
                        {
                            description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
                            range: {
                                endCol: declLineText.length,
                                endLine: node.declarationRange.startLine,
                                startCol: 0,
                                startLine: node.declarationRange.startLine
                            },
                            replacement: newDeclLine
                        }
                    ];
                }
                // Bare node (only appeared in edges) — replace the entity name occurrence
                return [
                    {
                        description: `renameLabel ${op.nodeId} -> "${op.newLabel}" (bare ref)`,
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
                throw new Error(`erAdapter: op 'changeShape' not applicable — ER diagrams have only one entity shape`);
            case 'changeEdgeType': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`changeEdgeType: edgeId ${op.edgeId} not found`);
                const newOperator = EDGE_TYPE_TO_OPERATOR[op.newType];
                if (!newOperator)
                    throw new Error(`changeEdgeType: unknown edge type ${op.newType}`);
                const lineText = lines[edge.lineRange.startLine - 1];
                const opMatch = lineText.match(EDGE_OPERATOR_REGEX);
                if (!opMatch || opMatch.index === undefined) {
                    throw new Error(`changeEdgeType: no ER edge operator found on line`);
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
                        replacement: newOperator
                    }
                ];
            }
            case 'addEdgeLabel': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`addEdgeLabel: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                // Check for existing ` : label` and replace, otherwise append after right entity.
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
                // No existing label — append ` : label` at the end of the line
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
                throw new Error(`erAdapter: op '${op.type}' not implemented yet`);
        }
    },
    category: 'graph',
    diagramType: 'er',
    dom: flowchartLikeDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        const edgeCounts = new Map();
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
        function registerNode(id, range) {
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
            // Entity block declaration: `ENTITY_NAME {`
            const blockMatch = line.match(/^\s*([\w][\w-]*)\s*\{\s*$/);
            if (blockMatch) {
                const entityId = blockMatch[1];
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
                if (j < lines.length && lines[j].trim().length > 0)
                    lastNonEmptyLine = j + 1;
                const existing = nodes.get(entityId);
                if (!existing) {
                    nodes.set(entityId, {
                        declarationRange: declRange,
                        id: entityId,
                        label: entityId,
                        referencedAtRanges: [],
                        shape: 'default'
                    });
                }
                else {
                    // Upgrade to block declaration
                    existing.referencedAtRanges.push(existing.declarationRange);
                    existing.declarationRange = declRange;
                }
                // Skip to line after `}`
                i = j + 1;
                continue;
            }
            // Edge line
            const edge = parseEdgeOnLine(line);
            if (edge) {
                // Find positions of fromId and toId in the line for range tracking
                const fromIdx = line.indexOf(edge.fromId);
                const fromRange = {
                    endCol: fromIdx + edge.fromId.length,
                    endLine: lineNo,
                    startCol: fromIdx,
                    startLine: lineNo
                };
                // toId appears after the operator — find it after opMatch
                const opMatch = line.match(EDGE_OPERATOR_REGEX);
                const opEnd = opMatch && opMatch.index !== undefined ? opMatch.index + opMatch[0].length : 0;
                const afterOp = line.slice(opEnd);
                const toMatchInAfterOp = afterOp.match(ENTITY_NAME_RE);
                const toIdx = toMatchInAfterOp && toMatchInAfterOp.index !== undefined
                    ? opEnd + toMatchInAfterOp.index
                    : line.lastIndexOf(edge.toId);
                const toRange = {
                    endCol: toIdx + edge.toId.length,
                    endLine: lineNo,
                    startCol: toIdx,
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
                    label: edge.label,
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
            { displayName: 'Identifying', key: 'identifying', syntax: '||--|{' },
            { displayName: 'Many to Many', key: 'many-to-many', syntax: '}o--o{' },
            { displayName: 'Non-identifying', key: 'non-identifying', syntax: '||..o{' },
            { displayName: 'One to Many', key: 'one-to-many', syntax: '||--o{' },
            { displayName: 'One to One', key: 'one-to-one', syntax: '||--||' }
        ];
    },
    getNodeShapes() {
        return [{ displayName: 'Entity', key: 'default' }];
    }
};
