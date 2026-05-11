import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { wardleyAdapter } from './wardley';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'wardley',
    '    title Tea Shop',
    '    component customer [0.79, 0.94]',
    '    component cup of tea [0.7, 0.69]',
    '    component kettle [0.55, 0.4]',
    '    customer -> cup of tea',
    '    cup of tea -> kettle'
  ].join('\n') + '\n';

const NO_EDGES =
  ['wardley', '    component alpha [0.5, 0.5]', '    component beta [0.3, 0.3]'].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('wardleyAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header regex matches with leading spaces', () => {
    const src = '  wardley\n    component x [0.5, 0.5]\n';
    const idx = wardleyAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('title line produces no node', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    for (const [id] of idx.nodes) {
      expect(id).not.toMatch(/title/i);
    }
  });
});

// ---------------------------------------------------------------------------
// extractIndex — nodes
// ---------------------------------------------------------------------------

describe('wardleyAdapter.extractIndex — nodes', () => {
  it('creates a node for each component line', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    expect(idx.nodes.size).toBe(3);
  });

  it('node id preserves spaces in component name', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('cup of tea')).toBe(true);
  });

  it('node label equals component name', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('customer')?.label).toBe('customer');
    expect(idx.nodes.get('cup of tea')?.label).toBe('cup of tea');
  });

  it('node shape is "component"', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('kettle')?.shape).toBe('component');
  });

  it('insertionPointLine is after last non-empty line', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    // 7 lines + trailing newline → last non-empty = 7
    expect(idx.insertionPointLine).toBe(8);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges
// ---------------------------------------------------------------------------

describe('wardleyAdapter.extractIndex — edges', () => {
  it('creates edges for arrow lines', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    expect(idx.edges.length).toBe(2);
  });

  it('edge ids use component names with -> separator', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    const edgeIds = idx.edges.map((e) => e.edgeId);
    expect(edgeIds).toContain('customer->cup of tea#0');
    expect(edgeIds).toContain('cup of tea->kettle#0');
  });

  it('edge edgeType is "link"', () => {
    const idx = wardleyAdapter.extractIndex(BASIC);
    for (const edge of idx.edges) {
      expect(edge.edgeType).toBe('link');
    }
  });

  it('no edges when no arrow lines present', () => {
    const idx = wardleyAdapter.extractIndex(NO_EDGES);
    expect(idx.edges).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------

describe('wardleyAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends component declaration', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, {
      fromId: 'customer',
      newNodeId: 'water',
      newNodeLabel: 'water',
      newNodeShape: 'component',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('component water [0.5, 0.5]');
  });

  it('appends edge from parent to new component', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, {
      fromId: 'kettle',
      newNodeId: 'water',
      newNodeLabel: 'water',
      newNodeShape: 'component',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('kettle -> water');
  });

  it('no edge line added when fromId is empty string', () => {
    const patches = wardleyAdapter.buildPatch(NO_EDGES, {
      fromId: '',
      newNodeId: 'gamma',
      newNodeLabel: 'gamma',
      newNodeShape: 'component',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(NO_EDGES, patches);
    expect(result).toContain('component gamma [0.5, 0.5]');
    // Should not contain a ' -> gamma' edge since fromId is empty
    expect(result).not.toMatch(/->\s*gamma/);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createEdge
// ---------------------------------------------------------------------------

describe('wardleyAdapter.buildPatch — createEdge', () => {
  it('appends a new edge line', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, {
      fromId: 'kettle',
      toId: 'customer',
      type: 'createEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('kettle -> customer');
  });

  it('throws when fromId not found', () => {
    expect(() =>
      wardleyAdapter.buildPatch(BASIC, { fromId: 'ghost', toId: 'kettle', type: 'createEdge' })
    ).toThrow('not found');
  });

  it('throws when toId not found', () => {
    expect(() =>
      wardleyAdapter.buildPatch(BASIC, { fromId: 'kettle', toId: 'ghost', type: 'createEdge' })
    ).toThrow('not found');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('wardleyAdapter.buildPatch — deleteNode', () => {
  it('removes the component declaration line', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, { nodeId: 'kettle', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('component kettle');
  });

  it('removes edge lines referencing the deleted component', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, { nodeId: 'cup of tea', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('cup of tea');
  });

  it('leaves unrelated components intact', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, { nodeId: 'kettle', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('component customer');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      wardleyAdapter.buildPatch(BASIC, { nodeId: 'ghost', type: 'deleteNode' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteEdge
// ---------------------------------------------------------------------------

describe('wardleyAdapter.buildPatch — deleteEdge', () => {
  it('removes the specific edge line', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, {
      edgeId: 'customer->cup of tea#0',
      type: 'deleteEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('customer -> cup of tea');
    // Other edge should remain
    expect(result).toContain('cup of tea -> kettle');
  });

  it('throws for unknown edgeId', () => {
    expect(() =>
      wardleyAdapter.buildPatch(BASIC, { edgeId: 'ghost->ghost#0', type: 'deleteEdge' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('wardleyAdapter.buildPatch — renameLabel', () => {
  it('rewrites the component name in the declaration line', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, {
      newLabel: 'end user',
      nodeId: 'customer',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('component end user [');
    expect(result).not.toContain('component customer [');
  });

  it('preserves position coordinates after rename', () => {
    const patches = wardleyAdapter.buildPatch(BASIC, {
      newLabel: 'teapot',
      nodeId: 'kettle',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('[0.55, 0.4]');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      wardleyAdapter.buildPatch(BASIC, { newLabel: 'x', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('wardleyAdapter.buildPatch — unsupported ops', () => {
  it('addEdgeLabel throws', () => {
    expect(() =>
      wardleyAdapter.buildPatch(BASIC, {
        edgeId: 'customer->cup of tea#0',
        label: 'x',
        type: 'addEdgeLabel'
      })
    ).toThrow('not supported');
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      wardleyAdapter.buildPatch(BASIC, {
        edgeId: 'customer->cup of tea#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow('not supported');
  });

  it('changeShape throws', () => {
    expect(() =>
      wardleyAdapter.buildPatch(BASIC, {
        newShape: 'rect',
        nodeId: 'customer',
        type: 'changeShape'
      })
    ).toThrow('not supported');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('wardleyAdapter metadata', () => {
  it('diagramType is "wardley"', () => {
    expect(wardleyAdapter.diagramType).toBe('wardley');
  });

  it('category is "graph"', () => {
    expect(wardleyAdapter.category).toBe('graph');
  });

  it('canConnectArbitrary returns true', () => {
    expect(wardleyAdapter.canConnectArbitrary?.()).toBe(true);
  });

  it('getEdgeTypes returns single link type with -> syntax', () => {
    const types = wardleyAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('link');
    expect(types[0].syntax).toBe('->');
  });

  it('getNodeShapes returns component shape', () => {
    const keys = wardleyAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('component');
  });
});
