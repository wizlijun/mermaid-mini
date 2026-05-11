// src/lib/util/canvasEdit/adapters/mindmap.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { mindmapAdapter } from './mindmap';

// ---------------------------------------------------------------------------
// Helper source strings
// ---------------------------------------------------------------------------

const BASIC_SRC = [
  'mindmap',
  '  root((Mind Map))',
  '    Origins',
  '      Long history',
  '      Popularisation',
  '    Research',
  '      On effectiveness'
].join('\n');

// ---------------------------------------------------------------------------
// 1. Header parsing
// ---------------------------------------------------------------------------

describe('mindmapAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = mindmapAdapter.extractIndex(BASIC_SRC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });

  it('does NOT register the mindmap header line as a node', () => {
    const idx = mindmapAdapter.extractIndex(BASIC_SRC);
    // No node should have a label of 'mindmap'
    const labels = [...idx.nodes.values()].map((n) => n.label);
    expect(labels).not.toContain('mindmap');
  });
});

// ---------------------------------------------------------------------------
// 2. Node extraction & indent-based hierarchy
// ---------------------------------------------------------------------------

describe('mindmapAdapter.extractIndex — nodes', () => {
  it('extracts the correct number of nodes', () => {
    const idx = mindmapAdapter.extractIndex(BASIC_SRC);
    // BASIC_SRC has 6 content lines: root, Origins, Long history, Popularisation, Research, On effectiveness
    expect(idx.nodes.size).toBe(6);
  });

  it('assigns sequential synthetic IDs starting at n1', () => {
    const idx = mindmapAdapter.extractIndex(BASIC_SRC);
    expect(idx.nodes.has('n1')).toBe(true);
    expect(idx.nodes.has('n6')).toBe(true);
  });

  it('records the correct label for bare-text node', () => {
    const src = 'mindmap\n  root\n    Origins\n';
    const idx = mindmapAdapter.extractIndex(src);
    const n2 = idx.nodes.get('n2');
    expect(n2?.label).toBe('Origins');
    expect(n2?.shape).toBe('default');
  });

  it('records declarationRange pointing to the correct line', () => {
    const idx = mindmapAdapter.extractIndex(BASIC_SRC);
    // n1 is the root on line 2
    expect(idx.nodes.get('n1')?.declarationRange.startLine).toBe(2);
    // n3 is 'Long history' on line 4
    expect(idx.nodes.get('n3')?.declarationRange.startLine).toBe(4);
  });

  it('sets insertionPointLine to one past last non-empty line', () => {
    const src = 'mindmap\n  root\n    child\n';
    const idx = mindmapAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// 3. Shape forms
// ---------------------------------------------------------------------------

describe('mindmapAdapter.extractIndex — shapes', () => {
  it('parses circle shape ((label))', () => {
    const src = 'mindmap\n  root((Mind Map))\n';
    const idx = mindmapAdapter.extractIndex(src);
    const n1 = idx.nodes.get('n1');
    expect(n1?.shape).toBe('circle');
    expect(n1?.label).toBe('Mind Map');
  });

  it('parses rounded shape (label)', () => {
    const src = 'mindmap\n  root\n    child(round node)\n';
    const idx = mindmapAdapter.extractIndex(src);
    const n2 = idx.nodes.get('n2');
    expect(n2?.shape).toBe('round');
    expect(n2?.label).toBe('round node');
  });

  it('parses rect shape [label]', () => {
    const src = 'mindmap\n  root\n    child[square node]\n';
    const idx = mindmapAdapter.extractIndex(src);
    expect(idx.nodes.get('n2')?.shape).toBe('rect');
    expect(idx.nodes.get('n2')?.label).toBe('square node');
  });

  it('parses hexagon shape {{label}}', () => {
    const src = 'mindmap\n  root\n    child{{hex node}}\n';
    const idx = mindmapAdapter.extractIndex(src);
    expect(idx.nodes.get('n2')?.shape).toBe('hexagon');
    expect(idx.nodes.get('n2')?.label).toBe('hex node');
  });

  it('defaults to "default" shape for bare text', () => {
    const src = 'mindmap\n  root\n';
    const idx = mindmapAdapter.extractIndex(src);
    expect(idx.nodes.get('n1')?.shape).toBe('default');
  });
});

// ---------------------------------------------------------------------------
// 4. Implicit edge inference
// ---------------------------------------------------------------------------

describe('mindmapAdapter.extractIndex — edges', () => {
  it('infers parent→child edges from indentation', () => {
    const src = 'mindmap\n  root\n    child\n';
    const idx = mindmapAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(1);
    expect(idx.edges[0]).toMatchObject({
      edgeType: 'tree',
      fromId: 'n1',
      label: null,
      toId: 'n2'
    });
  });

  it('infers multiple sibling edges from same parent', () => {
    const src = 'mindmap\n  root\n    A\n    B\n';
    const idx = mindmapAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(2);
    expect(idx.edges[0].fromId).toBe('n1');
    expect(idx.edges[1].fromId).toBe('n1');
  });

  it('infers nested edges correctly (grandchildren)', () => {
    const idx = mindmapAdapter.extractIndex(BASIC_SRC);
    // n1 = root, n2 = Origins, n3 = Long history, n4 = Popularisation,
    // n5 = Research, n6 = On effectiveness
    // root(n1) -> Origins(n2), Origins(n2) -> Long history(n3), etc.
    const edgeIds = idx.edges.map((e) => `${e.fromId}->${e.toId}`);
    expect(edgeIds).toContain('n1->n2'); // root -> Origins
    expect(edgeIds).toContain('n2->n3'); // Origins -> Long history
    expect(edgeIds).toContain('n2->n4'); // Origins -> Popularisation
    expect(edgeIds).toContain('n1->n5'); // root -> Research
    expect(edgeIds).toContain('n5->n6'); // Research -> On effectiveness
  });

  it('produces no edge for the root node (no parent)', () => {
    const src = 'mindmap\n  root\n';
    const idx = mindmapAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 5. buildPatch — createNodeAndEdge (add child)
// ---------------------------------------------------------------------------

describe('mindmapAdapter.buildPatch — createNodeAndEdge', () => {
  it('inserts a new child line with correct indentation after parent', () => {
    const src = 'mindmap\n  root\n    child\n';
    const rootId = 'n1';
    const patches = mindmapAdapter.buildPatch(src, {
      fromId: rootId,
      newNodeId: 'mm_new',
      newNodeLabel: 'New',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    // New node should appear at root indent + 2 spaces (trailing newline preserved from source)
    expect(result).toBe('mindmap\n  root\n    child\n    New\n');
  });

  it('inserts after the full subtree of the parent, not immediately after parent line', () => {
    const src = 'mindmap\n  root\n    Origins\n      Long history\n    Research\n';
    // Add a child to "Origins" (n2, line 3). The subtree ends at line 4 (Long history).
    // New node should appear after line 4, before Research.
    const patches = mindmapAdapter.buildPatch(src, {
      fromId: 'n2',
      newNodeId: 'mm_x',
      newNodeLabel: 'New',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    const resultLines = result.split('\n');
    // The 'New' node should appear at indent 6 (Origins indent 4 + 2)
    const newLine = resultLines.find((l) => l.trim() === 'New');
    expect(newLine).toBeDefined();
    expect(newLine).toMatch(/^ {6}New/);
    // 'Research' should still be present
    expect(result).toContain('Research');
  });

  it('renders circle shape delimiter when newNodeShape is circle', () => {
    const src = 'mindmap\n  root\n';
    const patches = mindmapAdapter.buildPatch(src, {
      fromId: 'n1',
      newNodeId: 'mm_c',
      newNodeLabel: 'Center',
      newNodeShape: 'circle',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('((Center))');
  });
});

// ---------------------------------------------------------------------------
// 6. buildPatch — deleteNode (subtree cascade)
// ---------------------------------------------------------------------------

describe('mindmapAdapter.buildPatch — deleteNode', () => {
  it('deletes just a leaf node', () => {
    const src = 'mindmap\n  root\n    child\n';
    const patches = mindmapAdapter.buildPatch(src, { nodeId: 'n2', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('mindmap\n  root\n');
  });

  it('cascades deletion to all descendants (subtree)', () => {
    const src =
      'mindmap\n  root\n    Origins\n      Long history\n      Popularisation\n    Research\n';
    // Delete 'Origins' (n2) — should remove Long history and Popularisation too
    const patches = mindmapAdapter.buildPatch(src, { nodeId: 'n2', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('Origins');
    expect(result).not.toContain('Long history');
    expect(result).not.toContain('Popularisation');
    // Research (n5) should still be there
    expect(result).toContain('Research');
  });

  it('throws when nodeId is not found', () => {
    const src = 'mindmap\n  root\n';
    expect(() =>
      mindmapAdapter.buildPatch(src, { nodeId: 'nonexistent', type: 'deleteNode' })
    ).toThrow('deleteNode: nodeId nonexistent not found');
  });
});

// ---------------------------------------------------------------------------
// 7. buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('mindmapAdapter.buildPatch — renameLabel', () => {
  it('renames a bare-text node preserving indent', () => {
    const src = 'mindmap\n  root\n    child\n';
    const patches = mindmapAdapter.buildPatch(src, {
      newLabel: 'renamed',
      nodeId: 'n2',
      type: 'renameLabel'
    });
    expect(applyPatches(src, patches)).toBe('mindmap\n  root\n    renamed\n');
  });

  it('renames a shaped node preserving shape delimiters', () => {
    const src = 'mindmap\n  root((Root))\n';
    const patches = mindmapAdapter.buildPatch(src, {
      newLabel: 'Center',
      nodeId: 'n1',
      type: 'renameLabel'
    });
    expect(applyPatches(src, patches)).toBe('mindmap\n  root((Center))\n');
  });
});

// ---------------------------------------------------------------------------
// 8. buildPatch — changeShape
// ---------------------------------------------------------------------------

describe('mindmapAdapter.buildPatch — changeShape', () => {
  it('changes default shape to rect', () => {
    const src = 'mindmap\n  root\n    child\n';
    const patches = mindmapAdapter.buildPatch(src, {
      newShape: 'rect',
      nodeId: 'n2',
      type: 'changeShape'
    });
    expect(applyPatches(src, patches)).toBe('mindmap\n  root\n    [child]\n');
  });

  it('changes circle to hexagon (preserves id prefix)', () => {
    const src = 'mindmap\n  root((Root))\n';
    const patches = mindmapAdapter.buildPatch(src, {
      newShape: 'hexagon',
      nodeId: 'n1',
      type: 'changeShape'
    });
    // The 'root' identifier prefix before the delimiter is preserved.
    expect(applyPatches(src, patches)).toBe('mindmap\n  root{{Root}}\n');
  });
});

// ---------------------------------------------------------------------------
// 9. buildPatch — explicit-edge ops throw
// ---------------------------------------------------------------------------

describe('mindmapAdapter.buildPatch — explicit-edge ops', () => {
  const src = 'mindmap\n  root\n';

  it('throws on deleteEdge', () => {
    expect(() =>
      mindmapAdapter.buildPatch(src, { edgeId: 'n1->n2#0', type: 'deleteEdge' })
    ).toThrow('mindmap has no explicit edges');
  });

  it('throws on changeEdgeType', () => {
    expect(() =>
      mindmapAdapter.buildPatch(src, {
        edgeId: 'n1->n2#0',
        newType: 'tree',
        type: 'changeEdgeType'
      })
    ).toThrow('mindmap has no explicit edges');
  });

  it('throws on addEdgeLabel', () => {
    expect(() =>
      mindmapAdapter.buildPatch(src, { edgeId: 'n1->n2#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('mindmap has no explicit edges');
  });
});

// ---------------------------------------------------------------------------
// 10. canConnectArbitrary and getAddChildOp
// ---------------------------------------------------------------------------

describe('mindmapAdapter — v2/v3 hooks', () => {
  it('canConnectArbitrary() returns false', () => {
    expect(mindmapAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getAddChildOp returns a valid createNodeAndEdge CanvasOp', () => {
    const op = mindmapAdapter.getAddChildOp?.('n1');
    expect(op).toBeDefined();
    expect(op?.type).toBe('createNodeAndEdge');
    if (op?.type === 'createNodeAndEdge') {
      expect(op.fromId).toBe('n1');
      expect(typeof op.newNodeId).toBe('string');
      expect(op.newNodeLabel).toBe('New');
      expect(op.newNodeShape).toBe('default');
    }
  });
});

// ---------------------------------------------------------------------------
// 11. Metadata
// ---------------------------------------------------------------------------

describe('mindmapAdapter metadata', () => {
  it('returns 5 node shapes with correct keys', () => {
    const shapes = mindmapAdapter.getNodeShapes();
    expect(shapes.map((s) => s.key).sort()).toEqual([
      'circle',
      'default',
      'hexagon',
      'rect',
      'round'
    ]);
    expect(shapes.every((s) => s.displayName.length > 0)).toBe(true);
  });

  it('returns 1 edge type with key "tree"', () => {
    const types = mindmapAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('tree');
    expect(types[0].syntax).toBe('indent');
  });

  it('has diagramType "mindmap" and category "tree"', () => {
    expect(mindmapAdapter.diagramType).toBe('mindmap');
    expect(mindmapAdapter.category).toBe('tree');
  });
});
