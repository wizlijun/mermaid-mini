import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { sankeyAdapter } from './sankey';

// ---------------------------------------------------------------------------
// Shared sample source
// ---------------------------------------------------------------------------
const SAMPLE =
  [
    'sankey-beta',
    'Electricity grid,Over generation / exports,104.453',
    'Electricity grid,Heating and cooling - homes,113.726',
    'Electricity grid,H2 conversion,27.14'
  ].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header detection
// ---------------------------------------------------------------------------
describe('sankeyAdapter.extractIndex — header', () => {
  it('recognises sankey-beta header', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('recognises bare sankey header', () => {
    const src = 'sankey\nA,B,10\n';
    const idx = sankeyAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header line is not parsed as a CSV row', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    // "sankey-beta" should not appear as a node
    expect(idx.nodes.has('sankey-beta')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — nodes
// ---------------------------------------------------------------------------
describe('sankeyAdapter.extractIndex — nodes', () => {
  it('extracts unique from/to labels as nodes', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    expect(idx.nodes.has('Electricity grid')).toBe(true);
    expect(idx.nodes.has('Over generation / exports')).toBe(true);
    expect(idx.nodes.has('Heating and cooling - homes')).toBe(true);
    expect(idx.nodes.has('H2 conversion')).toBe(true);
  });

  it('node id equals the raw label (spaces preserved)', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    const node = idx.nodes.get('Electricity grid');
    expect(node?.id).toBe('Electricity grid');
    expect(node?.label).toBe('Electricity grid');
  });

  it('repeated label accumulates referencedAtRanges', () => {
    // "Electricity grid" appears in 3 rows
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    const node = idx.nodes.get('Electricity grid');
    // first occurrence is declarationRange, remaining 2 go to referencedAtRanges
    expect(node?.referencedAtRanges).toHaveLength(2);
  });

  it('node shape is default', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    const node = idx.nodes.get('H2 conversion');
    expect(node?.shape).toBe('default');
  });

  it('records insertionPointLine after last non-empty line', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    // SAMPLE has 4 non-empty lines (1 header + 3 data)
    expect(idx.insertionPointLine).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges
// ---------------------------------------------------------------------------
describe('sankeyAdapter.extractIndex — edges', () => {
  it('extracts three edges from sample', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    expect(idx.edges).toHaveLength(3);
  });

  it('edge has correct from/to/value', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    const edge = idx.edges[0];
    expect(edge.fromId).toBe('Electricity grid');
    expect(edge.toId).toBe('Over generation / exports');
    expect(edge.label).toBe('104.453');
  });

  it('edge type is flow', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    expect(idx.edges[0].edgeType).toBe('flow');
  });

  it('duplicate edges receive #N suffix', () => {
    const src = 'sankey-beta\nA,B,10\nA,B,20\n';
    const idx = sankeyAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['A->B#0', 'A->B#1']);
  });

  it('edge lineRange matches its source line number', () => {
    const idx = sankeyAdapter.extractIndex(SAMPLE);
    expect(idx.edges[0].lineRange.startLine).toBe(2);
    expect(idx.edges[2].lineRange.startLine).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createEdge
// ---------------------------------------------------------------------------
describe('sankeyAdapter.buildPatch — createEdge', () => {
  it('appends a new CSV row with default weight 1', () => {
    const patches = sankeyAdapter.buildPatch(SAMPLE, {
      fromId: 'H2 conversion',
      toId: 'Losses',
      type: 'createEdge'
    });
    const result = applyPatches(SAMPLE, patches);
    expect(result).toContain('H2 conversion,Losses,1');
  });

  it('new row appears at end of source', () => {
    const patches = sankeyAdapter.buildPatch(SAMPLE, {
      fromId: 'A',
      toId: 'B',
      type: 'createEdge'
    });
    const result = applyPatches(SAMPLE, patches);
    const lines = result.split('\n').filter(Boolean);
    expect(lines[lines.length - 1]).toBe('A,B,1');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------
describe('sankeyAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends a row using fromId and newNodeLabel', () => {
    const patches = sankeyAdapter.buildPatch(SAMPLE, {
      fromId: 'Electricity grid',
      newNodeId: 'NewNode',
      newNodeLabel: 'New Sink',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(SAMPLE, patches);
    expect(result).toContain('Electricity grid,New Sink,1');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteEdge
// ---------------------------------------------------------------------------
describe('sankeyAdapter.buildPatch — deleteEdge', () => {
  it('removes the specific CSV row', () => {
    const patches = sankeyAdapter.buildPatch(SAMPLE, {
      edgeId: 'Electricity grid->Over generation / exports#0',
      type: 'deleteEdge'
    });
    const result = applyPatches(SAMPLE, patches);
    expect(result).not.toContain('Over generation / exports');
    // Other rows remain
    expect(result).toContain('Heating and cooling - homes');
  });

  it('throws for unknown edgeId', () => {
    expect(() =>
      sankeyAdapter.buildPatch(SAMPLE, { edgeId: 'X->Y#0', type: 'deleteEdge' })
    ).toThrow('not found');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------
describe('sankeyAdapter.buildPatch — deleteNode', () => {
  it('removes all rows referencing the node', () => {
    // "Electricity grid" appears in 3 rows
    const patches = sankeyAdapter.buildPatch(SAMPLE, {
      nodeId: 'Electricity grid',
      type: 'deleteNode'
    });
    const result = applyPatches(SAMPLE, patches);
    expect(result).not.toContain('Electricity grid');
    // Header still there
    expect(result).toContain('sankey-beta');
  });

  it('only removes rows referencing the specified node', () => {
    const patches = sankeyAdapter.buildPatch(SAMPLE, {
      nodeId: 'H2 conversion',
      type: 'deleteNode'
    });
    const result = applyPatches(SAMPLE, patches);
    expect(result).not.toContain('H2 conversion');
    expect(result).toContain('Over generation / exports');
    expect(result).toContain('Heating and cooling - homes');
  });

  it('throws when node is not found', () => {
    expect(() =>
      sankeyAdapter.buildPatch(SAMPLE, { nodeId: 'Does Not Exist', type: 'deleteNode' })
    ).toThrow('not found');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------
describe('sankeyAdapter.buildPatch — renameLabel', () => {
  it('renames label in all rows where it appears as from or to', () => {
    const patches = sankeyAdapter.buildPatch(SAMPLE, {
      newLabel: 'Power Grid',
      nodeId: 'Electricity grid',
      type: 'renameLabel'
    });
    const result = applyPatches(SAMPLE, patches);
    expect(result).not.toContain('Electricity grid');
    expect(result).toContain('Power Grid,Over generation / exports,104.453');
    expect(result).toContain('Power Grid,Heating and cooling - homes,113.726');
    expect(result).toContain('Power Grid,H2 conversion,27.14');
  });

  it('renaming a to-column label works', () => {
    const src = 'sankey-beta\nA,B,10\nC,B,20\n';
    const patches = sankeyAdapter.buildPatch(src, {
      newLabel: 'Beta',
      nodeId: 'B',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('A,Beta,10');
    expect(result).toContain('C,Beta,20');
    expect(result).not.toContain(',B,');
  });

  it('throws when nodeId is not found', () => {
    expect(() =>
      sankeyAdapter.buildPatch(SAMPLE, { newLabel: 'X', nodeId: 'Ghost Node', type: 'renameLabel' })
    ).toThrow('not found');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported operations
// ---------------------------------------------------------------------------
describe('sankeyAdapter.buildPatch — unsupported ops', () => {
  it('changeShape throws', () => {
    expect(() =>
      sankeyAdapter.buildPatch(SAMPLE, { newShape: 'round', nodeId: 'A', type: 'changeShape' })
    ).toThrow();
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      sankeyAdapter.buildPatch(SAMPLE, {
        edgeId: 'Electricity grid->H2 conversion#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow();
  });

  it('addEdgeLabel throws', () => {
    expect(() =>
      sankeyAdapter.buildPatch(SAMPLE, {
        edgeId: 'Electricity grid->H2 conversion#0',
        label: 'some label',
        type: 'addEdgeLabel'
      })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------
describe('sankeyAdapter metadata', () => {
  it('has correct diagramType', () => {
    expect(sankeyAdapter.diagramType).toBe('sankey');
  });

  it('has correct category', () => {
    expect(sankeyAdapter.category).toBe('graph');
  });

  it('canConnectArbitrary returns true', () => {
    expect(sankeyAdapter.canConnectArbitrary?.()).toBe(true);
  });

  it('getNodeShapes returns default shape', () => {
    expect(sankeyAdapter.getNodeShapes()).toEqual([{ displayName: 'Default', key: 'default' }]);
  });

  it('getEdgeTypes returns flow edge type', () => {
    expect(sankeyAdapter.getEdgeTypes()).toEqual([
      { displayName: 'Flow', key: 'flow', syntax: ',' }
    ]);
  });
});
