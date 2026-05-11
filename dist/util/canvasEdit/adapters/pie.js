// src/lib/util/canvasEdit/adapters/pie.ts
//
// Pie chart adapter for canvasEdit.
//
// Pie syntax:
//   pie title Pets
//       "Dogs" : 386
//       "Cats" : 85
//       "Rats" : 15
//
// Each quoted data row is a "slice" node.
// Node IDs use a synthetic prefix: p_<lineNo> (1-indexed).
// No edges — this diagram has no graph/edge semantics.
import { noopDom } from '../domAdapters';
const metaMap = new WeakMap();
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*pie\b/.test(line);
}
function isKeywordLine(line) {
    return /^\s*(pie|title|showData)\b/.test(line);
}
/**
 * Parse a data row: `    "Label" : 386`
 * Returns { label, value } or null.
 */
function parseDataRow(line) {
    const m = line.match(/^\s*"([^"]+)"\s*:\s*(\S+)/);
    if (!m)
        return null;
    return { label: m[1], value: m[2] };
}
/** Delete line `lineNo` (1-indexed) and its trailing newline */
function deleteLineRange(lineNo) {
    return { endCol: 0, endLine: lineNo + 1, startCol: 0, startLine: lineNo };
}
function detectIndent(source) {
    const lines = source.split('\n');
    for (const line of lines) {
        const m = line.match(/^(\s+)\S/);
        if (m)
            return m[1];
    }
    return '    ';
}
// ---------------------------------------------------------------------------
// extractIndex
// ---------------------------------------------------------------------------
function extractIndex(source) {
    const lines = source.split('\n');
    const nodes = new Map();
    let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
    let lastNonEmptyLine = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNo = i + 1;
        if (line.trim().length > 0)
            lastNonEmptyLine = lineNo;
        if (isHeaderLine(line)) {
            headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
            continue;
        }
        if (isKeywordLine(line))
            continue;
        const row = parseDataRow(line);
        if (row) {
            const id = `p_${lineNo}`;
            const range = {
                endCol: line.length,
                endLine: lineNo,
                startCol: 0,
                startLine: lineNo
            };
            const node = {
                declarationRange: range,
                id,
                label: row.label,
                referencedAtRanges: [],
                shape: 'slice'
            };
            nodes.set(id, node);
            metaMap.set(node, { lineNo, value: row.value });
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
    // Unsupported ops
    if (op.type === 'addEdgeLabel' ||
        op.type === 'changeEdgeType' ||
        op.type === 'changeShape' ||
        op.type === 'createEdge' ||
        op.type === 'deleteEdge') {
        throw new Error(`pie adapter: op '${op.type}' not supported`);
    }
    const index = extractIndex(source);
    const lines = source.split('\n');
    const indent = detectIndent(source);
    switch (op.type) {
        // ------------------------------------------------------------------
        case 'createNodeAndEdge': {
            const label = op.newNodeLabel || 'New';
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
            return [
                {
                    description: `createNodeAndEdge: append slice '${label}'`,
                    range: insertRange,
                    replacement: `${trailingNewline}${indent}"${label}" : 1`
                }
            ];
        }
        // ------------------------------------------------------------------
        case 'deleteNode': {
            const node = index.nodes.get(op.nodeId);
            if (!node)
                throw new Error(`deleteNode: nodeId '${op.nodeId}' not found`);
            const meta = metaMap.get(node);
            if (!meta)
                throw new Error(`deleteNode: no metadata for '${op.nodeId}'`);
            return [
                {
                    description: `deleteNode: delete slice '${op.nodeId}'`,
                    range: deleteLineRange(meta.lineNo),
                    replacement: ''
                }
            ];
        }
        // ------------------------------------------------------------------
        case 'renameLabel': {
            const node = index.nodes.get(op.nodeId);
            if (!node)
                throw new Error(`renameLabel: nodeId '${op.nodeId}' not found`);
            const meta = metaMap.get(node);
            if (!meta)
                throw new Error(`renameLabel: no metadata for '${op.nodeId}'`);
            const lineText = lines[meta.lineNo - 1];
            // Replace only the quoted label portion
            const newLineText = lineText.replace(/^(\s*)"[^"]+"/, `$1"${op.newLabel}"`);
            return [
                {
                    description: `renameLabel: slice '${op.nodeId}' -> '${op.newLabel}'`,
                    range: {
                        endCol: lineText.length,
                        endLine: meta.lineNo,
                        startCol: 0,
                        startLine: meta.lineNo
                    },
                    replacement: newLineText
                }
            ];
        }
        default:
            throw new Error(`pie adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export (keys in alphabetical order per sort-keys ESLint rule)
// ---------------------------------------------------------------------------
export const pieAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'pie',
    dom: noopDom,
    extractIndex,
    getEdgeTypes() {
        return [];
    },
    getNodeShapes() {
        return [{ displayName: 'Slice', key: 'slice' }];
    },
    /**
     * Pie renders each slice as a <path> plus a <text class="slice"> showing
     * the COMPUTED percentage ("79%", "17%", etc), and the labels as separate
     * <text> nodes inside <g class="legend">. When the user double-clicks a
     * `.slice` text, route the edit to the source row's VALUE (the absolute
     * number), not the percentage display.
     */
    interpretClickedText(el, visibleText, source) {
        if (el.tagName === 'text' && el.classList.contains('slice')) {
            // Find slice index among siblings
            const slices = el.parentElement?.querySelectorAll('text.slice');
            if (!slices)
                return null;
            const idx = [...slices].indexOf(el);
            if (idx < 0)
                return null;
            // Find the nth `"label" : value` row in source
            const rows = source.match(/^\s*"[^"]+"\s*:\s*[\d.]+/gm);
            if (!rows || idx >= rows.length)
                return null;
            const row = rows[idx];
            const valueMatch = row.match(/:\s*([\d.]+)/);
            if (!valueMatch)
                return null;
            return { defaultNewText: valueMatch[1], oldText: valueMatch[1] };
        }
        // Click on a legend label like "Dogs" — find that label in source quotes
        if (el.tagName === 'text' && el.closest('.legend')) {
            const labelInSource = source.match(new RegExp(`"${visibleText}"`));
            if (labelInSource) {
                return { defaultNewText: visibleText, oldText: visibleText };
            }
        }
        return null;
    }
};
