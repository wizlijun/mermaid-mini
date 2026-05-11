import type { SourcePatch, SourceRange } from './types';

/**
 * Convert (line, col) to absolute char offset in `source`.
 * line is 1-indexed; col is 0-indexed.
 */
function toOffset(source: string, line: number, col: number): number {
  let offset = 0;
  let currentLine = 1;
  for (let i = 0; i < source.length && currentLine < line; i++) {
    if (source[i] === '\n') currentLine++;
    offset = i + 1;
  }
  return offset + col;
}

function comparePosition(aLine: number, aCol: number, bLine: number, bCol: number): number {
  if (aLine !== bLine) return aLine - bLine;
  return aCol - bCol;
}

function rangesOverlap(a: SourceRange, b: SourceRange): boolean {
  // Two ranges overlap iff aStart < bEnd AND bStart < aEnd (lexicographic on line, col).
  const aStartBeforeBEnd = comparePosition(a.startLine, a.startCol, b.endLine, b.endCol) < 0;
  const bStartBeforeAEnd = comparePosition(b.startLine, b.startCol, a.endLine, a.endCol) < 0;
  return aStartBeforeBEnd && bStartBeforeAEnd;
}

export function applyPatches(source: string, patches: readonly SourcePatch[]): string {
  if (patches.length === 0) return source;

  for (let i = 0; i < patches.length; i++) {
    for (let j = i + 1; j < patches.length; j++) {
      if (rangesOverlap(patches[i].range, patches[j].range)) {
        throw new Error(
          `applyPatches: overlapping patches "${patches[i].description}" and "${patches[j].description}"`
        );
      }
    }
  }

  // Sort descending by start position so earlier patches don't shift later offsets.
  const sorted = [...patches].sort((a, b) => {
    if (b.range.startLine !== a.range.startLine) return b.range.startLine - a.range.startLine;
    return b.range.startCol - a.range.startCol;
  });

  let result = source;
  for (const patch of sorted) {
    const startOffset = toOffset(result, patch.range.startLine, patch.range.startCol);
    const endOffset = toOffset(result, patch.range.endLine, patch.range.endCol);
    result = result.slice(0, startOffset) + patch.replacement + result.slice(endOffset);
  }
  return result;
}
