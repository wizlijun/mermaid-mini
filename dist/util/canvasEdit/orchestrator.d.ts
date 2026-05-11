import type { DiagramAdapter } from './types';
export interface HandleDragReleaseArgs {
    adapter: DiagramAdapter;
    dropTargetNodeId: string | null;
    fromNodeId: string;
    onError?: (err: Error) => void;
    selectedEdgeType?: string | null;
    source: string;
    updateCode: (newSource: string) => void;
}
export declare function handleDragRelease(args: HandleDragReleaseArgs): void;
