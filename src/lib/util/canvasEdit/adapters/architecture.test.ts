import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { architectureAdapter } from './architecture';

// ---------------------------------------------------------------------------
// Header detection
// ---------------------------------------------------------------------------
describe('architectureAdapter — header detection', () => {
  it('matches architecture header', () => {
    const src = 'architecture\n    service db(database)[Database]\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('matches architecture-beta header', () => {
    const src = 'architecture-beta\n    service db(database)[Database]\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — declarations
// ---------------------------------------------------------------------------
describe('architectureAdapter.extractIndex — declarations', () => {
  it('parses service with icon and label', () => {
    const src = 'architecture-beta\n    service db(database)[Database]\n';
    const idx = architectureAdapter.extractIndex(src);
    const node = idx.nodes.get('db');
    expect(node).toBeDefined();
    expect(node?.label).toBe('Database');
    expect(node?.shape).toBe('database');
  });

  it('parses service with in groupId', () => {
    const src = 'architecture-beta\n    service db(database)[Database] in api\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.nodes.has('db')).toBe(true);
  });

  it('parses group declaration', () => {
    const src = 'architecture-beta\n    group api(cloud)[API]\n';
    const idx = architectureAdapter.extractIndex(src);
    const node = idx.nodes.get('api');
    expect(node).toBeDefined();
    expect(node?.label).toBe('API');
    expect(node?.shape).toBe('cloud');
  });

  it('parses junction declaration (no icon/label)', () => {
    const src = 'architecture-beta\n    junction jct\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.nodes.has('jct')).toBe(true);
  });

  it('captures declarationRange startLine for service', () => {
    const src =
      'architecture-beta\n    group api(cloud)[API]\n    service db(database)[Database]\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.nodes.get('db')?.declarationRange.startLine).toBe(3);
  });

  it('records insertionPointLine after last non-empty line', () => {
    const src = 'architecture-beta\n    service db(database)[Database]\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(3);
  });

  it('skips comment lines', () => {
    const src = 'architecture-beta\n    %% this is a comment\n    service db(database)[DB]\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.nodes.has('this')).toBe(false);
    expect(idx.nodes.has('db')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges
// ---------------------------------------------------------------------------
describe('architectureAdapter.extractIndex — edges', () => {
  it('parses port-based arrow edge', () => {
    const src =
      'architecture-beta\n    service db(database)[DB]\n    service s(server)[Server]\n    db:R --> L:s\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({
      edgeType: 'arrow',
      fromId: 'db',
      toId: 's'
    });
  });

  it('parses bidirectional edge', () => {
    const src =
      'architecture-beta\n    service a(server)[A]\n    service b(server)[B]\n    a:L <--> R:b\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.edges[0].edgeType).toBe('bidirectional');
  });

  it('parses line (non-arrow) edge', () => {
    const src =
      'architecture-beta\n    service a(server)[A]\n    service b(server)[B]\n    a:B -- T:b\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.edges[0].edgeType).toBe('line');
  });

  it('edge label is always null', () => {
    const src =
      'architecture-beta\n    service a(server)[A]\n    service b(server)[B]\n    a:R --> L:b\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.edges[0].label).toBeNull();
  });

  it('assigns edgeId with #N suffix', () => {
    const src =
      'architecture-beta\n    service a(server)[A]\n    service b(server)[B]\n    a:R --> L:b\n    a:R --> L:b\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['a->b#0', 'a->b#1']);
  });

  it('registers node from edge line when not previously declared', () => {
    const src = 'architecture-beta\n    a:R --> L:b\n';
    const idx = architectureAdapter.extractIndex(src);
    expect(idx.nodes.has('a')).toBe(true);
    expect(idx.nodes.has('b')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createEdge
// ---------------------------------------------------------------------------
describe('architectureAdapter.buildPatch — createEdge', () => {
  it('emits default R-->L port form', () => {
    const src = 'architecture-beta\n    service db(database)[DB]\n    service s(server)[Server]\n';
    const patches = architectureAdapter.buildPatch(src, {
      fromId: 'db',
      toId: 's',
      type: 'createEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('db:R --> L:s');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------
describe('architectureAdapter.buildPatch — createNodeAndEdge', () => {
  it('emits service declaration and default-port edge', () => {
    const src = 'architecture-beta\n    service db(database)[DB]\n';
    const patches = architectureAdapter.buildPatch(src, {
      fromId: 'db',
      newNodeId: 'cache',
      newNodeLabel: 'Cache',
      newNodeShape: 'disk',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('service cache(disk)[Cache]');
    expect(result).toContain('db:R --> L:cache');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteEdge
// ---------------------------------------------------------------------------
describe('architectureAdapter.buildPatch — deleteEdge', () => {
  it('removes edge line', () => {
    const src =
      'architecture-beta\n    service a(server)[A]\n    service b(server)[B]\n    a:R --> L:b\n';
    const patches = architectureAdapter.buildPatch(src, { edgeId: 'a->b#0', type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('a:R --> L:b');
    expect(result).toContain('service a');
  });

  it('throws for unknown edgeId', () => {
    const src = 'architecture-beta\n    a:R --> L:b\n';
    expect(() =>
      architectureAdapter.buildPatch(src, { edgeId: 'x->y#0', type: 'deleteEdge' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------
describe('architectureAdapter.buildPatch — deleteNode', () => {
  it('deletes declaration line and connected edge lines', () => {
    const src =
      'architecture-beta\n    service db(database)[DB]\n    service s(server)[Server]\n    db:R --> L:s\n';
    const patches = architectureAdapter.buildPatch(src, { nodeId: 'db', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('service db');
    expect(result).not.toContain('db:R --> L:s');
    expect(result).toContain('service s');
  });

  it('throws for unknown nodeId', () => {
    const src = 'architecture-beta\n    service db(database)[DB]\n';
    expect(() =>
      architectureAdapter.buildPatch(src, { nodeId: 'ghost', type: 'deleteNode' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------
describe('architectureAdapter.buildPatch — renameLabel', () => {
  it('replaces [label] substring', () => {
    const src = 'architecture-beta\n    service db(database)[Database]\n';
    const patches = architectureAdapter.buildPatch(src, {
      newLabel: 'Postgres',
      nodeId: 'db',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('[Postgres]');
    expect(result).not.toContain('[Database]');
  });

  it('throws for unknown nodeId', () => {
    const src = 'architecture-beta\n    service db(database)[DB]\n';
    expect(() =>
      architectureAdapter.buildPatch(src, { newLabel: 'X', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — changeShape
// ---------------------------------------------------------------------------
describe('architectureAdapter.buildPatch — changeShape', () => {
  it('replaces (icon) substring', () => {
    const src = 'architecture-beta\n    service db(database)[Database]\n';
    const patches = architectureAdapter.buildPatch(src, {
      newShape: 'disk',
      nodeId: 'db',
      type: 'changeShape'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('(disk)');
    expect(result).not.toContain('(database)');
  });

  it('throws for unknown nodeId', () => {
    const src = 'architecture-beta\n    service db(database)[DB]\n';
    expect(() =>
      architectureAdapter.buildPatch(src, {
        newShape: 'cloud',
        nodeId: 'ghost',
        type: 'changeShape'
      })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — changeEdgeType
// ---------------------------------------------------------------------------
describe('architectureAdapter.buildPatch — changeEdgeType', () => {
  it('replaces --> with <-->', () => {
    const src =
      'architecture-beta\n    service a(server)[A]\n    service b(server)[B]\n    a:R --> L:b\n';
    const patches = architectureAdapter.buildPatch(src, {
      edgeId: 'a->b#0',
      newType: 'bidirectional',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('a:R <--> L:b');
    expect(result).not.toContain('a:R --> L:b');
  });

  it('replaces --> with --', () => {
    const src =
      'architecture-beta\n    service a(server)[A]\n    service b(server)[B]\n    a:R --> L:b\n';
    const patches = architectureAdapter.buildPatch(src, {
      edgeId: 'a->b#0',
      newType: 'line',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('a:R -- L:b');
  });

  it('throws for unknown edge type', () => {
    const src =
      'architecture-beta\n    service a(server)[A]\n    service b(server)[B]\n    a:R --> L:b\n';
    expect(() =>
      architectureAdapter.buildPatch(src, {
        edgeId: 'a->b#0',
        newType: 'bogus',
        type: 'changeEdgeType'
      })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — addEdgeLabel (unsupported)
// ---------------------------------------------------------------------------
describe('architectureAdapter.buildPatch — addEdgeLabel', () => {
  it('throws with "edge labels not supported in architecture"', () => {
    const src = 'architecture-beta\n    a:R --> L:b\n';
    expect(() =>
      architectureAdapter.buildPatch(src, { edgeId: 'a->b#0', label: 'test', type: 'addEdgeLabel' })
    ).toThrow('edge labels not supported in architecture');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------
describe('architectureAdapter metadata', () => {
  it('has correct diagramType', () => {
    expect(architectureAdapter.diagramType).toBe('architecture');
  });

  it('has correct category', () => {
    expect(architectureAdapter.category).toBe('graph');
  });

  it('returns 5 node shapes', () => {
    expect(architectureAdapter.getNodeShapes()).toHaveLength(5);
  });

  it('returns 3 edge types', () => {
    expect(architectureAdapter.getEdgeTypes()).toHaveLength(3);
  });

  it('edge type keys include arrow, bidirectional, line', () => {
    const keys = architectureAdapter.getEdgeTypes().map((t) => t.key);
    expect(keys).toContain('arrow');
    expect(keys).toContain('bidirectional');
    expect(keys).toContain('line');
  });

  it('node shape keys include cloud, database, disk, internet, server', () => {
    const keys = architectureAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('cloud');
    expect(keys).toContain('database');
    expect(keys).toContain('disk');
    expect(keys).toContain('internet');
    expect(keys).toContain('server');
  });
});
