import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { ganttAdapter } from './gantt';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'gantt',
    '    title A Gantt Diagram',
    '    dateFormat YYYY-MM-DD',
    '    section Section',
    '    A task           :a1, 2014-01-01, 30d',
    '    Another task     :after a1, 20d',
    '    section Another',
    '    Task in sec      :2014-01-12, 12d'
  ].join('\n') + '\n';

const SINGLE_SECTION =
  [
    'gantt',
    '    dateFormat YYYY-MM-DD',
    '    section Alpha',
    '    First task   :t1, 2024-01-01, 5d',
    '    Second task  :t2, after t1, 3d'
  ].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('ganttAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header regex matches line with leading spaces', () => {
    const src = '  gantt\n    dateFormat YYYY-MM-DD\n    section S\n    task :t1, 1d\n';
    const idx = ganttAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — metadata lines skipped
// ---------------------------------------------------------------------------

describe('ganttAdapter.extractIndex — metadata lines skipped', () => {
  it('title line does not produce a node', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('title')).toBe(false);
    for (const id of idx.nodes.keys()) {
      expect(id).not.toMatch(/^a_gantt_diagram/i);
    }
  });

  it('dateFormat line does not produce a node', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('dateFormat')).toBe(false);
    expect(idx.nodes.has('YYYY-MM-DD')).toBe(false);
  });

  it('axisFormat line does not produce a node', () => {
    const src = 'gantt\n    axisFormat %Y-%m\n    section S\n    task :t1, 1d\n';
    const idx = ganttAdapter.extractIndex(src);
    expect(idx.nodes.has('axisFormat')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — section nodes
// ---------------------------------------------------------------------------

describe('ganttAdapter.extractIndex — sections', () => {
  it('parses section with s_ prefixed slugified id', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('s_section')).toBe(true);
    expect(idx.nodes.has('s_another')).toBe(true);
  });

  it('section node has shape "section"', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('s_section')?.shape).toBe('section');
  });

  it('section node label matches original name', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('s_section')?.label).toBe('Section');
    expect(idx.nodes.get('s_another')?.label).toBe('Another');
  });
});

// ---------------------------------------------------------------------------
// extractIndex — task nodes (explicit id)
// ---------------------------------------------------------------------------

describe('ganttAdapter.extractIndex — tasks with explicit id', () => {
  it('task with :id uses that id', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('a1')).toBe(true);
    expect(idx.nodes.get('a1')?.shape).toBe('task');
    expect(idx.nodes.get('a1')?.label).toBe('A task');
  });

  it('task label is text before the colon', () => {
    const idx = ganttAdapter.extractIndex(SINGLE_SECTION);
    expect(idx.nodes.get('t1')?.label).toBe('First task');
    expect(idx.nodes.get('t2')?.label).toBe('Second task');
  });
});

// ---------------------------------------------------------------------------
// extractIndex — task nodes (after X syntax — synthetic id)
// ---------------------------------------------------------------------------

describe('ganttAdapter.extractIndex — tasks with after X syntax', () => {
  it('task with :after X syntax gets synthetic t_lineNo id', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    // "Another task :after a1, 20d" is on line 6
    expect(idx.nodes.has('t_6')).toBe(true);
    expect(idx.nodes.get('t_6')?.label).toBe('Another task');
    expect(idx.nodes.get('t_6')?.shape).toBe('task');
  });

  it('task with date as first token gets synthetic id', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    // "Task in sec :2014-01-12, 12d" is on line 8 — date is not an id
    expect(idx.nodes.has('t_8')).toBe(true);
    expect(idx.nodes.get('t_8')?.label).toBe('Task in sec');
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges (section → task)
// ---------------------------------------------------------------------------

describe('ganttAdapter.extractIndex — edges', () => {
  it('section → task edges are created for each task', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    const hasA1Edge = idx.edges.some((e) => e.fromId === 's_section' && e.toId === 'a1');
    expect(hasA1Edge).toBe(true);
  });

  it('task with after-syntax also gets a section → task edge', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    const hasAfterEdge = idx.edges.some((e) => e.fromId === 's_section' && e.toId === 't_6');
    expect(hasAfterEdge).toBe(true);
  });

  it('tasks in second section edge from that section', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    const hasEdge = idx.edges.some((e) => e.fromId === 's_another' && e.toId === 't_8');
    expect(hasEdge).toBe(true);
  });

  it('edge type is "tree"', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    for (const edge of idx.edges) {
      expect(edge.edgeType).toBe('tree');
    }
  });
});

// ---------------------------------------------------------------------------
// extractIndex — multiple sections
// ---------------------------------------------------------------------------

describe('ganttAdapter.extractIndex — multiple sections', () => {
  it('nodes from different sections are all present', () => {
    const idx = ganttAdapter.extractIndex(BASIC);
    // Section 1 tasks
    expect(idx.nodes.has('a1')).toBe(true);
    expect(idx.nodes.has('t_6')).toBe(true);
    // Section 2 tasks
    expect(idx.nodes.has('t_8')).toBe(true);
    // Both sections
    expect(idx.nodes.has('s_section')).toBe(true);
    expect(idx.nodes.has('s_another')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge (add child to section)
// ---------------------------------------------------------------------------

describe('ganttAdapter.buildPatch — createNodeAndEdge', () => {
  it('inserts new task line immediately after the section line', () => {
    const src = 'gantt\n    dateFormat YYYY-MM-DD\n    section Alpha\n    task1 :t1, 1d\n';
    const patches = ganttAdapter.buildPatch(src, {
      fromId: 's_alpha',
      newNodeId: 's_alpha__new',
      newNodeLabel: 'New task',
      newNodeShape: 'task',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    // New task should appear after the section line (line 3) and before task1
    const lines = result.split('\n');
    const sectionIdx = lines.findIndex((l) => l.includes('section Alpha'));
    const newTaskIdx = lines.findIndex((l) => l.includes('New task :auto'));
    const task1Idx = lines.findIndex((l) => l.includes('task1'));
    expect(newTaskIdx).toBeGreaterThan(sectionIdx);
    expect(newTaskIdx).toBeLessThan(task1Idx);
  });

  it('new task line uses :auto, 7d format', () => {
    const src = 'gantt\n    section Beta\n    existing :e1, 2d\n';
    const patches = ganttAdapter.buildPatch(src, {
      fromId: 's_beta',
      newNodeId: 's_beta__new',
      newNodeLabel: 'New task',
      newNodeShape: 'task',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('New task :auto, 7d');
  });

  it('throws when parentId is not found', () => {
    expect(() =>
      ganttAdapter.buildPatch(BASIC, {
        fromId: 'nonexistent',
        newNodeId: 'x',
        newNodeLabel: 'X',
        newNodeShape: 'task',
        type: 'createNodeAndEdge'
      })
    ).toThrow("createNodeAndEdge: parentId 'nonexistent' not found");
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode (task)
// ---------------------------------------------------------------------------

describe('ganttAdapter.buildPatch — deleteNode task', () => {
  it('deletes the task line only', () => {
    const src =
      'gantt\n    section S\n    First task :t1, 2024-01-01, 5d\n    Second task :t2, 2d\n';
    const patches = ganttAdapter.buildPatch(src, { nodeId: 't1', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('First task');
    expect(result).toContain('Second task');
    expect(result).toContain('section S');
  });

  it('deletes synthetic-id task', () => {
    const src = 'gantt\n    section S\n    My task :after t1, 3d\n    Other :t1, 5d\n';
    const idx = ganttAdapter.extractIndex(src);
    // after-syntax task is on line 3, so synthetic id t_3
    expect(idx.nodes.has('t_3')).toBe(true);
    const patches = ganttAdapter.buildPatch(src, { nodeId: 't_3', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('My task');
    expect(result).toContain('Other');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      ganttAdapter.buildPatch(BASIC, { nodeId: 'ghostTask', type: 'deleteNode' })
    ).toThrow("deleteNode: nodeId 'ghostTask' not found");
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode (section)
// ---------------------------------------------------------------------------

describe('ganttAdapter.buildPatch — deleteNode section', () => {
  it('deletes section line and all its task lines', () => {
    const patches = ganttAdapter.buildPatch(BASIC, { nodeId: 's_section', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('section Section');
    expect(result).not.toContain('A task');
    expect(result).not.toContain('Another task');
    // Second section should be intact
    expect(result).toContain('section Another');
    expect(result).toContain('Task in sec');
  });

  it('deleting second section removes only its tasks', () => {
    const patches = ganttAdapter.buildPatch(BASIC, { nodeId: 's_another', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('section Another');
    expect(result).not.toContain('Task in sec');
    // First section untouched
    expect(result).toContain('section Section');
    expect(result).toContain('A task');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel (task)
// ---------------------------------------------------------------------------

describe('ganttAdapter.buildPatch — renameLabel task', () => {
  it('replaces label portion before the colon', () => {
    const src = 'gantt\n    section S\n    Old name :a1, 2024-01-01, 5d\n';
    const patches = ganttAdapter.buildPatch(src, {
      newLabel: 'New name',
      nodeId: 'a1',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('New name :a1, 2024-01-01, 5d');
    expect(result).not.toContain('Old name');
  });

  it('preserves the date/duration part after rename', () => {
    const src = 'gantt\n    section S\n    Alpha task :t1, after x, 10d\n';
    const patches = ganttAdapter.buildPatch(src, {
      newLabel: 'Beta task',
      nodeId: 't1',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain(':t1, after x, 10d');
    expect(result).toContain('Beta task');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      ganttAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow("renameLabel: nodeId 'ghost' not found");
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel (section)
// ---------------------------------------------------------------------------

describe('ganttAdapter.buildPatch — renameLabel section', () => {
  it('rewrites section line with new name', () => {
    const src = 'gantt\n    section OldSec\n    task :t1, 1d\n';
    const patches = ganttAdapter.buildPatch(src, {
      newLabel: 'NewSec',
      nodeId: 's_oldsec',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('section NewSec');
    expect(result).not.toContain('section OldSec');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('ganttAdapter.buildPatch — unsupported ops', () => {
  it('addEdgeLabel throws with "not supported in gantt"', () => {
    expect(() =>
      ganttAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('not supported in gantt');
  });

  it('changeEdgeType throws with "not supported in gantt"', () => {
    expect(() =>
      ganttAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', newType: 'arrow', type: 'changeEdgeType' })
    ).toThrow('not supported in gantt');
  });

  it('changeShape throws with "not supported in gantt"', () => {
    expect(() =>
      ganttAdapter.buildPatch(BASIC, { newShape: 'rect', nodeId: 'a1', type: 'changeShape' })
    ).toThrow('not supported in gantt');
  });

  it('createEdge throws with "not supported in gantt"', () => {
    expect(() =>
      ganttAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow('not supported in gantt');
  });

  it('deleteEdge throws with "not supported in gantt"', () => {
    expect(() => ganttAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })).toThrow(
      'not supported in gantt'
    );
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('ganttAdapter metadata', () => {
  it('diagramType is "gantt"', () => {
    expect(ganttAdapter.diagramType).toBe('gantt');
  });

  it('category is "tree"', () => {
    expect(ganttAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(ganttAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getNodeShapes returns section and task keys', () => {
    const keys = ganttAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('section');
    expect(keys).toContain('task');
  });

  it('getEdgeTypes returns single tree type with section syntax', () => {
    const types = ganttAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('tree');
    expect(types[0].syntax).toBe('section');
  });

  it('getAddChildOp returns createNodeAndEdge with correct fromId', () => {
    const op = ganttAdapter.getAddChildOp?.('s_alpha');
    expect(op?.type).toBe('createNodeAndEdge');
    if (op?.type === 'createNodeAndEdge') {
      expect(op.fromId).toBe('s_alpha');
    }
  });
});
