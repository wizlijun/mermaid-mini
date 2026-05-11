// src/lib/util/canvasEdit/adapters/c4.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { c4Adapter } from './c4';

// ─── Sample sources ───────────────────────────────────────────────────────────

const SIMPLE_CONTEXT =
  [
    'C4Context',
    '    title System Context diagram',
    '    Person(customerA, "Banking Customer A", "A customer of the bank.")',
    '    System(SystemAA, "Internet Banking System", "Allows customers to view their accounts.")',
    '    System_Ext(SystemE, "Email System", "The Microsoft Exchange E-Mail System.")',
    '    Rel(customerA, SystemAA, "Uses")',
    '    Rel(SystemAA, SystemE, "Sends email", "SMTP")',
    '    BiRel(SystemAA, SystemE, "Sync")'
  ].join('\n') + '\n';

// ─── Header detection ─────────────────────────────────────────────────────────

describe('c4Adapter — header detection', () => {
  it('detects C4Context header', () => {
    const idx = c4Adapter.extractIndex('C4Context\n    Person(a, "A")\n');
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });

  it('detects C4Container header', () => {
    const idx = c4Adapter.extractIndex('C4Container\n    System(s, "S")\n');
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('detects C4Component header', () => {
    const idx = c4Adapter.extractIndex('C4Component\n    Component(c, "C")\n');
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('detects C4Deployment header', () => {
    const src = 'C4Deployment\n    System(s, "S")\n';
    const idx = c4Adapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('detects C4Dynamic header', () => {
    const src = 'C4Dynamic\n    System(s, "S")\n';
    const idx = c4Adapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });
});

// ─── Node parsing ─────────────────────────────────────────────────────────────

describe('c4Adapter.extractIndex — nodes', () => {
  it('parses Person with id and label', () => {
    const idx = c4Adapter.extractIndex(
      'C4Context\n    Person(customerA, "Banking Customer A", "A customer.")\n'
    );
    const node = idx.nodes.get('customerA');
    expect(node).toBeDefined();
    expect(node?.id).toBe('customerA');
    expect(node?.label).toBe('Banking Customer A');
    expect(node?.shape).toBe('Person');
  });

  it('parses System with id and label', () => {
    const idx = c4Adapter.extractIndex(
      'C4Context\n    System(SystemAA, "Internet Banking System", "Desc")\n'
    );
    const node = idx.nodes.get('SystemAA');
    expect(node?.label).toBe('Internet Banking System');
    expect(node?.shape).toBe('System');
  });

  it('parses System_Ext element type', () => {
    const idx = c4Adapter.extractIndex(
      'C4Context\n    System_Ext(SystemE, "Email System", "...")\n'
    );
    expect(idx.nodes.get('SystemE')?.shape).toBe('System_Ext');
  });

  it('parses Person_Ext element type', () => {
    const idx = c4Adapter.extractIndex('C4Context\n    Person_Ext(extUser, "External User")\n');
    expect(idx.nodes.get('extUser')?.shape).toBe('Person_Ext');
  });

  it('parses Container element type', () => {
    const idx = c4Adapter.extractIndex('C4Container\n    Container(api, "API Service", "REST")\n');
    expect(idx.nodes.get('api')?.shape).toBe('Container');
    expect(idx.nodes.get('api')?.label).toBe('API Service');
  });

  it('parses Component element type', () => {
    const idx = c4Adapter.extractIndex('C4Component\n    Component(ctrl, "Controller", "MVC")\n');
    expect(idx.nodes.get('ctrl')?.shape).toBe('Component');
  });

  it('parses all nodes in SIMPLE_CONTEXT', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    expect(idx.nodes.size).toBe(3);
    expect(idx.nodes.has('customerA')).toBe(true);
    expect(idx.nodes.has('SystemAA')).toBe(true);
    expect(idx.nodes.has('SystemE')).toBe(true);
  });

  it('does not register title line as a node', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    expect(idx.nodes.has('title')).toBe(false);
  });

  it('records correct declarationRange line number', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    // line 3: Person(customerA, ...)
    expect(idx.nodes.get('customerA')?.declarationRange.startLine).toBe(3);
  });

  it('falls back to id as label when no label provided', () => {
    const idx = c4Adapter.extractIndex('C4Context\n    System(mySystem)\n');
    expect(idx.nodes.get('mySystem')?.label).toBe('mySystem');
  });
});

// ─── Edge (Rel/BiRel) parsing ─────────────────────────────────────────────────

describe('c4Adapter.extractIndex — edges', () => {
  it('parses Rel with label', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    const rel = idx.edges.find((e) => e.edgeId === 'customerA->SystemAA#0');
    expect(rel).toBeDefined();
    expect(rel?.fromId).toBe('customerA');
    expect(rel?.toId).toBe('SystemAA');
    expect(rel?.label).toBe('Uses');
    expect(rel?.edgeType).toBe('Rel');
  });

  it('parses Rel with tech arg (4th param)', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    const rel = idx.edges.find(
      (e) => e.fromId === 'SystemAA' && e.toId === 'SystemE' && e.edgeType === 'Rel'
    );
    expect(rel).toBeDefined();
    expect(rel?.label).toBe('Sends email');
  });

  it('parses BiRel as edgeType BiRel', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    const birel = idx.edges.find((e) => e.edgeType === 'BiRel');
    expect(birel).toBeDefined();
    expect(birel?.fromId).toBe('SystemAA');
    expect(birel?.toId).toBe('SystemE');
  });

  it('counts total edges in SIMPLE_CONTEXT', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    expect(idx.edges).toHaveLength(3);
  });

  it('indexes duplicate Rel between same nodes with #N suffix', () => {
    const src =
      [
        'C4Context',
        '    System(a, "A")',
        '    System(b, "B")',
        '    Rel(a, b, "First")',
        '    Rel(a, b, "Second")'
      ].join('\n') + '\n';
    const idx = c4Adapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['a->b#0', 'a->b#1']);
  });

  it('parses Rel without label (null)', () => {
    const src = 'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b)\n';
    const idx = c4Adapter.extractIndex(src);
    expect(idx.edges[0].label).toBeNull();
  });

  it('treats directional Rel variants as Rel edge type', () => {
    const src =
      [
        'C4Context',
        '    System(a, "A")',
        '    System(b, "B")',
        '    Rel_Up(a, b, "Up")',
        '    Rel_Down(a, b, "Down")'
      ].join('\n') + '\n';
    const idx = c4Adapter.extractIndex(src);
    expect(idx.edges.every((e) => e.edgeType === 'Rel')).toBe(true);
  });

  it('records correct lineRange for edges', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    // Rel(customerA, SystemAA, "Uses") is on line 6
    const rel = idx.edges.find((e) => e.edgeId === 'customerA->SystemAA#0');
    expect(rel?.lineRange.startLine).toBe(6);
    expect(rel?.lineRange.endLine).toBe(6);
  });
});

// ─── insertionPointLine ───────────────────────────────────────────────────────

describe('c4Adapter.extractIndex — insertionPointLine', () => {
  it('sets insertionPointLine after last non-empty line', () => {
    const idx = c4Adapter.extractIndex(SIMPLE_CONTEXT);
    // SIMPLE_CONTEXT has 8 lines + trailing newline → lastNonEmpty=8 → insertion=9
    expect(idx.insertionPointLine).toBe(9);
  });
});

// ─── buildPatch — createEdge ──────────────────────────────────────────────────

describe('c4Adapter.buildPatch — createEdge', () => {
  it('appends a Rel line with empty label', () => {
    const src = 'C4Context\n    System(a, "A")\n    System(b, "B")\n';
    const patches = c4Adapter.buildPatch(src, { fromId: 'a', toId: 'b', type: 'createEdge' });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "")\n');
  });

  it('respects existing indentation', () => {
    const src = 'C4Context\n      System(a, "A")\n';
    const patches = c4Adapter.buildPatch(src, { fromId: 'a', toId: 'b', type: 'createEdge' });
    const result = applyPatches(src, patches);
    expect(result).toContain('      Rel(a, b, "")');
  });
});

// ─── buildPatch — createNodeAndEdge ──────────────────────────────────────────

describe('c4Adapter.buildPatch — createNodeAndEdge', () => {
  it('appends System declaration and Rel line', () => {
    const src = 'C4Context\n    System(a, "A")\n';
    const patches = c4Adapter.buildPatch(src, {
      fromId: 'a',
      newNodeId: 'newSys',
      newNodeLabel: 'New System',
      newNodeShape: 'System',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe(
      'C4Context\n    System(a, "A")\n    System(newSys, "New System", "")\n    Rel(a, newSys, "")\n'
    );
  });
});

// ─── buildPatch — deleteEdge ──────────────────────────────────────────────────

describe('c4Adapter.buildPatch — deleteEdge', () => {
  it('deletes the targeted Rel line', () => {
    const src =
      'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "Uses")\n    Rel(a, b, "Also")\n';
    const patches = c4Adapter.buildPatch(src, { edgeId: 'a->b#0', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).toBe(
      'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "Also")\n'
    );
  });

  it('deletes only the second duplicate edge when targeting #1', () => {
    const src =
      'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "First")\n    Rel(a, b, "Second")\n';
    const patches = c4Adapter.buildPatch(src, { edgeId: 'a->b#1', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).toBe(
      'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "First")\n'
    );
  });

  it('throws when edgeId not found', () => {
    expect(() =>
      c4Adapter.buildPatch(SIMPLE_CONTEXT, { edgeId: 'nonexistent#0', type: 'deleteEdge' })
    ).toThrow('deleteEdge');
  });
});

// ─── buildPatch — deleteNode ──────────────────────────────────────────────────

describe('c4Adapter.buildPatch — deleteNode', () => {
  it('deletes node declaration line', () => {
    const src = 'C4Context\n    System(a, "A")\n    System(b, "B")\n';
    const patches = c4Adapter.buildPatch(src, { nodeId: 'a', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    System(b, "B")\n');
  });

  it('cascades deletion to Rel lines referencing the node as fromId', () => {
    const src =
      [
        'C4Context',
        '    Person(customerA, "Customer")',
        '    System(SystemAA, "Banking")',
        '    Rel(customerA, SystemAA, "Uses")'
      ].join('\n') + '\n';
    const patches = c4Adapter.buildPatch(src, { nodeId: 'customerA', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    System(SystemAA, "Banking")\n');
  });

  it('cascades deletion to Rel lines referencing the node as toId', () => {
    const src =
      [
        'C4Context',
        '    Person(customerA, "Customer")',
        '    System(SystemAA, "Banking")',
        '    Rel(customerA, SystemAA, "Uses")'
      ].join('\n') + '\n';
    const patches = c4Adapter.buildPatch(src, { nodeId: 'SystemAA', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    Person(customerA, "Customer")\n');
  });

  it('cascades deletion to BiRel lines referencing the node', () => {
    const src =
      ['C4Context', '    System(a, "A")', '    System(b, "B")', '    BiRel(a, b, "Sync")'].join(
        '\n'
      ) + '\n';
    const patches = c4Adapter.buildPatch(src, { nodeId: 'a', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    System(b, "B")\n');
  });

  it('throws when nodeId not found', () => {
    expect(() =>
      c4Adapter.buildPatch(SIMPLE_CONTEXT, { nodeId: 'ghost', type: 'deleteNode' })
    ).toThrow('deleteNode');
  });
});

// ─── buildPatch — renameLabel ─────────────────────────────────────────────────

describe('c4Adapter.buildPatch — renameLabel', () => {
  it('replaces the label string in a Person declaration', () => {
    const src = 'C4Context\n    Person(customerA, "Banking Customer A", "A customer.")\n';
    const patches = c4Adapter.buildPatch(src, {
      newLabel: 'Renamed Customer',
      nodeId: 'customerA',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    Person(customerA, "Renamed Customer", "A customer.")\n');
  });

  it('replaces the label string in a System declaration', () => {
    const src = 'C4Context\n    System(s, "Old Label", "desc")\n';
    const patches = c4Adapter.buildPatch(src, {
      newLabel: 'New Label',
      nodeId: 's',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    System(s, "New Label", "desc")\n');
  });

  it('throws when nodeId not found', () => {
    expect(() =>
      c4Adapter.buildPatch(SIMPLE_CONTEXT, { newLabel: 'X', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow('renameLabel');
  });
});

// ─── buildPatch — changeShape ─────────────────────────────────────────────────

describe('c4Adapter.buildPatch — changeShape', () => {
  it('changes System to Person', () => {
    const src = 'C4Context\n    System(s, "My System", "desc")\n';
    const patches = c4Adapter.buildPatch(src, {
      newShape: 'Person',
      nodeId: 's',
      type: 'changeShape'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    Person(s, "My System", "desc")\n');
  });

  it('changes Person to System_Ext', () => {
    const src = 'C4Context\n    Person(p, "A Person")\n';
    const patches = c4Adapter.buildPatch(src, {
      newShape: 'System_Ext',
      nodeId: 'p',
      type: 'changeShape'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe('C4Context\n    System_Ext(p, "A Person")\n');
  });

  it('throws when nodeId not found', () => {
    expect(() =>
      c4Adapter.buildPatch(SIMPLE_CONTEXT, {
        newShape: 'Person',
        nodeId: 'ghost',
        type: 'changeShape'
      })
    ).toThrow('changeShape');
  });
});

// ─── buildPatch — changeEdgeType ──────────────────────────────────────────────

describe('c4Adapter.buildPatch — changeEdgeType', () => {
  it('changes Rel to BiRel', () => {
    const src = 'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "Uses")\n';
    const patches = c4Adapter.buildPatch(src, {
      edgeId: 'a->b#0',
      newType: 'BiRel',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe(
      'C4Context\n    System(a, "A")\n    System(b, "B")\n    BiRel(a, b, "Uses")\n'
    );
  });

  it('changes BiRel to Rel', () => {
    const src = 'C4Context\n    System(a, "A")\n    System(b, "B")\n    BiRel(a, b, "Sync")\n';
    const patches = c4Adapter.buildPatch(src, {
      edgeId: 'a->b#0',
      newType: 'Rel',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe(
      'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "Sync")\n'
    );
  });

  it('throws when edgeId not found', () => {
    expect(() =>
      c4Adapter.buildPatch(SIMPLE_CONTEXT, {
        edgeId: 'ghost#0',
        newType: 'BiRel',
        type: 'changeEdgeType'
      })
    ).toThrow('changeEdgeType');
  });
});

// ─── buildPatch — addEdgeLabel ────────────────────────────────────────────────

describe('c4Adapter.buildPatch — addEdgeLabel', () => {
  it('inserts label into a Rel with no existing label', () => {
    const src = 'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b)\n';
    const idx = c4Adapter.extractIndex(src);
    const edgeId = idx.edges[0].edgeId;
    const patches = c4Adapter.buildPatch(src, { edgeId, label: 'Calls', type: 'addEdgeLabel' });
    const result = applyPatches(src, patches);
    expect(result).toBe(
      'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "Calls")\n'
    );
  });

  it('replaces an existing label in a Rel line', () => {
    const src = 'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "Old")\n';
    const patches = c4Adapter.buildPatch(src, {
      edgeId: 'a->b#0',
      label: 'New',
      type: 'addEdgeLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toBe(
      'C4Context\n    System(a, "A")\n    System(b, "B")\n    Rel(a, b, "New")\n'
    );
  });

  it('throws when edgeId not found', () => {
    expect(() =>
      c4Adapter.buildPatch(SIMPLE_CONTEXT, {
        edgeId: 'ghost#0',
        label: 'X',
        type: 'addEdgeLabel'
      })
    ).toThrow('addEdgeLabel');
  });
});

// ─── Metadata ─────────────────────────────────────────────────────────────────

describe('c4Adapter metadata', () => {
  it('returns diagramType c4', () => {
    expect(c4Adapter.diagramType).toBe('c4');
  });

  it('returns category graph', () => {
    expect(c4Adapter.category).toBe('graph');
  });

  it('returns at least 10 node shapes', () => {
    const shapes = c4Adapter.getNodeShapes();
    expect(shapes.length).toBeGreaterThanOrEqual(10);
    expect(shapes.every((s) => s.key.length > 0 && s.displayName.length > 0)).toBe(true);
  });

  it('returns Rel and BiRel edge types', () => {
    const types = c4Adapter.getEdgeTypes();
    const keys = types.map((t) => t.key).sort();
    expect(keys).toEqual(['BiRel', 'Rel']);
    expect(types.every((t) => t.syntax.length > 0)).toBe(true);
  });

  it('getNodeShapes keys are alphabetically ordered', () => {
    const keys = c4Adapter.getNodeShapes().map((s) => s.key);
    const sorted = [...keys].sort();
    expect(keys).toEqual(sorted);
  });
});

// ─── Comment skipping ─────────────────────────────────────────────────────────

describe('c4Adapter — comment lines skipped', () => {
  it('skips %% comment lines', () => {
    const src = 'C4Context\n    %% System(ignored, "Ignored")\n    System(real, "Real")\n';
    const idx = c4Adapter.extractIndex(src);
    expect(idx.nodes.has('ignored')).toBe(false);
    expect(idx.nodes.has('real')).toBe(true);
  });
});
