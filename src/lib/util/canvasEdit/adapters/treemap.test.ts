// src/lib/util/canvasEdit/adapters/treemap.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { treemapAdapter } from './treemap';

const BASIC_SOURCE =
  [
    'treemap-beta',
    '    "Section 1"',
    '        "Leaf 1.1": 12',
    '        "Leaf 1.2": 12',
    '    "Section 2"',
    '        "Leaf 2.1": 40',
    '        "Leaf 2.2": 30'
  ].join('\n') + '\n';

describe('treemapAdapter — header', () => {
  it('recognises treemap-beta header', () => {
    const idx = treemapAdapter.extractIndex(BASIC_SOURCE);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });

  it('recognises plain treemap header', () => {
    const src = 'treemap\n    "Root"\n';
    const idx = treemapAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.nodes.size).toBe(1);
  });
});

describe('treemapAdapter — extractIndex nodes', () => {
  it('extracts all nodes with sequential synthetic IDs', () => {
    const idx = treemapAdapter.extractIndex(BASIC_SOURCE);
    expect(idx.nodes.size).toBe(6);
    expect(idx.nodes.has('n1')).toBe(true);
    expect(idx.nodes.has('n6')).toBe(true);
  });

  it('parses quoted labels correctly', () => {
    const idx = treemapAdapter.extractIndex(BASIC_SOURCE);
    expect(idx.nodes.get('n1')?.label).toBe('Section 1');
    expect(idx.nodes.get('n2')?.label).toBe('Leaf 1.1');
  });

  it('strips value suffix from leaf label', () => {
    const src = 'treemap-beta\n    "Root"\n        "Leaf A": 99\n';
    const idx = treemapAdapter.extractIndex(src);
    expect(idx.nodes.get('n2')?.label).toBe('Leaf A');
  });

  it('records correct declaration ranges', () => {
    const src = 'treemap-beta\n    "Root"\n';
    const idx = treemapAdapter.extractIndex(src);
    const root = idx.nodes.get('n1');
    expect(root?.declarationRange.startLine).toBe(2);
    expect(root?.declarationRange.startCol).toBe(4);
  });
});

describe('treemapAdapter — extractIndex edges (indent hierarchy)', () => {
  it('builds parent->child edges from indentation', () => {
    const idx = treemapAdapter.extractIndex(BASIC_SOURCE);
    // n1 = Section 1, n2 = Leaf 1.1, n3 = Leaf 1.2
    const edge12 = idx.edges.find((e) => e.fromId === 'n1' && e.toId === 'n2');
    const edge13 = idx.edges.find((e) => e.fromId === 'n1' && e.toId === 'n3');
    expect(edge12).toBeDefined();
    expect(edge13).toBeDefined();
  });

  it('has no edges from a root to a sibling section', () => {
    const idx = treemapAdapter.extractIndex(BASIC_SOURCE);
    // n1 = Section 1, n4 = Section 2 — they are siblings, no edge
    const siblingEdge = idx.edges.find(
      (e) => (e.fromId === 'n1' && e.toId === 'n4') || (e.fromId === 'n4' && e.toId === 'n1')
    );
    expect(siblingEdge).toBeUndefined();
  });

  it('total edge count equals nodes minus top-level nodes', () => {
    const idx = treemapAdapter.extractIndex(BASIC_SOURCE);
    // 6 nodes, 2 top-level (Section 1 & 2) → 4 edges
    expect(idx.edges).toHaveLength(4);
  });

  it('edge type is tree', () => {
    const idx = treemapAdapter.extractIndex(BASIC_SOURCE);
    expect(idx.edges.every((e) => e.edgeType === 'tree')).toBe(true);
  });
});

describe('treemapAdapter.buildPatch — addChild (createNodeAndEdge)', () => {
  it('inserts a new child line after parent with +4 indent', () => {
    const src = 'treemap-beta\n    "Root"\n';
    const patches = treemapAdapter.buildPatch(src, {
      fromId: 'n1',
      newNodeId: 'n_new',
      newNodeLabel: 'New',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('        "New"');
  });

  it('inserts new child after existing children', () => {
    const patches = treemapAdapter.buildPatch(BASIC_SOURCE, {
      fromId: 'n1',
      newNodeId: 'n_new',
      newNodeLabel: 'Leaf 1.3',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).toContain('"Leaf 1.3"');
    // New leaf must appear before Section 2
    const newIdx = result.indexOf('"Leaf 1.3"');
    const sec2Idx = result.indexOf('"Section 2"');
    expect(newIdx).toBeLessThan(sec2Idx);
  });
});

describe('treemapAdapter.buildPatch — deleteNode', () => {
  it('deletes a leaf node', () => {
    const patches = treemapAdapter.buildPatch(BASIC_SOURCE, {
      nodeId: 'n2',
      type: 'deleteNode'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).not.toContain('"Leaf 1.1"');
    expect(result).toContain('"Leaf 1.2"');
  });

  it('deletes a section and its entire subtree', () => {
    const patches = treemapAdapter.buildPatch(BASIC_SOURCE, {
      nodeId: 'n1',
      type: 'deleteNode'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).not.toContain('"Section 1"');
    expect(result).not.toContain('"Leaf 1.1"');
    expect(result).not.toContain('"Leaf 1.2"');
    expect(result).toContain('"Section 2"');
  });
});

describe('treemapAdapter.buildPatch — renameLabel', () => {
  it('renames a quoted node label', () => {
    const patches = treemapAdapter.buildPatch(BASIC_SOURCE, {
      newLabel: 'Renamed Section',
      nodeId: 'n1',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC_SOURCE, patches);
    expect(result).toContain('"Renamed Section"');
    expect(result).not.toContain('"Section 1"');
  });

  it('preserves leaf value after rename', () => {
    const src = 'treemap-beta\n    "Root"\n        "Leaf A": 99\n';
    const patches = treemapAdapter.buildPatch(src, {
      newLabel: 'Leaf B',
      nodeId: 'n2',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('"Leaf B"');
    expect(result).toContain(': 99');
  });
});

describe('treemapAdapter.buildPatch — unsupported ops throw', () => {
  it('throws on changeShape', () => {
    expect(() =>
      treemapAdapter.buildPatch(BASIC_SOURCE, {
        newShape: 'default',
        nodeId: 'n1',
        type: 'changeShape'
      })
    ).toThrow();
  });

  it('throws on changeEdgeType', () => {
    expect(() =>
      treemapAdapter.buildPatch(BASIC_SOURCE, {
        edgeId: 'n1->n2#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow();
  });

  it('throws on deleteEdge', () => {
    expect(() =>
      treemapAdapter.buildPatch(BASIC_SOURCE, { edgeId: 'n1->n2#0', type: 'deleteEdge' })
    ).toThrow();
  });

  it('throws on addEdgeLabel', () => {
    expect(() =>
      treemapAdapter.buildPatch(BASIC_SOURCE, {
        edgeId: 'n1->n2#0',
        label: 'x',
        type: 'addEdgeLabel'
      })
    ).toThrow();
  });
});

describe('treemapAdapter metadata', () => {
  it('returns single Default shape', () => {
    const shapes = treemapAdapter.getNodeShapes();
    expect(shapes).toHaveLength(1);
    expect(shapes[0].key).toBe('default');
  });

  it('returns Hierarchy edge type with indent syntax', () => {
    const types = treemapAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('tree');
    expect(types[0].syntax).toBe('indent');
  });

  it('canConnectArbitrary returns false', () => {
    expect(treemapAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getAddChildOp returns createNodeAndEdge op for parent', () => {
    const op = treemapAdapter.getAddChildOp?.('n1');
    expect(op?.type).toBe('createNodeAndEdge');
    if (op?.type === 'createNodeAndEdge') {
      expect(op.fromId).toBe('n1');
    }
  });
});
