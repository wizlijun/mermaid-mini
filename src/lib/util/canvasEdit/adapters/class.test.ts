import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { classAdapter } from './class';

// ---------------------------------------------------------------------------
// extractIndex — nodes
// ---------------------------------------------------------------------------
describe('classAdapter.extractIndex — nodes', () => {
  it('parses bare class refs from edge lines', () => {
    const src = 'classDiagram\n    Animal <|-- Duck\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.nodes.has('Animal')).toBe(true);
    expect(idx.nodes.has('Duck')).toBe(true);
  });

  it('parses block declaration `class Foo {`', () => {
    const src = 'classDiagram\n    class Duck{\n      +swim()\n    }\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.nodes.has('Duck')).toBe(true);
  });

  it('block declaration stores declarationRange on the opening `class` line', () => {
    const src = 'classDiagram\n    class Duck{\n      +swim()\n    }\n';
    const idx = classAdapter.extractIndex(src);
    const duck = idx.nodes.get('Duck');
    expect(duck?.declarationRange.startLine).toBe(2);
  });

  it('skips CLASS_KEYWORDS — `class` keyword not stored as node', () => {
    const src = 'classDiagram\n    class Duck{\n      +swim()\n    }\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.nodes.has('class')).toBe(false);
    expect(idx.nodes.has('classDiagram')).toBe(false);
  });

  it('skips other keywords: note, direction, cssClass, link, callback, click', () => {
    const src = 'classDiagram\n    direction TB\n    note "some note"\n    Animal <|-- Duck\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.nodes.has('direction')).toBe(false);
    expect(idx.nodes.has('note')).toBe(false);
  });

  it('inline attribute line does NOT register a node', () => {
    const src = 'classDiagram\n    Animal <|-- Duck\n    Animal : +int age\n';
    const idx = classAdapter.extractIndex(src);
    // Animal is present (from edge), but the `: +int age` line is not a node declaration
    expect(idx.nodes.has('Animal')).toBe(true);
    // Ensure the attribute line didn't duplicate the node
    expect(idx.nodes.get('Animal')?.referencedAtRanges.length).toBeLessThanOrEqual(1);
  });

  it('node appearing in edge then in block upgrades to block declarationRange', () => {
    const src = 'classDiagram\n    Animal <|-- Duck\n    class Duck{\n      +swim()\n    }\n';
    const idx = classAdapter.extractIndex(src);
    const duck = idx.nodes.get('Duck');
    // After upgrade, declarationRange is on the block `class Duck{` line (line 3)
    expect(duck?.declarationRange.startLine).toBe(3);
  });

  it('captures diagramHeaderRange on line 1', () => {
    const src = 'classDiagram\n    A --> B\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('records insertionPointLine after last non-empty line', () => {
    const src = 'classDiagram\n    A --> B\n    B --> C\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(4);
  });

  it('skips comment lines', () => {
    const src = 'classDiagram\n    %% this is a comment\n    A --> B\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.nodes.has('this')).toBe(false);
    expect(idx.nodes.has('A')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges
// ---------------------------------------------------------------------------
describe('classAdapter.extractIndex — edges', () => {
  it('detects inheritance <|--', () => {
    const src = 'classDiagram\n    Animal <|-- Duck\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'inheritance', fromId: 'Animal', toId: 'Duck' });
  });

  it('detects composition *--', () => {
    const src = 'classDiagram\n    Duck *-- Pond\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'composition', fromId: 'Duck', toId: 'Pond' });
  });

  it('detects aggregation o--', () => {
    const src = 'classDiagram\n    Duck o-- Nest\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'aggregation', fromId: 'Duck', toId: 'Nest' });
  });

  it('detects association -->', () => {
    const src = 'classDiagram\n    Duck --> Pond\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'association', fromId: 'Duck', toId: 'Pond' });
  });

  it('detects dependency ..>', () => {
    const src = 'classDiagram\n    Duck ..> Pond\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'dependency', fromId: 'Duck', toId: 'Pond' });
  });

  it('detects realization ..|>', () => {
    const src = 'classDiagram\n    Duck ..|> ISwimmable\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({
      edgeType: 'realization',
      fromId: 'Duck',
      toId: 'ISwimmable'
    });
  });

  it('detects simple link --', () => {
    const src = 'classDiagram\n    Duck -- Pond\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'link', fromId: 'Duck', toId: 'Pond' });
  });

  it('extracts edge label after colon', () => {
    const src = 'classDiagram\n    Duck --> Pond : uses\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0].label).toBe('uses');
  });

  it('edge with no label has label null', () => {
    const src = 'classDiagram\n    Duck --> Pond\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0].label).toBeNull();
  });

  it('indexes duplicate edges with #N suffix', () => {
    const src = 'classDiagram\n    A --> B\n    A --> B\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['A->B#0', 'A->B#1']);
  });

  it('records full line range for each edge', () => {
    const src = 'classDiagram\n    A --> B\n';
    const idx = classAdapter.extractIndex(src);
    expect(idx.edges[0].lineRange).toMatchObject({ endLine: 2, startLine: 2 });
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createEdge / createNodeAndEdge
// ---------------------------------------------------------------------------
describe('classAdapter.buildPatch — createEdge / createNodeAndEdge', () => {
  it('createEdge inserts an association line', () => {
    const src = 'classDiagram\n    class A{}\n    class B{}\n';
    const patches = classAdapter.buildPatch(src, { fromId: 'A', toId: 'B', type: 'createEdge' });
    const result = applyPatches(src, patches);
    expect(result).toContain('A --> B');
  });

  it('createNodeAndEdge inserts edge with new node id', () => {
    const src = 'classDiagram\n    class A{}\n';
    const patches = classAdapter.buildPatch(src, {
      fromId: 'A',
      newNodeId: 'B',
      newNodeLabel: 'BLabel',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('A --> B');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteEdge
// ---------------------------------------------------------------------------
describe('classAdapter.buildPatch — deleteEdge', () => {
  it('deletes single edge line', () => {
    const src = 'classDiagram\n    A --> B\n    A --> C\n';
    const patches = classAdapter.buildPatch(src, { edgeId: 'A->B#0', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).toBe('classDiagram\n    A --> C\n');
  });

  it('throws for unknown edgeId', () => {
    const src = 'classDiagram\n    A --> B\n';
    expect(() => classAdapter.buildPatch(src, { edgeId: 'X->Y#0', type: 'deleteEdge' })).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------
describe('classAdapter.buildPatch — deleteNode', () => {
  it('deleteNode of bare-only node removes edge lines', () => {
    const src = 'classDiagram\n    A --> B\n    B --> C\n';
    const patches = classAdapter.buildPatch(src, { nodeId: 'B', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('classDiagram\n');
  });

  it('deleteNode of node with class block deletes entire block + edge lines', () => {
    const src = 'classDiagram\n    Animal <|-- Duck\n    class Duck{\n      +swim()\n    }\n';
    const patches = classAdapter.buildPatch(src, { nodeId: 'Duck', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    // Edge line and the block should both be gone
    expect(result).not.toContain('Duck');
    expect(result).not.toContain('+swim');
  });

  it('throws for unknown nodeId', () => {
    const src = 'classDiagram\n    A --> B\n';
    expect(() => classAdapter.buildPatch(src, { nodeId: 'Z', type: 'deleteNode' })).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------
describe('classAdapter.buildPatch — renameLabel', () => {
  it('renames class in block declaration `class Foo {` -> `class NewName {`', () => {
    const src = 'classDiagram\n    class Duck{\n      +swim()\n    }\n';
    const patches = classAdapter.buildPatch(src, {
      newLabel: 'Swan',
      nodeId: 'Duck',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('class Swan{');
  });

  it('renames bare node ref on its appearance line', () => {
    const src = 'classDiagram\n    A --> B\n';
    const patches = classAdapter.buildPatch(src, {
      newLabel: 'Alpha',
      nodeId: 'A',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('Alpha');
  });

  it('throws for unknown nodeId', () => {
    const src = 'classDiagram\n    A --> B\n';
    expect(() =>
      classAdapter.buildPatch(src, { newLabel: 'X', nodeId: 'Z', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — changeEdgeType
// ---------------------------------------------------------------------------
describe('classAdapter.buildPatch — changeEdgeType', () => {
  it('changes edge operator from --> to <|--', () => {
    const src = 'classDiagram\n    Animal --> Duck\n';
    const patches = classAdapter.buildPatch(src, {
      edgeId: 'Animal->Duck#0',
      newType: 'inheritance',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('<|--');
    expect(result).not.toContain('-->');
  });

  it('changes edge operator from <|-- to *--', () => {
    const src = 'classDiagram\n    Animal <|-- Duck\n';
    const patches = classAdapter.buildPatch(src, {
      edgeId: 'Animal->Duck#0',
      newType: 'composition',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('*--');
  });

  it('throws for unknown edge type', () => {
    const src = 'classDiagram\n    A --> B\n';
    expect(() =>
      classAdapter.buildPatch(src, {
        edgeId: 'A->B#0',
        newType: 'unknownType',
        type: 'changeEdgeType'
      })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — changeShape (must throw)
// ---------------------------------------------------------------------------
describe('classAdapter.buildPatch — changeShape', () => {
  it('throws because class diagrams have only one shape', () => {
    const src = 'classDiagram\n    A --> B\n';
    expect(() =>
      classAdapter.buildPatch(src, { newShape: 'round', nodeId: 'A', type: 'changeShape' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------
describe('classAdapter metadata', () => {
  it('returns one node shape', () => {
    expect(classAdapter.getNodeShapes()).toEqual([{ displayName: 'Class', key: 'default' }]);
  });

  it('returns 7 edge types', () => {
    const types = classAdapter.getEdgeTypes();
    expect(types).toHaveLength(7);
  });

  it('edge types have correct keys', () => {
    const keys = classAdapter.getEdgeTypes().map((t) => t.key);
    expect(keys).toContain('association');
    expect(keys).toContain('inheritance');
    expect(keys).toContain('composition');
    expect(keys).toContain('aggregation');
    expect(keys).toContain('dependency');
    expect(keys).toContain('realization');
    expect(keys).toContain('link');
  });

  it('has correct diagramType', () => {
    expect(classAdapter.diagramType).toBe('classDiagram');
  });

  it('has correct category', () => {
    expect(classAdapter.category).toBe('graph');
  });
});
