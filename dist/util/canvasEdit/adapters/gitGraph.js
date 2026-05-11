import { gitGraphDom } from '../domAdapters';
// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
/** Keywords that are never node ids. */
const GIT_GRAPH_KEYWORDS = new Set([
    'cherry-pick',
    'checkout',
    'commit',
    'gitGraph',
    'id',
    'merge',
    'branch'
]);
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isHeaderLine(line) {
    return /^\s*gitGraph\b/.test(line);
}
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
/**
 * Parse a single gitGraph body line.
 * Returns null for blank / unrecognised lines.
 */
function parseGitLine(line) {
    const trimmed = line.trim();
    if (!trimmed)
        return null;
    // commit (optional id:"X" tag)
    if (/^commit\b/.test(trimmed)) {
        const idMatch = trimmed.match(/\bid:"([^"]+)"/);
        return { explicitId: idMatch ? idMatch[1] : null, kind: 'commit', targetName: null };
    }
    // branch <name>
    const branchMatch = trimmed.match(/^branch\s+(\S+)/);
    if (branchMatch) {
        return { explicitId: null, kind: 'branch', targetName: branchMatch[1] };
    }
    // checkout <name>
    const checkoutMatch = trimmed.match(/^checkout\s+(\S+)/);
    if (checkoutMatch) {
        return { explicitId: null, kind: 'checkout', targetName: checkoutMatch[1] };
    }
    // merge <name>
    const mergeMatch = trimmed.match(/^merge\s+(\S+)/);
    if (mergeMatch) {
        return { explicitId: null, kind: 'merge', targetName: mergeMatch[1] };
    }
    // cherry-pick id:"X"
    if (/^cherry-pick\b/.test(trimmed)) {
        const idMatch = trimmed.match(/\bid:"([^"]+)"/);
        return { explicitId: idMatch ? idMatch[1] : null, kind: 'cherry-pick', targetName: null };
    }
    return { explicitId: null, kind: 'other', targetName: null };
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
function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
// ---------------------------------------------------------------------------
// extractIndex
// ---------------------------------------------------------------------------
function extractIndex(source) {
    const lines = source.split('\n');
    const nodes = new Map();
    const edges = [];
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
        const parsed = parseGitLine(line);
        if (!parsed)
            continue;
        if (parsed.kind === 'commit') {
            const nodeId = parsed.explicitId ?? `c_${lineNo}`;
            const range = {
                endCol: line.length,
                endLine: lineNo,
                startCol: 0,
                startLine: lineNo
            };
            nodes.set(nodeId, {
                declarationRange: range,
                id: nodeId,
                label: nodeId,
                referencedAtRanges: [],
                shape: 'commit'
            });
            continue;
        }
        if (parsed.kind === 'branch' && parsed.targetName) {
            const nodeId = parsed.targetName;
            // Avoid overwriting if a branch was already declared
            if (!nodes.has(nodeId) && !GIT_GRAPH_KEYWORDS.has(nodeId)) {
                const range = {
                    endCol: line.length,
                    endLine: lineNo,
                    startCol: 0,
                    startLine: lineNo
                };
                nodes.set(nodeId, {
                    declarationRange: range,
                    id: nodeId,
                    label: nodeId,
                    referencedAtRanges: [],
                    shape: 'branch'
                });
            }
            continue;
        }
        // checkout / merge / cherry-pick / other: no new node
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
        throw new Error(`gitGraph adapter: op '${op.type}' not supported in gitGraph`);
    }
    const index = extractIndex(source);
    const lines = source.split('\n');
    const indent = detectIndent(source);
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
        case 'createNodeAndEdge': {
            // Append a bare commit to the current branch (fromId is ignored — commits
            // always land on the currently checked-out branch).
            return [
                {
                    description: 'createNodeAndEdge: append commit',
                    range: insertRange,
                    replacement: `${trailingNewline}${indent}commit\n`
                }
            ];
        }
        case 'deleteNode': {
            const nodeId = op.nodeId;
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`deleteNode: nodeId '${nodeId}' not found`);
            if (node.shape === 'commit') {
                // Delete just that commit line.
                return [
                    {
                        description: `deleteNode: delete commit '${nodeId}'`,
                        range: deleteLineRange(node.declarationRange.startLine),
                        replacement: ''
                    }
                ];
            }
            if (node.shape === 'branch') {
                // Best-effort: delete the `branch X` declaration line plus any
                // `checkout X` and `merge X` lines that reference this branch.
                const branchName = nodeId;
                const linesToDelete = new Set();
                linesToDelete.add(node.declarationRange.startLine);
                for (let i = 0; i < lines.length; i++) {
                    const lineNo = i + 1;
                    if (linesToDelete.has(lineNo))
                        continue;
                    const trimmed = lines[i].trim();
                    const checkoutRef = trimmed.match(/^checkout\s+(\S+)/);
                    if (checkoutRef && checkoutRef[1] === branchName) {
                        linesToDelete.add(lineNo);
                        continue;
                    }
                    const mergeRef = trimmed.match(/^merge\s+(\S+)/);
                    if (mergeRef && mergeRef[1] === branchName) {
                        linesToDelete.add(lineNo);
                    }
                }
                return [...linesToDelete]
                    .sort((a, b) => b - a)
                    .map((ln) => ({
                    description: `deleteNode: delete branch '${branchName}' reference — line ${ln}`,
                    range: deleteLineRange(ln),
                    replacement: ''
                }));
            }
            throw new Error(`deleteNode: unknown node shape '${node.shape}' for '${nodeId}'`);
        }
        case 'renameLabel': {
            const nodeId = op.nodeId;
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`renameLabel: nodeId '${nodeId}' not found`);
            if (node.shape === 'commit') {
                // Only meaningful if the commit has an explicit id.
                const lineText = lines[node.declarationRange.startLine - 1];
                if (!lineText.includes('id:"')) {
                    // No explicit id — nothing to rename.
                    return [];
                }
                const newLineText = lineText.replace(new RegExp(`\\bid:"${escapeRegExp(nodeId)}"`), `id:"${op.newLabel}"`);
                return [
                    {
                        description: `renameLabel: commit '${nodeId}' -> '${op.newLabel}'`,
                        range: {
                            endCol: lineText.length,
                            endLine: node.declarationRange.startLine,
                            startCol: 0,
                            startLine: node.declarationRange.startLine
                        },
                        replacement: newLineText
                    }
                ];
            }
            if (node.shape === 'branch') {
                // Rename the branch declaration and all checkout/merge references.
                const oldName = nodeId;
                const newName = op.newLabel;
                const patches = [];
                for (let i = 0; i < lines.length; i++) {
                    const lineNo = i + 1;
                    const lineText = lines[i];
                    const trimmed = lineText.trim();
                    const branchMatch = trimmed.match(/^(branch\s+)(\S+)/);
                    if (branchMatch && branchMatch[2] === oldName) {
                        patches.push({
                            description: `renameLabel: branch declaration '${oldName}' -> '${newName}'`,
                            range: {
                                endCol: lineText.length,
                                endLine: lineNo,
                                startCol: 0,
                                startLine: lineNo
                            },
                            replacement: lineText.replace(new RegExp(`(branch\\s+)${escapeRegExp(oldName)}`), `$1${newName}`)
                        });
                        continue;
                    }
                    const checkoutMatch = trimmed.match(/^(checkout\s+)(\S+)/);
                    if (checkoutMatch && checkoutMatch[2] === oldName) {
                        patches.push({
                            description: `renameLabel: checkout ref '${oldName}' -> '${newName}'`,
                            range: {
                                endCol: lineText.length,
                                endLine: lineNo,
                                startCol: 0,
                                startLine: lineNo
                            },
                            replacement: lineText.replace(new RegExp(`(checkout\\s+)${escapeRegExp(oldName)}`), `$1${newName}`)
                        });
                        continue;
                    }
                    const mergeMatch = trimmed.match(/^(merge\s+)(\S+)/);
                    if (mergeMatch && mergeMatch[2] === oldName) {
                        patches.push({
                            description: `renameLabel: merge ref '${oldName}' -> '${newName}'`,
                            range: {
                                endCol: lineText.length,
                                endLine: lineNo,
                                startCol: 0,
                                startLine: lineNo
                            },
                            replacement: lineText.replace(new RegExp(`(merge\\s+)${escapeRegExp(oldName)}`), `$1${newName}`)
                        });
                    }
                }
                return patches;
            }
            throw new Error(`renameLabel: unknown node shape '${node.shape}' for '${nodeId}'`);
        }
        default:
            throw new Error(`gitGraph adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------
export const gitGraphAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'sequence',
    diagramType: 'gitGraph',
    dom: gitGraphDom,
    extractIndex,
    getEdgeTypes() {
        return [{ displayName: 'Next', key: 'sequence', syntax: '' }];
    },
    getNodeShapes() {
        return [
            { displayName: 'Branch', key: 'branch' },
            { displayName: 'Commit', key: 'commit' }
        ];
    }
};
