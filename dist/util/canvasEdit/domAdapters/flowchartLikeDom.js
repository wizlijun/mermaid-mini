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
export const flowchartLikeDom = {
    edgeSelector: 'path.flowchart-link',
    extractEdgeId(el) {
        const id = el.id;
        if (!id)
            return null;
        const m = id.match(/L_(.+?)_(.+?)_(\d+)$/);
        if (!m)
            return null;
        return `${m[1]}->${m[2]}#${m[3]}`;
    },
    extractNodeId(el) {
        const id = el.id;
        if (!id)
            return null;
        // Pattern 1: flowchart `graph-N-flowchart-<id>-<idx>` → return <id>
        let m = id.match(/flowchart-(.+)-\d+$/);
        if (m)
            return m[1];
        // Pattern 2: state diagram `graph-N-state-<id>-<idx>` → return <id>
        m = id.match(/state-(.+)-\d+$/);
        if (m)
            return m[1];
        // Pattern 3: bare `graph-N-<id>` (block, requirement) → return <id>
        m = id.match(/^graph-\d+-(.+)$/);
        if (m)
            return m[1];
        return null;
    },
    nodeSelector: 'g.node'
};
