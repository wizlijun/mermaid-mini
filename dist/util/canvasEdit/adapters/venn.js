// src/lib/util/canvasEdit/adapters/venn.ts
//
// Venn diagram adapter for canvasEdit.
//
// Venn syntax (mermaid 11):
//   venn
//       "A" : [1, 2, 3]
//       "B" : [2, 3, 4]
//       "C" : [3, 4, 5]
//
// Each data row defines a set: `"SetName" : [elements]`
// Node id = the set name (may have spaces), label = same.
// If a collision occurs, a synthetic suffix is appended.
import { noopDom } from '../domAdapters';
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*venn\b/.test(line);
}
function isTitleLine(line) {
    return /^\s*title\b/.test(line);
}
/** Parse a set row. Returns { name, rest } or null. */
function parseSetLine(line) {
    // "SetName" : [...]  — name is everything between the first pair of quotes
    const m = line.match(/^\s*"([^"]+)"\s*:(.*)/);
    if (!m)
        return null;
    return { name: m[1], rest: m[2].trim() };
}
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
        if (isTitleLine(line))
            continue;
        const parsed = parseSetLine(line);
        if (parsed !== null) {
            let id = parsed.name;
            // Resolve collisions with a numeric suffix
            if (nodes.has(id)) {
                let suffix = 2;
                while (nodes.has(`${id}_${suffix}`))
                    suffix++;
                id = `${id}_${suffix}`;
            }
            const node = {
                declarationRange: {
                    endCol: line.length,
                    endLine: lineNo,
                    startCol: 0,
                    startLine: lineNo
                },
                id,
                label: parsed.name,
                referencedAtRanges: [],
                shape: 'set'
            };
            nodes.set(id, node);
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
    if (op.type === 'addEdgeLabel' ||
        op.type === 'changeEdgeType' ||
        op.type === 'changeShape' ||
        op.type === 'createEdge' ||
        op.type === 'deleteEdge') {
        throw new Error(`venn adapter: op '${op.type}' not supported`);
    }
    const lines = source.split('\n');
    const lastLine = lines.length;
    const indent = detectIndent(source);
    switch (op.type) {
        // -----------------------------------------------------------------------
        case 'createNodeAndEdge': {
            const label = op.newNodeLabel || 'NewSet';
            const sourceEndsWithNewline = source.endsWith('\n');
            const trailingNewline = sourceEndsWithNewline ? '' : '\n';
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
                    description: `createNodeAndEdge: append venn set '${label}'`,
                    range: insertRange,
                    replacement: `${trailingNewline}${indent}"${label}" : []\n`
                }
            ];
        }
        // -----------------------------------------------------------------------
        case 'deleteNode': {
            const nodeId = op.nodeId;
            const index = extractIndex(source);
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`venn adapter deleteNode: nodeId '${nodeId}' not found`);
            const lineNo = node.declarationRange.startLine;
            return [
                {
                    description: `deleteNode: remove venn set '${nodeId}'`,
                    range: deleteLineRange(lineNo),
                    replacement: ''
                }
            ];
        }
        // -----------------------------------------------------------------------
        case 'renameLabel': {
            const nodeId = op.nodeId;
            const index = extractIndex(source);
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`venn adapter renameLabel: nodeId '${nodeId}' not found`);
            const lineNo = node.declarationRange.startLine;
            const lineText = lines[lineNo - 1];
            // Replace the first quoted name
            const newLine = lineText.replace(/"[^"]*"/, `"${op.newLabel}"`);
            return [
                {
                    description: `renameLabel: venn set '${nodeId}' -> '${op.newLabel}'`,
                    range: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                    replacement: newLine
                }
            ];
        }
        default:
            throw new Error(`venn adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------
export const vennAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'venn',
    dom: noopDom,
    extractIndex,
    getEdgeTypes() {
        return [];
    },
    getNodeShapes() {
        return [{ displayName: 'Set', key: 'set' }];
    }
};
