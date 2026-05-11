import type { DiagramAdapter } from '../types';
import { flowchartAdapter } from './flowchart';

const ADAPTERS = new Map<string, DiagramAdapter>([
  [flowchartAdapter.diagramType, flowchartAdapter]
]);

export function getAdapterFor(diagramType: string): DiagramAdapter | undefined {
  return ADAPTERS.get(diagramType);
}

export function listSupportedDiagramTypes(): string[] {
  return [...ADAPTERS.keys()];
}
