import type { DomAdapter } from '../types';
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
export declare const sankeyDom: DomAdapter;
