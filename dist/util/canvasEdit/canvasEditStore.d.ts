import { type Writable } from 'svelte/store';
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
export declare function createCanvasEditStore(): CanvasEditStore;
export declare const canvasEditStore: CanvasEditStore;
