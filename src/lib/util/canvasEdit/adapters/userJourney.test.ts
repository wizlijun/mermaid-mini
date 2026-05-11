import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { userJourneyAdapter } from './userJourney';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'journey',
    '    title My working day',
    '    section Go to work',
    '      Make tea: 5: Me',
    '      Go upstairs: 3: Me',
    '      Do work: 1: Me, Cat',
    '    section Go home',
    '      Go downstairs: 5: Me',
    '      Sit down: 5: Me'
  ].join('\n') + '\n';

const SINGLE_SECTION =
  [
    'journey',
    '    title Single section',
    '    section Morning',
    '      Wake up: 4: Me',
    '      Shower: 3: Me'
  ].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header + title
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.extractIndex — header / title', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });

  it('title line is skipped — no node for "title"', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('title')).toBe(false);
    for (const id of idx.nodes.keys()) {
      expect(id).not.toMatch(/^my_working/i);
    }
  });

  it('header regex matches with leading spaces', () => {
    const src = '  journey\n    section A\n      Task: 3: Me\n';
    const idx = userJourneyAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('journey keyword line does not produce a node', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('journey')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — section nodes
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.extractIndex — sections', () => {
  it('parses section as a node with slugified id', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('go_to_work')).toBe(true);
    expect(idx.nodes.has('go_home')).toBe(true);
  });

  it('section node has shape "section"', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('go_to_work')?.shape).toBe('section');
  });

  it('section node label matches original name', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('go_to_work')?.label).toBe('Go to work');
    expect(idx.nodes.get('go_home')?.label).toBe('Go home');
  });

  it('multiple sections are all parsed', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    const sectionNodes = [...idx.nodes.values()].filter((n) => n.shape === 'section');
    expect(sectionNodes).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — task nodes
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.extractIndex — tasks', () => {
  it('task line produces a task node with id t_lineNumber', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    // line 4: "      Make tea: 5: Me"
    expect(idx.nodes.has('t_4')).toBe(true);
    expect(idx.nodes.get('t_4')?.shape).toBe('task');
  });

  it('task node label is the text before the first colon', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('t_4')?.label).toBe('Make tea');
    expect(idx.nodes.get('t_5')?.label).toBe('Go upstairs');
  });

  it('task with multiple actors is parsed correctly', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    // line 6: "      Do work: 1: Me, Cat"
    expect(idx.nodes.has('t_6')).toBe(true);
    expect(idx.nodes.get('t_6')?.label).toBe('Do work');
  });

  it('all tasks in all sections are parsed', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    const taskNodes = [...idx.nodes.values()].filter((n) => n.shape === 'task');
    expect(taskNodes).toHaveLength(5);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.extractIndex — edges', () => {
  it('section → task edges are created', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    const edge = idx.edges.find((e) => e.fromId === 'go_to_work' && e.toId === 't_4');
    expect(edge).toBeDefined();
    expect(edge?.edgeType).toBe('tree');
  });

  it('tasks belong to the correct section', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    // Go home tasks
    const goHomeEdges = idx.edges.filter((e) => e.fromId === 'go_home');
    expect(goHomeEdges).toHaveLength(2);
    // Go to work tasks
    const goToWorkEdges = idx.edges.filter((e) => e.fromId === 'go_to_work');
    expect(goToWorkEdges).toHaveLength(3);
  });

  it('tasks without a section parent have no edges', () => {
    const src = 'journey\n      Orphan: 3: Me\n';
    const idx = userJourneyAdapter.extractIndex(src);
    expect(idx.edges).toHaveLength(0);
    expect(idx.nodes.has('t_2')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — insertionPointLine
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.extractIndex — insertionPointLine', () => {
  it('insertionPointLine is after the last non-empty line', () => {
    const idx = userJourneyAdapter.extractIndex(BASIC);
    // BASIC has 9 lines + trailing newline → last non-empty is 9
    expect(idx.insertionPointLine).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge (addChild to section)
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.buildPatch — createNodeAndEdge', () => {
  it('addChild to a section: appends task after last task in section', () => {
    const patches = userJourneyAdapter.buildPatch(SINGLE_SECTION, {
      fromId: 'morning',
      newNodeId: 'morning__new',
      newNodeLabel: 'Eat breakfast',
      newNodeShape: 'task',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(SINGLE_SECTION, patches);
    expect(result).toContain('Eat breakfast: 3: Me');
    // Should appear after existing tasks
    const eatIdx = result.indexOf('Eat breakfast');
    const showerIdx = result.indexOf('Shower');
    expect(eatIdx).toBeGreaterThan(showerIdx);
  });

  it('addChild to section with no tasks: inserts after section line', () => {
    const src = 'journey\n    section Empty\n    section Other\n      Task one: 3: Me\n';
    const patches = userJourneyAdapter.buildPatch(src, {
      fromId: 'empty',
      newNodeId: 'empty__new',
      newNodeLabel: 'New task',
      newNodeShape: 'task',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('New task: 3: Me');
  });

  it('new task label defaults to "New task" when empty', () => {
    const patches = userJourneyAdapter.buildPatch(SINGLE_SECTION, {
      fromId: 'morning',
      newNodeId: 'morning__new',
      newNodeLabel: '',
      newNodeShape: 'task',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(SINGLE_SECTION, patches);
    expect(result).toContain('New task: 3: Me');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.buildPatch — deleteNode', () => {
  it('deleteNode of a task: removes the task line', () => {
    const patches = userJourneyAdapter.buildPatch(BASIC, {
      nodeId: 't_4',
      type: 'deleteNode'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('Make tea');
    // Other tasks in same section untouched
    expect(result).toContain('Go upstairs');
  });

  it('deleteNode of a section: removes section line and all its task lines', () => {
    const patches = userJourneyAdapter.buildPatch(BASIC, {
      nodeId: 'go_to_work',
      type: 'deleteNode'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('Go to work');
    expect(result).not.toContain('Make tea');
    expect(result).not.toContain('Go upstairs');
    expect(result).not.toContain('Do work');
    // Other section untouched
    expect(result).toContain('Go home');
    expect(result).toContain('Go downstairs');
    expect(result).toContain('Sit down');
  });

  it('deleteNode of second section leaves first section intact', () => {
    const patches = userJourneyAdapter.buildPatch(BASIC, {
      nodeId: 'go_home',
      type: 'deleteNode'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('Go home');
    expect(result).not.toContain('Go downstairs');
    expect(result).not.toContain('Sit down');
    expect(result).toContain('Go to work');
    expect(result).toContain('Make tea');
  });

  it('deleteNode throws for unknown nodeId', () => {
    expect(() =>
      userJourneyAdapter.buildPatch(BASIC, { nodeId: 'nonexistent', type: 'deleteNode' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.buildPatch — renameLabel', () => {
  it('renameLabel of a task: replaces label, preserves score and actors', () => {
    const patches = userJourneyAdapter.buildPatch(BASIC, {
      newLabel: 'Brew coffee',
      nodeId: 't_4',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('Brew coffee');
    expect(result).not.toContain('Make tea');
    // Score and actors still present
    expect(result).toContain('Brew coffee: 5: Me');
  });

  it('renameLabel of task with multiple actors preserves actors', () => {
    const patches = userJourneyAdapter.buildPatch(BASIC, {
      newLabel: 'Collaborate',
      nodeId: 't_6',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('Collaborate');
    expect(result).toContain('Me, Cat');
    expect(result).not.toContain('Do work');
  });

  it('renameLabel of a section: rewrites section name', () => {
    const patches = userJourneyAdapter.buildPatch(BASIC, {
      newLabel: 'Commute',
      nodeId: 'go_to_work',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('section Commute');
    expect(result).not.toContain('section Go to work');
  });

  it('renameLabel throws for unknown nodeId', () => {
    expect(() =>
      userJourneyAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('userJourneyAdapter.buildPatch — unsupported ops', () => {
  it('addEdgeLabel throws', () => {
    expect(() =>
      userJourneyAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('not supported in userJourney');
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      userJourneyAdapter.buildPatch(BASIC, {
        edgeId: 'a->b#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow('not supported in userJourney');
  });

  it('changeShape throws', () => {
    expect(() =>
      userJourneyAdapter.buildPatch(BASIC, {
        newShape: 'rect',
        nodeId: 't_4',
        type: 'changeShape'
      })
    ).toThrow('not supported in userJourney');
  });

  it('createEdge throws', () => {
    expect(() =>
      userJourneyAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow('not supported in userJourney');
  });

  it('deleteEdge throws', () => {
    expect(() =>
      userJourneyAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })
    ).toThrow('not supported in userJourney');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('userJourneyAdapter metadata', () => {
  it('diagramType is "journey"', () => {
    expect(userJourneyAdapter.diagramType).toBe('journey');
  });

  it('category is "tree"', () => {
    expect(userJourneyAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(userJourneyAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getNodeShapes returns section and task keys', () => {
    const keys = userJourneyAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('section');
    expect(keys).toContain('task');
  });

  it('getEdgeTypes returns single tree type', () => {
    const types = userJourneyAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('tree');
    expect(types[0].syntax).toBe('indent');
  });

  it('getAddChildOp returns createNodeAndEdge op with correct fromId', () => {
    const op = userJourneyAdapter.getAddChildOp?.('go_to_work');
    expect(op?.type).toBe('createNodeAndEdge');
    if (op?.type === 'createNodeAndEdge') {
      expect(op.fromId).toBe('go_to_work');
      expect(op.newNodeShape).toBe('task');
    }
  });
});
