import { describe, expect, it } from 'vitest';
import { applyPatches } from './sourcePatch';
import type { SourcePatch } from './types';

describe('applyPatches', () => {
  it('returns source unchanged when no patches', () => {
    const src = 'flowchart TD\n  A --> B\n';
    expect(applyPatches(src, [])).toBe(src);
  });

  it('applies a single replacement', () => {
    const src = 'flowchart TD\n  A --> B\n';
    const patch: SourcePatch = {
      range: { startLine: 2, endLine: 2, startCol: 4, endCol: 7 },
      replacement: '==>',
      description: 'test'
    };
    expect(applyPatches(src, [patch])).toBe('flowchart TD\n  A ==> B\n');
  });

  it('inserts text (zero-width range)', () => {
    const src = 'flowchart TD\n  A --> B\n';
    const patch: SourcePatch = {
      range: { startLine: 2, endLine: 2, startCol: 8, endCol: 8 },
      replacement: 'X',
      description: 'insert'
    };
    expect(applyPatches(src, [patch])).toBe('flowchart TD\n  A --> XB\n');
  });

  it('deletes by empty replacement', () => {
    const src = 'flowchart TD\n  A --> B\n  C --> D\n';
    const patch: SourcePatch = {
      range: { startLine: 2, endLine: 2, startCol: 0, endCol: 9 },
      replacement: '',
      description: 'delete line content'
    };
    expect(applyPatches(src, [patch])).toBe('flowchart TD\n\n  C --> D\n');
  });

  it('applies multi-line replacement', () => {
    const src = 'flowchart TD\n  A --> B\n  B --> C\n';
    const patch: SourcePatch = {
      range: { startLine: 2, endLine: 3, startCol: 0, endCol: 9 },
      replacement: '  X',
      description: 'collapse two lines'
    };
    expect(applyPatches(src, [patch])).toBe('flowchart TD\n  X\n');
  });

  it('applies multiple non-overlapping patches in correct order', () => {
    const src = 'flowchart TD\n  A --> B\n  C --> D\n';
    const patches: SourcePatch[] = [
      {
        range: { startLine: 2, endLine: 2, startCol: 2, endCol: 3 },
        replacement: 'X',
        description: 'p1'
      },
      {
        range: { startLine: 3, endLine: 3, startCol: 2, endCol: 3 },
        replacement: 'Y',
        description: 'p2'
      }
    ];
    expect(applyPatches(src, patches)).toBe('flowchart TD\n  X --> B\n  Y --> D\n');
  });

  it('applies patches given in any order (sorts internally)', () => {
    const src = 'flowchart TD\n  A --> B\n  C --> D\n';
    const patches: SourcePatch[] = [
      {
        range: { startLine: 3, endLine: 3, startCol: 2, endCol: 3 },
        replacement: 'Y',
        description: 'p2'
      },
      {
        range: { startLine: 2, endLine: 2, startCol: 2, endCol: 3 },
        replacement: 'X',
        description: 'p1'
      }
    ];
    expect(applyPatches(src, patches)).toBe('flowchart TD\n  X --> B\n  Y --> D\n');
  });

  it('throws on overlapping patches', () => {
    const src = 'flowchart TD\n  A --> B\n';
    const patches: SourcePatch[] = [
      {
        range: { startLine: 2, endLine: 2, startCol: 2, endCol: 5 },
        replacement: 'X',
        description: 'p1'
      },
      {
        range: { startLine: 2, endLine: 2, startCol: 4, endCol: 7 },
        replacement: 'Y',
        description: 'p2'
      }
    ];
    expect(() => applyPatches(src, patches)).toThrow(/overlap/i);
  });
});
