import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { quadrantChartAdapter } from './quadrantChart';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'quadrantChart',
    '    title Reach and engagement',
    '    x-axis Low Reach --> High Reach',
    '    y-axis Low Engagement --> High Engagement',
    '    quadrant-1 We should expand',
    '    quadrant-2 Need to promote',
    '    quadrant-3 Re-evaluate',
    '    quadrant-4 May be improved',
    '    Campaign A: [0.3, 0.6]',
    '    Campaign B: [0.45, 0.23]'
  ].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('quadrantChartAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('no edges produced', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    expect(idx.edges).toHaveLength(0);
  });

  it('insertionPointLine is after last non-empty line', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    // BASIC has 10 lines + trailing newline → last non-empty line is 10
    expect(idx.insertionPointLine).toBe(11);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — quadrant nodes
// ---------------------------------------------------------------------------

describe('quadrantChartAdapter.extractIndex — quadrant nodes', () => {
  it('parses all four quadrant nodes', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('q1')).toBe(true);
    expect(idx.nodes.has('q2')).toBe(true);
    expect(idx.nodes.has('q3')).toBe(true);
    expect(idx.nodes.has('q4')).toBe(true);
  });

  it('quadrant node labels match text after quadrant-N', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('q1')?.label).toBe('We should expand');
    expect(idx.nodes.get('q3')?.label).toBe('Re-evaluate');
  });

  it('quadrant nodes have shape "quadrant"', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('q2')?.shape).toBe('quadrant');
  });
});

// ---------------------------------------------------------------------------
// extractIndex — data point nodes
// ---------------------------------------------------------------------------

describe('quadrantChartAdapter.extractIndex — data point nodes', () => {
  it('produces a node for each data point line', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    // Campaign A is on line 9, Campaign B on line 10
    expect(idx.nodes.has('dp_9')).toBe(true);
    expect(idx.nodes.has('dp_10')).toBe(true);
  });

  it('data point node label is the name before the colon', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('dp_9')?.label).toBe('Campaign A');
    expect(idx.nodes.get('dp_10')?.label).toBe('Campaign B');
  });

  it('data point nodes have shape "datapoint"', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('dp_9')?.shape).toBe('datapoint');
  });

  it('keyword lines are not mistaken for data points', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    // x-axis and y-axis contain colons but must not be parsed as data points
    for (const id of idx.nodes.keys()) {
      expect(id).not.toMatch(/^dp_[23]$/); // lines 2/3 are title/x-axis/y-axis area
    }
    // Specifically ensure no node labelled like axis text
    const labels = [...idx.nodes.values()].map((n) => n.label);
    expect(labels).not.toContain('Low Reach --> High Reach');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------

describe('quadrantChartAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends a new data point line at end', () => {
    const patches = quadrantChartAdapter.buildPatch(BASIC, {
      fromId: 'root',
      newNodeId: 'dp_new',
      newNodeLabel: 'New Point',
      newNodeShape: 'datapoint',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('New Point: [0.5, 0.5]');
  });

  it('appended line uses existing indent', () => {
    const patches = quadrantChartAdapter.buildPatch(BASIC, {
      fromId: 'root',
      newNodeId: 'dp_new',
      newNodeLabel: 'New Point',
      newNodeShape: 'datapoint',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    // Should have 4-space indent matching BASIC
    expect(result).toMatch(/ {4}New Point: \[0\.5, 0\.5\]/);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('quadrantChartAdapter.buildPatch — deleteNode', () => {
  it('deletes the data point line by id', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    const dpId = [...idx.nodes.keys()].find((k) => idx.nodes.get(k)?.label === 'Campaign A');
    if (!dpId) throw new Error('Campaign A node not found in index');
    const patches = quadrantChartAdapter.buildPatch(BASIC, { nodeId: dpId, type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('Campaign A');
    expect(result).toContain('Campaign B');
  });

  it('throws when deleting a quadrant node', () => {
    expect(() =>
      quadrantChartAdapter.buildPatch(BASIC, { nodeId: 'q1', type: 'deleteNode' })
    ).toThrow();
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      quadrantChartAdapter.buildPatch(BASIC, { nodeId: 'dp_999', type: 'deleteNode' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('quadrantChartAdapter.buildPatch — renameLabel', () => {
  it('renames a data point (name before colon)', () => {
    const idx = quadrantChartAdapter.extractIndex(BASIC);
    const dpId = [...idx.nodes.keys()].find((k) => idx.nodes.get(k)?.label === 'Campaign B');
    if (!dpId) throw new Error('Campaign B node not found in index');
    const patches = quadrantChartAdapter.buildPatch(BASIC, {
      newLabel: 'Campaign Z',
      nodeId: dpId,
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('Campaign Z: [0.45, 0.23]');
    expect(result).not.toContain('Campaign B:');
  });

  it('renames a quadrant node (text after quadrant-N)', () => {
    const patches = quadrantChartAdapter.buildPatch(BASIC, {
      newLabel: 'Invest here',
      nodeId: 'q1',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('quadrant-1 Invest here');
    expect(result).not.toContain('We should expand');
  });

  it('renames quadrant-3 correctly', () => {
    const patches = quadrantChartAdapter.buildPatch(BASIC, {
      newLabel: 'Drop',
      nodeId: 'q3',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('quadrant-3 Drop');
    expect(result).not.toContain('Re-evaluate');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      quadrantChartAdapter.buildPatch(BASIC, {
        newLabel: 'X',
        nodeId: 'ghost',
        type: 'renameLabel'
      })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops
// ---------------------------------------------------------------------------

describe('quadrantChartAdapter.buildPatch — unsupported ops throw', () => {
  it('addEdgeLabel throws', () => {
    expect(() =>
      quadrantChartAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow();
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      quadrantChartAdapter.buildPatch(BASIC, {
        edgeId: 'a->b#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow();
  });

  it('changeShape throws', () => {
    expect(() =>
      quadrantChartAdapter.buildPatch(BASIC, {
        newShape: 'rect',
        nodeId: 'q1',
        type: 'changeShape'
      })
    ).toThrow();
  });

  it('createEdge throws', () => {
    expect(() =>
      quadrantChartAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow();
  });

  it('deleteEdge throws', () => {
    expect(() =>
      quadrantChartAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------

describe('quadrantChartAdapter metadata', () => {
  it('diagramType is "quadrantChart"', () => {
    expect(quadrantChartAdapter.diagramType).toBe('quadrantChart');
  });

  it('category is "tree"', () => {
    expect(quadrantChartAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(quadrantChartAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getEdgeTypes returns []', () => {
    expect(quadrantChartAdapter.getEdgeTypes()).toHaveLength(0);
  });

  it('getNodeShapes returns datapoint and quadrant keys', () => {
    const keys = quadrantChartAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('datapoint');
    expect(keys).toContain('quadrant');
  });
});
