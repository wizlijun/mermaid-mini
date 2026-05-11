import type { DomAdapter } from '../types';

/**
 * DOM hit-testing for mermaid wardley maps.
 *
 * Mermaid 11 renderer findings (wardleyRenderer.ts, draw30):
 *   - All nodes are rendered as: g.wardley-node (optionally g.wardley-node--<className>)
 *     inside a parent g.wardley-nodes group.
 *   - Each node g contains a child text.wardley-node-label whose .textContent is
 *     node.label — which equals the component name declared in source
 *     (e.g. `component cup of tea [0.7, 0.69]` → label = "cup of tea").
 *     That label is also the node id used by wardleyAdapter.
 *   - The renderer sets NO data-id / id attribute on the node <g>; the only
 *     machine-readable identity is the label text.
 *   - Links are bare <line class="wardley-link"> elements (optionally
 *     wardley-link--dashed) inside g.wardley-links.  They carry no from/to id
 *     attributes, so edge hit-testing is unsupported.
 */
export const wardleyDom: DomAdapter = {
  edgeSelector: 'line.wardley-link',
  extractEdgeId() {
    // Wardley link lines carry no from/to attributes in the DOM — return null
    return null;
  },
  extractNodeId(el) {
    // Walk up to the nearest g.wardley-node, then read its label child.
    const nodeEl = el.closest('g.wardley-node') ?? (el.matches('g.wardley-node') ? el : null);
    if (!nodeEl) return null;
    const textEl = nodeEl.querySelector('text.wardley-node-label');
    return textEl?.textContent?.trim() ?? null;
  },
  nodeSelector: 'g.wardley-node'
};
