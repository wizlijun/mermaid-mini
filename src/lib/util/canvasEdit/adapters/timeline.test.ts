import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { timelineAdapter } from './timeline';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'timeline',
    '    title History of Social Media Platform',
    '    2002 : LinkedIn',
    '    2004 : Facebook : Google',
    '    2005 : YouTube'
  ].join('\n') + '\n';

const WITH_SECTIONS =
  [
    'timeline',
    '    title Social Media',
    '    section "Early"',
    '        2002 : LinkedIn',
    '        2004 : Facebook : Google',
    '    section "Later"',
    '        2005 : YouTube'
  ].join('\n') + '\n';

// ---------------------------------------------------------------------------
// extractIndex — header + title
// ---------------------------------------------------------------------------

describe('timelineAdapter.extractIndex — header / title', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('title line is skipped — no node for "title"', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('title')).toBe(false);
    // Also confirm no node whose id starts with 'History'
    for (const id of idx.nodes.keys()) {
      expect(id).not.toMatch(/^history/i);
    }
  });

  it('header regex matches with leading spaces', () => {
    const src = '  timeline\n    2002 : A\n';
    const idx = timelineAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — section nodes
// ---------------------------------------------------------------------------

describe('timelineAdapter.extractIndex — sections', () => {
  it('parses section as a top-level node (slugified id)', () => {
    const idx = timelineAdapter.extractIndex(WITH_SECTIONS);
    expect(idx.nodes.has('early')).toBe(true);
    expect(idx.nodes.has('later')).toBe(true);
  });

  it('section node has shape "section"', () => {
    const idx = timelineAdapter.extractIndex(WITH_SECTIONS);
    expect(idx.nodes.get('early')?.shape).toBe('section');
  });

  it('section node label matches original name', () => {
    const idx = timelineAdapter.extractIndex(WITH_SECTIONS);
    expect(idx.nodes.get('early')?.label).toBe('Early');
  });
});

// ---------------------------------------------------------------------------
// extractIndex — year nodes
// ---------------------------------------------------------------------------

describe('timelineAdapter.extractIndex — years', () => {
  it('year line produces a year node', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('2002')).toBe(true);
    expect(idx.nodes.get('2002')?.shape).toBe('year');
  });

  it('year node label equals the year string', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('2002')?.label).toBe('2002');
  });

  it('multiple year nodes created for each year line', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    expect(idx.nodes.has('2002')).toBe(true);
    expect(idx.nodes.has('2004')).toBe(true);
    expect(idx.nodes.has('2005')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — event nodes
// ---------------------------------------------------------------------------

describe('timelineAdapter.extractIndex — events', () => {
  it('single event creates one child node', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    // LinkedIn is the single event on 2002
    const linkedinId = '2002__linkedin';
    expect(idx.nodes.has(linkedinId)).toBe(true);
    expect(idx.nodes.get(linkedinId)?.shape).toBe('event');
    expect(idx.nodes.get(linkedinId)?.label).toBe('LinkedIn');
  });

  it('multiple events on one year line create multiple children', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    // 2004 : Facebook : Google
    expect(idx.nodes.has('2004__facebook')).toBe(true);
    expect(idx.nodes.has('2004__google')).toBe(true);
  });

  it('event node label matches original casing', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('2004__facebook')?.label).toBe('Facebook');
    expect(idx.nodes.get('2004__google')?.label).toBe('Google');
  });
});

// ---------------------------------------------------------------------------
// extractIndex — edges
// ---------------------------------------------------------------------------

describe('timelineAdapter.extractIndex — edges', () => {
  it('section → year edges created', () => {
    const idx = timelineAdapter.extractIndex(WITH_SECTIONS);
    const hasEdge = idx.edges.some((e) => e.fromId === 'early' && e.toId === '2002');
    expect(hasEdge).toBe(true);
  });

  it('year → event edges created for each event', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    const linkedinEdge = idx.edges.find((e) => e.fromId === '2004' && e.toId === '2004__facebook');
    expect(linkedinEdge).toBeDefined();
    expect(linkedinEdge?.edgeType).toBe('tree');
  });

  it('year lines without section have no section→year edge', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    // No section node → no section-to-year edges
    const sectionEdges = idx.edges.filter((e) => ['early', 'later'].includes(e.fromId));
    expect(sectionEdges).toHaveLength(0);
  });

  it('later section groups its own year', () => {
    const idx = timelineAdapter.extractIndex(WITH_SECTIONS);
    const hasEdge = idx.edges.some((e) => e.fromId === 'later' && e.toId === '2005');
    expect(hasEdge).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// extractIndex — insertionPointLine
// ---------------------------------------------------------------------------

describe('timelineAdapter.extractIndex — insertionPointLine', () => {
  it('insertionPointLine is after the last non-empty line', () => {
    const idx = timelineAdapter.extractIndex(BASIC);
    // BASIC has 5 lines + trailing newline → last non-empty is 5
    expect(idx.insertionPointLine).toBe(6);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge (addChild to year)
// ---------------------------------------------------------------------------

describe('timelineAdapter.buildPatch — createNodeAndEdge', () => {
  it('addChild to a year: appends event to year line', () => {
    const src = 'timeline\n    2002 : LinkedIn\n';
    const patches = timelineAdapter.buildPatch(src, {
      fromId: '2002',
      newNodeId: '2002__new',
      newNodeLabel: 'Twitter',
      newNodeShape: 'event',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('2002 : LinkedIn : Twitter');
  });

  it('addChild to a section: inserts new year line below section', () => {
    const src = 'timeline\n    section Early\n        2002 : LinkedIn\n';
    const patches = timelineAdapter.buildPatch(src, {
      fromId: 'early',
      newNodeId: 'new__new',
      newNodeLabel: 'MySpace',
      newNodeShape: 'event',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('New : MySpace');
  });

  it('new event label defaults to "New" when empty newNodeLabel', () => {
    const src = 'timeline\n    2005 : YouTube\n';
    const patches = timelineAdapter.buildPatch(src, {
      fromId: '2005',
      newNodeId: '2005__new',
      newNodeLabel: '',
      newNodeShape: 'event',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain(': New');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('timelineAdapter.buildPatch — deleteNode', () => {
  it('deleteNode of an event: rewrites year line without that event', () => {
    const src = 'timeline\n    2004 : Facebook : Google\n';
    const idx = timelineAdapter.extractIndex(src);
    expect(idx.nodes.has('2004__facebook')).toBe(true);

    const patches = timelineAdapter.buildPatch(src, {
      nodeId: '2004__facebook',
      type: 'deleteNode'
    });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('Facebook');
    expect(result).toContain('Google');
  });

  it('deleteNode of only event: leaves year line without events', () => {
    const src = 'timeline\n    2002 : LinkedIn\n';
    const patches = timelineAdapter.buildPatch(src, {
      nodeId: '2002__linkedin',
      type: 'deleteNode'
    });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('LinkedIn');
    expect(result).toContain('2002');
  });

  it('deleteNode of a year: removes the entire year line', () => {
    const src = 'timeline\n    2002 : LinkedIn\n    2004 : Facebook\n';
    const patches = timelineAdapter.buildPatch(src, { nodeId: '2002', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('2002');
    expect(result).toContain('2004');
  });

  it('deleteNode of a section: removes section line and its year lines', () => {
    const src = WITH_SECTIONS;
    const patches = timelineAdapter.buildPatch(src, { nodeId: 'early', type: 'deleteNode' });
    const result = applyPatches(src, patches);
    expect(result).not.toContain('section "Early"');
    // LinkedIn and Facebook belong to "Early" section
    expect(result).not.toContain('2002');
    expect(result).not.toContain('2004');
    // Later section should be untouched
    expect(result).toContain('section "Later"');
    expect(result).toContain('2005');
  });

  it('deleteNode throws for unknown nodeId', () => {
    expect(() =>
      timelineAdapter.buildPatch(BASIC, { nodeId: 'nonexistent', type: 'deleteNode' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('timelineAdapter.buildPatch — renameLabel', () => {
  it('renameLabel of a year: rewrites year token', () => {
    const src = 'timeline\n    2002 : LinkedIn\n';
    const patches = timelineAdapter.buildPatch(src, {
      newLabel: '2003',
      nodeId: '2002',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('2003 : LinkedIn');
    expect(result).not.toContain('2002 :');
  });

  it('renameLabel of an event: rewrites event in year line', () => {
    const src = 'timeline\n    2004 : Facebook : Google\n';
    const patches = timelineAdapter.buildPatch(src, {
      newLabel: 'Meta',
      nodeId: '2004__facebook',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('Meta');
    expect(result).not.toContain('Facebook');
    expect(result).toContain('Google');
  });

  it('renameLabel of a section: rewrites section line', () => {
    const src = 'timeline\n    section "Early"\n        2002 : LinkedIn\n';
    const patches = timelineAdapter.buildPatch(src, {
      newLabel: 'Pioneers',
      nodeId: 'early',
      type: 'renameLabel'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('Pioneers');
    expect(result).not.toContain('"Early"');
  });

  it('renameLabel throws for unknown nodeId', () => {
    expect(() =>
      timelineAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'ghost', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('timelineAdapter.buildPatch — unsupported ops', () => {
  it('addEdgeLabel throws', () => {
    expect(() =>
      timelineAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', label: 'x', type: 'addEdgeLabel' })
    ).toThrow('not supported in timeline');
  });

  it('changeEdgeType throws', () => {
    expect(() =>
      timelineAdapter.buildPatch(BASIC, {
        edgeId: 'a->b#0',
        newType: 'arrow',
        type: 'changeEdgeType'
      })
    ).toThrow('not supported in timeline');
  });

  it('changeShape throws', () => {
    expect(() =>
      timelineAdapter.buildPatch(BASIC, { newShape: 'rect', nodeId: '2002', type: 'changeShape' })
    ).toThrow('not supported in timeline');
  });

  it('createEdge throws', () => {
    expect(() =>
      timelineAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow('not supported in timeline');
  });

  it('deleteEdge throws', () => {
    expect(() =>
      timelineAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })
    ).toThrow('not supported in timeline');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('timelineAdapter metadata', () => {
  it('diagramType is "timeline"', () => {
    expect(timelineAdapter.diagramType).toBe('timeline');
  });

  it('category is "tree"', () => {
    expect(timelineAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(timelineAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getNodeShapes returns section, year, event keys', () => {
    const keys = timelineAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('section');
    expect(keys).toContain('year');
    expect(keys).toContain('event');
  });

  it('getEdgeTypes returns single tree type', () => {
    const types = timelineAdapter.getEdgeTypes();
    expect(types).toHaveLength(1);
    expect(types[0].key).toBe('tree');
  });

  it('getAddChildOp returns createNodeAndEdge op with fromId', () => {
    const op = timelineAdapter.getAddChildOp?.('2002');
    expect(op?.type).toBe('createNodeAndEdge');
    if (op?.type === 'createNodeAndEdge') {
      expect(op.fromId).toBe('2002');
    }
  });
});
