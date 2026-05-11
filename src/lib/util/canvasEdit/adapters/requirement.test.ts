// src/lib/util/canvasEdit/adapters/requirement.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { requirementAdapter } from './requirement';

const SAMPLE = `requirementDiagram
    requirement test_req {
        id: 1
        text: the test text.
        risk: high
        verifymethod: test
    }
    functionalRequirement test_req2 {
        id: 1.1
        text: the second test.
        risk: low
        verifymethod: inspection
    }
    element test_entity {
        type: simulation
    }
    test_entity - satisfies -> test_req
    test_req2 - copies -> test_req
`;

// ---------------------------------------------------------------------------
// Header detection
// ---------------------------------------------------------------------------
describe('requirementAdapter — header detection', () => {
  it('recognises requirementDiagram header', () => {
    const idx = requirementAdapter.extractIndex(SAMPLE);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('does not treat a non-requirement diagram as requirement', () => {
    const src = 'classDiagram\n    A --> B\n';
    const idx = requirementAdapter.extractIndex(src);
    // header line should still default to line 1, but no nodes recognised
    expect(idx.nodes.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Node kinds (block declarations)
// ---------------------------------------------------------------------------
describe('requirementAdapter.extractIndex — node kinds', () => {
  it('parses requirement block', () => {
    const idx = requirementAdapter.extractIndex(SAMPLE);
    const node = idx.nodes.get('test_req');
    expect(node).toBeDefined();
    expect(node?.shape).toBe('requirement');
  });

  it('parses functionalRequirement block', () => {
    const idx = requirementAdapter.extractIndex(SAMPLE);
    expect(idx.nodes.get('test_req2')?.shape).toBe('functionalRequirement');
  });

  it('parses element block', () => {
    const idx = requirementAdapter.extractIndex(SAMPLE);
    expect(idx.nodes.get('test_entity')?.shape).toBe('element');
  });

  it('parses interfaceRequirement block', () => {
    const src = 'requirementDiagram\n    interfaceRequirement ir1 {\n        id: 2\n    }\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.nodes.get('ir1')?.shape).toBe('interfaceRequirement');
  });

  it('parses performanceRequirement block', () => {
    const src = 'requirementDiagram\n    performanceRequirement pr1 {\n        id: 3\n    }\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.nodes.get('pr1')?.shape).toBe('performanceRequirement');
  });

  it('parses physicalRequirement block', () => {
    const src = 'requirementDiagram\n    physicalRequirement phy1 {\n        id: 4\n    }\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.nodes.get('phy1')?.shape).toBe('physicalRequirement');
  });

  it('parses designConstraint block', () => {
    const src = 'requirementDiagram\n    designConstraint dc1 {\n        id: 5\n    }\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.nodes.get('dc1')?.shape).toBe('designConstraint');
  });

  it('stores the block opening line as declarationRange', () => {
    const idx = requirementAdapter.extractIndex(SAMPLE);
    const node = idx.nodes.get('test_req');
    expect(node?.declarationRange.startLine).toBe(2);
  });

  it('does not register keywords (requirementDiagram, note, link) as nodes', () => {
    const src = [
      'requirementDiagram',
      '    requirement r1 {',
      '        id: 1',
      '    }',
      '    note "a note"',
      '    link r1 "https://example.com"'
    ].join('\n');
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.nodes.has('requirementDiagram')).toBe(false);
    expect(idx.nodes.has('note')).toBe(false);
    expect(idx.nodes.has('link')).toBe(false);
  });

  it('skips comment lines', () => {
    const src =
      'requirementDiagram\n    %% ignored comment\n    requirement r1 {\n        id: 1\n    }\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.nodes.has('ignored')).toBe(false);
    expect(idx.nodes.has('r1')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Edge parsing — each relationship type
// ---------------------------------------------------------------------------
describe('requirementAdapter.extractIndex — edges', () => {
  it('parses satisfies relationship', () => {
    const idx = requirementAdapter.extractIndex(SAMPLE);
    const edge = idx.edges.find((e) => e.fromId === 'test_entity');
    expect(edge).toMatchObject({ edgeType: 'satisfies', fromId: 'test_entity', toId: 'test_req' });
  });

  it('parses copies relationship', () => {
    const idx = requirementAdapter.extractIndex(SAMPLE);
    const edge = idx.edges.find((e) => e.fromId === 'test_req2');
    expect(edge).toMatchObject({ edgeType: 'copies', fromId: 'test_req2', toId: 'test_req' });
  });

  it('parses contains relationship', () => {
    const src = 'requirementDiagram\n    a - contains -> b\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'contains', fromId: 'a', toId: 'b' });
  });

  it('parses derives relationship', () => {
    const src = 'requirementDiagram\n    a - derives -> b\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'derives' });
  });

  it('parses verifies relationship', () => {
    const src = 'requirementDiagram\n    a - verifies -> b\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'verifies' });
  });

  it('parses refines relationship', () => {
    const src = 'requirementDiagram\n    a - refines -> b\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'refines' });
  });

  it('parses traces relationship', () => {
    const src = 'requirementDiagram\n    a - traces -> b\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'traces' });
  });

  it('edge label is always null', () => {
    const idx = requirementAdapter.extractIndex(SAMPLE);
    for (const edge of idx.edges) {
      expect(edge.label).toBeNull();
    }
  });

  it('indexes duplicate edges with #N suffix', () => {
    const src = 'requirementDiagram\n    a - satisfies -> b\n    a - satisfies -> b\n';
    const idx = requirementAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['a->b#0', 'a->b#1']);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createEdge
// ---------------------------------------------------------------------------
describe('requirementAdapter.buildPatch — createEdge', () => {
  it('creates a satisfies edge by default', () => {
    const src = SAMPLE;
    const patches = requirementAdapter.buildPatch(src, {
      fromId: 'test_req2',
      toId: 'test_entity',
      type: 'createEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('test_req2 - satisfies -> test_entity');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------
describe('requirementAdapter.buildPatch — createNodeAndEdge', () => {
  it('creates a requirement block and a satisfies edge', () => {
    const src = 'requirementDiagram\n    requirement r1 {\n        id: 1\n    }\n';
    const patches = requirementAdapter.buildPatch(src, {
      fromId: 'r1',
      newNodeId: 'r2',
      newNodeLabel: 'New requirement',
      newNodeShape: 'requirement',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('requirement r2 {');
    expect(result).toContain('r1 - satisfies -> r2');
  });

  it('uses element kind when newNodeShape is element', () => {
    const src = 'requirementDiagram\n    requirement r1 {\n        id: 1\n    }\n';
    const patches = requirementAdapter.buildPatch(src, {
      fromId: 'r1',
      newNodeId: 'elem1',
      newNodeLabel: 'My element',
      newNodeShape: 'element',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('element elem1 {');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteEdge
// ---------------------------------------------------------------------------
describe('requirementAdapter.buildPatch — deleteEdge', () => {
  it('removes a single edge line', () => {
    const src = 'requirementDiagram\n    a - satisfies -> b\n    a - copies -> b\n';
    const patches = requirementAdapter.buildPatch(src, { edgeId: 'a->b#0', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('satisfies');
    expect(result).toContain('copies');
  });

  it('throws for unknown edgeId', () => {
    const src = 'requirementDiagram\n    a - satisfies -> b\n';
    expect(() =>
      requirementAdapter.buildPatch(src, { edgeId: 'x->y#0', type: 'deleteEdge' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------
describe('requirementAdapter.buildPatch — deleteNode', () => {
  it('deletes the entire block and referencing edges', () => {
    const patches = requirementAdapter.buildPatch(SAMPLE, {
      nodeId: 'test_req',
      type: 'deleteNode'
    });
    const result = applyPatches(SAMPLE, patches);
    // Block text should be gone
    expect(result).not.toContain('the test text');
    // Edge lines referencing test_req should also be gone
    expect(result).not.toContain('satisfies');
    expect(result).not.toContain('copies');
    // The declaration line itself should be gone
    expect(result).not.toContain('requirement test_req {');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      requirementAdapter.buildPatch(SAMPLE, { nodeId: 'nonexistent', type: 'deleteNode' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------
describe('requirementAdapter.buildPatch — renameLabel', () => {
  it('renames the node name in its opening block line', () => {
    const src = 'requirementDiagram\n    requirement old_req {\n        id: 1\n    }\n';
    const patches = requirementAdapter.buildPatch(src, {
      newLabel: 'new_req',
      nodeId: 'old_req',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('requirement new_req {');
    expect(result).not.toContain('old_req');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      requirementAdapter.buildPatch(SAMPLE, { newLabel: 'x', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — changeShape
// ---------------------------------------------------------------------------
describe('requirementAdapter.buildPatch — changeShape', () => {
  it('changes requirement to functionalRequirement', () => {
    const src = 'requirementDiagram\n    requirement r1 {\n        id: 1\n    }\n';
    const patches = requirementAdapter.buildPatch(src, {
      newShape: 'functionalRequirement',
      nodeId: 'r1',
      type: 'changeShape'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('functionalRequirement r1 {');
    expect(result).not.toMatch(/^\s+requirement r1/m);
  });

  it('throws for unknown shape', () => {
    const src = 'requirementDiagram\n    requirement r1 {\n        id: 1\n    }\n';
    expect(() =>
      requirementAdapter.buildPatch(src, { newShape: 'bogus', nodeId: 'r1', type: 'changeShape' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — changeEdgeType
// ---------------------------------------------------------------------------
describe('requirementAdapter.buildPatch — changeEdgeType', () => {
  it('changes satisfies to verifies', () => {
    const src = 'requirementDiagram\n    a - satisfies -> b\n';
    const patches = requirementAdapter.buildPatch(src, {
      edgeId: 'a->b#0',
      newType: 'verifies',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('verifies');
    expect(result).not.toContain('satisfies');
  });

  it('throws for unknown edgeId', () => {
    const src = 'requirementDiagram\n    a - satisfies -> b\n';
    expect(() =>
      requirementAdapter.buildPatch(src, {
        edgeId: 'x->y#0',
        newType: 'verifies',
        type: 'changeEdgeType'
      })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — addEdgeLabel (must throw)
// ---------------------------------------------------------------------------
describe('requirementAdapter.buildPatch — addEdgeLabel', () => {
  it('throws because edge labels are not supported', () => {
    const src = 'requirementDiagram\n    a - satisfies -> b\n';
    expect(() =>
      requirementAdapter.buildPatch(src, { edgeId: 'a->b#0', label: 'test', type: 'addEdgeLabel' })
    ).toThrow('edge labels not supported in requirement diagrams');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------
describe('requirementAdapter metadata', () => {
  it('returns 7 node shapes', () => {
    const shapes = requirementAdapter.getNodeShapes();
    expect(shapes).toHaveLength(7);
    const keys = shapes.map((s) => s.key).sort();
    expect(keys).toEqual([
      'designConstraint',
      'element',
      'functionalRequirement',
      'interfaceRequirement',
      'performanceRequirement',
      'physicalRequirement',
      'requirement'
    ]);
  });

  it('returns 7 edge types', () => {
    const types = requirementAdapter.getEdgeTypes();
    expect(types).toHaveLength(7);
  });

  it('edge types have correct keys', () => {
    const keys = requirementAdapter
      .getEdgeTypes()
      .map((t) => t.key)
      .sort();
    expect(keys).toEqual([
      'contains',
      'copies',
      'derives',
      'refines',
      'satisfies',
      'traces',
      'verifies'
    ]);
  });

  it('has correct diagramType', () => {
    expect(requirementAdapter.diagramType).toBe('requirement');
  });

  it('has correct category', () => {
    expect(requirementAdapter.category).toBe('graph');
  });
});
