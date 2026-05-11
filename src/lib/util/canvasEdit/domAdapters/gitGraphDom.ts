import type { DomAdapter } from '../types';

/**
 * DOM hit-testing for mermaid gitGraph diagrams.
 *
 * Mermaid 11 renderer findings (gitGraphRenderer.ts, drawCommitBullet):
 *   - Commits are drawn into g.commit-bullets (no per-commit <g> wrapper).
 *   - Each commit bullet is a direct <circle> (normal/merge/cherry-pick) or
 *     <rect> (highlight type) appended to g.commit-bullets.
 *   - The class string is: "commit <commitId> commit<colorIndex>" — so the
 *     commit's explicit id (or the auto-generated positional id like "c_<N>")
 *     is always the SECOND space-delimited token.
 *   - Edges (arrows between commits and branch lines) are drawn by drawArrows /
 *     drawBranches using <path> and <line> elements with no per-edge id; they
 *     are not useful targets for hit-testing.
 *
 * Limitation: auto-generated ids (c_<lineNo>) are positional — they change if
 * lines are inserted above the commit. Canvas edit should treat commits as
 * "append to active branch" only (via the add-child menu action).
 */
export const gitGraphDom: DomAdapter = {
  edgeSelector: null,
  extractEdgeId() {
    return null;
  },
  extractNodeId(el) {
    // Commits are rendered as direct children of g.commit-bullets (circles/rects).
    // The class list is "commit <id> commit<N>" — extract the second token.
    const target =
      el.closest('circle.commit, rect.commit') ??
      (el.matches('circle.commit, rect.commit') ? el : null);
    if (!target) return null;
    const parts = (target.getAttribute('class') ?? '').trim().split(/\s+/);
    // parts[0] === 'commit', parts[1] === commitId
    return parts[1] ?? null;
  },
  nodeSelector: 'circle.commit, rect.commit'
};
