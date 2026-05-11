import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { createCanvasEditStore } from './canvasEditStore';

describe('canvasEditStore', () => {
  it('starts with editMode off and empty selection', () => {
    const store = createCanvasEditStore();
    expect(get(store).editMode).toBe(false);
    expect(get(store).selection).toEqual([]);
  });

  it('toggles editMode', () => {
    const store = createCanvasEditStore();
    store.toggleEditMode();
    expect(get(store).editMode).toBe(true);
    store.toggleEditMode();
    expect(get(store).editMode).toBe(false);
  });

  it('selects a node and clears selection', () => {
    const store = createCanvasEditStore();
    store.selectNode('A');
    expect(get(store).selection[0]).toEqual({ id: 'A', kind: 'node' });
    store.clearSelection();
    expect(get(store).selection).toEqual([]);
  });

  it('selects an edge', () => {
    const store = createCanvasEditStore();
    store.selectEdge('A->B#0');
    expect(get(store).selection[0]).toEqual({ id: 'A->B#0', kind: 'edge' });
  });

  it('selectNode replaces previous selection (always single after call)', () => {
    const store = createCanvasEditStore();
    store.selectNode('A');
    store.selectNode('B');
    expect(get(store).selection).toHaveLength(1);
    expect(get(store).selection[0]).toEqual({ id: 'B', kind: 'node' });
  });

  it('drag start/move/end transitions', () => {
    const store = createCanvasEditStore();
    store.startDrag({ cursorX: 100, cursorY: 50, fromAnchorSide: 'right', fromNodeId: 'A' });
    expect(get(store).drag).toMatchObject({ cursorX: 100, cursorY: 50, fromNodeId: 'A' });
    store.updateDragCursor(150, 75);
    expect(get(store).drag?.cursorX).toBe(150);
    store.endDrag();
    expect(get(store).drag).toBeNull();
  });

  it('startDrag initialises selectedEdgeType to null', () => {
    const store = createCanvasEditStore();
    store.startDrag({ cursorX: 0, cursorY: 0, fromAnchorSide: 'right', fromNodeId: 'A' });
    expect(get(store).drag?.selectedEdgeType).toBeNull();
  });

  it('setDragSelectedEdgeType updates selectedEdgeType while drag is active', () => {
    const store = createCanvasEditStore();
    store.startDrag({ cursorX: 0, cursorY: 0, fromAnchorSide: 'right', fromNodeId: 'A' });
    store.setDragSelectedEdgeType('dotted');
    expect(get(store).drag?.selectedEdgeType).toBe('dotted');
  });

  it('setDragSelectedEdgeType is a no-op when no drag is active', () => {
    const store = createCanvasEditStore();
    store.setDragSelectedEdgeType('dotted');
    expect(get(store).drag).toBeNull();
  });

  it('setDragSelectedEdgeType can reset the type to null', () => {
    const store = createCanvasEditStore();
    store.startDrag({ cursorX: 0, cursorY: 0, fromAnchorSide: 'right', fromNodeId: 'A' });
    store.setDragSelectedEdgeType('thick');
    store.setDragSelectedEdgeType(null);
    expect(get(store).drag?.selectedEdgeType).toBeNull();
  });

  it('disabling editMode clears selection and drag', () => {
    const store = createCanvasEditStore();
    store.toggleEditMode();
    store.selectNode('A');
    store.startDrag({ cursorX: 0, cursorY: 0, fromAnchorSide: 'right', fromNodeId: 'A' });
    store.toggleEditMode();
    expect(get(store).selection).toEqual([]);
    expect(get(store).drag).toBeNull();
    expect(get(store).editMode).toBe(false);
  });

  it('setEditMode(false) clears selection and drag', () => {
    const store = createCanvasEditStore();
    store.toggleEditMode();
    store.selectNode('A');
    store.startDrag({ cursorX: 0, cursorY: 0, fromAnchorSide: 'right', fromNodeId: 'A' });
    store.setEditMode(false);
    expect(get(store).editMode).toBe(false);
    expect(get(store).selection).toEqual([]);
    expect(get(store).drag).toBeNull();
  });

  it('setEditMode(true) does not affect selection or drag', () => {
    const store = createCanvasEditStore();
    store.toggleEditMode();
    store.selectNode('A');
    store.setEditMode(true);
    expect(get(store).editMode).toBe(true);
    expect(get(store).selection[0]).toEqual({ id: 'A', kind: 'node' });
  });

  // Multi-select tests
  describe('toggleInSelection', () => {
    it('adds a new item when not present', () => {
      const store = createCanvasEditStore();
      store.toggleInSelection({ id: 'A', kind: 'node' });
      expect(get(store).selection).toEqual([{ id: 'A', kind: 'node' }]);
    });

    it('removes an item that is already present', () => {
      const store = createCanvasEditStore();
      store.toggleInSelection({ id: 'A', kind: 'node' });
      store.toggleInSelection({ id: 'A', kind: 'node' });
      expect(get(store).selection).toEqual([]);
    });

    it('accumulates multiple items', () => {
      const store = createCanvasEditStore();
      store.toggleInSelection({ id: 'A', kind: 'node' });
      store.toggleInSelection({ id: 'B', kind: 'node' });
      expect(get(store).selection).toHaveLength(2);
      expect(get(store).selection).toContainEqual({ id: 'A', kind: 'node' });
      expect(get(store).selection).toContainEqual({ id: 'B', kind: 'node' });
    });

    it('removes only the matching item when multiple are selected', () => {
      const store = createCanvasEditStore();
      store.toggleInSelection({ id: 'A', kind: 'node' });
      store.toggleInSelection({ id: 'B', kind: 'node' });
      store.toggleInSelection({ id: 'A', kind: 'node' });
      expect(get(store).selection).toEqual([{ id: 'B', kind: 'node' }]);
    });

    it('distinguishes node and edge items with the same id', () => {
      const store = createCanvasEditStore();
      store.toggleInSelection({ id: 'X', kind: 'node' });
      store.toggleInSelection({ id: 'X', kind: 'edge' });
      expect(get(store).selection).toHaveLength(2);
    });
  });

  it('clearSelection sets to empty array', () => {
    const store = createCanvasEditStore();
    store.toggleInSelection({ id: 'A', kind: 'node' });
    store.toggleInSelection({ id: 'B', kind: 'edge' });
    store.clearSelection();
    expect(get(store).selection).toEqual([]);
  });
});
