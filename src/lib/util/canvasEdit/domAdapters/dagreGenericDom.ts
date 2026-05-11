import type { DomAdapter } from '../types';

/**
 * DOM hit-testing for mermaid diagrams that render via the generic dagre-style
 * pipeline but use their own internal id scheme (NOT the flowchart `flowchart-X-N`
 * format). Examples observed in mermaid 11:
 *
 *   - mindmap: g.node with id `graph-24-node_0`, `graph-24-node_1`, ...
 *   - kanban:  g.node with id `graph-24-T1`, `graph-24-T2`, ...
 *
 * Generic pattern: strip the `graph-<N>-` prefix; the rest is the user-level
 * node id (synthetic for mindmap, the bracketed card name for kanban, etc.).
 *
 * Edge selection: not supported for these diagram types — edges are positional
 * and/or implicit (mindmap has no explicit edges; kanban only has columns).
 */
export const dagreGenericDom: DomAdapter = {
  edgeSelector: null,
  extractEdgeId() {
    return null;
  },
  extractNodeId(el) {
    const id = el.id;
    if (!id) return null;
    const m = id.match(/^graph-\d+-(.+)$/);
    return m ? m[1] : null;
  },
  nodeSelector: 'g.node'
};
