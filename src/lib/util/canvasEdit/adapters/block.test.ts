// src/lib/util/canvasEdit/adapters/block.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { blockAdapter } from './block';

// ---------------------------------------------------------------------------
// Header detection
// ---------------------------------------------------------------------------
describe('blockAdapter — header detection', () => {
  it('recognises block-beta header', () => {
    const src = 'block-beta\n    a["Block A"]\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('recognises plain block header', () => {
    const src = 'block\n    a["Block A"]\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Node shapes
// ---------------------------------------------------------------------------
describe('blockAdapter.extractIndex — node shapes', () => {
  it('parses rect shape [ ]', () => {
    const src = 'block-beta\n    a["Block A"]\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.get('a')).toMatchObject({ label: 'Block A', shape: 'rect' });
  });

  it('parses round shape ( )', () => {
    const src = 'block-beta\n    b("Round")\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.get('b')).toMatchObject({ label: 'Round', shape: 'round' });
  });

  it('parses diamond shape { }', () => {
    const src = 'block-beta\n    c{"Diamond"}\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.get('c')).toMatchObject({ label: 'Diamond', shape: 'diamond' });
  });

  it('parses circle shape (( ))', () => {
    const src = 'block-beta\n    d(("Circle"))\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.get('d')).toMatchObject({ label: 'Circle', shape: 'circle' });
  });

  it('parses stadium shape ([ ])', () => {
    const src = 'block-beta\n    e(["Stadium"])\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.get('e')).toMatchObject({ label: 'Stadium', shape: 'stadium' });
  });

  it('parses bare node (no label) as rect with id as label', () => {
    const src = 'block-beta\n    b\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.get('b')).toMatchObject({ label: 'b', shape: 'rect' });
  });
});

// ---------------------------------------------------------------------------
// Edge parsing
// ---------------------------------------------------------------------------
describe('blockAdapter.extractIndex — edges', () => {
  it('parses --> arrow edge', () => {
    const src = 'block-beta\n    a --> b\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(1);
    expect(idx.edges[0]).toMatchObject({
      edgeId: 'a->b#0',
      edgeType: 'arrow',
      fromId: 'a',
      label: null,
      toId: 'b'
    });
  });

  it('parses --- line edge', () => {
    const src = 'block-beta\n    a --- b\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'line' });
  });

  it('parses -.-> dotted edge', () => {
    const src = 'block-beta\n    a -.-> b\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'dotted' });
  });

  it('parses ==> thick edge', () => {
    const src = 'block-beta\n    a ==> b\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'thick' });
  });

  it('indexes duplicate edges with #N suffix', () => {
    const src = 'block-beta\n    a --> b\n    a --> b\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['a->b#0', 'a->b#1']);
  });
});

// ---------------------------------------------------------------------------
// Keyword filter — columns / space must not become nodes
// ---------------------------------------------------------------------------
describe('blockAdapter.extractIndex — keyword filter', () => {
  it('does not register columns as a node', () => {
    const src = 'block-beta\n    columns 3\n    a["A"]\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.has('columns')).toBe(false);
    expect(idx.nodes.has('a')).toBe(true);
  });

  it('does not register space as a node', () => {
    const src = 'block-beta\n    a space b\n';
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.has('space')).toBe(false);
  });

  it('does not register style / classDef / class as nodes', () => {
    const src = [
      'block-beta',
      '    a["A"]',
      '    style a fill:#f00',
      '    classDef myClass fill:#0f0',
      '    class a myClass'
    ].join('\n');
    const idx = blockAdapter.extractIndex(src);
    expect(idx.nodes.has('style')).toBe(false);
    expect(idx.nodes.has('classDef')).toBe(false);
    expect(idx.nodes.has('class')).toBe(false);
    expect(idx.nodes.has('a')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createEdge
// ---------------------------------------------------------------------------
describe('blockAdapter.buildPatch — createEdge', () => {
  it('appends a new edge after the last line', () => {
    const src = 'block-beta\n    a["A"]\n    b["B"]\n';
    const patches = blockAdapter.buildPatch(src, { fromId: 'a', toId: 'b', type: 'createEdge' });
    const result = applyPatches(src, patches);
    expect(result).toContain('a --> b');
  });

  it('respects existing indentation', () => {
    const src = 'block-beta\n      a --> b\n';
    const patches = blockAdapter.buildPatch(src, { fromId: 'a', toId: 'c', type: 'createEdge' });
    const result = applyPatches(src, patches);
    expect(result).toContain('      a --> c');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------
describe('blockAdapter.buildPatch — createNodeAndEdge', () => {
  it('creates a diamond node with edge', () => {
    const src = 'block-beta\n    a["A"]\n';
    const patches = blockAdapter.buildPatch(src, {
      fromId: 'a',
      newNodeId: 'node1',
      newNodeLabel: 'New',
      newNodeShape: 'diamond',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('a --> node1{New}');
  });

  it('creates a rect node when newNodeShape is rect', () => {
    const src = 'block-beta\n    a["A"]\n';
    const patches = blockAdapter.buildPatch(src, {
      fromId: 'a',
      newNodeId: 'node1',
      newNodeLabel: 'X',
      newNodeShape: 'rect',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('a --> node1[X]');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — delete
// ---------------------------------------------------------------------------
describe('blockAdapter.buildPatch — delete', () => {
  it('deletes a node and its edge lines', () => {
    const src = 'block-beta\n    a["A"] --> b["B"]\n    b --> c["C"]\n';
    const patches = blockAdapter.buildPatch(src, { nodeId: 'b', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('block-beta\n');
  });

  it('preserves unrelated lines when deleting a node', () => {
    const src = 'block-beta\n    a --> b\n    c --> d\n';
    const patches = blockAdapter.buildPatch(src, { nodeId: 'a', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toContain('c --> d');
    expect(result).not.toContain('a --> b');
  });

  it('deletes a single edge by edgeId', () => {
    const src = 'block-beta\n    a --> b\n    a --> c\n';
    const patches = blockAdapter.buildPatch(src, { edgeId: 'a->b#0', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).toBe('block-beta\n    a --> c\n');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — mutate
// ---------------------------------------------------------------------------
describe('blockAdapter.buildPatch — mutate', () => {
  it('renames node label', () => {
    const src = 'block-beta\n    a["Old"]\n';
    const patches = blockAdapter.buildPatch(src, {
      newLabel: 'New',
      nodeId: 'a',
      type: 'renameLabel'
    });
    expect(applyPatches(src, patches)).toBe('block-beta\n    a[New]\n');
  });

  it('changes node shape from rect to diamond', () => {
    const src = 'block-beta\n    a["Hello"]\n';
    const patches = blockAdapter.buildPatch(src, {
      newShape: 'diamond',
      nodeId: 'a',
      type: 'changeShape'
    });
    expect(applyPatches(src, patches)).toBe('block-beta\n    a{Hello}\n');
  });

  it('changes edge type from arrow to dotted', () => {
    const src = 'block-beta\n    a --> b\n';
    const patches = blockAdapter.buildPatch(src, {
      edgeId: 'a->b#0',
      newType: 'dotted',
      type: 'changeEdgeType'
    });
    expect(applyPatches(src, patches)).toBe('block-beta\n    a -.-> b\n');
  });

  it('addEdgeLabel uses pipe label form', () => {
    const src = 'block-beta\n    a --> b\n';
    const patches = blockAdapter.buildPatch(src, {
      edgeId: 'a->b#0',
      label: 'yes',
      type: 'addEdgeLabel'
    });
    expect(applyPatches(src, patches)).toBe('block-beta\n    a -->|yes| b\n');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------
describe('blockAdapter metadata', () => {
  it('returns 5 node shapes', () => {
    const shapes = blockAdapter.getNodeShapes();
    expect(shapes).toHaveLength(5);
    expect(shapes.map((s) => s.key).sort()).toEqual([
      'circle',
      'diamond',
      'rect',
      'round',
      'stadium'
    ]);
  });

  it('returns 2 edge types', () => {
    const types = blockAdapter.getEdgeTypes();
    expect(types).toHaveLength(2);
    expect(types.map((t) => t.key).sort()).toEqual(['arrow', 'line']);
  });

  it('has correct diagramType and category', () => {
    expect(blockAdapter.diagramType).toBe('block');
    expect(blockAdapter.category).toBe('graph');
  });
});
