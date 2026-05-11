import { describe, expect, it, vi } from 'vitest';
import { handleDragRelease } from './orchestrator';
import { flowchartAdapter } from './adapters/flowchart';
import { mindmapAdapter } from './adapters/mindmap';

describe('orchestrator.handleDragRelease — flowchart', () => {
  it('creates edge when dropped on another node', () => {
    const src = 'flowchart TD\n    A[Start]\n    B[End]\n';
    const updateCode = vi.fn();
    handleDragRelease({
      adapter: flowchartAdapter,
      dropTargetNodeId: 'B',
      fromNodeId: 'A',
      source: src,
      updateCode
    });
    expect(updateCode).toHaveBeenCalledTimes(1);
    expect(updateCode.mock.calls[0][0]).toBe(
      'flowchart TD\n    A[Start]\n    B[End]\n    A --> B\n'
    );
  });

  it('creates node + edge when dropped on empty (no target)', () => {
    const src = 'flowchart TD\n    A[Start]\n';
    const updateCode = vi.fn();
    handleDragRelease({
      adapter: flowchartAdapter,
      dropTargetNodeId: null,
      fromNodeId: 'A',
      source: src,
      updateCode
    });
    expect(updateCode).toHaveBeenCalledTimes(1);
    const next = updateCode.mock.calls[0][0] as string;
    expect(next).toMatch(/A --> node1\[New]/);
  });

  it('cancels (does not call updateCode) on self-drop', () => {
    const src = 'flowchart TD\n    A[Start]\n';
    const updateCode = vi.fn();
    handleDragRelease({
      adapter: flowchartAdapter,
      dropTargetNodeId: 'A',
      fromNodeId: 'A',
      source: src,
      updateCode
    });
    expect(updateCode).not.toHaveBeenCalled();
  });

  it('cancels when an identical edge already exists (dedupe)', () => {
    const src = 'flowchart TD\n    A --> B\n';
    const updateCode = vi.fn();
    handleDragRelease({
      adapter: flowchartAdapter,
      dropTargetNodeId: 'B',
      fromNodeId: 'A',
      source: src,
      updateCode
    });
    expect(updateCode).not.toHaveBeenCalled();
  });

  it('uses source node shape for the new node', () => {
    const src = 'flowchart TD\n    A(round)\n';
    const updateCode = vi.fn();
    handleDragRelease({
      adapter: flowchartAdapter,
      dropTargetNodeId: null,
      fromNodeId: 'A',
      source: src,
      updateCode
    });
    expect(updateCode.mock.calls[0][0]).toMatch(/A --> node1\(New\)/);
  });

  it('catches buildPatch errors and reports without calling updateCode', () => {
    const src = 'flowchart TD\n    A\n';
    const updateCode = vi.fn();
    const onError = vi.fn();
    handleDragRelease({
      adapter: flowchartAdapter,
      dropTargetNodeId: 'A',
      fromNodeId: 'NOT_EXISTS',
      onError,
      source: src,
      updateCode
    });
    expect(updateCode).not.toHaveBeenCalled();
  });
});

describe('orchestrator.handleDragRelease — tree-mode guard', () => {
  it('rejects drag-to-existing-node for tree diagrams (canConnectArbitrary=false)', () => {
    const src = 'mindmap\n  Root\n    A\n    B\n';
    const updateCode = vi.fn();
    handleDragRelease({
      adapter: mindmapAdapter,
      dropTargetNodeId: 'n3', // B
      fromNodeId: 'n2', // A
      source: src,
      updateCode
    });
    expect(updateCode).not.toHaveBeenCalled();
  });
});
