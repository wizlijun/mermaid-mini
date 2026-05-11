import { writable, type Writable } from 'svelte/store';

export interface SelectionItem {
  id: string;
  kind: 'node' | 'edge';
}

/** @deprecated Use SelectionItem[] instead. Kept for type-level compat where null-checks are in flight. */
export type Selection = SelectionItem | null;

export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';

export interface DragInfo {
  cursorX: number;
  cursorY: number;
  fromAnchorSide: AnchorSide;
  fromNodeId: string;
  hoveredNodeId: string | null;
  selectedEdgeType: string | null;
}

export type DragState = DragInfo | null;

export interface CanvasEditState {
  drag: DragState;
  editMode: boolean;
  selection: SelectionItem[];
}

export type CanvasEditStore = Writable<CanvasEditState> & {
  clearSelection(): void;
  endDrag(): void;
  selectEdge(id: string): void;
  selectNode(id: string): void;
  setDragHoveredNode(id: string | null): void;
  setDragSelectedEdgeType(type: string | null): void;
  setEditMode(on: boolean): void;
  startDrag(init: {
    cursorX: number;
    cursorY: number;
    fromAnchorSide: AnchorSide;
    fromNodeId: string;
  }): void;
  toggleEditMode(): void;
  toggleInSelection(item: SelectionItem): void;
  updateDragCursor(x: number, y: number): void;
};

const initialState: CanvasEditState = {
  drag: null,
  editMode: false,
  selection: []
};

export function createCanvasEditStore(): CanvasEditStore {
  const store = writable<CanvasEditState>(initialState);
  const { update, set, subscribe } = store;
  return {
    clearSelection() {
      update((s) => ({ ...s, selection: [] }));
    },
    endDrag() {
      update((s) => ({ ...s, drag: null }));
    },
    selectEdge(id) {
      update((s) => ({ ...s, selection: [{ id, kind: 'edge' }] }));
    },
    selectNode(id) {
      update((s) => ({ ...s, selection: [{ id, kind: 'node' }] }));
    },
    set,
    setDragHoveredNode(id) {
      update((s) => (s.drag ? { ...s, drag: { ...s.drag, hoveredNodeId: id } } : s));
    },
    setDragSelectedEdgeType(type) {
      update((s) => (s.drag ? { ...s, drag: { ...s.drag, selectedEdgeType: type } } : s));
    },
    setEditMode(on) {
      update((s) =>
        on ? { ...s, editMode: true } : { drag: null, editMode: false, selection: [] }
      );
    },
    startDrag(init) {
      update((s) => ({ ...s, drag: { ...init, hoveredNodeId: null, selectedEdgeType: null } }));
    },
    subscribe,
    toggleEditMode() {
      update((s) =>
        s.editMode ? { drag: null, editMode: false, selection: [] } : { ...s, editMode: true }
      );
    },
    toggleInSelection(item) {
      update((s) => {
        const exists = s.selection.some((i) => i.id === item.id && i.kind === item.kind);
        const selection = exists
          ? s.selection.filter((i) => !(i.id === item.id && i.kind === item.kind))
          : [...s.selection, item];
        return { ...s, selection };
      });
    },
    update,
    updateDragCursor(x, y) {
      update((s) => (s.drag ? { ...s, drag: { ...s.drag, cursorX: x, cursorY: y } } : s));
    }
  };
}

export const canvasEditStore = createCanvasEditStore();
