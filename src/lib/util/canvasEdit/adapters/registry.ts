import type { DiagramAdapter } from '../types';
import { architectureAdapter } from './architecture';
import { blockAdapter } from './block';
import { c4Adapter } from './c4';
import { classAdapter } from './class';
import { erAdapter } from './er';
import { flowchartAdapter } from './flowchart';
import { ganttAdapter } from './gantt';
import { gitGraphAdapter } from './gitGraph';
import { ishikawaAdapter } from './ishikawa';
import { kanbanAdapter } from './kanban';
import { mindmapAdapter } from './mindmap';
import { packetAdapter } from './packet';
import { pieAdapter } from './pie';
import { quadrantChartAdapter } from './quadrantChart';
import { radarAdapter } from './radar';
import { requirementAdapter } from './requirement';
import { sankeyAdapter } from './sankey';
import { sequenceAdapter } from './sequence';
import { stateAdapter } from './state';
import { timelineAdapter } from './timeline';
import { treemapAdapter } from './treemap';
import { treeViewAdapter } from './treeView';
import { userJourneyAdapter } from './userJourney';
import { vennAdapter } from './venn';
import { wardleyAdapter } from './wardley';
import { xychartAdapter } from './xychart';

const ADAPTERS = new Map<string, DiagramAdapter>([
  [architectureAdapter.diagramType, architectureAdapter],
  [blockAdapter.diagramType, blockAdapter],
  [c4Adapter.diagramType, c4Adapter],
  [classAdapter.diagramType, classAdapter],
  [erAdapter.diagramType, erAdapter],
  [flowchartAdapter.diagramType, flowchartAdapter],
  [ganttAdapter.diagramType, ganttAdapter],
  [gitGraphAdapter.diagramType, gitGraphAdapter],
  [ishikawaAdapter.diagramType, ishikawaAdapter],
  [kanbanAdapter.diagramType, kanbanAdapter],
  [mindmapAdapter.diagramType, mindmapAdapter],
  [packetAdapter.diagramType, packetAdapter],
  [pieAdapter.diagramType, pieAdapter],
  [quadrantChartAdapter.diagramType, quadrantChartAdapter],
  [radarAdapter.diagramType, radarAdapter],
  [requirementAdapter.diagramType, requirementAdapter],
  [sankeyAdapter.diagramType, sankeyAdapter],
  [sequenceAdapter.diagramType, sequenceAdapter],
  [stateAdapter.diagramType, stateAdapter],
  [timelineAdapter.diagramType, timelineAdapter],
  [treeViewAdapter.diagramType, treeViewAdapter],
  [treemapAdapter.diagramType, treemapAdapter],
  [userJourneyAdapter.diagramType, userJourneyAdapter],
  [vennAdapter.diagramType, vennAdapter],
  [wardleyAdapter.diagramType, wardleyAdapter],
  [xychartAdapter.diagramType, xychartAdapter]
]);

export function getAdapterFor(diagramType: string): DiagramAdapter | undefined {
  return ADAPTERS.get(diagramType);
}

export function listSupportedDiagramTypes(): string[] {
  return [...ADAPTERS.keys()];
}
