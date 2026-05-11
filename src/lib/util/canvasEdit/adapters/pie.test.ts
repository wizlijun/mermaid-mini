import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { pieAdapter } from './pie';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC =
  ['pie title Pets', '    "Dogs" : 386', '    "Cats" : 85', '    "Rats" : 15'].join('\n') + '\n';

const SHOWDATA =
  [
    'pie showData',
    '    title Animals',
    '    "Lions" : 10',
    '    "Tigers" : 20',
    '    "Bears" : 30'
  ].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('pieAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = pieAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header regex matches "pie" with leading spaces', () => {
    const src = '  pie title Foo\n    "A" : 1\n';
    const idx = pieAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('title keyword line produces no node', () => {
    const idx = pieAdapter.extractIndex(BASIC);
    for (const [id] of idx.nodes) {
      expect(id).not.toMatch(/^title/);
    }
  });

  it('showData keyword line produces no node', () => {
    const idx = pieAdapter.extractIndex(SHOWDATA);
    for (const [id] of idx.nodes) {
      expect(id).not.toMatch(/^showData/);
    }
  });
});

// ---------------------------------------------------------------------------
// extractIndex — slice nodes
// ---------------------------------------------------------------------------

describe('pieAdapter.extractIndex — slice nodes', () => {
  it('parses three data rows into three nodes', () => {
    const idx = pieAdapter.extractIndex(BASIC);
    expect(idx.nodes.size).toBe(3);
  });

  it('node ids use synthetic p_<lineNo> prefix', () => {
    const idx = pieAdapter.extractIndex(BASIC);
    // BASIC: header line 1, then lines 2/3/4
    expect(idx.nodes.has('p_2')).toBe(true);
    expect(idx.nodes.has('p_3')).toBe(true);
    expect(idx.nodes.has('p_4')).toBe(true);
  });

  it('node label matches the quoted string', () => {
    const idx = pieAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('p_2')?.label).toBe('Dogs');
    expect(idx.nodes.get('p_3')?.label).toBe('Cats');
    expect(idx.nodes.get('p_4')?.label).toBe('Rats');
  });

  it('node shape is "slice"', () => {
    const idx = pieAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('p_2')?.shape).toBe('slice');
  });

  it('edges array is empty (no graph semantics)', () => {
    const idx = pieAdapter.extractIndex(BASIC);
    expect(idx.edges).toHaveLength(0);
  });

  it('insertionPointLine is after last non-empty line', () => {
    const idx = pieAdapter.extractIndex(BASIC);
    // BASIC has 4 lines + trailing newline → last non-empty is line 4
    expect(idx.insertionPointLine).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------

describe('pieAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends a new slice row at end of source', () => {
    const patches = pieAdapter.buildPatch(BASIC, {
      fromId: '',
      newNodeId: 'p_new',
      newNodeLabel: 'Hamsters',
      newNodeShape: 'slice',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"Hamsters" : 1');
  });

  it('defaults to "New" when newNodeLabel is empty', () => {
    const patches = pieAdapter.buildPatch(BASIC, {
      fromId: '',
      newNodeId: 'p_new',
      newNodeLabel: '',
      newNodeShape: 'slice',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"New" : 1');
  });

  it('works on source without trailing newline', () => {
    const src = 'pie title X\n    "A" : 5';
    const patches = pieAdapter.buildPatch(src, {
      fromId: '',
      newNodeId: 'p_new',
      newNodeLabel: 'B',
      newNodeShape: 'slice',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('"B" : 1');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('pieAdapter.buildPatch — deleteNode', () => {
  it('removes the correct slice row', () => {
    const patches = pieAdapter.buildPatch(BASIC, { nodeId: 'p_3', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('"Cats"');
    expect(result).toContain('"Dogs"');
    expect(result).toContain('"Rats"');
  });

  it('removing first slice leaves the others', () => {
    const patches = pieAdapter.buildPatch(BASIC, { nodeId: 'p_2', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('"Dogs"');
    expect(result).toContain('"Cats"');
    expect(result).toContain('"Rats"');
  });

  it('throws for unknown nodeId', () => {
    expect(() => pieAdapter.buildPatch(BASIC, { nodeId: 'p_999', type: 'deleteNode' })).toThrow(
      'not found'
    );
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('pieAdapter.buildPatch — renameLabel', () => {
  it('renames the quoted label on the correct line', () => {
    const patches = pieAdapter.buildPatch(BASIC, {
      newLabel: 'Puppies',
      nodeId: 'p_2',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"Puppies" : 386');
    expect(result).not.toContain('"Dogs"');
  });

  it('preserves the numeric value after renaming', () => {
    const patches = pieAdapter.buildPatch(BASIC, {
      newLabel: 'Kittens',
      nodeId: 'p_3',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"Kittens" : 85');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      pieAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'p_999', type: 'renameLabel' })
    ).toThrow('not found');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('pieAdapter.buildPatch — unsupported ops', () => {
  it('addEdgeLabel throws', () => {
    expect(() =>
      pieAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('not supported');
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      pieAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', newType: 'arrow', type: 'changeEdgeType' })
    ).toThrow('not supported');
  });

  it('changeShape throws', () => {
    expect(() =>
      pieAdapter.buildPatch(BASIC, { newShape: 'rect', nodeId: 'p_2', type: 'changeShape' })
    ).toThrow('not supported');
  });

  it('createEdge throws', () => {
    expect(() =>
      pieAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow('not supported');
  });

  it('deleteEdge throws', () => {
    expect(() => pieAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })).toThrow(
      'not supported'
    );
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('pieAdapter metadata', () => {
  it('diagramType is "pie"', () => {
    expect(pieAdapter.diagramType).toBe('pie');
  });

  it('category is "tree"', () => {
    expect(pieAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(pieAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getNodeShapes returns slice key', () => {
    const shapes = pieAdapter.getNodeShapes();
    expect(shapes).toHaveLength(1);
    expect(shapes[0].key).toBe('slice');
    expect(shapes[0].displayName).toBe('Slice');
  });

  it('getEdgeTypes returns empty array', () => {
    expect(pieAdapter.getEdgeTypes()).toHaveLength(0);
  });
});
