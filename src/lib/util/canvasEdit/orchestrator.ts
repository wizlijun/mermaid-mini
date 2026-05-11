import { applyPatches } from './sourcePatch';
import type { CanvasOp, DiagramAdapter } from './types';

export interface HandleDragReleaseArgs {
  adapter: DiagramAdapter;
  dropTargetNodeId: string | null;
  fromNodeId: string;
  onError?: (err: Error) => void;
  source: string;
  updateCode: (newSource: string) => void;
}

function generateNodeId(source: string, adapter: DiagramAdapter, prefix = 'node'): string {
  const index = adapter.extractIndex(source);
  const used = new Set(index.nodes.keys());
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function handleDragRelease(args: HandleDragReleaseArgs): void {
  const { adapter, dropTargetNodeId, fromNodeId, onError, source, updateCode } = args;

  try {
    if (dropTargetNodeId === fromNodeId) return;

    // Tree diagrams forbid arbitrary connections — only drag-to-empty (add child) is allowed.
    if (dropTargetNodeId !== null && adapter.canConnectArbitrary?.() === false) {
      return;
    }

    let op: CanvasOp;
    if (dropTargetNodeId !== null) {
      const index = adapter.extractIndex(source);
      if (!index.nodes.has(fromNodeId)) throw new Error(`source node ${fromNodeId} not found`);
      const exists = index.edges.some(
        (e) => e.fromId === fromNodeId && e.toId === dropTargetNodeId
      );
      if (exists) return;
      op = { fromId: fromNodeId, toId: dropTargetNodeId, type: 'createEdge' };
    } else {
      const index = adapter.extractIndex(source);
      const fromNode = index.nodes.get(fromNodeId);
      if (!fromNode) throw new Error(`source node ${fromNodeId} not found`);
      const newId = generateNodeId(source, adapter);
      op = {
        fromId: fromNodeId,
        newNodeId: newId,
        newNodeLabel: 'New',
        newNodeShape: fromNode.shape,
        type: 'createNodeAndEdge'
      };
    }

    const patches = adapter.buildPatch(source, op);
    const next = applyPatches(source, patches);
    updateCode(next);
  } catch (err) {
    onError?.(err instanceof Error ? err : new Error(String(err)));
  }
}
