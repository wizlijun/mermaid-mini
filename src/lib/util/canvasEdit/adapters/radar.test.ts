import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { radarAdapter } from './radar';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'radar',
    '    title Strength chart',
    '    "Speed" : 80',
    '    "Power" : 90',
    '    "Stamina" : 70'
  ].join('\n') + '\n';

const NO_TITLE = ['radar', '    "Agility" : 60', '    "Defense" : 75'].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('radarAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header regex matches "radar" with leading spaces', () => {
    const src = '  radar\n    "A" : 1\n';
    const idx = radarAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('title keyword line produces no node', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    for (const [id] of idx.nodes) {
      expect(id).not.toMatch(/^title/);
    }
  });

  it('radar keyword line produces no node', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    for (const [id] of idx.nodes) {
      expect(id).not.toMatch(/^radar/);
    }
  });
});

// ---------------------------------------------------------------------------
// extractIndex — axis nodes
// ---------------------------------------------------------------------------

describe('radarAdapter.extractIndex — axis nodes', () => {
  it('parses three data rows into three nodes', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    expect(idx.nodes.size).toBe(3);
  });

  it('node ids use synthetic r_<lineNo> prefix', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    // BASIC: radar line 1, title line 2, then lines 3/4/5
    expect(idx.nodes.has('r_3')).toBe(true);
    expect(idx.nodes.has('r_4')).toBe(true);
    expect(idx.nodes.has('r_5')).toBe(true);
  });

  it('node label matches the quoted string', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('r_3')?.label).toBe('Speed');
    expect(idx.nodes.get('r_4')?.label).toBe('Power');
    expect(idx.nodes.get('r_5')?.label).toBe('Stamina');
  });

  it('node shape is "axis"', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('r_3')?.shape).toBe('axis');
  });

  it('edges array is empty (no graph semantics)', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    expect(idx.edges).toHaveLength(0);
  });

  it('insertionPointLine is after last non-empty line', () => {
    const idx = radarAdapter.extractIndex(BASIC);
    // BASIC has 5 lines + trailing newline → last non-empty is line 5
    expect(idx.insertionPointLine).toBe(6);
  });

  it('parses correctly without a title line', () => {
    const idx = radarAdapter.extractIndex(NO_TITLE);
    expect(idx.nodes.size).toBe(2);
    expect(idx.nodes.get('r_2')?.label).toBe('Agility');
    expect(idx.nodes.get('r_3')?.label).toBe('Defense');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------

describe('radarAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends a new axis row at end of source', () => {
    const patches = radarAdapter.buildPatch(BASIC, {
      fromId: '',
      newNodeId: 'r_new',
      newNodeLabel: 'Endurance',
      newNodeShape: 'axis',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"Endurance" : 1');
  });

  it('defaults to "New" when newNodeLabel is empty', () => {
    const patches = radarAdapter.buildPatch(BASIC, {
      fromId: '',
      newNodeId: 'r_new',
      newNodeLabel: '',
      newNodeShape: 'axis',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"New" : 1');
  });

  it('works on source without trailing newline', () => {
    const src = 'radar\n    "A" : 50';
    const patches = radarAdapter.buildPatch(src, {
      fromId: '',
      newNodeId: 'r_new',
      newNodeLabel: 'B',
      newNodeShape: 'axis',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('"B" : 1');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('radarAdapter.buildPatch — deleteNode', () => {
  it('removes the correct axis row', () => {
    const patches = radarAdapter.buildPatch(BASIC, { nodeId: 'r_4', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('"Power"');
    expect(result).toContain('"Speed"');
    expect(result).toContain('"Stamina"');
  });

  it('removing first axis leaves the others', () => {
    const patches = radarAdapter.buildPatch(BASIC, { nodeId: 'r_3', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('"Speed"');
    expect(result).toContain('"Power"');
    expect(result).toContain('"Stamina"');
  });

  it('throws for unknown nodeId', () => {
    expect(() => radarAdapter.buildPatch(BASIC, { nodeId: 'r_999', type: 'deleteNode' })).toThrow(
      'not found'
    );
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('radarAdapter.buildPatch — renameLabel', () => {
  it('renames the quoted label on the correct line', () => {
    const patches = radarAdapter.buildPatch(BASIC, {
      newLabel: 'Quickness',
      nodeId: 'r_3',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"Quickness" : 80');
    expect(result).not.toContain('"Speed"');
  });

  it('preserves the numeric value after renaming', () => {
    const patches = radarAdapter.buildPatch(BASIC, {
      newLabel: 'Strength',
      nodeId: 'r_4',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"Strength" : 90');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      radarAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'r_999', type: 'renameLabel' })
    ).toThrow('not found');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('radarAdapter.buildPatch — unsupported ops', () => {
  it('addEdgeLabel throws', () => {
    expect(() =>
      radarAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('not supported');
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      radarAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', newType: 'arrow', type: 'changeEdgeType' })
    ).toThrow('not supported');
  });

  it('changeShape throws', () => {
    expect(() =>
      radarAdapter.buildPatch(BASIC, { newShape: 'rect', nodeId: 'r_3', type: 'changeShape' })
    ).toThrow('not supported');
  });

  it('createEdge throws', () => {
    expect(() =>
      radarAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow('not supported');
  });

  it('deleteEdge throws', () => {
    expect(() => radarAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })).toThrow(
      'not supported'
    );
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('radarAdapter metadata', () => {
  it('diagramType is "radar"', () => {
    expect(radarAdapter.diagramType).toBe('radar');
  });

  it('category is "tree"', () => {
    expect(radarAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(radarAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getNodeShapes returns axis key', () => {
    const shapes = radarAdapter.getNodeShapes();
    expect(shapes).toHaveLength(1);
    expect(shapes[0].key).toBe('axis');
    expect(shapes[0].displayName).toBe('Axis');
  });

  it('getEdgeTypes returns empty array', () => {
    expect(radarAdapter.getEdgeTypes()).toHaveLength(0);
  });
});
