import { flowchartLikeDom } from '../domAdapters';
// Header regex: matches `treeView-beta` at start of diagram source.
// mermaid 11 uses the keyword `treeView-beta` for the grammar; the detected
// diagramType returned by mermaid is still `'treeView'`.
const HEADER_RE = /^\s*treeView(?:-beta)?\b/;
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
function isHeaderLine(line) {
    return HEADER_RE.test(line);
}
/** Return 0-indexed indentation length (in characters) for a line. */
function indentOf(line) {
    const m = line.match(/^(\s*)/);
    return m ? m[1].length : 0;
}
/** Derive a synthetic node ID from a 1-based sequence counter. */
function syntheticId(counter) {
    return `n${counter}`;
}
function deleteLineRange(lineNo) {
    return { endCol: 0, endLine: lineNo + 1, startCol: 0, startLine: lineNo };
}
export const treeViewAdapter = {
    buildPatch(source, op) {
        switch (op.type) {
            case 'addEdgeLabel':
                throw new Error(`treeViewAdapter: 'addEdgeLabel' is not applicable to treeView diagrams`);
            case 'changeEdgeType':
                throw new Error(`treeViewAdapter: 'changeEdgeType' is not applicable to treeView diagrams`);
            case 'changeShape':
                throw new Error(`treeViewAdapter: 'changeShape' is not applicable to treeView diagrams`);
            case 'createNodeAndEdge': {
                // Insert a new child line immediately after the parent line, with
                // one extra indent level beyond the parent.
                const index = this.extractIndex(source);
                const parentNode = index.nodes.get(op.fromId);
                if (!parentNode)
                    throw new Error(`createNodeAndEdge: parent '${op.fromId}' not found`);
                const lines = source.split('\n');
                const parentLineNo = parentNode.declarationRange.startLine; // 1-indexed
                const parentLine = lines[parentLineNo - 1];
                const parentIndent = indentOf(parentLine);
                const childIndent = ' '.repeat(parentIndent + 4);
                // Insert after the parent line (and its entire subtree, so the new
                // child appears as a sibling at depth+1 relative to the parent itself,
                // immediately under it before its current children — standard "add
                // first child" behaviour matching the task spec).
                const insertAfterLine = parentLineNo; // insert AFTER this 1-indexed line
                const insertRange = {
                    endCol: 0,
                    endLine: insertAfterLine + 1,
                    startCol: 0,
                    startLine: insertAfterLine + 1
                };
                return [
                    {
                        description: `createNodeAndEdge ${op.fromId} -> ${op.newNodeId} ("${op.newNodeLabel}")`,
                        range: insertRange,
                        replacement: `${childIndent}${op.newNodeLabel}\n`
                    }
                ];
            }
            case 'createEdge':
                throw new Error(`treeViewAdapter: 'createEdge' is not applicable — hierarchy is implicit in treeView`);
            case 'deleteEdge':
                throw new Error(`treeViewAdapter: 'deleteEdge' is not applicable — hierarchy is implicit in treeView`);
            case 'deleteNode': {
                // Delete the node's line and all subsequent lines that are deeper
                // (i.e. the entire subtree).
                const index = this.extractIndex(source);
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`deleteNode: nodeId '${op.nodeId}' not found`);
                const lines = source.split('\n');
                const startLineNo = node.declarationRange.startLine; // 1-indexed
                const nodeIndent = indentOf(lines[startLineNo - 1]);
                // Collect all consecutive lines after the node that are more-indented
                // (they are descendants in the tree).
                const linesToDelete = [startLineNo];
                for (let i = startLineNo; i < lines.length; i++) {
                    const l = lines[i];
                    if (l.trim().length === 0)
                        break; // stop at blank lines
                    if (indentOf(l) > nodeIndent) {
                        linesToDelete.push(i + 1); // convert to 1-indexed
                    }
                    else {
                        break;
                    }
                }
                // Apply deletions from bottom to top so line numbers stay valid.
                return linesToDelete
                    .slice()
                    .reverse()
                    .map((ln) => ({
                    description: `deleteNode ${op.nodeId} — line ${ln}`,
                    range: deleteLineRange(ln),
                    replacement: ''
                }));
            }
            case 'renameLabel': {
                const index = this.extractIndex(source);
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`renameLabel: nodeId '${op.nodeId}' not found`);
                const lines = source.split('\n');
                const lineNo = node.declarationRange.startLine; // 1-indexed
                const line = lines[lineNo - 1];
                const currentIndent = ' '.repeat(indentOf(line));
                // Replace the entire line content (preserving indentation).
                const range = {
                    endCol: line.length,
                    endLine: lineNo,
                    startCol: 0,
                    startLine: lineNo
                };
                return [
                    {
                        description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
                        range,
                        replacement: `${currentIndent}${op.newLabel}`
                    }
                ];
            }
            default:
                throw new Error(`treeViewAdapter: op '${op.type}' not implemented`);
        }
    },
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'treeView',
    dom: flowchartLikeDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
        let nodeCounter = 0;
        // Stack of (indent, id) to reconstruct the parent at each depth level.
        const stack = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lineNo = i + 1;
            if (line.trim().length > 0)
                lastNonEmptyLine = lineNo;
            if (isCommentLine(line))
                continue;
            if (isHeaderLine(line)) {
                headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
                // Reset stack — header is the logical root container.
                stack.length = 0;
                continue;
            }
            if (line.trim().length === 0)
                continue;
            const currentIndent = indentOf(line);
            const label = line.trim();
            nodeCounter++;
            const id = syntheticId(nodeCounter);
            const labelStartCol = currentIndent;
            const labelEndCol = currentIndent + label.length;
            const declarationRange = {
                endCol: labelEndCol,
                endLine: lineNo,
                startCol: labelStartCol,
                startLine: lineNo
            };
            nodes.set(id, {
                declarationRange,
                id,
                label,
                referencedAtRanges: [],
                shape: 'default'
            });
            // Pop stack entries that are at the same level or deeper.
            while (stack.length > 0 && stack[stack.length - 1].indent >= currentIndent) {
                stack.pop();
            }
            // If there is a parent on the stack, record an implicit hierarchy edge.
            if (stack.length > 0) {
                const parent = stack[stack.length - 1];
                const edgeKey = `${parent.id}->${id}`;
                edges.push({
                    edgeId: `${edgeKey}#0`,
                    edgeType: 'tree',
                    fromId: parent.id,
                    label: null,
                    lineRange: declarationRange,
                    toId: id
                });
            }
            stack.push({ id, indent: currentIndent });
        }
        return {
            diagramHeaderRange: headerRange,
            edges,
            insertionPointLine: lastNonEmptyLine + 1,
            nodes
        };
    },
    getAddChildOp(parentId) {
        return {
            fromId: parentId,
            newNodeId: syntheticId(Date.now()),
            newNodeLabel: 'New Node',
            newNodeShape: 'default',
            type: 'createNodeAndEdge'
        };
    },
    getEdgeTypes() {
        return [{ displayName: 'Hierarchy', key: 'tree', syntax: 'indent' }];
    },
    getNodeShapes() {
        return [{ displayName: 'Default', key: 'default' }];
    }
};
