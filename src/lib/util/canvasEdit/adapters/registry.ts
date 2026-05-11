import type { DiagramAdapter } from '../types';
import { architectureAdapter } from './architecture';
import { blockAdapter } from './block';
import { c4Adapter } from './c4';
import { classAdapter } from './class';
import { erAdapter } from './er';
import { flowchartAdapter } from './flowchart';
import { requirementAdapter } from './requirement';
import { sankeyAdapter } from './sankey';
import { sequenceAdapter } from './sequence';
import { stateAdapter } from './state';

const ADAPTERS = new Map<string, DiagramAdapter>([
  [architectureAdapter.diagramType, architectureAdapter],
  [blockAdapter.diagramType, blockAdapter],
  [c4Adapter.diagramType, c4Adapter],
  [classAdapter.diagramType, classAdapter],
  [erAdapter.diagramType, erAdapter],
  [flowchartAdapter.diagramType, flowchartAdapter],
  [requirementAdapter.diagramType, requirementAdapter],
  [sankeyAdapter.diagramType, sankeyAdapter],
  [sequenceAdapter.diagramType, sequenceAdapter],
  [stateAdapter.diagramType, stateAdapter]
]);

export function getAdapterFor(diagramType: string): DiagramAdapter | undefined {
  return ADAPTERS.get(diagramType);
}

export function listSupportedDiagramTypes(): string[] {
  return [...ADAPTERS.keys()];
}
