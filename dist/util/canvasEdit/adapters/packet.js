// src/lib/util/canvasEdit/adapters/packet.ts
//
// Packet-beta adapter for canvasEdit.
//
// Packet syntax:
//   packet-beta
//   title UDP Packet
//   0-15: "Source Port"
//   16-31: "Destination Port"
//   32: "Single Bit"
//
// Each data row is a bit-range row: `start[-end]: "Label"`
// Node id = `pk_<lineNo>` (1-indexed), label = quoted text.
import { noopDom } from '../domAdapters';
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*packet(?:-beta)?\b/.test(line);
}
function isTitleLine(line) {
    return /^\s*title\b/.test(line);
}
/** Parse a bit-range data row. Returns label or null. */
function parseDataLine(line) {
    const m = line.match(/^\s*\d+(?:-\d+)?\s*:\s*"([^"]*)"/);
    return m ? m[1] : null;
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
        const label = parseDataLine(line);
        if (label !== null) {
            const id = `pk_${lineNo}`;
            const node = {
                declarationRange: {
                    endCol: line.length,
                    endLine: lineNo,
                    startCol: 0,
                    startLine: lineNo
                },
                id,
                label,
                referencedAtRanges: [],
                shape: 'field'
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
        throw new Error(`packet adapter: op '${op.type}' not supported`);
    }
    const lines = source.split('\n');
    const lastLine = lines.length;
    const indent = detectIndent(source);
    switch (op.type) {
        // -----------------------------------------------------------------------
        case 'createNodeAndEdge': {
            const label = op.newNodeLabel || 'New';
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
                    description: `createNodeAndEdge: append packet field '${label}'`,
                    range: insertRange,
                    replacement: `${trailingNewline}${indent}0-7: "${label}"\n`
                }
            ];
        }
        // -----------------------------------------------------------------------
        case 'deleteNode': {
            const nodeId = op.nodeId;
            const index = extractIndex(source);
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`packet adapter deleteNode: nodeId '${nodeId}' not found`);
            const lineNo = node.declarationRange.startLine;
            return [
                {
                    description: `deleteNode: remove packet field '${nodeId}'`,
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
                throw new Error(`packet adapter renameLabel: nodeId '${nodeId}' not found`);
            const lineNo = node.declarationRange.startLine;
            const lineText = lines[lineNo - 1];
            // Replace the quoted label portion
            const newLine = lineText.replace(/"[^"]*"/, `"${op.newLabel}"`);
            return [
                {
                    description: `renameLabel: packet field '${nodeId}' -> '${op.newLabel}'`,
                    range: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                    replacement: newLine
                }
            ];
        }
        default:
            throw new Error(`packet adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------
export const packetAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'packet',
    dom: noopDom,
    extractIndex,
    getEdgeTypes() {
        return [];
    },
    getNodeShapes() {
        return [{ displayName: 'Field', key: 'field' }];
    }
};
