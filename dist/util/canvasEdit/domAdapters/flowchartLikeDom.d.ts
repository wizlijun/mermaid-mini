import type { DomAdapter } from '../types';
/**
 * DOM hit-testing for the dagre-style mermaid renderer family. Tries multiple
 * id patterns observed across diagram types in mermaid 11:
 *
 *   flowchart : `graph-N-flowchart-<id>-<idx>`
 *   state     : `graph-N-state-<id>-<idx>`
 *   block     : `graph-N-<id>` (no inner suffix)
 *   requirement: `graph-N-<id>`
 *   mindmap   : `graph-N-node_<idx>` (via dagreGenericDom typically)
 *
 * Edge detection only handles flowchart's `path.flowchart-link` paths with
 * `L_<from>_<to>_<idx>` ids. Other diagram types either don't use this edge
 * shape or don't carry parseable identity; for those, drop to noopDom.
 */
export declare const flowchartLikeDom: DomAdapter;
