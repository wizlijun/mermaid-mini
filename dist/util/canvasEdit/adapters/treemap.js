import { noopDom } from '../domAdapters';
function isHeaderLine(line) {
    return /^\s*treemap(?:-beta)?\b/.test(line);
}
function isCommentLine(line) {
    return /^\s*%%/.test(line);
}
/** Return number of leading spaces. Tabs count as 1 character. */
function indentLen(line) {
    const m = line.match(/^(\s*)/);
    return m ? m[1].length : 0;
}
function parseTreemapLine(line) {
    // Match: <indent> "<label>" optionally followed by : <value>
    const m = line.match(/^(\s*)("([^"]*)"(?:\s*:\s*\S+)?)/);
    if (!m)
        return null;
    const indent = m[1].length;
    const fullToken = m[2];
    // Extract label from quoted portion
    const label = m[3];
    return {
        endCol: indent + fullToken.length,
        indent,
        label,
        startCol: indent
    };
}
function deleteLineRange(lineNo) {
    return { endCol: 0, endLine: lineNo + 1, startCol: 0, startLine: lineNo };
}
export const treemapAdapter = {
    buildPatch(source, op) {
        switch (op.type) {
            case 'addEdgeLabel':
                throw new Error('treemapAdapter: addEdgeLabel is not supported');
            case 'changeEdgeType':
                throw new Error('treemapAdapter: changeEdgeType is not supported');
            case 'changeShape':
                throw new Error('treemapAdapter: changeShape is not supported');
            case 'createNodeAndEdge': {
                const index = this.extractIndex(source);
                const parent = index.nodes.get(op.fromId);
                if (!parent)
                    throw new Error(`treemapAdapter addChild: parent ${op.fromId} not found`);
                // Determine insertion point: find the parent line, then skip its subtree.
                // Insert after the last child line (all consecutive lines with indent > parent indent).
                const lines = source.split('\n');
                const parentLineNo = parent.declarationRange.startLine; // 1-indexed
                const parentIndent = indentLen(lines[parentLineNo - 1]);
                const childIndent = parentIndent + 4;
                const childIndentStr = ' '.repeat(childIndent);
                // Find the last line that belongs to this parent's subtree
                let insertAfter = parentLineNo; // 1-indexed
                for (let i = parentLineNo; i < lines.length; i++) {
                    const l = lines[i];
                    if (l.trim() === '')
                        continue; // skip blank lines
                    if (indentLen(l) > parentIndent) {
                        insertAfter = i + 1; // 1-indexed
                    }
                    else if (i > parentLineNo - 1) {
                        break;
                    }
                }
                // Insert after insertAfter (1-indexed line)
                const insertRange = {
                    endCol: lines[insertAfter - 1]?.length ?? 0,
                    endLine: insertAfter,
                    startCol: lines[insertAfter - 1]?.length ?? 0,
                    startLine: insertAfter
                };
                return [
                    {
                        description: `addChild ${op.fromId} -> ${op.newNodeId}`,
                        range: insertRange,
                        replacement: `\n${childIndentStr}"${op.newNodeLabel}"`
                    }
                ];
            }
            case 'createEdge':
                throw new Error('treemapAdapter: createEdge is not supported; use createNodeAndEdge');
            case 'deleteEdge':
                throw new Error('treemapAdapter: deleteEdge is not supported');
            case 'deleteNode': {
                const index = this.extractIndex(source);
                const node = index.nodes.get(op.nodeId);
                if (!node)
                    throw new Error(`deleteNode: nodeId ${op.nodeId} not found`);
                const lines = source.split('\n');
                const nodeLineNo = node.declarationRange.startLine; // 1-indexed
                const nodeIndent = indentLen(lines[nodeLineNo - 1]);
                // Collect the node line and all subtree lines (deeper indent)
                const linesToDelete = [nodeLineNo];
                for (let i = nodeLineNo; i < lines.length; i++) {
                    const l = lines[i];
                    if (l.trim() === '')
                        continue;
                    if (indentLen(l) > nodeIndent) {
                        linesToDelete.push(i + 1); // 1-indexed
                    }
                    else if (i + 1 > nodeLineNo) {
                        break;
                    }
                }
                return linesToDelete
                    .sort((a, b) => b - a)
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
                    throw new Error(`renameLabel: nodeId ${op.nodeId} not found`);
                const lines = source.split('\n');
                const lineNo = node.declarationRange.startLine;
                const line = lines[lineNo - 1];
                // Replace only the quoted label portion (keep `: value` if present)
                const quoteMatch = line.match(/"[^"]*"/);
                if (!quoteMatch || quoteMatch.index === undefined) {
                    throw new Error(`renameLabel: could not find quoted label on line ${lineNo}`);
                }
                const startCol = quoteMatch.index;
                const endCol = startCol + quoteMatch[0].length;
                return [
                    {
                        description: `renameLabel ${op.nodeId} -> "${op.newLabel}"`,
                        range: { endCol, endLine: lineNo, startCol, startLine: lineNo },
                        replacement: `"${op.newLabel}"`
                    }
                ];
            }
            default:
                throw new Error(`treemapAdapter: op '${op.type}' not implemented`);
        }
    },
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'treemap',
    dom: noopDom,
    extractIndex(source) {
        const lines = source.split('\n');
        const nodes = new Map();
        const edges = [];
        let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
        let lastNonEmptyLine = 0;
        let nodeCounter = 0;
        // Stack of { id, indent } for tracking parent chain
        const parentStack = [];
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
            const parsed = parseTreemapLine(line);
            if (!parsed)
                continue;
            nodeCounter++;
            const id = `n${nodeCounter}`;
            nodes.set(id, {
                declarationRange: {
                    endCol: parsed.endCol,
                    endLine: lineNo,
                    startCol: parsed.startCol,
                    startLine: lineNo
                },
                id,
                label: parsed.label,
                referencedAtRanges: [],
                shape: 'default'
            });
            // Pop stack until top is a genuine ancestor (indent < current)
            while (parentStack.length > 0 &&
                parentStack[parentStack.length - 1].indent >= parsed.indent) {
                parentStack.pop();
            }
            if (parentStack.length > 0) {
                const parent = parentStack[parentStack.length - 1];
                const edgeKey = `${parent.id}->${id}`;
                edges.push({
                    edgeId: `${edgeKey}#0`,
                    edgeType: 'tree',
                    fromId: parent.id,
                    label: null,
                    lineRange: { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo },
                    toId: id
                });
            }
            parentStack.push({ id, indent: parsed.indent });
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
            newNodeId: `n_new_${Date.now()}`,
            newNodeLabel: 'New',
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
