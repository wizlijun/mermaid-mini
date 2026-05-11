import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { gitGraphAdapter } from './gitGraph';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'gitGraph',
    '    commit',
    '    commit',
    '    branch develop',
    '    checkout develop',
    '    commit',
    '    commit',
    '    checkout main',
    '    merge develop',
    '    commit'
  ].join('\n') + '\n';

const WITH_EXPLICIT_ID =
  [
    'gitGraph',
    '    commit id:"init"',
    '    branch feature',
    '    checkout feature',
    '    commit id:"feat-1"',
    '    checkout main',
    '    merge feature'
  ].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = gitGraphAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header regex matches "gitGraph" keyword', () => {
    const idx = gitGraphAdapter.extractIndex('gitGraph\n    commit\n');
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header regex matches with leading spaces', () => {
    const idx = gitGraphAdapter.extractIndex('  gitGraph\n    commit\n');
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — commit nodes
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.extractIndex — commit nodes', () => {
  it('bare commit lines generate nodes with id c_<lineNo>', () => {
    const src = 'gitGraph\n    commit\n    commit\n';
    const idx = gitGraphAdapter.extractIndex(src);
    expect(idx.nodes.has('c_2')).toBe(true);
    expect(idx.nodes.has('c_3')).toBe(true);
  });

  it('commit node has shape "commit"', () => {
    const src = 'gitGraph\n    commit\n';
    const idx = gitGraphAdapter.extractIndex(src);
    expect(idx.nodes.get('c_2')?.shape).toBe('commit');
  });

  it('commit with explicit id uses that id as node key', () => {
    const idx = gitGraphAdapter.extractIndex(WITH_EXPLICIT_ID);
    expect(idx.nodes.has('init')).toBe(true);
    expect(idx.nodes.get('init')?.shape).toBe('commit');
  });

  it('commit with explicit id does NOT create a c_<lineNo> node', () => {
    const src = 'gitGraph\n    commit id:"alpha"\n';
    const idx = gitGraphAdapter.extractIndex(src);
    expect(idx.nodes.has('alpha')).toBe(true);
    expect(idx.nodes.has('c_2')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — branch nodes
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.extractIndex — branch nodes', () => {
  it('branch line creates a node with the branch name as id', () => {
    const idx = gitGraphAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('develop')).toBe(true);
  });

  it('branch node has shape "branch"', () => {
    const idx = gitGraphAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('develop')?.shape).toBe('branch');
  });

  it('checkout line does NOT create a new node', () => {
    const src = 'gitGraph\n    branch dev\n    checkout dev\n';
    const idx = gitGraphAdapter.extractIndex(src);
    // Only 'dev' branch node — no separate checkout node
    expect(idx.nodes.size).toBe(1);
    expect(idx.nodes.has('dev')).toBe(true);
  });

  it('merge line does NOT create a new node', () => {
    const src = 'gitGraph\n    branch dev\n    checkout main\n    merge dev\n';
    const idx = gitGraphAdapter.extractIndex(src);
    expect(idx.nodes.size).toBe(1);
  });

  it('edges array is empty (no explicit edges in v1)', () => {
    const idx = gitGraphAdapter.extractIndex(BASIC);
    expect(idx.edges).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — insertionPointLine
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.extractIndex — insertionPointLine', () => {
  it('insertionPointLine is one past the last non-empty line', () => {
    const src = 'gitGraph\n    commit\n    commit\n';
    const idx = gitGraphAdapter.extractIndex(src);
    // Last non-empty is line 3; insertion = 4
    expect(idx.insertionPointLine).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge (append commit)
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends a bare commit line at end of source', () => {
    const src = 'gitGraph\n    commit\n';
    const patches = gitGraphAdapter.buildPatch(src, {
      fromId: 'main',
      newNodeId: 'c_new',
      newNodeLabel: 'New',
      newNodeShape: 'commit',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toMatch(/commit\s*\n\s*commit/);
  });

  it('appended commit uses existing indentation', () => {
    const src = 'gitGraph\n    commit\n';
    const patches = gitGraphAdapter.buildPatch(src, {
      fromId: 'main',
      newNodeId: 'c_new',
      newNodeLabel: '',
      newNodeShape: 'commit',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('    commit');
  });

  it('works when source does not end with newline', () => {
    const src = 'gitGraph\n    commit';
    const patches = gitGraphAdapter.buildPatch(src, {
      fromId: 'main',
      newNodeId: 'c_new',
      newNodeLabel: '',
      newNodeShape: 'commit',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('commit\n    commit');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode (commit)
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.buildPatch — deleteNode commit', () => {
  it('deletes the line of a bare commit node', () => {
    const src = 'gitGraph\n    commit\n    commit\n    branch dev\n';
    // c_2 is line 2, c_3 is line 3
    const patches = gitGraphAdapter.buildPatch(src, { nodeId: 'c_2', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    const resultLines = result.split('\n').filter((l) => l.trim() !== '');
    // After deleting c_2: gitGraph, the remaining commit (c_3), and branch dev
    expect(resultLines).toHaveLength(3);
    // Only one commit line should remain (c_3)
    const commitLines = resultLines.filter((l) => /^\s*commit\s*$/.test(l));
    expect(commitLines).toHaveLength(1);
    expect(result).toContain('branch dev');
  });

  it('deletes a commit with an explicit id', () => {
    const src = 'gitGraph\n    commit id:"init"\n    commit\n';
    const patches = gitGraphAdapter.buildPatch(src, { nodeId: 'init', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('id:"init"');
    expect(result).toContain('commit');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      gitGraphAdapter.buildPatch(BASIC, { nodeId: 'ghost', type: 'deleteNode' })
    ).toThrow('not found');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode (branch)
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.buildPatch — deleteNode branch', () => {
  it('deletes the branch declaration and its checkout and merge references', () => {
    const src =
      [
        'gitGraph',
        '    commit',
        '    branch feature',
        '    checkout feature',
        '    commit',
        '    checkout main',
        '    merge feature',
        '    commit'
      ].join('\n') + '\n';

    const patches = gitGraphAdapter.buildPatch(src, { nodeId: 'feature', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('branch feature');
    expect(result).not.toContain('checkout feature');
    expect(result).not.toContain('merge feature');
    // Other lines should survive
    expect(result).toContain('gitGraph');
    expect(result).toContain('checkout main');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel (commit with explicit id)
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.buildPatch — renameLabel commit', () => {
  it('renames the explicit id on a commit line', () => {
    const src = 'gitGraph\n    commit id:"feat-1"\n';
    const patches = gitGraphAdapter.buildPatch(src, {
      newLabel: 'feat-renamed',
      nodeId: 'feat-1',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('id:"feat-renamed"');
    expect(result).not.toContain('id:"feat-1"');
  });

  it('returns empty patches for a commit without explicit id (auto id)', () => {
    const src = 'gitGraph\n    commit\n';
    const patches = gitGraphAdapter.buildPatch(src, {
      newLabel: 'whatever',
      nodeId: 'c_2',
      type: 'renameLabel'
    });
    expect(patches).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel (branch)
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.buildPatch — renameLabel branch', () => {
  it('renames the branch in declaration, checkout, and merge lines', () => {
    const src =
      [
        'gitGraph',
        '    commit',
        '    branch dev',
        '    checkout dev',
        '    commit',
        '    checkout main',
        '    merge dev'
      ].join('\n') + '\n';

    const patches = gitGraphAdapter.buildPatch(src, {
      newLabel: 'development',
      nodeId: 'dev',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('branch development');
    expect(result).toContain('checkout development');
    expect(result).toContain('merge development');
    expect(result).not.toContain('branch dev\n');
    expect(result).not.toContain('checkout dev\n');
    expect(result).not.toContain('merge dev\n');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('gitGraphAdapter.buildPatch — unsupported ops', () => {
  it('addEdgeLabel throws with "not supported in gitGraph"', () => {
    expect(() =>
      gitGraphAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('not supported in gitGraph');
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      gitGraphAdapter.buildPatch(BASIC, {
        edgeId: 'a->b#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow('not supported in gitGraph');
  });

  it('changeShape throws', () => {
    expect(() =>
      gitGraphAdapter.buildPatch(BASIC, {
        newShape: 'rect',
        nodeId: 'develop',
        type: 'changeShape'
      })
    ).toThrow('not supported in gitGraph');
  });

  it('createEdge throws', () => {
    expect(() =>
      gitGraphAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow('not supported in gitGraph');
  });

  it('deleteEdge throws', () => {
    expect(() =>
      gitGraphAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })
    ).toThrow('not supported in gitGraph');
  });
});

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------

describe('gitGraphAdapter metadata', () => {
  it('diagramType is "gitGraph"', () => {
    expect(gitGraphAdapter.diagramType).toBe('gitGraph');
  });

  it('category is "sequence"', () => {
    expect(gitGraphAdapter.category).toBe('sequence');
  });

  it('canConnectArbitrary returns false', () => {
    expect(gitGraphAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getNodeShapes returns commit and branch keys', () => {
    const keys = gitGraphAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('commit');
    expect(keys).toContain('branch');
  });

  it('getEdgeTypes returns a single "sequence" type', () => {
    const types = gitGraphAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('sequence');
  });
});
