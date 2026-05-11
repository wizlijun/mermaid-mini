import type { DomAdapter } from '../types';

export const flowchartLikeDom: DomAdapter = {
  nodeSelector: 'g.node',
  edgeSelector: 'path.flowchart-link',
  extractNodeId(el) {
    const id = el.id;
    if (!id) return null;
    const m = id.match(/flowchart-(.+)-\d+$/);
    return m ? m[1] : null;
  },
  extractEdgeId(el) {
    const id = el.id;
    if (!id) return null;
    const m = id.match(/L_(.+?)_(.+?)_(\d+)$/);
    if (!m) return null;
    return `${m[1]}->${m[2]}#${m[3]}`;
  }
};
