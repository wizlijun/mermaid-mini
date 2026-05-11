import type { DiagramAdapter } from '../types';
import { classAdapter } from './class';
import { erAdapter } from './er';
import { flowchartAdapter } from './flowchart';
import { stateAdapter } from './state';

const ADAPTERS = new Map<string, DiagramAdapter>([
  [classAdapter.diagramType, classAdapter],
  [erAdapter.diagramType, erAdapter],
  [flowchartAdapter.diagramType, flowchartAdapter],
  [stateAdapter.diagramType, stateAdapter]
]);

export function getAdapterFor(diagramType: string): DiagramAdapter | undefined {
  return ADAPTERS.get(diagramType);
}

export function listSupportedDiagramTypes(): string[] {
  return [...ADAPTERS.keys()];
}
