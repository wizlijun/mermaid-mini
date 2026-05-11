import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { createCanvasEditStore } from './canvasEditStore';

describe('canvasEditStore', () => {
  it('starts with editMode off and no selection', () => {
    const store = createCanvasEditStore();
    expect(get(store).editMode).toBe(false);
    expect(get(store).selection).toBeNull();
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
    expect(get(store).selection).toEqual({ id: 'A', kind: 'node' });
    store.clearSelection();
    expect(get(store).selection).toBeNull();
  });

  it('selects an edge', () => {
    const store = createCanvasEditStore();
    store.selectEdge('A->B#0');
    expect(get(store).selection).toEqual({ id: 'A->B#0', kind: 'edge' });
  });

  it('setting selection replaces previous selection', () => {
    const store = createCanvasEditStore();
    store.selectNode('A');
    store.selectNode('B');
    expect(get(store).selection).toEqual({ id: 'B', kind: 'node' });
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

  it('disabling editMode clears selection and drag', () => {
    const store = createCanvasEditStore();
    store.toggleEditMode();
    store.selectNode('A');
    store.startDrag({ cursorX: 0, cursorY: 0, fromAnchorSide: 'right', fromNodeId: 'A' });
    store.toggleEditMode();
    expect(get(store).selection).toBeNull();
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
    expect(get(store).selection).toBeNull();
    expect(get(store).drag).toBeNull();
  });

  it('setEditMode(true) does not affect selection or drag', () => {
    const store = createCanvasEditStore();
    store.toggleEditMode();
    store.selectNode('A');
    store.setEditMode(true);
    expect(get(store).editMode).toBe(true);
    expect(get(store).selection).toEqual({ id: 'A', kind: 'node' });
  });
});
