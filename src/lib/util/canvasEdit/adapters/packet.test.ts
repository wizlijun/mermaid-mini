import { describe, expect, it } from 'vitest';
import { applyPatches } from '../sourcePatch';
import { packetAdapter } from './packet';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BASIC =
  [
    'packet-beta',
    '    title UDP Packet',
    '    0-15: "Source Port"',
    '    16-31: "Destination Port"',
    '    32-47: "Length"',
    '    48-63: "Checksum"'
  ].join('\n') + '\n';

const SINGLE_BIT =
  ['packet-beta', '    title Flags', '    0: "SYN"', '    1: "ACK"', '    2: "FIN"'].join('\n') +
  '\n';

// ---------------------------------------------------------------------------
// extractIndex — header
// ---------------------------------------------------------------------------

describe('packetAdapter.extractIndex — header', () => {
  it('captures diagramHeaderRange on line 1', () => {
    const idx = packetAdapter.extractIndex(BASIC);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });

  it('header regex matches packet (without -beta)', () => {
    const src = 'packet\n    0-7: "Data"\n';
    const idx = packetAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('header regex matches with leading spaces', () => {
    const src = '  packet-beta\n    0-7: "Data"\n';
    const idx = packetAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
  });

  it('title line is skipped — no node created for it', () => {
    const idx = packetAdapter.extractIndex(BASIC);
    for (const [id] of idx.nodes) {
      expect(id).not.toMatch(/title/i);
    }
  });
});

// ---------------------------------------------------------------------------
// extractIndex — nodes
// ---------------------------------------------------------------------------

describe('packetAdapter.extractIndex — nodes', () => {
  it('creates a node for each bit-range row', () => {
    const idx = packetAdapter.extractIndex(BASIC);
    // 4 data rows (title skipped), lines 3-6
    expect(idx.nodes.size).toBe(4);
  });

  it('node id is pk_<lineNo>', () => {
    const idx = packetAdapter.extractIndex(BASIC);
    // Line 3 is "0-15: ..."
    expect(idx.nodes.has('pk_3')).toBe(true);
  });

  it('node label matches quoted text', () => {
    const idx = packetAdapter.extractIndex(BASIC);
    expect(idx.nodes.get('pk_3')?.label).toBe('Source Port');
    expect(idx.nodes.get('pk_4')?.label).toBe('Destination Port');
  });

  it('single-bit rows also parsed', () => {
    const idx = packetAdapter.extractIndex(SINGLE_BIT);
    expect(idx.nodes.size).toBe(3);
    expect(idx.nodes.get('pk_3')?.label).toBe('SYN');
  });

  it('edges array is always empty', () => {
    const idx = packetAdapter.extractIndex(BASIC);
    expect(idx.edges).toHaveLength(0);
  });

  it('insertionPointLine is after last non-empty line', () => {
    const idx = packetAdapter.extractIndex(BASIC);
    // 6 lines + trailing newline → last non-empty = 6
    expect(idx.insertionPointLine).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// buildPatch — createNodeAndEdge
// ---------------------------------------------------------------------------

describe('packetAdapter.buildPatch — createNodeAndEdge', () => {
  it('appends a new field row at end of source', () => {
    const patches = packetAdapter.buildPatch(BASIC, {
      fromId: 'pk_3',
      newNodeId: 'pk_new',
      newNodeLabel: 'Reserved',
      newNodeShape: 'field',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('0-7: "Reserved"');
  });

  it('defaults label to "New" when newNodeLabel is empty', () => {
    const patches = packetAdapter.buildPatch(BASIC, {
      fromId: 'pk_3',
      newNodeId: 'pk_new',
      newNodeLabel: '',
      newNodeShape: 'field',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"New"');
  });

  it('works even when source has no trailing newline', () => {
    const src = 'packet-beta\n    0-7: "Data"';
    const patches = packetAdapter.buildPatch(src, {
      fromId: 'pk_2',
      newNodeId: 'pk_new',
      newNodeLabel: 'Extra',
      newNodeShape: 'field',
      type: 'createNodeAndEdge'
    });
    const result = applyPatches(src, patches);
    expect(result).toContain('"Extra"');
    expect(result).toContain('"Data"');
  });
});

// ---------------------------------------------------------------------------
// buildPatch — deleteNode
// ---------------------------------------------------------------------------

describe('packetAdapter.buildPatch — deleteNode', () => {
  it('removes the correct field row', () => {
    const patches = packetAdapter.buildPatch(BASIC, { nodeId: 'pk_3', type: 'deleteNode' });
    const result = applyPatches(BASIC, patches);
    expect(result).not.toContain('Source Port');
    expect(result).toContain('Destination Port');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      packetAdapter.buildPatch(BASIC, { nodeId: 'pk_999', type: 'deleteNode' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — renameLabel
// ---------------------------------------------------------------------------

describe('packetAdapter.buildPatch — renameLabel', () => {
  it('replaces quoted label in the field row', () => {
    const patches = packetAdapter.buildPatch(BASIC, {
      newLabel: 'Src Port',
      nodeId: 'pk_3',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('"Src Port"');
    expect(result).not.toContain('"Source Port"');
  });

  it('preserves bit-range prefix unchanged', () => {
    const patches = packetAdapter.buildPatch(BASIC, {
      newLabel: 'Renamed',
      nodeId: 'pk_3',
      type: 'renameLabel'
    });
    const result = applyPatches(BASIC, patches);
    expect(result).toContain('0-15:');
  });

  it('throws for unknown nodeId', () => {
    expect(() =>
      packetAdapter.buildPatch(BASIC, { newLabel: 'X', nodeId: 'pk_999', type: 'renameLabel' })
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildPatch — unsupported ops throw
// ---------------------------------------------------------------------------

describe('packetAdapter.buildPatch — unsupported ops', () => {
  it('createEdge throws', () => {
    expect(() =>
      packetAdapter.buildPatch(BASIC, { fromId: 'a', toId: 'b', type: 'createEdge' })
    ).toThrow('not supported');
  });

  it('deleteEdge throws', () => {
    expect(() => packetAdapter.buildPatch(BASIC, { edgeId: 'a->b#0', type: 'deleteEdge' })).toThrow(
      'not supported'
    );
  });

  it('changeShape throws', () => {
    expect(() =>
      packetAdapter.buildPatch(BASIC, { newShape: 'rect', nodeId: 'pk_3', type: 'changeShape' })
    ).toThrow('not supported');
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('packetAdapter metadata', () => {
  it('diagramType is "packet"', () => {
    expect(packetAdapter.diagramType).toBe('packet');
  });

  it('category is "tree"', () => {
    expect(packetAdapter.category).toBe('tree');
  });

  it('canConnectArbitrary returns false', () => {
    expect(packetAdapter.canConnectArbitrary?.()).toBe(false);
  });

  it('getEdgeTypes returns empty array', () => {
    expect(packetAdapter.getEdgeTypes()).toHaveLength(0);
  });

  it('getNodeShapes returns field shape', () => {
    const keys = packetAdapter.getNodeShapes().map((s) => s.key);
    expect(keys).toContain('field');
  });
});
