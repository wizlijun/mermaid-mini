// src/lib/util/canvasEdit/adapters/kanban.test.ts
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { kanbanAdapter } from './kanban';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC = [
  'kanban',
  '  Todo',
  '    [Task 1]',
  '    [Task 2]',
  '  In Progress',
  "    [Task 3]@{assigned: 'me'}",
  '  Done',
  '    [Task 4]'
].join('\n');

const SINGLE_COLUMN = ['kanban', '  Backlog', '    [Item A]', '    [Item B]'].join('\n');

// ---------------------------------------------------------------------------
// 1. Header
// ---------------------------------------------------------------------------

describe('kanbanAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });

  it('does NOT register the kanban header as a node', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    const labels = [...idx.nodes.values()].map((n) => n.label);
    expect(labels).not.toContain('kanban');
  });

  it('header regex matches with leading spaces', () => {
    const src = '  kanban\n    Todo\n';
    const idx = kanbanAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 2. Column parsing
// ---------------------------------------------------------------------------

describe('kanbanAdapter.extractIndex — columns', () => {
  it('parses bare-text lines as columns', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('todo')).toBe(true);
    expect(idx.nodes.has('in_progress')).toBe(true);
    expect(idx.nodes.has('done')).toBe(true);
  });

  it('column node has shape "column"', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('todo')?.shape).toBe('column');
    expect(idx.nodes.get('done')?.shape).toBe('column');
  });

  it('column label matches original text', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('todo')?.label).toBe('Todo');
    expect(idx.nodes.get('in_progress')?.label).toBe('In Progress');
  });

  it('column declarationRange points to the correct line', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    // 'Todo' is line 2 in BASIC
    expect(idx.nodes.get('todo')?.declarationRange.startLine).toBe(2);
    // 'In Progress' is line 5
    expect(idx.nodes.get('in_progress')?.declarationRange.startLine).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// 3. Card parsing
// ---------------------------------------------------------------------------

describe('kanbanAdapter.extractIndex — cards', () => {
  it('parses bracketed lines as cards with correct label', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    // Task 1 is line 3
    const card = idx.nodes.get('c_3');
    expect(card).toBeDefined();
    expect(card?.label).toBe('Task 1');
    expect(card?.shape).toBe('card');
  });

  it('assigns card id as c_<lineNumber>', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('c_3')).toBe(true); // [Task 1] on line 3
    expect(idx.nodes.has('c_4')).toBe(true); // [Task 2] on line 4
  });

  it('strips @{...} metadata for label but preserves it in metadata field', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    // [Task 3]@{assigned: 'me'} is on line 6
    const card = idx.nodes.get('c_6');
    expect(card).toBeDefined();
    expect(card?.label).toBe('Task 3');
    // Metadata is not on NodeInfo but we can verify via renameLabel preservation (tested below)
  });

  it('card without metadata has label only', () => {
    const idx = kanbanAdapter.extractIndex(SINGLE_COLUMN);
    // [Item A] is line 3
    expect(idx.nodes.get('c_3')?.label).toBe('Item A');
  });
});

// ---------------------------------------------------------------------------
// 4. Edges
// ---------------------------------------------------------------------------

describe('kanbanAdapter.extractIndex — edges', () => {
  it('creates column→card edges for each card', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    const todoCards = idx.edges.filter((e) => e.fromId === 'todo');
    expect(todoCards).toHaveLength(2);
    const toIds = todoCards.map((e) => e.toId);
    expect(toIds).toContain('c_3');
    expect(toIds).toContain('c_4');
  });

  it('edge type is "tree"', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    expect(idx.edges[0].edgeType).toBe('tree');
  });

  it('cards are assigned to the correct column', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    const doneEdges = idx.edges.filter((e) => e.fromId === 'done');
    expect(doneEdges).toHaveLength(1);
    expect(doneEdges[0].toId).toBe('c_8');
  });

  it('no edges at root level (columns have no parent)', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    const colIds = ['todo', 'in_progress', 'done'];
    const edgesToCols = idx.edges.filter((e) => colIds.includes(e.toId));
    expect(edgesToCols).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 5. buildPatch — createNodeAndEdge (addChild)
// ---------------------------------------------------------------------------

describe('kanbanAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends a new card to the end of a column card list', () => {
    const patches = kanbanAdapter.buildPatch(SINGLE_COLUMN, {
      fromId: 'backlog',
      newNodeId: 'kb_new',
      newNodeLabel: 'Item C',
      newNodeShape: 'card',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(SINGLE_COLUMN, patches);
    expect(result).toContain('[Item C]');
    // Item C must appear after Item B
    const itemBIdx = result.indexOf('[Item B]');
    const itemCIdx = result.indexOf('[Item C]');
    expect(itemCIdx).toBeGreaterThan(itemBIdx);
  });

  it('appends card directly after column line when column has no cards', () => {
    const src = 'kanban\n  Empty\n  Other\n    [Existing]\n';
    const patches = kanbanAdapter.buildPatch(src, {
      fromId: 'empty',
      newNodeId: 'kb_x',
      newNodeLabel: 'First',
      newNodeShape: 'card',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('[First]');
    // [First] must appear before 'Other' column
    const firstIdx = result.indexOf('[First]');
    const otherIdx = result.indexOf('  Other');
    expect(firstIdx).toBeLessThan(otherIdx);
  });

  it('defaults label to "New" when newNodeLabel is empty', () => {
    const patches = kanbanAdapter.buildPatch(SINGLE_COLUMN, {
      fromId: 'backlog',
      newNodeId: 'kb_new',
      newNodeLabel: '',
      newNodeShape: 'card',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(SINGLE_COLUMN, patches);
    expect(result).toContain('[New]');
  });

  it('throws when parentId is not found', () => {
    expect(() =>
      kanbanAdapter.buildPatch(BASIC, {
        fromId: 'nonexistent',
        newNodeId: 'kb_x',
        newNodeLabel: 'X',
        newNodeShape: 'card',
        type: 'createNodeAndEdge'
      })
    ).toThrow("createNodeAndEdge: parentId 'nonexistent' not found");
  });
});

// ---------------------------------------------------------------------------
// 6. buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('kanbanAdapter.buildPatch — deleteNode (card)', () => {
  it('deletes a card line, leaving other cards intact', () => {
    const patches = kanbanAdapter.buildPatch(BASIC, { nodeId: 'c_3', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('[Task 1]');
    expect(result).toContain('[Task 2]');
    expect(result).toContain('Todo');
  });

  it('deletes a card with metadata', () => {
    const patches = kanbanAdapter.buildPatch(BASIC, { nodeId: 'c_6', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('Task 3');
    expect(result).toContain('In Progress');
  });
});

describe('kanbanAdapter.buildPatch — deleteNode (column)', () => {
  it('deletes a column and all its cards (cascade)', () => {
    const patches = kanbanAdapter.buildPatch(BASIC, { nodeId: 'todo', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('Todo');
    expect(result).not.toContain('[Task 1]');
    expect(result).not.toContain('[Task 2]');
    // Other columns untouched
    expect(result).toContain('In Progress');
    expect(result).toContain('[Task 3]');
  });

  it('deletes a column that has no cards', () => {
    const src = 'kanban\n  Empty\n  Other\n    [Card]\n';
    const patches = kanbanAdapter.buildPatch(src, { nodeId: 'empty', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('Empty');
    expect(result).toContain('Other');
    expect(result).toContain('[Card]');
  });

  it('throws when nodeId is not found', () => {
    expect(() => kanbanAdapter.buildPatch(BASIC, { nodeId: 'ghost', type: 'deleteNode' })).toThrow(
      "deleteNode: nodeId 'ghost' not found"
    );
  });
});

// ---------------------------------------------------------------------------
// 7. buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('kanbanAdapter.buildPatch — renameLabel', () => {
  it('renames a card label inside brackets', () => {
    const patches = kanbanAdapter.buildPatch(BASIC, {
      newLabel: 'Renamed Task',
      nodeId: 'c_3',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('[Renamed Task]');
    expect(result).not.toContain('[Task 1]');
  });

  it('renames a card with metadata — preserves @{...} suffix', () => {
    // c_6 is [Task 3]@{assigned: 'me'}
    const patches = kanbanAdapter.buildPatch(BASIC, {
      newLabel: 'Urgent Task',
      nodeId: 'c_6',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain("[Urgent Task]@{assigned: 'me'}");
    expect(result).not.toContain('[Task 3]');
  });

  it('renames a column preserving indentation', () => {
    const patches = kanbanAdapter.buildPatch(BASIC, {
      newLabel: 'To Do',
      nodeId: 'todo',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('  To Do');
    expect(result).not.toContain('  Todo');
  });

  it('throws when nodeId is not found', () => {
    expect(() =>
      kanbanAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow("renameLabel: nodeId 'ghost' not found");
  });
});

// ---------------------------------------------------------------------------
// 8. buildPatch — unsupported ops
// ---------------------------------------------------------------------------

describe('kanbanAdapter.buildPatch — unsupported ops throw', () => {
  it('addEdgeLabel throws', () => {
    expect(() =>
      kanbanAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('not supported in kanban');
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      kanbanAdapter.buildPatch(BASIC, {
        edgeId: 'a->b#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow('not supported in kanban');
  });

  it('changeShape throws', () => {
    expect(() =>
      kanbanAdapter.buildPatch(BASIC, { newShape: 'rect', nodeId: 'todo', type: 'changeShape' })
    ).toThrow('not supported in kanban');
  });

  it('createEdge throws', () => {
    expect(() =>
      kanbanAdapter.buildPatch(BASIC, { fromId: 'todo', toId: 'done', type: 'createEdge' })
    ).toThrow('not supported in kanban');
  });

  it('deleteEdge throws', () => {
    expect(() => kanbanAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })).toThrow(
      'not supported in kanban'
    );
  });
});

// ---------------------------------------------------------------------------
// 9. Metadata / adapter properties
// ---------------------------------------------------------------------------

describe('kanbanAdapter metadata', () => {
  it('diagramType is "kanban"', () => {
    expect(kanbanAdapter.diagramType).toBe('kanban');
  });

  it('category is "tree"', () => {
    expect(kanbanAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(kanbanAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getNodeShapes returns column and card keys', () => {
    const keys = kanbanAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('column');
    expect(keys).toContain('card');
  });

  it('getEdgeTypes returns a single tree edge type', () => {
    const types = kanbanAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('tree');
    expect(types[0].syntax).toBe('indent');
  });

  it('getAddChildOp returns a valid createNodeAndEdge op with fromId', () => {
    const op = kanbanAdapter.getAddChildOp?.('todo');
    expect(op?.type).toBe('createNodeAndEdge');
    if (op?.type === 'createNodeAndEdge') {
      expect(op.fromId).toBe('todo');
      expect(typeof op.newNodeId).toBe('string');
      expect(op.newNodeLabel).toBe('New');
      expect(op.newNodeShape).toBe('card');
    }
  });
});

// ---------------------------------------------------------------------------
// 10. Multiple columns: cards assigned to correct parent
// ---------------------------------------------------------------------------

describe('kanbanAdapter — multiple-column correctness', () => {
  it('addChild to second column appends after its last card, not first column', () => {
    const patches = kanbanAdapter.buildPatch(BASIC, {
      fromId: 'in_progress',
      newNodeId: 'kb_new',
      newNodeLabel: 'Task 5',
      newNodeShape: 'card',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    // Task 5 should appear between In Progress and Done
    const inProgressIdx = result.indexOf('  In Progress');
    const task5Idx = result.indexOf('[Task 5]');
    const doneIdx = result.indexOf('  Done');
    expect(task5Idx).toBeGreaterThan(inProgressIdx);
    expect(task5Idx).toBeLessThan(doneIdx);
  });

  it('extractIndex: correct number of nodes (3 columns + 4 cards = 7)', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    expect(idx.nodes.size).toBe(7);
  });

  it('extractIndex: correct number of edges (4 column→card edges)', () => {
    const idx = kanbanAdapter.extractIndex(BASIC);
    expect(idx.edges).toHaveLength(4);
  });
});
