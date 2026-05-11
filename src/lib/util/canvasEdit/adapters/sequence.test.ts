// src/lib/util/canvasEdit/adapters/sequence.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { sequenceAdapter } from './sequence';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------
describe('sequenceAdapter.extractIndex — header', () => {
  it('recognises sequenceDiagram header line', () => {
    const src = 'sequenceDiagram\n    participant Alice\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });

  it('records insertionPointLine after last non-empty line', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hi\n    Bob -->> Alice : Hello\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — explicit participants / actors
// ---------------------------------------------------------------------------
describe('sequenceAdapter.extractIndex — explicit participants', () => {
  it('registers participant declaration', () => {
    const src = 'sequenceDiagram\n    participant Alice\n';
    const idx = sequenceAdapter.extractIndex(src);
    const node = idx.nodes.get('Alice');
    expect(node).toBeDefined();
    expect(node?.shape).toBe('participant');
    expect(node?.id).toBe('Alice');
  });

  it('registers actor declaration', () => {
    const src = 'sequenceDiagram\n    actor Bob\n';
    const idx = sequenceAdapter.extractIndex(src);
    const node = idx.nodes.get('Bob');
    expect(node).toBeDefined();
    expect(node?.shape).toBe('actor');
  });

  it('registers participant with alias (as)', () => {
    const src = 'sequenceDiagram\n    participant Alice as A\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.nodes.has('Alice')).toBe(true);
  });

  it('explicit declaration takes precedence over implicit from message line', () => {
    const src = ['sequenceDiagram', '    Alice ->> Bob : Hello', '    participant Alice'].join(
      '\n'
    );
    const idx = sequenceAdapter.extractIndex(src);
    // After seeing message (implicit), then explicit declaration upgrades shape
    expect(idx.nodes.get('Alice')?.shape).toBe('participant');
  });
});

// ---------------------------------------------------------------------------
// extractIndex — implicit participants from messages
// ---------------------------------------------------------------------------
describe('sequenceAdapter.extractIndex — implicit participants', () => {
  it('auto-registers both endpoints of a message as implicit participants', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hello\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.nodes.has('Alice')).toBe(true);
    expect(idx.nodes.has('Bob')).toBe(true);
    expect(idx.nodes.get('Alice')?.shape).toBe('implicit');
    expect(idx.nodes.get('Bob')?.shape).toBe('implicit');
  });

  it('does not duplicate node registration when id appears in multiple messages', () => {
    const src = ['sequenceDiagram', '    Alice ->> Bob : Hi', '    Alice ->> Charlie : Hey'].join(
      '\n'
    );
    const idx = sequenceAdapter.extractIndex(src);
    // Alice is first-seen at line 2; subsequent appearances are on different edges
    expect(idx.nodes.get('Alice')?.shape).toBe('implicit');
    expect(idx.nodes.has('Charlie')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges (arrow types)
// ---------------------------------------------------------------------------
describe('sequenceAdapter.extractIndex — edge arrow types', () => {
  it('parses sync call (->>)', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : call\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges[0]).toMatchObject({ edgeType: 'async', fromId: 'Alice', toId: 'Bob' });
  });

  it('parses sync (->)', () => {
    const src = 'sequenceDiagram\n    Alice -> Bob : call\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges[0].edgeType).toBe('sync');
  });

  it('parses sync reply (-->)', () => {
    const src = 'sequenceDiagram\n    Bob --> Alice : reply\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges[0].edgeType).toBe('sync-reply');
  });

  it('parses async reply (-->>)', () => {
    const src = 'sequenceDiagram\n    Bob -->> Alice : reply\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges[0].edgeType).toBe('async-reply');
  });

  it('parses lost (-x)', () => {
    const src = 'sequenceDiagram\n    Alice -x Bob : lost\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges[0].edgeType).toBe('lost');
  });

  it('parses async lost (--x)', () => {
    const src = 'sequenceDiagram\n    Alice --x Bob : async-lost\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges[0].edgeType).toBe('async-lost');
  });

  it('extracts label after colon', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hello World\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges[0].label).toBe('Hello World');
  });

  it('has null label when no colon present', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob\n';
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges[0].label).toBeNull();
  });

  it('assigns edgeId with A->B#index numbering', () => {
    const src = ['sequenceDiagram', '    Alice ->> Bob : first', '    Alice ->> Bob : second'].join(
      '\n'
    );
    const idx = sequenceAdapter.extractIndex(src);
    expect(idx.edges.map((e) => e.edgeId)).toEqual(['Alice->Bob#0', 'Alice->Bob#1']);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createEdge
// ---------------------------------------------------------------------------
describe('sequenceAdapter.buildPatch — createEdge', () => {
  it('appends a ->> message at end of source', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hi\n';
    const patches = sequenceAdapter.buildPatch(src, {
      fromId: 'Alice',
      toId: 'Charlie',
      type: 'createEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('Alice ->> Charlie');
    // Must appear after the existing message line
    const lines = result.split('\n');
    const helloIdx = lines.findIndex((l) => l.includes('Alice ->> Bob'));
    const newIdx = lines.findIndex((l) => l.includes('Alice ->> Charlie'));
    expect(newIdx).toBeGreaterThan(helloIdx);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------
describe('sequenceAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends participant declaration then message', () => {
    const src = 'sequenceDiagram\n    participant Alice\n';
    const patches = sequenceAdapter.buildPatch(src, {
      fromId: 'Alice',
      newNodeId: 'Dave',
      newNodeLabel: 'Dave',
      newNodeShape: 'participant',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('participant Dave');
    expect(result).toContain('Alice ->> Dave');
    // participant declaration must appear before the message
    const lines = result.split('\n');
    const declIdx = lines.findIndex((l) => l.includes('participant Dave'));
    const msgIdx = lines.findIndex((l) => l.includes('Alice ->> Dave'));
    expect(declIdx).toBeLessThan(msgIdx);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteEdge
// ---------------------------------------------------------------------------
describe('sequenceAdapter.buildPatch — deleteEdge', () => {
  it('removes the specific edge line', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hi\n    Bob -->> Alice : Reply\n';
    const idx = sequenceAdapter.extractIndex(src);
    const edgeId = idx.edges[0].edgeId; // Alice->Bob#0
    const patches = sequenceAdapter.buildPatch(src, { edgeId, type: 'deleteEdge' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('Alice ->> Bob');
    expect(result).toContain('Bob -->> Alice');
  });

  it('removes only the matching occurrence when there are duplicates', () => {
    const src = ['sequenceDiagram', '    Alice ->> Bob : first', '    Alice ->> Bob : second'].join(
      '\n'
    );
    // Delete only Alice->Bob#0
    const patches = sequenceAdapter.buildPatch(src, {
      edgeId: 'Alice->Bob#0',
      type: 'deleteEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('second');
    expect(result).not.toContain('first');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode (cascade)
// ---------------------------------------------------------------------------
describe('sequenceAdapter.buildPatch — deleteNode', () => {
  it('deletes participant declaration and all messages involving that node', () => {
    const src = [
      'sequenceDiagram',
      '    participant Alice',
      '    participant Bob',
      '    Alice ->> Bob : Hi',
      '    Bob -->> Alice : Hello'
    ].join('\n');
    const patches = sequenceAdapter.buildPatch(src, { nodeId: 'Alice', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('Alice');
    expect(result).toContain('participant Bob');
  });

  it('deletes implicit participant and all its messages', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hi\n    Bob -->> Alice : Reply\n';
    const patches = sequenceAdapter.buildPatch(src, { nodeId: 'Bob', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('Bob');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------
describe('sequenceAdapter.buildPatch — renameLabel', () => {
  it('renames identifier in participant declaration line', () => {
    const src = 'sequenceDiagram\n    participant Alice\n    Alice ->> Bob : Hi\n';
    const patches = sequenceAdapter.buildPatch(src, {
      newLabel: 'Alicia',
      nodeId: 'Alice',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('participant Alicia');
  });

  it('returns empty patches for implicit participant (no declaration to rename)', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hi\n';
    const patches = sequenceAdapter.buildPatch(src, {
      newLabel: 'Alicia',
      nodeId: 'Alice',
      type: 'renameLabel'
    });
    expect(patches).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — changeShape
// ---------------------------------------------------------------------------
describe('sequenceAdapter.buildPatch — changeShape', () => {
  it('toggles participant to actor', () => {
    const src = 'sequenceDiagram\n    participant Alice\n';
    const patches = sequenceAdapter.buildPatch(src, {
      newShape: 'actor',
      nodeId: 'Alice',
      type: 'changeShape'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('actor Alice');
    expect(result).not.toContain('participant Alice');
  });

  it('toggles actor back to participant', () => {
    const src = 'sequenceDiagram\n    actor Bob\n';
    const patches = sequenceAdapter.buildPatch(src, {
      newShape: 'participant',
      nodeId: 'Bob',
      type: 'changeShape'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('participant Bob');
    expect(result).not.toContain('actor Bob');
  });

  it('throws for implicit participant', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hi\n';
    expect(() =>
      sequenceAdapter.buildPatch(src, {
        newShape: 'actor',
        nodeId: 'Alice',
        type: 'changeShape'
      })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — changeEdgeType
// ---------------------------------------------------------------------------
describe('sequenceAdapter.buildPatch — changeEdgeType', () => {
  it('replaces arrow token on the edge line', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : Hi\n';
    const idx = sequenceAdapter.extractIndex(src);
    const patches = sequenceAdapter.buildPatch(src, {
      edgeId: idx.edges[0].edgeId,
      newType: 'sync',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('Alice -> Bob');
  });

  it('changes sync-reply --> to async-reply ->>', () => {
    const src = 'sequenceDiagram\n    Bob --> Alice : reply\n';
    const idx = sequenceAdapter.extractIndex(src);
    const patches = sequenceAdapter.buildPatch(src, {
      edgeId: idx.edges[0].edgeId,
      newType: 'async-reply',
      type: 'changeEdgeType'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('-->>');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — addEdgeLabel
// ---------------------------------------------------------------------------
describe('sequenceAdapter.buildPatch — addEdgeLabel', () => {
  it('appends label to message without one', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob\n';
    const idx = sequenceAdapter.extractIndex(src);
    const patches = sequenceAdapter.buildPatch(src, {
      edgeId: idx.edges[0].edgeId,
      label: 'Greet',
      type: 'addEdgeLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain(': Greet');
  });

  it('replaces existing label', () => {
    const src = 'sequenceDiagram\n    Alice ->> Bob : OldLabel\n';
    const idx = sequenceAdapter.extractIndex(src);
    const patches = sequenceAdapter.buildPatch(src, {
      edgeId: idx.edges[0].edgeId,
      label: 'NewLabel',
      type: 'addEdgeLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain(': NewLabel');
    expect(result).not.toContain('OldLabel');
  });
});

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------
describe('sequenceAdapter — metadata', () => {
  it('has diagramType sequenceDiagram', () => {
    expect(sequenceAdapter.diagramType).toBe('sequenceDiagram');
  });

  it('has category sequence', () => {
    expect(sequenceAdapter.category).toBe('sequence');
  });

  it('canConnectArbitrary returns true', () => {
    expect(sequenceAdapter.canConnectArbitrary?.()).toBe(true);
  });

  it('getNodeShapes returns participant and actor', () => {
    const shapes = sequenceAdapter.getNodeShapes();
    expect(shapes.map((s) => s.key)).toEqual(['participant', 'actor']);
  });

  it('getEdgeTypes returns 6 types', () => {
    const types = sequenceAdapter.getEdgeTypes();
    expect(types).toHaveLength(6);
    const keys = types.map((t) => t.key);
    expect(keys).toContain('sync');
    expect(keys).toContain('async-reply');
    expect(keys).toContain('async-lost');
  });
});
