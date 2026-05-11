import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { erAdapter } from './er';

// ---------------------------------------------------------------------------
// extractIndex — nodes
// ---------------------------------------------------------------------------
describe('erAdapter.extractIndex — nodes', () => {
  it('extracts bare entity refs from edges', () => {
    const src = 'erDiagram\n    CUSTOMER ||--o{ ORDER : places\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.nodes.has('CUSTOMER')).toBe(true);
    expect(idx.nodes.has('ORDER')).toBe(true);
  });

  it('extracts entity block declaration', () => {
    const src = 'erDiagram\n    CUSTOMER {\n      string name\n      string address PK\n    }\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.nodes.get('CUSTOMER')).toBeDefined();
  });

  it('handles hyphen in entity name (LINE-ITEM)', () => {
    const src = 'erDiagram\n    ORDER ||--|{ LINE-ITEM : contains\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.nodes.has('LINE-ITEM')).toBe(true);
  });

  it('captures diagramHeaderRange', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('block declaration stores declarationRange on opening line', () => {
    const src = 'erDiagram\n    CUSTOMER {\n      string name\n    }\n';
    const idx = erAdapter.extractIndex(src);
    const customer = idx.nodes.get('CUSTOMER');
    expect(customer?.declarationRange.startLine).toBe(2);
  });

  it('entity appearing in edge then in block upgrades to block declarationRange', () => {
    const src =
      'erDiagram\n    CUSTOMER ||--o{ ORDER : places\n    CUSTOMER {\n      string name\n    }\n';
    const idx = erAdapter.extractIndex(src);
    const customer = idx.nodes.get('CUSTOMER');
    // Block declaration is on line 3
    expect(customer?.declarationRange.startLine).toBe(3);
  });

  it('skips comment lines', () => {
    const src = 'erDiagram\n    %% this is a comment\n    A ||--o{ B\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.nodes.has('this')).toBe(false);
    expect(idx.nodes.has('A')).toBe(true);
  });

  it('records insertionPointLine after last non-empty line', () => {
    const src = 'erDiagram\n    A ||--o{ B\n    B ||--o{ C\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges
// ---------------------------------------------------------------------------
describe('erAdapter.extractIndex — edges', () => {
  it('extracts one-to-many edge with label', () => {
    const src = 'erDiagram\n    A ||--o{ B : has\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({
      edgeType: 'one-to-many',
      fromId: 'A',
      label: 'has',
      toId: 'B'
    });
  });

  it('detects 5 named edge types', () => {
    const src = [
      'erDiagram',
      '    A ||--|| B',
      '    A ||--o{ B',
      '    A }o--o{ B',
      '    A ||--|{ B',
      '    A ||..o{ B'
    ].join('\n');
    const idx = erAdapter.extractIndex(src);
    const types = idx.edges.map((e) => e.edgeType);
    expect(types).toEqual([
      'one-to-one',
      'one-to-many',
      'many-to-many',
      'identifying',
      'non-identifying'
    ]);
  });

  it('edge with no label has label null', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.edges[0].label).toBeNull();
  });

  it('indexes duplicate edges with #N suffix', () => {
    const src = 'erDiagram\n    A ||--o{ B\n    A ||--o{ B\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['A->B#0', 'A->B#1']);
  });

  it('records full line range for each edge', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    const idx = erAdapter.extractIndex(src);
    expect(idx.edges[0].lineRange).toMatchObject({ endLine: 2, startLine: 2 });
  });
});

// ---------------------------------------------------------------------------
// buildPatch
// ---------------------------------------------------------------------------
describe('erAdapter.buildPatch', () => {
  it('creates edge with default one-to-many', () => {
    const src = 'erDiagram\n    A {\n      string id\n    }\n    B {\n      int v\n    }\n';
    const patches = erAdapter.buildPatch(src, { fromId: 'A', toId: 'B', type: 'createEdge' });
    const result = applyPatches(src, patches);
    expect(result).toContain('A ||--o{ B');
  });

  it('deletes entity block (whole block + edge refs)', () => {
    const src = 'erDiagram\n    A {\n      string id\n    }\n    A ||--o{ B\n';
    const patches = erAdapter.buildPatch(src, { nodeId: 'A', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('A {');
    expect(result).not.toContain('A ||--o{ B');
  });

  it('deletes single edge', () => {
    const src = 'erDiagram\n    A ||--o{ B\n    A ||--|| C\n';
    const patches = erAdapter.buildPatch(src, { edgeId: 'A->B#0', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('A ||--o{ B');
    expect(result).toContain('A ||--|| C');
  });

  it('changes edge type', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    const patches = erAdapter.buildPatch(src, {
      edgeId: 'A->B#0',
      newType: 'many-to-many',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('}o--o{');
  });

  it('addEdgeLabel produces : label syntax', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    const patches = erAdapter.buildPatch(src, {
      edgeId: 'A->B#0',
      label: 'has',
      type: 'addEdgeLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('A ||--o{ B : has');
  });

  it('addEdgeLabel replaces existing label', () => {
    const src = 'erDiagram\n    A ||--o{ B : old\n';
    const patches = erAdapter.buildPatch(src, {
      edgeId: 'A->B#0',
      label: 'new',
      type: 'addEdgeLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain(': new');
    expect(result).not.toContain(': old');
  });

  it('createNodeAndEdge inserts one-to-many edge', () => {
    const src = 'erDiagram\n    A {\n      string id\n    }\n';
    const patches = erAdapter.buildPatch(src, {
      fromId: 'A',
      newNodeId: 'B',
      newNodeLabel: 'BLabel',
      newNodeShape: 'default',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('A ||--o{ B');
  });

  it('deleteEdge throws for unknown edgeId', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    expect(() => erAdapter.buildPatch(src, { edgeId: 'X->Y#0', type: 'deleteEdge' })).toThrow();
  });

  it('deleteNode throws for unknown nodeId', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    expect(() => erAdapter.buildPatch(src, { nodeId: 'Z', type: 'deleteNode' })).toThrow();
  });

  it('changeEdgeType throws for unknown type', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    expect(() =>
      erAdapter.buildPatch(src, { edgeId: 'A->B#0', newType: 'bogus', type: 'changeEdgeType' })
    ).toThrow();
  });

  it('changeShape throws (not applicable)', () => {
    const src = 'erDiagram\n    A ||--o{ B\n';
    expect(() =>
      erAdapter.buildPatch(src, { newShape: 'round', nodeId: 'A', type: 'changeShape' })
    ).toThrow();
  });

  it('renameLabel replaces entity name in block declaration', () => {
    const src = 'erDiagram\n    CUSTOMER {\n      string name\n    }\n';
    const patches = erAdapter.buildPatch(src, {
      newLabel: 'CLIENT',
      nodeId: 'CUSTOMER',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('CLIENT {');
    expect(result).not.toContain('CUSTOMER {');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------
describe('erAdapter metadata', () => {
  it('returns one node shape', () => {
    expect(erAdapter.getNodeShapes()).toEqual([{ displayName: 'Entity', key: 'default' }]);
  });

  it('returns 5 edge types', () => {
    expect(erAdapter.getEdgeTypes()).toHaveLength(5);
  });

  it('has correct diagramType', () => {
    expect(erAdapter.diagramType).toBe('erDiagram');
  });

  it('has correct category', () => {
    expect(erAdapter.category).toBe('graph');
  });

  it('edge types include all 5 named keys', () => {
    const keys = erAdapter.getEdgeTypes().map((t) => t.key);
    expect(keys).toContain('one-to-one');
    expect(keys).toContain('one-to-many');
    expect(keys).toContain('many-to-many');
    expect(keys).toContain('identifying');
    expect(keys).toContain('non-identifying');
  });
});
