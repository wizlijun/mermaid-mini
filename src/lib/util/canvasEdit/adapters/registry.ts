import type { DiagramAdapter } from '../types';
import { architectureAdapter } from './architecture';
import { blockAdapter } from './block';
import { c4Adapter } from './c4';
import { classAdapter } from './class';
import { erAdapter } from './er';
import { flowchartAdapter } from './flowchart';
import { ishikawaAdapter } from './ishikawa';
import { mindmapAdapter } from './mindmap';
import { requirementAdapter } from './requirement';
import { sankeyAdapter } from './sankey';
import { sequenceAdapter } from './sequence';
import { stateAdapter } from './state';
import { timelineAdapter } from './timeline';
import { treemapAdapter } from './treemap';
import { treeViewAdapter } from './treeView';
import { userJourneyAdapter } from './userJourney';

const ADAPTERS = new Map<string, DiagramAdapter>([
  [architectureAdapter.diagramType, architectureAdapter],
  [blockAdapter.diagramType, blockAdapter],
  [c4Adapter.diagramType, c4Adapter],
  [classAdapter.diagramType, classAdapter],
  [erAdapter.diagramType, erAdapter],
  [flowchartAdapter.diagramType, flowchartAdapter],
  [ishikawaAdapter.diagramType, ishikawaAdapter],
  [mindmapAdapter.diagramType, mindmapAdapter],
  [requirementAdapter.diagramType, requirementAdapter],
  [sankeyAdapter.diagramType, sankeyAdapter],
  [sequenceAdapter.diagramType, sequenceAdapter],
  [stateAdapter.diagramType, stateAdapter],
  [timelineAdapter.diagramType, timelineAdapter],
  [treeViewAdapter.diagramType, treeViewAdapter],
  [treemapAdapter.diagramType, treemapAdapter],
  [userJourneyAdapter.diagramType, userJourneyAdapter]
]);

export function getAdapterFor(diagramType: string): DiagramAdapter | undefined {
  return ADAPTERS.get(diagramType);
}

export function listSupportedDiagramTypes(): string[] {
  return [...ADAPTERS.keys()];
}
