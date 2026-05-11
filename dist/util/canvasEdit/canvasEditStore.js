import { writable } from 'svelte/store';
const initialState = {
    drag: null,
    editMode: false,
    selection: []
};
export function createCanvasEditStore() {
    const store = writable(initialState);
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
            update((s) => on ? { ...s, editMode: true } : { drag: null, editMode: false, selection: [] });
        },
        startDrag(init) {
            update((s) => ({ ...s, drag: { ...init, hoveredNodeId: null, selectedEdgeType: null } }));
        },
        subscribe,
        toggleEditMode() {
            update((s) => s.editMode ? { drag: null, editMode: false, selection: [] } : { ...s, editMode: true });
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
