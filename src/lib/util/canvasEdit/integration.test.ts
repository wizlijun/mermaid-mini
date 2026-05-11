import { describe, expect, it } from 'vitest';
import { applyPatches, getAdapterFor, listSupportedDiagramTypes } from './index';
import type { CanvasOp } from './index';

describe('flowchart end-to-end op pipeline', () => {
  const adapter = getAdapterFor('flowchart-v2');
  if (!adapter) throw new Error('flowchart-v2 adapter not registered');

  function applyOp(source: string, op: CanvasOp): string {
    return applyPatches(source, adapter.buildPatch(source, op));
  }

  it('simulates a 5-step user editing session', () => {
    let src = 'flowchart TD\n    A[Start]\n';

    src = applyOp(src, {
      fromId: 'A',
      newNodeId: 'B',
      newNodeLabel: 'Step',
      newNodeShape: 'rect',
      type: 'createNodeAndEdge'
    });
    expect(src).toBe('flowchart TD\n    A[Start]\n    A --> B[Step]\n');

    src = applyOp(src, {
      fromId: 'B',
      newNodeId: 'C',
      newNodeLabel: 'End',
      newNodeShape: 'round',
      type: 'createNodeAndEdge'
    });
    expect(src).toBe('flowchart TD\n    A[Start]\n    A --> B[Step]\n    B --> C(End)\n');

    src = applyOp(src, { newShape: 'diamond', nodeId: 'A', type: 'changeShape' });
    expect(src).toContain('A{Start}');

    src = applyOp(src, { edgeId: 'A->B#0', label: 'next', type: 'addEdgeLabel' });
    expect(src).toMatch(/A -->\|next\| B\[Step]/);

    src = applyOp(src, { nodeId: 'B', type: 'deleteNode' });
    // Deleting B removes both edge lines (A-->B and B-->C); C had no standalone
    // declaration so it disappears along with its only referencing edge line.
    expect(src).toBe('flowchart TD\n    A{Start}\n');
  });

  it('reports patch failure via throw — caller can catch and rollback', () => {
    const src = 'flowchart TD\n    A --> B\n';
    expect(() => adapter.buildPatch(src, { nodeId: 'Z', type: 'deleteNode' })).toThrow();
  });
});

describe('cross-adapter registry', () => {
  it('exposes 26 adapter types — full mermaid 11 coverage', () => {
    const types = listSupportedDiagramTypes();
    expect(types.sort()).toEqual([
      'architecture',
      'block',
      'c4',
      'classDiagram',
      'erDiagram',
      'flowchart-v2',
      'gantt',
      'gitGraph',
      'ishikawa',
      'journey',
      'kanban',
      'mindmap',
      'packet',
      'pie',
      'quadrantChart',
      'radar',
      'requirement',
      'sankey',
      'sequenceDiagram',
      'stateDiagram',
      'timeline',
      'treeView',
      'treemap',
      'venn',
      'wardley',
      'xychart'
    ]);
  });
});
