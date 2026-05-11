import type { DomAdapter } from '../types';

/**
 * Null DomAdapter for diagrams where canvas hit-testing is not applicable.
 *
 * Returns no nodes or edges, so:
 *   - Edit mode button activates (the adapter is registered for source ops)
 *   - But no anchors render (findNodeElements returns an empty NodeList)
 *   - Clicking or dragging the canvas does nothing
 *
 * Use this for: pie, radar, xychart, quadrantChart, packet, venn, gantt,
 * timeline, userJourney, treemap, and other diagrams whose editing model is
 * "edit via textarea + source-level menu actions" with no interactive canvas
 * elements to attach anchors to.
 *
 * `:not(*)` is a valid CSS selector that matches no elements and is
 * intentional — it signals "this diagram intentionally has no hit-targets".
 */
export const noopDom: DomAdapter = {
  edgeSelector: null,
  extractEdgeId() {
    return null;
  },
  extractNodeId() {
    return null;
  },
  nodeSelector: ':not(*)'
};
