import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { xychartAdapter } from './xychart';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'xychart-beta',
    '    title "Sales Revenue"',
    '    x-axis [jan, feb, mar, apr]',
    '    y-axis "Revenue ($)" 4000 --> 11000',
    '    bar [5000, 6000, 7500, 8200]',
    '    line [5000, 6000, 7500, 8200]'
  ].join('\n') + '\n';

const NO_BETA =
  [
    'xychart',
    '    title "Simple"',
    '    x-axis [a, b, c]',
    '    y-axis "Value" 0 --> 100',
    '    bar [10, 20, 30]'
  ].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('xychartAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1 for xychart-beta', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('captures diagramHeaderRange for bare xychart', () => {
    const idx = xychartAdapter.extractIndex(NO_BETA);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('produces no edges', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    expect(idx.edges).toHaveLength(0);
  });

  it('insertionPointLine is after last non-empty line', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    // BASIC has 6 lines + trailing newline → last non-empty is 6
    expect(idx.insertionPointLine).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — nodes
// ---------------------------------------------------------------------------

describe('xychartAdapter.extractIndex — nodes', () => {
  it('creates a "title" node', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('title')).toBe(true);
    expect(idx.nodes.get('title')?.label).toBe('Sales Revenue');
  });

  it('creates an "x-axis" node with axis text as label', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('x-axis')).toBe(true);
    expect(idx.nodes.get('x-axis')?.label).toBe('[jan, feb, mar, apr]');
  });

  it('creates a "y-axis" node with axis text as label', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('y-axis')).toBe(true);
    expect(idx.nodes.get('y-axis')?.label).toBe('"Revenue ($)" 4000 --> 11000');
  });

  it('creates a "bar" node with data array as label', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('bar')).toBe(true);
    expect(idx.nodes.get('bar')?.label).toBe('[5000, 6000, 7500, 8200]');
  });

  it('creates a "line" node with data array as label', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('line')).toBe(true);
    expect(idx.nodes.get('line')?.label).toBe('[5000, 6000, 7500, 8200]');
  });

  it('nodes have correct shapes', () => {
    const idx = xychartAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('title')?.shape).toBe('title');
    expect(idx.nodes.get('x-axis')?.shape).toBe('axis');
    expect(idx.nodes.get('y-axis')?.shape).toBe('axis');
    expect(idx.nodes.get('bar')?.shape).toBe('series');
    expect(idx.nodes.get('line')?.shape).toBe('series');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('xychartAdapter.buildPatch — renameLabel', () => {
  it('renames title text (preserving quotes)', () => {
    const patches = xychartAdapter.buildPatch(BASIC, {
      newLabel: 'Annual Revenue',
      nodeId: 'title',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('title "Annual Revenue"');
    expect(result).not.toContain('Sales Revenue');
  });

  it('renames x-axis content', () => {
    const patches = xychartAdapter.buildPatch(BASIC, {
      newLabel: '[q1, q2, q3, q4]',
      nodeId: 'x-axis',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('x-axis [q1, q2, q3, q4]');
    expect(result).not.toContain('[jan, feb, mar, apr]');
  });

  it('renames y-axis content', () => {
    const patches = xychartAdapter.buildPatch(BASIC, {
      newLabel: '"Units" 0 --> 500',
      nodeId: 'y-axis',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('y-axis "Units" 0 --> 500');
  });

  it('renames bar series data array', () => {
    const patches = xychartAdapter.buildPatch(BASIC, {
      newLabel: '[1000, 2000, 3000, 4000]',
      nodeId: 'bar',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('bar [1000, 2000, 3000, 4000]');
    expect(result).not.toContain('bar [5000, 6000, 7500, 8200]');
  });

  it('renames line series data array', () => {
    const patches = xychartAdapter.buildPatch(BASIC, {
      newLabel: '[100, 200, 300]',
      nodeId: 'line',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('line [100, 200, 300]');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      xychartAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('xychartAdapter.buildPatch — unsupported ops throw', () => {
  it('createNodeAndEdge throws', () => {
    expect(() =>
      xychartAdapter.buildPatch(BASIC, {
        fromId: 'root',
        newNodeId: 'new',
        newNodeLabel: 'New',
        newNodeShape: 'series',
        type: 'createNodeAndEdge'
      })
    ).toThrow();
  });

  it('deleteNode throws', () => {
    expect(() => xychartAdapter.buildPatch(BASIC, { nodeId: 'bar', type: 'deleteNode' })).toThrow();
  });

  it('createEdge throws', () => {
    expect(() =>
      xychartAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow();
  });

  it('deleteEdge throws', () => {
    expect(() =>
      xychartAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })
    ).toThrow();
  });

  it('addEdgeLabel throws', () => {
    expect(() =>
      xychartAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow();
  });

  it('changeShape throws', () => {
    expect(() =>
      xychartAdapter.buildPatch(BASIC, { newShape: 'axis', nodeId: 'bar', type: 'changeShape' })
    ).toThrow();
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      xychartAdapter.buildPatch(BASIC, {
        edgeId: 'a->b#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------

describe('xychartAdapter metadata', () => {
  it('diagramType is "xychart"', () => {
    expect(xychartAdapter.diagramType).toBe('xychart');
  });

  it('category is "tree"', () => {
    expect(xychartAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(xychartAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getEdgeTypes returns []', () => {
    expect(xychartAdapter.getEdgeTypes()).toHaveLength(0);
  });

  it('getNodeShapes contains title, axis, series', () => {
    const keys = xychartAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('title');
    expect(keys).toContain('axis');
    expect(keys).toContain('series');
  });
});
