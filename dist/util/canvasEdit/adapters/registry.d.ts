import type { DiagramAdapter } from '../types';
export declare function getAdapterFor(diagramType: string): DiagramAdapter | undefined;
export declare function listSupportedDiagramTypes(): string[];
