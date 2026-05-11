// src/lib/util/canvasEdit/adapters/mindmap.ts
//
// Mindmap adapter for canvasEdit.
//
// Mindmap syntax uses indentation to express hierarchy — there are no explicit
// edge declarations. Each non-header, non-empty line is a node whose depth in
// the tree is determined by its leading-whitespace indent level.
//
// Node IDs are synthetic because mindmap syntax has no explicit identifiers.
// We generate sequential IDs `n1, n2, ...` based on encounter order during
// parsing. The mapping from synthetic ID → source line is stored in the index
// via declarationRange so that buildPatch can find the right line.
import { dagreGenericDom } from '../domAdapters';
const SHAPE_DELIMITERS = [
    { close: '))', open: '((', shape: 'circle' },
    { close: '}}', open: '{{', shape: 'hexagon' },
    { close: ')', open: '(', shape: 'round' },
    { close: ']', open: '[', shape: 'rect' }
];
const SHAPE_TO_DELIMS = {
    circle: ['((', '))'],
    hexagon: ['{{', '}}'],
    rect: ['[', ']'],
    round: ['(', ')']
};
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*mindmap\b/.test(line);
}
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
/** Count leading spaces (tabs count as 1, matching mermaid behaviour). */
function indentOf(line) {
    const m = line.match(/^(\s*)/);
    return m ? m[1].length : 0;
}
/**
 * Parse a mindmap content line into its indent level, shape, and label.
 *
 * Mermaid mindmap nodes may optionally have an identifier prefix before the
 * shape delimiter, e.g. `root((Mind Map))` — the identifier is not the label;
 * the content inside the delimiters is. We try to match:
 *   <optional_word><open_delim><content><close_delim>
 * as well as the delimiter-only form with no prefix.
 * Anything that doesn't match a delimiter is bare text (shape 'default').
 */
function parseLine(line) {
    const indent = indentOf(line);
    const text = line.trim();
    for (const { open, close, shape } of SHAPE_DELIMITERS) {
        // Escape delimiter characters for use as regex literals.
        const escapedOpen = open.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const escapedClose = close.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // Optional bare identifier prefix, then open delimiter, content, close delimiter.
        const re = new RegExp(`^([A-Za-z_][\\w-]*)?(${escapedOpen})(.+)(${escapedClose})$`);
        const m = text.match(re);
        if (m) {
            const prefix = m[1] ?? '';
            const label = m[3];
            return { indent, label, prefix, shape };
        }
    }
    return { indent, label: text, prefix: '', shape: 'default' };
}
/** Render a node text portion (without indent) given label, shape, and optional id prefix. */
function formatNodeText(label, shape, prefix = '') {
    const delims = SHAPE_TO_DELIMS[shape];
    if (!delims)
        return label; // 'default' or unknown → bare text
    return `${prefix}${delims[0]}${label}${delims[1]}`;
}
/** Delete line `line` (1-indexed) by replacing it + its terminating newline. */
function deleteLineRange(line) {
    return { endCol: 0, endLine: line + 1, startCol: 0, startLine: line };
}
// ---------------------------------------------------------------------------
// Adapter (object keys in alphabetical order — sort-keys/sort-keys-fix rule)
// ---------------------------------------------------------------------------
export const mindmapAdapter = {
    buildPatch(source, op) {
        const index = this.extractIndex(source);
        const lines = source.split('\n');
        switch (op.type) {
            case 'createNodeAndEdge': {
                // Find the parent node's line and determine its subtree end so we can
                // insert the new child immediately after the subtree.
                const parent = index.nodes.get(op.fromId);
                if (!parent)
                    throw new Error(`createNodeAndEdge: parent nodeId ${op.fromId} not found`);
                const parentLineNo = parent.declarationRange.startLine; // 1-indexed
                const parentLine = lines[parentLineNo - 1];
                const parentIndent = indentOf(parentLine);
                const childIndent = ' '.repeat(parentIndent + 2);
                // Find the last line in the parent's subtree: scan forward past all
                // lines whose indent is strictly greater than parentIndent.
                let subtreeEndLineNo = parentLineNo;
                for (let i = parentLineNo; i < lines.length; i++) {
                    const ln = lines[i];
                    if (ln.trim().length === 0)
                        continue;
                    if (indentOf(ln) > parentIndent) {
                        subtreeEndLineNo = i + 1; // 1-indexed
                    }
                    else {
                        break;
                    }
                }
                // Insert after subtreeEndLineNo.
                const insertAfterLineNo = subtreeEndLineNo; // 1-indexed line to insert after
                const insertLineText = lines[insertAfterLineNo - 1];
                const insertStartCol = insertLineText.length;
                const newText = formatNodeText(op.newNodeLabel, op.newNodeShape);
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
                        range: {
                            endCol: insertStartCol,
                            endLine: insertAfterLineNo,
                            startCol: insertStartCol,
                            startLine: insertAfterLineNo
                        },
                        replacement: `\n${childIndent}${newText}`
                    }
                ];
            }
            case 'deleteNode': {
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`deleteNode: nodeId ${op.nodeId} not found`);
                const nodeLineNo = node.declarationRange.startLine; // 1-indexed
                const nodeLine = lines[nodeLineNo - 1];
                const nodeIndent = indentOf(nodeLine);
                // Collect all lines to delete: node line + every subsequent line whose
                // indent is strictly greater (the subtree).
                const linesToDelete = new Set();
                linesToDelete.add(nodeLineNo);
                for (let i = nodeLineNo; i < lines.length; i++) {
                    const ln = lines[i];
                    if (ln.trim().length === 0)
                        continue;
                    if (indentOf(ln) > nodeIndent) {
                        linesToDelete.add(i + 1); // 1-indexed
                    }
                    else {
                        break;
                    }
                }
                // Emit patches in reverse order (highest line first) so earlier
                // deletions don't shift remaining line numbers.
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
                const lineNo = node.declarationRange.startLine;
                const line = lines[lineNo - 1];
                const parsed = parseLine(line);
                const indentStr = line.match(/^(\s*)/)?.[1] ?? '';
                const newText = `${indentStr}${formatNodeText(op.newLabel, parsed.shape, parsed.prefix)}`;
                return [
                    {
                        description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
                        range: {
                            endCol: line.length,
                            endLine: lineNo,
                            startCol: 0,
                            startLine: lineNo
                        },
                        replacement: newText
                    }
                ];
            }
            case 'changeShape': {
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`changeShape: nodeId ${op.nodeId} not found`);
                const lineNo = node.declarationRange.startLine;
                const line = lines[lineNo - 1];
                const parsed = parseLine(line);
                const indentStr = line.match(/^(\s*)/)?.[1] ?? '';
                const newText = `${indentStr}${formatNodeText(parsed.label, op.newShape, parsed.prefix)}`;
                return [
                    {
                        description: `changeShape ${op.nodeId} -> ${op.newShape}`,
                        range: {
                            endCol: line.length,
                            endLine: lineNo,
                            startCol: 0,
                            startLine: lineNo
                        },
                        replacement: newText
                    }
                ];
            }
            case 'deleteEdge':
                throw new Error('mindmap has no explicit edges');
            case 'changeEdgeType':
                throw new Error('mindmap has no explicit edges');
            case 'addEdgeLabel':
                throw new Error('mindmap has no explicit edges');
            default:
                throw new Error(`mindmapAdapter: op '${op.type}' not implemented`);
        }
    },
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'mindmap',
    dom: dagreGenericDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        const edgeCounts = new Map();
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
        // Stack entries: [indent, nodeId] — tracks the current ancestor chain.
        const stack = [];
        let nodeCounter = 0;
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
            if (line.trim().length === 0)
                continue;
            // Parse this node line.
            nodeCounter += 1;
            const nodeId = `n${nodeCounter}`;
            const parsed = parseLine(line);
            const declRange = {
                endCol: line.length,
                endLine: lineNo,
                startCol: 0,
                startLine: lineNo
            };
            nodes.set(nodeId, {
                declarationRange: declRange,
                id: nodeId,
                label: parsed.label,
                referencedAtRanges: [],
                shape: parsed.shape
            });
            // Pop stack until top has smaller indent than current line.
            while (stack.length > 0 && stack[stack.length - 1][0] >= parsed.indent) {
                stack.pop();
            }
            // If there is a parent on the stack, create an implicit edge.
            if (stack.length > 0) {
                const parentId = stack[stack.length - 1][1];
                const key = `${parentId}->${nodeId}`;
                const edgeIdx = edgeCounts.get(key) ?? 0;
                edgeCounts.set(key, edgeIdx + 1);
                edges.push({
                    edgeId: `${key}#${edgeIdx}`,
                    edgeType: 'tree',
                    fromId: parentId,
                    label: null,
                    lineRange: declRange,
                    toId: nodeId
                });
            }
            stack.push([parsed.indent, nodeId]);
        }
        return {
            diagramHeaderRange: headerRange,
            edges,
            insertionPointLine: lastNonEmptyLine + 1,
            nodes
        };
    },
    getAddChildOp(parentId) {
        // Generate a collision-resistant new node id; the caller may pass it
        // back as op.newNodeId in createNodeAndEdge.
        const newNodeId = `mm_${Date.now()}`;
        return {
            fromId: parentId,
            newNodeId,
            newNodeLabel: 'New',
            newNodeShape: 'default',
            type: 'createNodeAndEdge'
        };
    },
    getEdgeTypes() {
        return [{ displayName: 'Hierarchy', key: 'tree', syntax: 'indent' }];
    },
    getNodeShapes() {
        return [
            { displayName: 'Default', key: 'default' },
            { displayName: 'Square', key: 'rect' },
            { displayName: 'Round', key: 'round' },
            { displayName: 'Circle', key: 'circle' },
            { displayName: 'Hexagon', key: 'hexagon' }
        ];
    }
};
