import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { stateAdapter } from './state';

describe('stateAdapter.extractIndex — nodes', () => {
  it('parses bare states', () => {
    const src = 'stateDiagram-v2\n    Still --> Moving\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.nodes.has('Still')).toBe(true);
    expect(idx.nodes.has('Moving')).toBe(true);
  });

  it('captures [*] start/end pseudo-state', () => {
    const src = 'stateDiagram-v2\n    [*] --> Still\n    Still --> [*]\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.nodes.has('[*]')).toBe(true);
  });

  it('skips state/note/direction keywords as node ids', () => {
    const src = 'stateDiagram-v2\n    state Composite {\n      A --> B\n    }\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.nodes.has('state')).toBe(false);
    expect(idx.nodes.has('Composite')).toBe(true);
    expect(idx.nodes.has('A')).toBe(true);
  });

  it('captures diagramHeaderRange for stateDiagram-v2', () => {
    const src = 'stateDiagram-v2\n    A --> B\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('captures diagramHeaderRange for stateDiagram (no -v2)', () => {
    const src = 'stateDiagram\n    A --> B\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('records insertionPointLine after last non-empty line', () => {
    const src = 'stateDiagram-v2\n    A --> B\n    B --> C\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(4);
  });

  it('skips comment lines', () => {
    const src = 'stateDiagram-v2\n    %% ignored\n    A --> B\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.nodes.has('ignored')).toBe(false);
    expect(idx.nodes.has('A')).toBe(true);
  });
});

describe('stateAdapter.extractIndex — edges', () => {
  it('extracts plain arrow edges', () => {
    const src = 'stateDiagram-v2\n    A --> B\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(1);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'arrow', fromId: 'A', toId: 'B' });
  });

  it('extracts edge label after colon', () => {
    const src = 'stateDiagram-v2\n    A --> B : event\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.edges[0].label).toBe('event');
  });

  it('extracts edge with [*] as endpoint', () => {
    const src = 'stateDiagram-v2\n    [*] --> Start\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.edges[0].fromId).toBe('[*]');
    expect(idx.edges[0].toId).toBe('Start');
  });

  it('indexes duplicate edges with #N suffix', () => {
    const src = 'stateDiagram-v2\n    A --> B\n    A --> B\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['A->B#0', 'A->B#1']);
  });

  it('edge with no label has label null', () => {
    const src = 'stateDiagram-v2\n    A --> B\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.edges[0].label).toBeNull();
  });

  it('records full line range for each edge', () => {
    const src = 'stateDiagram-v2\n    A --> B\n';
    const idx = stateAdapter.extractIndex(src);
    expect(idx.edges[0].lineRange).toMatchObject({ endLine: 2, startLine: 2 });
  });
});

describe('stateAdapter.buildPatch', () => {
  it('creates an edge', () => {
    const src = 'stateDiagram-v2\n    A\n    B\n';
    const patches = stateAdapter.buildPatch(src, { fromId: 'A', toId: 'B', type: 'createEdge' });
    const result = applyPatches(src, patches);
    expect(result).toContain('A --> B');
  });

  it('creates node + edge', () => {
    const src = 'stateDiagram-v2\n    A\n';
    const patches = stateAdapter.buildPatch(src, {
      fromId: 'A',
      newNodeId: 'B',
      newNodeLabel: 'New',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('A --> B');
  });

  it('deletes edge', () => {
    const src = 'stateDiagram-v2\n    A --> B\n    A --> C\n';
    const patches = stateAdapter.buildPatch(src, { edgeId: 'A->B#0', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).toBe('stateDiagram-v2\n    A --> C\n');
  });

  it('refuses to delete [*]', () => {
    const src = 'stateDiagram-v2\n    [*] --> A\n';
    expect(() => stateAdapter.buildPatch(src, { nodeId: '[*]', type: 'deleteNode' })).toThrow();
  });

  it('refuses to rename [*]', () => {
    const src = 'stateDiagram-v2\n    [*] --> A\n';
    expect(() =>
      stateAdapter.buildPatch(src, { newLabel: 'foo', nodeId: '[*]', type: 'renameLabel' })
    ).toThrow();
  });

  it('deletes a node and edges referencing it', () => {
    const src = 'stateDiagram-v2\n    A --> B\n    B --> C\n';
    const patches = stateAdapter.buildPatch(src, { nodeId: 'B', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('stateDiagram-v2\n');
  });

  it('renames a node label using Id : newLabel syntax', () => {
    const src = 'stateDiagram-v2\n    A --> B\n';
    const patches = stateAdapter.buildPatch(src, {
      newLabel: 'Alpha',
      nodeId: 'A',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('A : Alpha');
  });
});

describe('stateAdapter metadata', () => {
  it('returns one node shape', () => {
    expect(stateAdapter.getNodeShapes()).toEqual([{ displayName: 'State', key: 'default' }]);
  });

  it('returns one edge type', () => {
    expect(stateAdapter.getEdgeTypes()).toEqual([
      { displayName: 'Transition', key: 'arrow', syntax: '-->' }
    ]);
  });

  it('has correct diagramType', () => {
    expect(stateAdapter.diagramType).toBe('stateDiagram');
  });

  it('has correct category', () => {
    expect(stateAdapter.category).toBe('graph');
  });
});
