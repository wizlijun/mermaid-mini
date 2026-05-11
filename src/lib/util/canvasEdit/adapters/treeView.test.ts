import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { treeViewAdapter } from './treeView';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const SIMPLE_TREE = [
  'treeView-beta',
  '    Root',
  '        Child A',
  '            Grandchild A.1',
  '        Child B',
  ''
].join('\n');

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('treeViewAdapter.extractIndex — header', () => {
  it('recognises treeView-beta header', () => {
    const idx = treeViewAdapter.extractIndex(SIMPLE_TREE);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('also recognises bare treeView header (alias)', () => {
    const src = 'treeView\n    Root\n';
    const idx = treeViewAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('skips comment lines and does not create nodes for them', () => {
    const src = 'treeView-beta\n    %% a comment\n    Root\n';
    const idx = treeViewAdapter.extractIndex(src);
    expect(idx.nodes.has('n1')).toBe(true);
    expect(idx.nodes.get('n1')?.label).toBe('Root');
    expect(idx.nodes.size).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — nodes
// ---------------------------------------------------------------------------

describe('treeViewAdapter.extractIndex — nodes', () => {
  it('assigns synthetic ids starting at n1', () => {
    const src = 'treeView-beta\n    Root\n';
    const idx = treeViewAdapter.extractIndex(src);
    expect(idx.nodes.has('n1')).toBe(true);
  });

  it('parses a multi-level hierarchy', () => {
    const idx = treeViewAdapter.extractIndex(SIMPLE_TREE);
    // Root, Child A, Grandchild A.1, Child B = 4 nodes
    expect(idx.nodes.size).toBe(4);
    const labels = [...idx.nodes.values()].map((n) => n.label);
    expect(labels).toContain('Root');
    expect(labels).toContain('Child A');
    expect(labels).toContain('Grandchild A.1');
    expect(labels).toContain('Child B');
  });

  it('stores label without leading/trailing whitespace', () => {
    const src = 'treeView-beta\n    Root\n        Child A\n';
    const idx = treeViewAdapter.extractIndex(src);
    expect(idx.nodes.get('n2')?.label).toBe('Child A');
  });

  it('records correct declarationRange for a node', () => {
    const src = 'treeView-beta\n    Root\n';
    const idx = treeViewAdapter.extractIndex(src);
    const node = idx.nodes.get('n1');
    expect(node?.declarationRange.startLine).toBe(2);
    expect(node?.declarationRange.startCol).toBe(4); // 4-space indent
    expect(node?.declarationRange.endCol).toBe(8); // 4 + len('Root')
  });

  it('sets shape to "default" for all nodes', () => {
    const idx = treeViewAdapter.extractIndex(SIMPLE_TREE);
    for (const node of idx.nodes.values()) {
      expect(node.shape).toBe('default');
    }
  });

  it('records insertionPointLine after last non-empty line', () => {
    const src = 'treeView-beta\n    Root\n        Child\n';
    const idx = treeViewAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(4); // line 3 is last non-empty
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges (implicit hierarchy)
// ---------------------------------------------------------------------------

describe('treeViewAdapter.extractIndex — edges', () => {
  it('creates implicit parent-child edges', () => {
    const src = 'treeView-beta\n    Root\n        Child A\n';
    const idx = treeViewAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(1);
    expect(idx.edges[0]).toMatchObject({
      edgeType: 'tree',
      fromId: 'n1',
      label: null,
      toId: 'n2'
    });
  });

  it('handles siblings correctly — both are children of same parent', () => {
    const src = 'treeView-beta\n    Root\n        A\n        B\n';
    const idx = treeViewAdapter.extractIndex(src);
    // n1=Root, n2=A, n3=B
    expect(idx.edges).toHaveLength(2);
    expect(idx.edges[0]).toMatchObject({ fromId: 'n1', toId: 'n2' });
    expect(idx.edges[1]).toMatchObject({ fromId: 'n1', toId: 'n3' });
  });

  it('produces no edges for a single root-only tree', () => {
    const src = 'treeView-beta\n    Root\n';
    const idx = treeViewAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(0);
  });

  it('produces edges for a three-level deep tree', () => {
    const idx = treeViewAdapter.extractIndex(SIMPLE_TREE);
    // Root->ChildA, ChildA->Grandchild, Root->ChildB = 3 edges
    expect(idx.edges).toHaveLength(3);
    // edgeId format "fromId->toId#0"
    const ids = idx.edges.map((e) => e.edgeId);
    expect(ids).toContain('n1->n2#0');
    expect(ids).toContain('n2->n3#0');
    expect(ids).toContain('n1->n4#0');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — addChild (createNodeAndEdge)
// ---------------------------------------------------------------------------

describe('treeViewAdapter.buildPatch — createNodeAndEdge', () => {
  it('inserts a new child line with deeper indent immediately after parent', () => {
    const src = 'treeView-beta\n    Root\n';
    const idx = treeViewAdapter.extractIndex(src);
    const parentId = [...idx.nodes.keys()][0]; // n1

    const patches = treeViewAdapter.buildPatch(src, {
      fromId: parentId,
      newNodeId: 'n99',
      newNodeLabel: 'New Child',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('        New Child'); // 8-space indent (4+4)
  });

  it('throws if parent node is not found', () => {
    const src = 'treeView-beta\n    Root\n';
    expect(() =>
      treeViewAdapter.buildPatch(src, {
        fromId: 'n999',
        newNodeId: 'n100',
        newNodeLabel: 'X',
        newNodeShape: 'default',
        type: 'createNodeAndEdge'
      })
    ).toThrow("parent 'n999' not found");
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode (with subtree)
// ---------------------------------------------------------------------------

describe('treeViewAdapter.buildPatch — deleteNode', () => {
  it('deletes a leaf node', () => {
    const src = 'treeView-beta\n    Root\n        Child\n';
    const idx = treeViewAdapter.extractIndex(src);
    const childId = [...idx.nodes.keys()][1]; // n2

    const patches = treeViewAdapter.buildPatch(src, { nodeId: childId, type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('Child');
    expect(result).toContain('Root');
  });

  it('deletes a node and its entire subtree', () => {
    // Child A has Grandchild A.1 under it; both should be deleted.
    const src = [
      'treeView-beta',
      '    Root',
      '        Child A',
      '            Grandchild A.1',
      '        Child B',
      ''
    ].join('\n');

    // n1=Root, n2=Child A, n3=Grandchild A.1, n4=Child B
    const patches = treeViewAdapter.buildPatch(src, { nodeId: 'n2', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('Child A');
    expect(result).not.toContain('Grandchild A.1');
    expect(result).toContain('Root');
    expect(result).toContain('Child B');
  });

  it('throws when nodeId is not found', () => {
    const src = 'treeView-beta\n    Root\n';
    expect(() => treeViewAdapter.buildPatch(src, { nodeId: 'n999', type: 'deleteNode' })).toThrow(
      "nodeId 'n999' not found"
    );
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('treeViewAdapter.buildPatch — renameLabel', () => {
  it('renames a root node label in-place', () => {
    const src = 'treeView-beta\n    Root\n';
    const patches = treeViewAdapter.buildPatch(src, {
      newLabel: 'NewRoot',
      nodeId: 'n1',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('    NewRoot');
    expect(result).not.toContain('    Root\n');
  });

  it('preserves indentation when renaming a child', () => {
    const src = 'treeView-beta\n    Root\n        Child A\n';
    const patches = treeViewAdapter.buildPatch(src, {
      newLabel: 'Renamed',
      nodeId: 'n2',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('        Renamed');
    expect(result).not.toContain('Child A');
  });

  it('throws when nodeId is not found', () => {
    const src = 'treeView-beta\n    Root\n';
    expect(() =>
      treeViewAdapter.buildPatch(src, { newLabel: 'X', nodeId: 'n999', type: 'renameLabel' })
    ).toThrow("nodeId 'n999' not found");
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('treeViewAdapter.buildPatch — unsupported ops throw', () => {
  const src = 'treeView-beta\n    Root\n';

  it('throws for changeShape', () => {
    expect(() =>
      treeViewAdapter.buildPatch(src, {
        newShape: 'round',
        nodeId: 'n1',
        type: 'changeShape'
      })
    ).toThrow('changeShape');
  });

  it('throws for changeEdgeType', () => {
    expect(() =>
      treeViewAdapter.buildPatch(src, {
        edgeId: 'n1->n2#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow('changeEdgeType');
  });

  it('throws for deleteEdge', () => {
    expect(() =>
      treeViewAdapter.buildPatch(src, { edgeId: 'n1->n2#0', type: 'deleteEdge' })
    ).toThrow('deleteEdge');
  });

  it('throws for addEdgeLabel', () => {
    expect(() =>
      treeViewAdapter.buildPatch(src, { edgeId: 'n1->n2#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('addEdgeLabel');
  });
});

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------

describe('treeViewAdapter metadata', () => {
  it('has diagramType "treeView"', () => {
    expect(treeViewAdapter.diagramType).toBe('treeView');
  });

  it('has category "tree"', () => {
    expect(treeViewAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(treeViewAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getNodeShapes returns Default shape', () => {
    expect(treeViewAdapter.getNodeShapes()).toEqual([{ displayName: 'Default', key: 'default' }]);
  });

  it('getEdgeTypes returns Hierarchy edge type', () => {
    expect(treeViewAdapter.getEdgeTypes()).toEqual([
      { displayName: 'Hierarchy', key: 'tree', syntax: 'indent' }
    ]);
  });

  it('getAddChildOp returns a createNodeAndEdge op with the given parentId', () => {
    const getAddChildOp = treeViewAdapter.getAddChildOp;
    expect(getAddChildOp).toBeDefined();
    const op = getAddChildOp?.('n1');
    expect(op?.type).toBe('createNodeAndEdge');
    if (op?.type === 'createNodeAndEdge') {
      expect(op.fromId).toBe('n1');
      expect(op.newNodeLabel).toBeTruthy();
    }
  });
});
