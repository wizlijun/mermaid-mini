// src/lib/util/canvasEdit/adapters/ishikawa.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { ishikawaAdapter } from './ishikawa';

const BASIC_SOURCE =
  [
    'ishikawa',
    '    Problem',
    '        Cause Category 1',
    '            Sub-cause 1.1',
    '            Sub-cause 1.2',
    '        Cause Category 2',
    '            Sub-cause 2.1'
  ].join('\n') + '\n';

describe('ishikawaAdapter — header', () => {
  it('recognises ishikawa header', () => {
    const idx = ishikawaAdapter.extractIndex(BASIC_SOURCE);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });

  it('does not treat header line as a node', () => {
    const idx = ishikawaAdapter.extractIndex(BASIC_SOURCE);
    const labels = [...idx.nodes.values()].map((n) => n.label);
    expect(labels).not.toContain('ishikawa');
  });
});

describe('ishikawaAdapter — extractIndex nodes', () => {
  it('extracts all nodes with sequential synthetic IDs', () => {
    const idx = ishikawaAdapter.extractIndex(BASIC_SOURCE);
    expect(idx.nodes.size).toBe(6);
    expect(idx.nodes.has('n1')).toBe(true);
    expect(idx.nodes.has('n6')).toBe(true);
  });

  it('parses bare text labels correctly', () => {
    const idx = ishikawaAdapter.extractIndex(BASIC_SOURCE);
    expect(idx.nodes.get('n1')?.label).toBe('Problem');
    expect(idx.nodes.get('n2')?.label).toBe('Cause Category 1');
  });

  it('records correct declaration ranges', () => {
    const src = 'ishikawa\n    Problem\n';
    const idx = ishikawaAdapter.extractIndex(src);
    const root = idx.nodes.get('n1');
    expect(root?.declarationRange.startLine).toBe(2);
    expect(root?.declarationRange.startCol).toBe(4);
  });

  it('strips trailing whitespace from label', () => {
    const src = 'ishikawa\n    Problem   \n';
    const idx = ishikawaAdapter.extractIndex(src);
    expect(idx.nodes.get('n1')?.label).toBe('Problem');
  });
});

describe('ishikawaAdapter — extractIndex edges (indent hierarchy)', () => {
  it('builds parent->child edges from indentation', () => {
    const idx = ishikawaAdapter.extractIndex(BASIC_SOURCE);
    // n1=Problem, n2=Category1, n3=Sub1.1, n4=Sub1.2, n5=Category2, n6=Sub2.1
    const e12 = idx.edges.find((e) => e.fromId === 'n1' && e.toId === 'n2');
    const e23 = idx.edges.find((e) => e.fromId === 'n2' && e.toId === 'n3');
    expect(e12).toBeDefined();
    expect(e23).toBeDefined();
  });

  it('siblings have no direct edge between them', () => {
    const idx = ishikawaAdapter.extractIndex(BASIC_SOURCE);
    // n3=Sub-cause 1.1 and n4=Sub-cause 1.2 are siblings — no edge
    const siblingEdge = idx.edges.find(
      (e) => (e.fromId === 'n3' && e.toId === 'n4') || (e.fromId === 'n4' && e.toId === 'n3')
    );
    expect(siblingEdge).toBeUndefined();
  });

  it('total edge count is nodes minus root count', () => {
    const idx = ishikawaAdapter.extractIndex(BASIC_SOURCE);
    // 6 nodes, 1 root → 5 edges
    expect(idx.edges).toHaveLength(5);
  });

  it('all edges have edgeType tree', () => {
    const idx = ishikawaAdapter.extractIndex(BASIC_SOURCE);
    expect(idx.edges.every((e) => e.edgeType === 'tree')).toBe(true);
  });
});

describe('ishikawaAdapter.buildPatch — addChild (createNodeAndEdge)', () => {
  it('inserts new child with +4 indent after parent', () => {
    const src = 'ishikawa\n    Problem\n';
    const patches = ishikawaAdapter.buildPatch(src, {
      fromId: 'n1',
      newNodeId: 'n_new',
      newNodeLabel: 'New Cause',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('        New Cause');
  });

  it('inserts after existing children of parent', () => {
    const patches = ishikawaAdapter.buildPatch(BASIC_SOURCE, {
      fromId: 'n2',
      newNodeId: 'n_new',
      newNodeLabel: 'Sub-cause 1.3',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).toContain('Sub-cause 1.3');
    // New sub-cause must appear before Category 2
    const newIdx = result.indexOf('Sub-cause 1.3');
    const cat2Idx = result.indexOf('Cause Category 2');
    expect(newIdx).toBeLessThan(cat2Idx);
  });
});

describe('ishikawaAdapter.buildPatch — deleteNode', () => {
  it('deletes a leaf node only', () => {
    const patches = ishikawaAdapter.buildPatch(BASIC_SOURCE, {
      nodeId: 'n3',
      type: 'deleteNode'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).not.toContain('Sub-cause 1.1');
    expect(result).toContain('Sub-cause 1.2');
  });

  it('deletes a category and its entire subtree', () => {
    const patches = ishikawaAdapter.buildPatch(BASIC_SOURCE, {
      nodeId: 'n2',
      type: 'deleteNode'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).not.toContain('Cause Category 1');
    expect(result).not.toContain('Sub-cause 1.1');
    expect(result).not.toContain('Sub-cause 1.2');
    expect(result).toContain('Cause Category 2');
  });
});

describe('ishikawaAdapter.buildPatch — renameLabel', () => {
  it('renames a node label in place', () => {
    const patches = ishikawaAdapter.buildPatch(BASIC_SOURCE, {
      newLabel: 'Renamed Problem',
      nodeId: 'n1',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).toContain('Renamed Problem');
    expect(result).not.toContain('    Problem\n');
  });

  it('preserves indentation on rename', () => {
    const patches = ishikawaAdapter.buildPatch(BASIC_SOURCE, {
      newLabel: 'New Category',
      nodeId: 'n2',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).toContain('        New Category');
  });
});

describe('ishikawaAdapter.buildPatch — unsupported ops throw', () => {
  it('throws on changeShape', () => {
    expect(() =>
      ishikawaAdapter.buildPatch(BASIC_SOURCE, {
        newShape: 'default',
        nodeId: 'n1',
        type: 'changeShape'
      })
    ).toThrow();
  });

  it('throws on changeEdgeType', () => {
    expect(() =>
      ishikawaAdapter.buildPatch(BASIC_SOURCE, {
        edgeId: 'n1->n2#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow();
  });

  it('throws on deleteEdge', () => {
    expect(() =>
      ishikawaAdapter.buildPatch(BASIC_SOURCE, { edgeId: 'n1->n2#0', type: 'deleteEdge' })
    ).toThrow();
  });

  it('throws on addEdgeLabel', () => {
    expect(() =>
      ishikawaAdapter.buildPatch(BASIC_SOURCE, {
        edgeId: 'n1->n2#0',
        label: 'x',
        type: 'addEdgeLabel'
      })
    ).toThrow();
  });
});

describe('ishikawaAdapter metadata', () => {
  it('returns single Default shape', () => {
    const shapes = ishikawaAdapter.getNodeShapes();
    expect(shapes).toHaveLength(1);
    expect(shapes[0].key).toBe('default');
  });

  it('returns Hierarchy edge type with indent syntax', () => {
    const types = ishikawaAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('tree');
    expect(types[0].syntax).toBe('indent');
  });

  it('canConnectArbitrary returns false', () => {
    expect(ishikawaAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getAddChildOp returns createNodeAndEdge op', () => {
    const op = ishikawaAdapter.getAddChildOp?.('n1');
    expect(op?.type).toBe('createNodeAndEdge');
    if (op?.type === 'createNodeAndEdge') {
      expect(op.fromId).toBe('n1');
    }
  });
});
