// src/lib/util/canvasEdit/adapters/flowchart.test.ts
import { describe, expect, it } from 'vitest';
import { flowchartAdapter } from './flowchart';

describe('flowchartAdapter.extractIndex — nodes', () => {
  it('extracts square bracket node', () => {
    const src = 'flowchart TD\n    A[Christmas]\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.size).toBe(1);
    const a = idx.nodes.get('A');
    expect(a).toMatchObject({ id: 'A', label: 'Christmas', shape: 'rect' });
    expect(a?.declarationRange).toEqual({ startLine: 2, endLine: 2, startCol: 4, endCol: 16 });
  });

  it('extracts round, diamond, hexagon, stadium, subroutine, cylinder, circle shapes', () => {
    const src = [
      'flowchart TD',
      '    A(round)',
      '    B{diamond}',
      '    C{{hexagon}}',
      '    D([stadium])',
      '    E[[subroutine]]',
      '    F[(cylinder)]',
      '    G((circle))'
    ].join('\n');
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.get('A')?.shape).toBe('round');
    expect(idx.nodes.get('B')?.shape).toBe('diamond');
    expect(idx.nodes.get('C')?.shape).toBe('hexagon');
    expect(idx.nodes.get('D')?.shape).toBe('stadium');
    expect(idx.nodes.get('E')?.shape).toBe('subroutine');
    expect(idx.nodes.get('F')?.shape).toBe('cylinder');
    expect(idx.nodes.get('G')?.shape).toBe('circle');
  });

  it('extracts node ID alone (bare reference)', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.get('A')?.label).toBe('A');
    expect(idx.nodes.get('B')?.label).toBe('B');
  });

  it('prefers labeled declaration over bare reference', () => {
    const src = 'flowchart TD\n    A[Hello] --> B\n    A --> C\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.get('A')?.label).toBe('Hello');
    expect(idx.nodes.get('A')?.referencedAtRanges.length).toBeGreaterThan(0);
  });

  it('records insertionPointLine after last non-empty line', () => {
    const src = 'flowchart TD\n    A --> B\n    B --> C\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.insertionPointLine).toBe(4);
  });

  it('skips comment lines', () => {
    const src = 'flowchart TD\n    %% A[ignored]\n    B[real]\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.nodes.has('A')).toBe(false);
    expect(idx.nodes.get('B')?.label).toBe('real');
  });

  it('captures diagramHeaderRange', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const idx = flowchartAdapter.extractIndex(src);
    expect(idx.diagramHeaderRange.startLine).toBe(1);
    expect(idx.diagramHeaderRange.endLine).toBe(1);
  });
});
