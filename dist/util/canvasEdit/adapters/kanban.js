// src/lib/util/canvasEdit/adapters/kanban.ts
//
// Kanban adapter for canvasEdit.
//
// Kanban syntax uses a two-level indentation hierarchy:
//   kanban
//     Todo
//       [Task 1]
//       [Task 2]
//     In Progress
//       [Task 3]@{assigned: 'me'}
//
// Columns are top-level (indent > header indent) bare-text lines.
// Cards are indented lines containing [label] with optional @{...} metadata.
//
// Node IDs:
//   - Columns: slugified name, e.g. "todo", "in_progress"
//   - Cards:   "c_<lineNumber>" where lineNumber is 1-indexed
import { dagreGenericDom } from '../domAdapters';
// Side-channel metadata map (not part of NodeInfo to keep types clean)
const metaMap = new WeakMap();
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*kanban\b/.test(line);
}
/** Count leading whitespace characters */
function indentOf(line) {
    const m = line.match(/^(\s*)/);
    return m ? m[1].length : 0;
}
/** Slugify a column name to a stable, URL-safe id */
function slugify(name) {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}
/** Delete line `lineNo` (1-indexed) and its trailing newline */
function deleteLineRange(lineNo) {
    return { endCol: 0, endLine: lineNo + 1, startCol: 0, startLine: lineNo };
}
/**
 * Parse a card line: `    [Card name]@{assigned: 'me'}`
 * Returns { label, metadata } if the (trimmed) line matches the card pattern,
 * otherwise returns null.
 */
function parseCardLine(line) {
    const trimmed = line.trim();
    // Card form: [label] optionally followed by @{...}
    const m = trimmed.match(/^\[([^\]]+)\](@\{[^}]*\})?$/);
    if (!m)
        return null;
    return { label: m[1], metadata: m[2] ?? '' };
}
// ---------------------------------------------------------------------------
// extractIndex
// ---------------------------------------------------------------------------
function extractIndex(source) {
    const lines = source.split('\n');
    const nodes = new Map();
    const edges = [];
    const edgeCounts = new Map();
    let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
    let lastNonEmptyLine = 0;
    // The indent level at which columns live (first non-header content indent)
    let columnIndent = null;
    let currentColumnId = '';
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
    function addEdge(fromId, toId, lineNo) {
        const key = `${fromId}->${toId}`;
        const idx = edgeCounts.get(key) ?? 0;
        edgeCounts.set(key, idx + 1);
        const lineText = lines[lineNo - 1];
        edges.push({
            edgeId: `${key}#${idx}`,
            edgeType: 'tree',
            fromId,
            label: null,
            lineRange: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
            toId
        });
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
        if (line.trim().length === 0)
            continue;
        const indent = indentOf(line);
        // Establish column indent from first non-header content line
        if (columnIndent === null) {
            columnIndent = indent;
        }
        if (indent === columnIndent) {
            // This is a column line: bare text (no brackets)
            const text = line.trim();
            // Skip if it looks like a card (shouldn't happen at column indent, but defensive)
            if (parseCardLine(line) !== null)
                continue;
            const colId = slugify(text);
            addNode(colId, text, 'column', lineNo, {
                columnId: undefined,
                kind: 'column',
                lineNo,
                metadata: ''
            });
            currentColumnId = colId;
        }
        else if (indent > columnIndent) {
            // Possibly a card line
            const card = parseCardLine(line);
            if (card && currentColumnId) {
                const cardId = `c_${lineNo}`;
                addNode(cardId, card.label, 'card', lineNo, {
                    columnId: currentColumnId,
                    kind: 'card',
                    lineNo,
                    metadata: card.metadata
                });
                addEdge(currentColumnId, cardId, lineNo);
            }
        }
    }
    return {
        diagramHeaderRange: headerRange,
        edges,
        insertionPointLine: lastNonEmptyLine + 1,
        nodes
    };
}
// ---------------------------------------------------------------------------
// buildPatch
// ---------------------------------------------------------------------------
function buildPatch(source, op) {
    // Unsupported ops
    if (op.type === 'addEdgeLabel' ||
        op.type === 'changeEdgeType' ||
        op.type === 'changeShape' ||
        op.type === 'createEdge' ||
        op.type === 'deleteEdge') {
        throw new Error(`kanban adapter: op '${op.type}' not supported in kanban`);
    }
    const index = extractIndex(source);
    const lines = source.split('\n');
    switch (op.type) {
        // ------------------------------------------------------------------
        case 'createNodeAndEdge': {
            const parentId = op.fromId;
            const parentNode = index.nodes.get(parentId);
            if (!parentNode)
                throw new Error(`createNodeAndEdge: parentId '${parentId}' not found`);
            const meta = metaMap.get(parentNode);
            if (meta?.kind !== 'column') {
                throw new Error(`createNodeAndEdge: '${parentId}' is not a column`);
            }
            const label = op.newNodeLabel || 'New';
            const columnLineNo = meta.lineNo;
            const columnIndentLen = indentOf(lines[columnLineNo - 1]);
            const cardIndent = ' '.repeat(columnIndentLen + 2);
            // Find the last card line belonging to this column: scan forward past
            // lines with indent > columnIndentLen, stopping at next column or EOF.
            let insertAfterLineNo = columnLineNo;
            for (let i = columnLineNo; i < lines.length; i++) {
                const ln = lines[i];
                if (ln.trim().length === 0)
                    continue;
                if (indentOf(ln) > columnIndentLen) {
                    insertAfterLineNo = i + 1; // 1-indexed
                }
                else {
                    break;
                }
            }
            // Insert after insertAfterLineNo
            const insertLineText = lines[insertAfterLineNo - 1];
            const insertStartCol = insertLineText.length;
            return [
                {
                    description: `createNodeAndEdge: add card '${label}' to column '${parentId}'`,
                    range: {
                        endCol: insertStartCol,
                        endLine: insertAfterLineNo,
                        startCol: insertStartCol,
                        startLine: insertAfterLineNo
                    },
                    replacement: `\n${cardIndent}[${label}]`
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
            if (meta?.kind === 'card') {
                // Delete just this card line
                return [
                    {
                        description: `deleteNode: delete card '${nodeId}'`,
                        range: deleteLineRange(meta.lineNo),
                        replacement: ''
                    }
                ];
            }
            if (meta?.kind === 'column') {
                // Delete column line + all subsequent card lines until next column
                const colLineNo = meta.lineNo;
                const colIndent = indentOf(lines[colLineNo - 1]);
                const lineNos = [colLineNo];
                for (let i = colLineNo; i < lines.length; i++) {
                    const ln = lines[i];
                    if (ln.trim().length === 0)
                        continue;
                    if (indentOf(ln) > colIndent) {
                        lineNos.push(i + 1); // 1-indexed
                    }
                    else {
                        break;
                    }
                }
                // Emit patches in descending order to avoid line-number shifting
                return lineNos
                    .sort((a, b) => b - a)
                    .map((ln) => ({
                    description: `deleteNode: delete column '${nodeId}' — line ${ln}`,
                    range: deleteLineRange(ln),
                    replacement: ''
                }));
            }
            throw new Error(`deleteNode: unknown node kind for '${nodeId}'`);
        }
        // ------------------------------------------------------------------
        case 'renameLabel': {
            const nodeId = op.nodeId;
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`renameLabel: nodeId '${nodeId}' not found`);
            const meta = metaMap.get(node);
            const newLabel = op.newLabel;
            const lineNo = meta?.lineNo ?? node.declarationRange.startLine;
            const lineText = lines[lineNo - 1];
            if (meta?.kind === 'card') {
                // Replace text inside [...]  preserving indentation and metadata suffix
                const indentStr = lineText.match(/^(\s*)/)?.[1] ?? '';
                const newLineText = `${indentStr}[${newLabel}]${meta.metadata}`;
                return [
                    {
                        description: `renameLabel: card '${nodeId}' -> '${newLabel}'`,
                        range: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                        replacement: newLineText
                    }
                ];
            }
            if (meta?.kind === 'column') {
                // Replace the bare column text preserving indentation
                const indentStr = lineText.match(/^(\s*)/)?.[1] ?? '';
                return [
                    {
                        description: `renameLabel: column '${nodeId}' -> '${newLabel}'`,
                        range: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                        replacement: `${indentStr}${newLabel}`
                    }
                ];
            }
            throw new Error(`renameLabel: unknown node kind for '${nodeId}'`);
        }
        default:
            throw new Error(`kanban adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export (keys in alphabetical order per sort-keys ESLint rule)
// ---------------------------------------------------------------------------
export const kanbanAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'kanban',
    dom: dagreGenericDom,
    extractIndex,
    getAddChildOp(parentId) {
        return {
            fromId: parentId,
            newNodeId: `kb_${Date.now()}`,
            newNodeLabel: 'New',
            newNodeShape: 'card',
            type: 'createNodeAndEdge'
        };
    },
    getEdgeTypes() {
        return [{ displayName: 'Group', key: 'tree', syntax: 'indent' }];
    },
    getNodeShapes() {
        return [
            { displayName: 'Card', key: 'card' },
            { displayName: 'Column', key: 'column' }
        ];
    }
};
