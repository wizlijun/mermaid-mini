import { noopDom } from '../domAdapters';
// ─── Constants ───────────────────────────────────────────────────────────────
const C4_ELEMENT_TYPES = new Set([
    'Boundary',
    'Component',
    'ComponentDb',
    'ComponentDb_Ext',
    'ComponentQueue',
    'ComponentQueue_Ext',
    'Component_Ext',
    'Container',
    'ContainerDb',
    'ContainerDb_Ext',
    'ContainerQueue',
    'ContainerQueue_Ext',
    'Container_Boundary',
    'Container_Ext',
    'Enterprise_Boundary',
    'Person',
    'Person_Ext',
    'System',
    'SystemDb',
    'SystemDb_Ext',
    'SystemQueue',
    'SystemQueue_Ext',
    'System_Boundary',
    'System_Ext'
]);
const C4_KEYWORDS = new Set([
    'LAYOUT_LEFT_RIGHT',
    'LAYOUT_TOP_DOWN',
    'SHOW_LEGEND',
    'UpdateElementStyle',
    'UpdateLayoutConfig',
    'UpdateRelStyle',
    'title'
]);
// ─── Regexes ─────────────────────────────────────────────────────────────────
// Groups: 1=elementType, 2=id, 3=label, 4=description
const ELEMENT_RE = /^\s*(\w+)\(\s*([\w_]+)\s*(?:,\s*"([^"]*)"\s*)?(?:,\s*"([^"]*)"\s*)?(?:,\s*[^)]+)?\)/;
// Groups: 1=relType, 2=fromId, 3=toId, 4=label
const REL_RE = /^\s*(BiRel|Rel(?:_(?:Up|Down|Left|Right|U|D|L|R))?)\(\s*([\w_]+)\s*,\s*([\w_]+)\s*(?:,\s*"([^"]*)"\s*)?(?:,\s*"[^"]*")?\s*\)/;
const HEADER_RE = /^\s*C4(Context|Container|Component|Deployment|Dynamic)\b/;
// ─── Helpers ─────────────────────────────────────────────────────────────────
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
function isHeaderLine(line) {
    return HEADER_RE.test(line);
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
/**
 * Replace the third argument (label, second quoted string) in a C4 function-call line.
 * e.g. `    System(foo, "Old Label", "desc")` → `    System(foo, "New Label", "desc")`
 */
function replaceNodeLabel(line, newLabel) {
    // Replace the first quoted string after the id argument
    return line.replace(/^(\s*\w+\(\s*[\w_]+\s*,\s*)"[^"]*"/, `$1"${newLabel}"`);
}
/**
 * Replace the element-type function name at the start of a C4 declaration line.
 * e.g. `    System(foo, "label")` → `    Person(foo, "label")`
 */
function replaceElementType(line, newType) {
    return line.replace(/^(\s*)\w+(\()/, `$1${newType}$2`);
}
/**
 * Replace the Rel/BiRel function name in a relation line.
 */
function replaceRelType(line, newRelType) {
    return line.replace(/^(\s*)(BiRel|Rel(?:_(?:Up|Down|Left|Right|U|D|L|R))?)(\()/, `$1${newRelType}$3`);
}
/**
 * Replace (or insert) the label argument (third arg) in a Rel line.
 * e.g. `Rel(a, b)` → `Rel(a, b, "label")`
 * e.g. `Rel(a, b, "old")` → `Rel(a, b, "new")`
 */
function replaceRelLabel(line, newLabel) {
    // Does it already have a third quoted argument?
    const hasThirdArg = /\(\s*[\w_]+\s*,\s*[\w_]+\s*,\s*"[^"]*"/.test(line);
    if (hasThirdArg) {
        // Replace existing third arg
        return line.replace(/^(\s*(?:BiRel|Rel(?:_(?:Up|Down|Left|Right|U|D|L|R))?)\(\s*[\w_]+\s*,\s*[\w_]+\s*,\s*)"[^"]*"/, `$1"${newLabel}"`);
    }
    // Insert third arg before closing paren (may have a fourth tech arg already)
    return line.replace(/^(\s*(?:BiRel|Rel(?:_(?:Up|Down|Left|Right|U|D|L|R))?)\(\s*[\w_]+\s*,\s*[\w_]+\s*)(\))/, `$1, "${newLabel}"$2`);
}
// ─── Adapter ─────────────────────────────────────────────────────────────────
export const c4Adapter = {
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
                        replacement: `${trailingNewline}${indent}Rel(${op.fromId}, ${op.toId}, "")\n`
                    }
                ];
            }
            case 'createNodeAndEdge': {
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
                        range: insertRange,
                        replacement: `${trailingNewline}${indent}System(${op.newNodeId}, "${op.newNodeLabel}", "")\n` +
                            `${indent}Rel(${op.fromId}, ${op.newNodeId}, "")\n`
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
                const declLine = lines[node.declarationRange.startLine - 1];
                const newLine = replaceNodeLabel(declLine, op.newLabel);
                return [
                    {
                        description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
                        range: {
                            endCol: declLine.length,
                            endLine: node.declarationRange.startLine,
                            startCol: 0,
                            startLine: node.declarationRange.startLine
                        },
                        replacement: newLine
                    }
                ];
            }
            case 'changeShape': {
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`changeShape: nodeId ${op.nodeId} not found`);
                const declLine = lines[node.declarationRange.startLine - 1];
                const newLine = replaceElementType(declLine, op.newShape);
                return [
                    {
                        description: `changeShape ${op.nodeId} -> ${op.newShape}`,
                        range: {
                            endCol: declLine.length,
                            endLine: node.declarationRange.startLine,
                            startCol: 0,
                            startLine: node.declarationRange.startLine
                        },
                        replacement: newLine
                    }
                ];
            }
            case 'changeEdgeType': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`changeEdgeType: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                const newLine = replaceRelType(lineText, op.newType);
                return [
                    {
                        description: `changeEdgeType ${op.edgeId} -> ${op.newType}`,
                        range: {
                            endCol: lineText.length,
                            endLine: edge.lineRange.startLine,
                            startCol: 0,
                            startLine: edge.lineRange.startLine
                        },
                        replacement: newLine
                    }
                ];
            }
            case 'addEdgeLabel': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`addEdgeLabel: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                const newLine = replaceRelLabel(lineText, op.label);
                return [
                    {
                        description: `addEdgeLabel ${op.edgeId} -> "${op.label}"`,
                        range: {
                            endCol: lineText.length,
                            endLine: edge.lineRange.startLine,
                            startCol: 0,
                            startLine: edge.lineRange.startLine
                        },
                        replacement: newLine
                    }
                ];
            }
            default:
                throw new Error(`c4Adapter: op '${op.type}' not implemented yet`);
        }
    },
    category: 'graph',
    diagramType: 'c4',
    dom: noopDom,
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
            // Skip known non-node keywords (bare lines like `title ...`)
            const trimmed = line.trim();
            if (C4_KEYWORDS.has(trimmed.split(/[\s(]/)[0]))
                continue;
            // Try to parse as a Rel line first (more specific)
            const relMatch = line.match(REL_RE);
            if (relMatch) {
                const [, relType, fromId, toId, label] = relMatch;
                void relType; // stored in edgeType below
                const key = `${fromId}->${toId}`;
                const idx = edgeCounts.get(key) ?? 0;
                edgeCounts.set(key, idx + 1);
                // Normalise directional variants to 'Rel' for edge type key
                const edgeTypeKey = relType === 'BiRel' ? 'BiRel' : 'Rel';
                edges.push({
                    edgeId: `${key}#${idx}`,
                    edgeType: edgeTypeKey,
                    fromId,
                    label: label ?? null,
                    lineRange: { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                    toId
                });
                continue;
            }
            // Try to parse as a node element
            const elemMatch = line.match(ELEMENT_RE);
            if (elemMatch) {
                const [, elementType, id, label] = elemMatch;
                if (!C4_ELEMENT_TYPES.has(elementType))
                    continue;
                const range = {
                    endCol: line.length,
                    endLine: lineNo,
                    startCol: 0,
                    startLine: lineNo
                };
                const existing = nodes.get(id);
                if (!existing) {
                    nodes.set(id, {
                        declarationRange: range,
                        id,
                        label: label ?? id,
                        referencedAtRanges: [],
                        shape: elementType
                    });
                }
                else {
                    existing.referencedAtRanges.push(range);
                }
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
            { displayName: 'Bidirectional', key: 'BiRel', syntax: 'BiRel' },
            { displayName: 'Relation', key: 'Rel', syntax: 'Rel' }
        ];
    },
    getNodeShapes() {
        return [
            { displayName: 'Boundary', key: 'Boundary' },
            { displayName: 'Component', key: 'Component' },
            { displayName: 'Component DB', key: 'ComponentDb' },
            { displayName: 'Container', key: 'Container' },
            { displayName: 'Container DB', key: 'ContainerDb' },
            { displayName: 'Person', key: 'Person' },
            { displayName: 'External Person', key: 'Person_Ext' },
            { displayName: 'System', key: 'System' },
            { displayName: 'System DB', key: 'SystemDb' },
            { displayName: 'System Boundary', key: 'System_Boundary' },
            { displayName: 'External System', key: 'System_Ext' }
        ];
    }
};
