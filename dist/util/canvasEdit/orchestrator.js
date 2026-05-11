import { applyPatches } from './sourcePatch';
function generateNodeId(source, adapter, prefix = 'node') {
    const index = adapter.extractIndex(source);
    const used = new Set(index.nodes.keys());
    let n = 1;
    while (used.has(`${prefix}${n}`))
        n++;
    return `${prefix}${n}`;
}
export function handleDragRelease(args) {
    const { adapter, dropTargetNodeId, fromNodeId, onError, selectedEdgeType, source, updateCode } = args;
    try {
        if (dropTargetNodeId === fromNodeId)
            return;
        // Tree diagrams forbid arbitrary connections — only drag-to-empty (add child) is allowed.
        if (dropTargetNodeId !== null && adapter.canConnectArbitrary?.() === false) {
            return;
        }
        let op;
        if (dropTargetNodeId !== null) {
            const index = adapter.extractIndex(source);
            if (!index.nodes.has(fromNodeId))
                throw new Error(`source node ${fromNodeId} not found`);
            const exists = index.edges.some((e) => e.fromId === fromNodeId && e.toId === dropTargetNodeId);
            if (exists)
                return;
            op = { fromId: fromNodeId, toId: dropTargetNodeId, type: 'createEdge' };
        }
        else {
            const index = adapter.extractIndex(source);
            const fromNode = index.nodes.get(fromNodeId);
            if (!fromNode)
                throw new Error(`source node ${fromNodeId} not found`);
            const newId = generateNodeId(source, adapter);
            op = {
                fromId: fromNodeId,
                newNodeId: newId,
                newNodeLabel: 'New',
                newNodeShape: fromNode.shape,
                type: 'createNodeAndEdge'
            };
        }
        const intermediate = applyPatches(source, adapter.buildPatch(source, op));
        if (op.type === 'createEdge' && selectedEdgeType) {
            const newIndex = adapter.extractIndex(intermediate);
            const matchingEdges = newIndex.edges.filter((e) => e.fromId === op.fromId && e.toId === op.toId);
            if (matchingEdges.length > 0) {
                const lastEdge = matchingEdges[matchingEdges.length - 1];
                const typePatches = adapter.buildPatch(intermediate, {
                    edgeId: lastEdge.edgeId,
                    newType: selectedEdgeType,
                    type: 'changeEdgeType'
                });
                updateCode(applyPatches(intermediate, typePatches));
                return;
            }
        }
        updateCode(intermediate);
    }
    catch (err) {
        onError?.(err instanceof Error ? err : new Error(String(err)));
    }
}
