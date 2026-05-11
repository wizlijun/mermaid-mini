import { flowchartLikeDom } from '../domAdapters';
// All block-opening keywords that declare a requirement node.
const REQUIREMENT_KINDS = new Set([
    'designConstraint',
    'element',
    'functionalRequirement',
    'interfaceRequirement',
    'performanceRequirement',
    'physicalRequirement',
    'requirement'
]);
// Keywords that must not be treated as node identifiers.
const REQUIREMENT_KEYWORDS = new Set([
    'class',
    'designConstraint',
    'element',
    'functionalRequirement',
    'interfaceRequirement',
    'link',
    'note',
    'performanceRequirement',
    'physicalRequirement',
    'requirement',
    'requirementDiagram'
]);
// Valid relationship types in requirement edges.
const RELATIONSHIP_TYPES = 'contains|copies|derives|satisfies|verifies|refines|traces';
const EDGE_REGEX = new RegExp(`^\\s*([\\w-]+)\\s*-\\s*(${RELATIONSHIP_TYPES})\\s*->\\s*([\\w-]+)\\s*$`);
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
function isHeaderLine(line) {
    return /^\s*requirementDiagram\b/.test(line);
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
/** Find the 1-indexed line of the closing `}` for a block starting at blockStartLine (1-indexed). */
function findBlockEndLine(lines, blockStartLine) {
    for (let i = blockStartLine; i < lines.length; i++) {
        if (/^\s*\}/.test(lines[i]))
            return i + 1; // 1-indexed
    }
    return blockStartLine + 1; // fallback
}
export const requirementAdapter = {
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
                        replacement: `${trailingNewline}${indent}${op.fromId} - satisfies -> ${op.toId}\n`
                    }
                ];
            }
            case 'createNodeAndEdge': {
                const newNodeKind = REQUIREMENT_KINDS.has(op.newNodeShape)
                    ? op.newNodeShape
                    : 'requirement';
                const block = `${trailingNewline}` +
                    `${indent}${newNodeKind} ${op.newNodeId} {\n` +
                    `${indent}    id: auto\n` +
                    `${indent}    text: ${op.newNodeLabel}\n` +
                    `${indent}}\n` +
                    `${indent}${op.fromId} - satisfies -> ${op.newNodeId}\n`;
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
                        range: insertRange,
                        replacement: block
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
                // Determine if this node has a block declaration and find its end.
                const declLine = lines[node.declarationRange.startLine - 1];
                const blockMatch = declLine.match(/^\s*\w+\s+\w+\s*\{/);
                if (blockMatch) {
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
                // Delete all edge lines that reference this node.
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
                const declLine = lines[node.declarationRange.startLine - 1];
                // Replace the node name in `{kind} name {`
                const newDeclLine = declLine.replace(/^(\s*\w+\s+)\w+(\s*\{)/, `$1${op.newLabel}$2`);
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
            case 'changeShape': {
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`changeShape: nodeId ${op.nodeId} not found`);
                if (!REQUIREMENT_KINDS.has(op.newShape)) {
                    throw new Error(`changeShape: unknown requirement kind '${op.newShape}'`);
                }
                const declLine = lines[node.declarationRange.startLine - 1];
                // Replace the leading keyword
                const newDeclLine = declLine.replace(/^\s*\w+/, (m) => m.replace(/\w+/, op.newShape));
                return [
                    {
                        description: `changeShape ${op.nodeId} -> ${op.newShape}`,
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
            case 'changeEdgeType': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`changeEdgeType: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                const relMatch = lineText.match(new RegExp(`\\b(${RELATIONSHIP_TYPES})\\b`));
                if (!relMatch || relMatch.index === undefined) {
                    throw new Error(`changeEdgeType: no relationship keyword found on edge line`);
                }
                const startCol = relMatch.index;
                const endCol = startCol + relMatch[0].length;
                return [
                    {
                        description: `changeEdgeType ${op.edgeId} -> ${op.newType}`,
                        range: {
                            endCol,
                            endLine: edge.lineRange.startLine,
                            startCol,
                            startLine: edge.lineRange.startLine
                        },
                        replacement: op.newType
                    }
                ];
            }
            case 'addEdgeLabel':
                throw new Error('edge labels not supported in requirement diagrams');
            default:
                throw new Error(`requirementAdapter: op '${op.type}' not implemented yet`);
        }
    },
    category: 'graph',
    diagramType: 'requirement',
    dom: flowchartLikeDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        const edgeCounts = new Map();
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
        function registerNode(id, range, shape) {
            if (REQUIREMENT_KEYWORDS.has(id))
                return;
            const existing = nodes.get(id);
            if (!existing) {
                nodes.set(id, {
                    declarationRange: range,
                    id,
                    label: id,
                    referencedAtRanges: [],
                    shape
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
            // Block declaration: `{kind} {name} {`
            const blockMatch = line.match(/^\s*(\w+)\s+(\w[\w-]*)\s*\{/);
            if (blockMatch && REQUIREMENT_KINDS.has(blockMatch[1])) {
                const kind = blockMatch[1];
                const name = blockMatch[2];
                const declRange = {
                    endCol: line.length,
                    endLine: lineNo,
                    startCol: 0,
                    startLine: lineNo
                };
                // Scan ahead to find closing `}` and track lastNonEmptyLine.
                let j = i + 1;
                while (j < lines.length && !/^\s*\}/.test(lines[j])) {
                    if (lines[j].trim().length > 0)
                        lastNonEmptyLine = j + 1;
                    j++;
                }
                if (j < lines.length && lines[j].trim().length > 0)
                    lastNonEmptyLine = j + 1;
                const existing = nodes.get(name);
                if (!existing) {
                    nodes.set(name, {
                        declarationRange: declRange,
                        id: name,
                        label: name,
                        referencedAtRanges: [],
                        shape: kind
                    });
                }
                else {
                    existing.referencedAtRanges.push(existing.declarationRange);
                    existing.declarationRange = declRange;
                    existing.shape = kind;
                }
                i = j + 1;
                continue;
            }
            // Edge line: `entityA - relType -> entityB`
            const edgeMatch = line.match(EDGE_REGEX);
            if (edgeMatch) {
                const [, fromId, relType, toId] = edgeMatch;
                const fromIdx = line.indexOf(fromId);
                const toIdx = line.lastIndexOf(toId);
                registerNode(fromId, {
                    endCol: fromIdx + fromId.length,
                    endLine: lineNo,
                    startCol: fromIdx,
                    startLine: lineNo
                }, 'requirement');
                registerNode(toId, {
                    endCol: toIdx + toId.length,
                    endLine: lineNo,
                    startCol: toIdx,
                    startLine: lineNo
                }, 'requirement');
                const key = `${fromId}->${toId}`;
                const idx = edgeCounts.get(key) ?? 0;
                edgeCounts.set(key, idx + 1);
                edges.push({
                    edgeId: `${key}#${idx}`,
                    edgeType: relType,
                    fromId,
                    label: null,
                    lineRange: { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                    toId
                });
                i++;
                continue;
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
            { displayName: 'Contains', key: 'contains', syntax: '- contains ->' },
            { displayName: 'Copies', key: 'copies', syntax: '- copies ->' },
            { displayName: 'Derives', key: 'derives', syntax: '- derives ->' },
            { displayName: 'Refines', key: 'refines', syntax: '- refines ->' },
            { displayName: 'Satisfies', key: 'satisfies', syntax: '- satisfies ->' },
            { displayName: 'Traces', key: 'traces', syntax: '- traces ->' },
            { displayName: 'Verifies', key: 'verifies', syntax: '- verifies ->' }
        ];
    },
    getNodeShapes() {
        return [
            { displayName: 'Design Constraint', key: 'designConstraint' },
            { displayName: 'Element', key: 'element' },
            { displayName: 'Functional Requirement', key: 'functionalRequirement' },
            { displayName: 'Interface Requirement', key: 'interfaceRequirement' },
            { displayName: 'Performance Requirement', key: 'performanceRequirement' },
            { displayName: 'Physical Requirement', key: 'physicalRequirement' },
            { displayName: 'Requirement', key: 'requirement' }
        ];
    }
};
