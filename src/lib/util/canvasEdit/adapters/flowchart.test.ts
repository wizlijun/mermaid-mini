// src/lib/util/canvasEdit/adapters/flowchart.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { flowchartAdapter } from './flowchart';

describe('flowchartAdapter.extractIndex — nodes', () => {
  it('extracts square bracket node', () => {
    const src = 'flowchart TD\n    A[Christmas]\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.size).toBe(1);
    const a = idx.nodes.get('A');
    expect(a).toMatchObject({ id: 'A', label: 'Christmas', shape: 'rect' });
    expect(a?.declarationRange).toEqual({ startLine: 2, endLine: 2, startCol: 4, endCol: 16 });
  });

  it('extracts round, diamond, hexagon, stadium, subroutine, cylinder, circle shapes', () => {
    const src = [
      'flowchart TD',
      '    A(round)',
      '    B{diamond}',
      '    C{{hexagon}}',
      '    D([stadium])',
      '    E[[subroutine]]',
      '    F[(cylinder)]',
      '    G((circle))'
    ].join('\n');
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.get('A')?.shape).toBe('round');
    expect(idx.nodes.get('B')?.shape).toBe('diamond');
    expect(idx.nodes.get('C')?.shape).toBe('hexagon');
    expect(idx.nodes.get('D')?.shape).toBe('stadium');
    expect(idx.nodes.get('E')?.shape).toBe('subroutine');
    expect(idx.nodes.get('F')?.shape).toBe('cylinder');
    expect(idx.nodes.get('G')?.shape).toBe('circle');
  });

  it('extracts node ID alone (bare reference)', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.get('A')?.label).toBe('A');
    expect(idx.nodes.get('B')?.label).toBe('B');
  });

  it('prefers labeled declaration over bare reference', () => {
    const src = 'flowchart TD\n    A[Hello] --> B\n    A --> C\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.get('A')?.label).toBe('Hello');
    expect(idx.nodes.get('A')?.referencedAtRanges.length).toBeGreaterThan(0);
  });

  it('records insertionPointLine after last non-empty line', () => {
    const src = 'flowchart TD\n    A --> B\n    B --> C\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(4);
  });

  it('skips comment lines', () => {
    const src = 'flowchart TD\n    %% A[ignored]\n    B[real]\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.has('A')).toBe(false);
    expect(idx.nodes.get('B')?.label).toBe('real');
  });

  it('captures diagramHeaderRange', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });
});

describe('flowchartAdapter.extractIndex — edges', () => {
  it('extracts plain arrow edge', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(1);
    expect(idx.edges[0]).toMatchObject({
      edgeId: 'A->B#0',
      edgeType: 'arrow',
      fromId: 'A',
      label: null,
      toId: 'B'
    });
  });

  it('extracts edge with pipe label', () => {
    const src = 'flowchart TD\n    A -->|Yes| B\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ fromId: 'A', label: 'Yes', toId: 'B' });
  });

  it('distinguishes edge type variants', () => {
    const src = [
      'flowchart TD',
      '    A --> B',
      '    A -.-> B',
      '    A ==> B',
      '    A --- B',
      '    A <--> B'
    ].join('\n');
    const idx = flowchartAdapter.extractIndex(src);
    const types = idx.edges.map((e) => e.edgeType);
    expect(types).toEqual(['arrow', 'dotted', 'thick', 'line', 'bidirectional']);
  });

  it('indexes duplicate edges with #N suffix', () => {
    const src = 'flowchart TD\n    A --> B\n    A --> B\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['A->B#0', 'A->B#1']);
  });

  it('records full line range for each edge', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.edges[0].lineRange).toEqual({
      startLine: 2,
      endLine: 2,
      startCol: 0,
      endCol: 11
    });
  });

  it('handles labeled edge nodes (A[hi] --> B[lo])', () => {
    const src = 'flowchart TD\n    A[hi] --> B[lo]\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.get('A')?.label).toBe('hi');
    expect(idx.nodes.get('B')?.label).toBe('lo');
    expect(idx.edges).toHaveLength(1);
    expect(idx.edges[0]).toMatchObject({ fromId: 'A', toId: 'B' });
  });
});

describe('flowchartAdapter.buildPatch — createEdge', () => {
  it('appends a new edge after the last line', () => {
    const src = 'flowchart TD\n    A[hi] --> B[lo]\n';
    const patches = flowchartAdapter.buildPatch(src, {
      fromId: 'A',
      toId: 'B',
      type: 'createEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe('flowchart TD\n    A[hi] --> B[lo]\n    A --> B\n');
  });

  it('respects existing indentation', () => {
    const src = 'flowchart TD\n      A --> B\n';
    const patches = flowchartAdapter.buildPatch(src, {
      fromId: 'A',
      toId: 'B',
      type: 'createEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('      A --> B');
  });
});

describe('flowchartAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends new node line with same shape as source and an edge', () => {
    const src = 'flowchart TD\n    A(round)\n';
    const patches = flowchartAdapter.buildPatch(src, {
      fromId: 'A',
      newNodeId: 'node1',
      newNodeLabel: 'New',
      newNodeShape: 'round',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe('flowchart TD\n    A(round)\n    A --> node1(New)\n');
  });

  it('uses rect shape when newNodeShape is rect', () => {
    const src = 'flowchart TD\n    A\n';
    const patches = flowchartAdapter.buildPatch(src, {
      fromId: 'A',
      newNodeId: 'node1',
      newNodeLabel: 'X',
      newNodeShape: 'rect',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe('flowchart TD\n    A\n    A --> node1[X]\n');
  });
});

describe('flowchartAdapter.buildPatch — delete', () => {
  it('deletes a node and removes lines referencing it', () => {
    const src = 'flowchart TD\n    A[a] --> B[b]\n    B --> C[c]\n';
    const patches = flowchartAdapter.buildPatch(src, { nodeId: 'B', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('flowchart TD\n');
  });

  it('preserves unrelated lines when deleting a node', () => {
    const src = 'flowchart TD\n    A --> B\n    C --> D\n';
    const patches = flowchartAdapter.buildPatch(src, { nodeId: 'A', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('flowchart TD\n    C --> D\n');
  });

  it('deletes a single edge by edgeId', () => {
    const src = 'flowchart TD\n    A --> B\n    A --> C\n';
    const patches = flowchartAdapter.buildPatch(src, { edgeId: 'A->B#0', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).toBe('flowchart TD\n    A --> C\n');
  });

  it('deletes only the targeted instance of duplicate edges', () => {
    const src = 'flowchart TD\n    A --> B\n    A --> B\n';
    const patches = flowchartAdapter.buildPatch(src, { edgeId: 'A->B#1', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).toBe('flowchart TD\n    A --> B\n');
  });
});

describe('flowchartAdapter.buildPatch — mutate', () => {
  it('renames node label', () => {
    const src = 'flowchart TD\n    A[Old] --> B\n';
    const patches = flowchartAdapter.buildPatch(src, {
      newLabel: 'New',
      nodeId: 'A',
      type: 'renameLabel'
    });
    expect(applyPatches(src, patches)).toBe('flowchart TD\n    A[New] --> B\n');
  });

  it('adds label to bare node on rename', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const patches = flowchartAdapter.buildPatch(src, {
      newLabel: 'Hello',
      nodeId: 'A',
      type: 'renameLabel'
    });
    expect(applyPatches(src, patches)).toBe('flowchart TD\n    A[Hello] --> B\n');
  });

  it('changes node shape', () => {
    const src = 'flowchart TD\n    A[hi] --> B\n';
    const patches = flowchartAdapter.buildPatch(src, {
      newShape: 'diamond',
      nodeId: 'A',
      type: 'changeShape'
    });
    expect(applyPatches(src, patches)).toBe('flowchart TD\n    A{hi} --> B\n');
  });

  it('changes edge type', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const patches = flowchartAdapter.buildPatch(src, {
      edgeId: 'A->B#0',
      newType: 'dotted',
      type: 'changeEdgeType'
    });
    expect(applyPatches(src, patches)).toBe('flowchart TD\n    A -.-> B\n');
  });

  it('adds edge label', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const patches = flowchartAdapter.buildPatch(src, {
      edgeId: 'A->B#0',
      label: 'Yes',
      type: 'addEdgeLabel'
    });
    // Expected output format: '    A -->|Yes| B\n' (no space between arrow and pipe)
    expect(applyPatches(src, patches)).toBe('flowchart TD\n    A -->|Yes| B\n');
  });
});

describe('flowchartAdapter.extractIndex — keyword filter', () => {
  it('does not register subgraph/end/cluster name as nodes', () => {
    const src = [
      'flowchart TD',
      '    subgraph cluster1',
      '      A[Node A]',
      '    end',
      '    A --> B[Other]'
    ].join('\n');
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.has('subgraph')).toBe(false);
    expect(idx.nodes.has('end')).toBe(false);
    expect(idx.nodes.has('cluster1')).toBe(false);
    expect(idx.nodes.has('A')).toBe(true);
    expect(idx.nodes.has('B')).toBe(true);
  });

  it('does not register style/classDef/click keywords as nodes', () => {
    const src = [
      'flowchart TD',
      '    A[Node A]',
      '    style A fill:#f00',
      '    classDef important fill:#0f0',
      '    click A "https://example.com"'
    ].join('\n');
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.has('style')).toBe(false);
    expect(idx.nodes.has('classDef')).toBe(false);
    expect(idx.nodes.has('important')).toBe(false);
    expect(idx.nodes.has('click')).toBe(false);
    expect(idx.nodes.has('A')).toBe(true);
  });
});

describe('flowchartAdapter metadata', () => {
  it('returns all 9 node shapes', () => {
    const shapes = flowchartAdapter.getNodeShapes();
    expect(shapes.map((s) => s.key).sort()).toEqual([
      'asymmetric',
      'circle',
      'cylinder',
      'diamond',
      'hexagon',
      'rect',
      'round',
      'stadium',
      'subroutine'
    ]);
    expect(shapes.every((s) => s.displayName.length > 0)).toBe(true);
  });

  it('returns all 5 edge types', () => {
    const types = flowchartAdapter.getEdgeTypes();
    expect(types.map((t) => t.key).sort()).toEqual([
      'arrow',
      'bidirectional',
      'dotted',
      'line',
      'thick'
    ]);
    expect(types.every((t) => t.syntax.length > 0)).toBe(true);
  });
});
