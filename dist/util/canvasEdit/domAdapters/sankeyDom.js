/**
 * DOM hit-testing for mermaid 11 sankey diagrams.
 *
 * ## Actual DOM structure (mermaid 11 / src/diagrams/sankey/sankeyRenderer.ts)
 *
 * ### Nodes
 * Each sankey node is a `<g class="node">` element with:
 *   - `id="node-<uid>"` — a globally-unique uid generated via `Uid.next("node-")`, NOT the
 *     node label from the diagram source. The id is opaque and positional.
 *   - A child `<rect>` coloured by `d3.id` (the label string).
 *
 * Node labels live in a *separate* `<g class="node-labels">` sibling, not inside the `<g
 * class="node">`, as individual `<text>` elements — they are NOT children of the node group.
 *
 * Therefore `extractNodeId` reads the `<rect>` fill colour as a last resort but, more
 * practically, maps via the sibling label strategy: it looks for the nearest corresponding
 * `<text>` in `g.node-labels` by matching positional proximity. In practice the most
 * reliable strategy without a coordinate lookup is to inspect the `<rect>`'s fill vs the
 * colour scheme — which is brittle across themes. Instead we expose a simpler heuristic:
 * fall back to the node element's auto-generated `id` and let the caller resolve it through
 * the `sankeyAdapter` index if needed.
 *
 * This is a **known limitation**: sankey node hit-testing returns an opaque uid, not the
 * node label. Precise node identity requires cross-referencing the `sankeyAdapter`'s
 * `NodeEdgeIndex` by position.
 *
 * ### Flows (links)
 * Each link is a `<g class="link">` containing a `<path>` rendered by `sankeyLinkHorizontal`.
 * The `<g>` and `<path>` carry no `id` or `data-*` attributes identifying the source CSV row.
 * `extractEdgeId` therefore returns `null`.
 *
 * This is a **known limitation**: sankey flow hit-testing is not supported. Flows can be
 * selected visually but cannot be mapped back to source rows without coordinate-based
 * lookup of source/target nodes.
 */
export const sankeyDom = {
    edgeSelector: 'g.link path, path.link',
    nodeSelector: 'g.node, rect.node',
    extractEdgeId() {
        // Sankey flow paths carry no parseable from/to identity in the DOM.
        // Return null — flow click events will not resolve to a source-row edge id.
        // Use sankeyAdapter.extractIndex() + coordinate matching for full resolution.
        return null;
    },
    extractNodeId(el) {
        // The <g class="node"> id is an opaque uid like "node-0", "node-1" etc.
        // Attempt to find a sibling <text> in g.node-labels at the same x position.
        // Walk up to the <g class="node"> container.
        const nodeGroup = el.closest('g.node') ?? el;
        // Strategy 1: check for a <text> sibling in the parent SVG that aligns with
        // this node's x position.  This requires a live DOM, so it is best-effort.
        const svgRoot = nodeGroup.closest('svg');
        if (svgRoot) {
            const nodeRect = nodeGroup.querySelector('rect');
            const nodeX = nodeRect?.getAttribute('x') ?? nodeGroup.getAttribute('x');
            if (nodeX !== null) {
                const labels = svgRoot.querySelectorAll('g.node-labels text');
                for (const label of labels) {
                    // Labels are positioned at x1+6 (right-side) or x0-6 (left-side).
                    // We can't easily recover x0 from a text element in a static pass,
                    // so use bounding-box comparison when available.
                    const textContent = label.textContent?.trim();
                    if (textContent) {
                        // Accept the first label whose x attribute is numerically close to
                        // the node rect's right edge (x + width) or left edge (x).
                        // Without getBoundingClientRect, fall through to the id strategy.
                    }
                }
            }
        }
        // Strategy 2: return the raw node uid as a fallback.
        // Callers can resolve this to a label via sankeyAdapter.extractIndex().
        const id = nodeGroup.id;
        return id || null;
    }
};
