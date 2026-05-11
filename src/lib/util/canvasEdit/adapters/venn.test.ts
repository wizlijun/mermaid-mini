import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { vennAdapter } from './venn';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BASIC =
  ['venn', '    "A" : [1, 2, 3]', '    "B" : [2, 3, 4]', '    "C" : [3, 4, 5]'].join('\n') + '\n';

const WITH_TITLE =
  ['venn', '    title Overlapping Sets', '    "Alpha" : [1, 2]', '    "Beta" : [2, 3]'].join('\n') +
  '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('vennAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = vennAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header regex matches with leading spaces', () => {
    const src = '  venn\n    "X" : [1]\n';
    const idx = vennAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('title line produces no node', () => {
    const idx = vennAdapter.extractIndex(WITH_TITLE);
    for (const [id] of idx.nodes) {
      expect(id).not.toMatch(/title/i);
    }
  });
});

// ---------------------------------------------------------------------------
// extractIndex — nodes
// ---------------------------------------------------------------------------

describe('vennAdapter.extractIndex — nodes', () => {
  it('creates one node per set row', () => {
    const idx = vennAdapter.extractIndex(BASIC);
    expect(idx.nodes.size).toBe(3);
  });

  it('node id matches set name', () => {
    const idx = vennAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('A')).toBe(true);
    expect(idx.nodes.has('B')).toBe(true);
    expect(idx.nodes.has('C')).toBe(true);
  });

  it('node label equals set name', () => {
    const idx = vennAdapter.extractIndex(WITH_TITLE);
    expect(idx.nodes.get('Alpha')?.label).toBe('Alpha');
    expect(idx.nodes.get('Beta')?.label).toBe('Beta');
  });

  it('node shape is "set"', () => {
    const idx = vennAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('A')?.shape).toBe('set');
  });

  it('edges array is always empty', () => {
    const idx = vennAdapter.extractIndex(BASIC);
    expect(idx.edges).toHaveLength(0);
  });

  it('insertionPointLine is after last non-empty line', () => {
    const idx = vennAdapter.extractIndex(BASIC);
    // 4 lines + trailing newline → last non-empty = 4
    expect(idx.insertionPointLine).toBe(5);
  });

  it('handles collision by appending numeric suffix', () => {
    const src = 'venn\n    "A" : [1]\n    "A" : [2]\n';
    const idx = vennAdapter.extractIndex(src);
    expect(idx.nodes.has('A')).toBe(true);
    expect(idx.nodes.has('A_2')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------

describe('vennAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends a new set row at end', () => {
    const patches = vennAdapter.buildPatch(BASIC, {
      fromId: '',
      newNodeId: 'D',
      newNodeLabel: 'D',
      newNodeShape: 'set',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"D" : []');
  });

  it('defaults label to "NewSet" when empty', () => {
    const patches = vennAdapter.buildPatch(BASIC, {
      fromId: '',
      newNodeId: 'new',
      newNodeLabel: '',
      newNodeShape: 'set',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"NewSet" : []');
  });

  it('works when source has no trailing newline', () => {
    const src = 'venn\n    "X" : [1]';
    const patches = vennAdapter.buildPatch(src, {
      fromId: '',
      newNodeId: 'Y',
      newNodeLabel: 'Y',
      newNodeShape: 'set',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('"Y" : []');
    expect(result).toContain('"X" : [1]');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('vennAdapter.buildPatch — deleteNode', () => {
  it('removes the correct set row', () => {
    const patches = vennAdapter.buildPatch(BASIC, { nodeId: 'B', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('"B"');
    expect(result).toContain('"A"');
    expect(result).toContain('"C"');
  });

  it('throws for unknown nodeId', () => {
    expect(() => vennAdapter.buildPatch(BASIC, { nodeId: 'ZZZ', type: 'deleteNode' })).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('vennAdapter.buildPatch — renameLabel', () => {
  it('replaces the set name in the row', () => {
    const patches = vennAdapter.buildPatch(BASIC, {
      newLabel: 'Alpha',
      nodeId: 'A',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"Alpha"');
    // Original "A" row should be gone (only "A" as standalone name)
    const lines = result.split('\n').filter((l) => l.includes('"A"'));
    expect(lines.length).toBe(0);
  });

  it('preserves the elements list after renaming', () => {
    const patches = vennAdapter.buildPatch(BASIC, {
      newLabel: 'NewA',
      nodeId: 'A',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('[1, 2, 3]');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      vennAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('vennAdapter.buildPatch — unsupported ops', () => {
  it('createEdge throws', () => {
    expect(() =>
      vennAdapter.buildPatch(BASIC, { fromId: 'A', toId: 'B', type: 'createEdge' })
    ).toThrow('not supported');
  });

  it('deleteEdge throws', () => {
    expect(() => vennAdapter.buildPatch(BASIC, { edgeId: 'A->B#0', type: 'deleteEdge' })).toThrow(
      'not supported'
    );
  });

  it('addEdgeLabel throws', () => {
    expect(() =>
      vennAdapter.buildPatch(BASIC, { edgeId: 'A->B#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('not supported');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('vennAdapter metadata', () => {
  it('diagramType is "venn"', () => {
    expect(vennAdapter.diagramType).toBe('venn');
  });

  it('category is "tree"', () => {
    expect(vennAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(vennAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getEdgeTypes returns empty array', () => {
    expect(vennAdapter.getEdgeTypes()).toHaveLength(0);
  });

  it('getNodeShapes returns set shape', () => {
    const keys = vennAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('set');
  });
});
