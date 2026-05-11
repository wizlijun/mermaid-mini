import { sequenceLikeDom } from '../domAdapters';
// Keywords that must not be treated as participant identifiers.
const SEQUENCE_KEYWORDS = new Set([
    'activate',
    'actor',
    'alt',
    'and',
    'as',
    'autonumber',
    'deactivate',
    'else',
    'end',
    'loop',
    'note',
    'opt',
    'over',
    'par',
    'participant',
    'rect',
    'sequenceDiagram',
    'title'
]);
// Arrow tokens — order matters: longest first to avoid mis-matching.
const ARROW_TOKENS = ['-->>', '-->', '--x', '--)', '->>', '->', '-x', '-)'];
const ARROW_TO_EDGE_TYPE = {
    '-)': 'async-open',
    '--)': 'async-open-reply',
    '-->': 'sync-reply',
    '-->>': 'async-reply',
    '--x': 'async-lost',
    '->': 'sync',
    '->>': 'async',
    '-x': 'lost'
};
const EDGE_TYPE_TO_ARROW = {
    async: '->>',
    'async-lost': '--x',
    'async-open': '-)',
    'async-open-reply': '--)',
    'async-reply': '-->>',
    lost: '-x',
    sync: '->',
    'sync-reply': '-->'
};
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
function isHeaderLine(line) {
    return /^\s*sequenceDiagram\b/.test(line);
}
/** Try to parse a line as a sequence message. Returns null if it is not one. */
function parseMessageLine(line) {
    const trimmed = line.trim();
    // Find which arrow is present and its position
    for (const arrow of ARROW_TOKENS) {
        const idx = trimmed.indexOf(arrow);
        if (idx === -1)
            continue;
        const left = trimmed.slice(0, idx).trim();
        const right = trimmed.slice(idx + arrow.length).trim();
        // left must be a valid identifier (non-empty, not a keyword that leads lines)
        if (!left || !/^[A-Za-z_][\w ]*$/.test(left))
            continue;
        const leftId = left.trim();
        if (SEQUENCE_KEYWORDS.has(leftId))
            continue;
        // right: `toId : label` or just `toId`
        const colonIdx = right.indexOf(':');
        let toId;
        let label = null;
        if (colonIdx !== -1) {
            toId = right.slice(0, colonIdx).trim();
            const labelText = right.slice(colonIdx + 1).trim();
            label = labelText.length > 0 ? labelText : null;
        }
        else {
            toId = right.trim();
        }
        if (!toId || SEQUENCE_KEYWORDS.has(toId))
            continue;
        // Validate toId looks like an identifier
        if (!/^[A-Za-z_][\w ]*$/.test(toId))
            continue;
        return { arrow, fromId: leftId, label, toId };
    }
    return null;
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
export const sequenceAdapter = {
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
                        replacement: `${trailingNewline}${indent}${op.fromId} ->> ${op.toId}\n`
                    }
                ];
            }
            case 'createNodeAndEdge': {
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId}->${op.newNodeId}`,
                        range: insertRange,
                        replacement: `${trailingNewline}${indent}participant ${op.newNodeId}\n${indent}${op.fromId} ->> ${op.newNodeId}\n`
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
                // Delete explicit declaration line if it exists (shape !== 'implicit')
                if (node.shape !== 'implicit') {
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
                if (node.shape === 'implicit') {
                    // No declaration line to rename
                    return [];
                }
                const declLine = lines[node.declarationRange.startLine - 1];
                // Replace the participant name in `participant OldName` or `actor OldName` or `participant OldName as Alias`
                const keyword = node.shape === 'actor' ? 'actor' : 'participant';
                const newDeclLine = declLine.replace(new RegExp(`^(\\s*${keyword}\\s+)${escapeRegExp(op.nodeId)}(\\s+as\\s+\\S+)?`), `$1${op.newLabel}$2`);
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
                if (node.shape === 'implicit') {
                    throw new Error(`changeShape: cannot change shape of implicit participant ${op.nodeId}`);
                }
                const declLine = lines[node.declarationRange.startLine - 1];
                const currentKeyword = node.shape === 'actor' ? 'actor' : 'participant';
                const newKeyword = op.newShape === 'actor' ? 'actor' : 'participant';
                const newDeclLine = declLine.replace(new RegExp(`^(\\s*)${currentKeyword}\\b`), `$1${newKeyword}`);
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
                const newArrow = EDGE_TYPE_TO_ARROW[op.newType];
                if (!newArrow)
                    throw new Error(`changeEdgeType: unknown edge type ${op.newType}`);
                const lineText = lines[edge.lineRange.startLine - 1];
                // Find the current arrow in the line
                let arrowMatch = null;
                for (const arrow of ARROW_TOKENS) {
                    const idx = lineText.indexOf(arrow);
                    if (idx !== -1) {
                        arrowMatch = { index: idx, length: arrow.length };
                        break;
                    }
                }
                if (!arrowMatch)
                    throw new Error(`changeEdgeType: no arrow found on edge line`);
                return [
                    {
                        description: `changeEdgeType ${op.edgeId} -> ${op.newType}`,
                        range: {
                            endCol: arrowMatch.index + arrowMatch.length,
                            endLine: edge.lineRange.startLine,
                            startCol: arrowMatch.index,
                            startLine: edge.lineRange.startLine
                        },
                        replacement: newArrow
                    }
                ];
            }
            case 'addEdgeLabel': {
                const edge = index.edges.find((e) => e.edgeId === op.edgeId);
                if (!edge)
                    throw new Error(`addEdgeLabel: edgeId ${op.edgeId} not found`);
                const lineText = lines[edge.lineRange.startLine - 1];
                // Find the arrow, then locate end of toId after arrow, then append/replace `: label`
                let arrowIdx = -1;
                let arrowLen = 0;
                for (const arrow of ARROW_TOKENS) {
                    const idx = lineText.indexOf(arrow);
                    if (idx !== -1) {
                        arrowIdx = idx;
                        arrowLen = arrow.length;
                        break;
                    }
                }
                if (arrowIdx === -1)
                    throw new Error(`addEdgeLabel: no arrow found on edge line`);
                const afterArrow = lineText.slice(arrowIdx + arrowLen);
                // afterArrow is like ` toId` or ` toId : old label`
                const colonIdx = afterArrow.indexOf(':');
                if (colonIdx !== -1) {
                    // Replace existing label
                    const absoluteStart = arrowIdx + arrowLen + colonIdx;
                    return [
                        {
                            description: `addEdgeLabel ${op.edgeId} -> "${op.label}"`,
                            range: {
                                endCol: lineText.length,
                                endLine: edge.lineRange.startLine,
                                startCol: absoluteStart,
                                startLine: edge.lineRange.startLine
                            },
                            replacement: ` : ${op.label}`
                        }
                    ];
                }
                // Append after end of line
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
                throw new Error(`sequenceAdapter: op '${op.type}' not implemented yet`);
        }
    },
    canConnectArbitrary() {
        return true;
    },
    category: 'sequence',
    diagramType: 'sequenceDiagram',
    dom: sequenceLikeDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        const edgeCounts = new Map();
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
        /** Register an explicit participant/actor declaration. */
        function registerExplicit(id, shape, lineNo, lineLen) {
            const range = {
                endCol: lineLen,
                endLine: lineNo,
                startCol: 0,
                startLine: lineNo
            };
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
                // Upgrade implicit to explicit
                existing.shape = shape;
                existing.referencedAtRanges.push(existing.declarationRange);
                existing.declarationRange = range;
            }
        }
        /** Register an implicit participant (from a message line). */
        function registerImplicit(id, lineNo, startCol, endCol) {
            if (nodes.has(id))
                return; // already registered (explicit wins)
            const range = {
                endCol,
                endLine: lineNo,
                startCol,
                startLine: lineNo
            };
            nodes.set(id, {
                declarationRange: range,
                id,
                label: id,
                referencedAtRanges: [],
                shape: 'implicit'
            });
        }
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
            // Check for explicit participant or actor declaration
            const participantMatch = line.match(/^\s*(participant|actor)\s+(\S+)(?:\s+as\s+\S+)?\s*$/);
            if (participantMatch) {
                const keyword = participantMatch[1];
                const id = participantMatch[2];
                if (!SEQUENCE_KEYWORDS.has(id)) {
                    registerExplicit(id, keyword, lineNo, line.length);
                    continue;
                }
            }
            // Check for message line
            const msg = parseMessageLine(line);
            if (msg) {
                // Register from/to as implicit if not already known
                const fromStart = line.indexOf(msg.fromId);
                registerImplicit(msg.fromId, lineNo, fromStart, fromStart + msg.fromId.length);
                const arrowIdx = line.indexOf(msg.arrow, fromStart + msg.fromId.length);
                const afterArrow = line.slice(arrowIdx + msg.arrow.length);
                const toStart = arrowIdx + msg.arrow.length + afterArrow.indexOf(msg.toId);
                registerImplicit(msg.toId, lineNo, toStart, toStart + msg.toId.length);
                const edgeType = ARROW_TO_EDGE_TYPE[msg.arrow] ?? 'async';
                const key = `${msg.fromId}->${msg.toId}`;
                const idx = edgeCounts.get(key) ?? 0;
                edgeCounts.set(key, idx + 1);
                edges.push({
                    edgeId: `${key}#${idx}`,
                    edgeType,
                    fromId: msg.fromId,
                    label: msg.label,
                    lineRange: { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                    toId: msg.toId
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
        return [
            { displayName: 'Sync', key: 'sync', syntax: '->' },
            { displayName: 'Sync Reply', key: 'sync-reply', syntax: '-->' },
            { displayName: 'Async', key: 'async', syntax: '->>' },
            { displayName: 'Async Reply', key: 'async-reply', syntax: '-->>' },
            { displayName: 'Lost', key: 'lost', syntax: '-x' },
            { displayName: 'Async Lost', key: 'async-lost', syntax: '--x' }
        ];
    },
    getNodeShapes() {
        return [
            { displayName: 'Participant', key: 'participant' },
            { displayName: 'Actor', key: 'actor' }
        ];
    }
};
function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
