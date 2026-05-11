/**
 * Mermaid 11.x flowchart-v2 emits node group elements with ids like
 *   "{viewId}-flowchart-{nodeId}-{index}"
 * where {viewId} is e.g. "graph-1" (from uniqueID('graph-')) and may be absent
 * in some configurations. Extract the user-level {nodeId}.
 */
export function extractNodeIdFromSvgElement(el: Element): string | null {
  const id = el.id;
  if (!id) return null;
  const m = id.match(/flowchart-(.+)-\d+$/);
  return m ? m[1] : null;
}

export function findNodeElements(svgRoot: SVGSVGElement | Element): SVGGElement[] {
  return [...svgRoot.querySelectorAll<SVGGElement>('g.node')];
}

export function extractEdgeIdFromSvgElement(el: Element): string | null {
  const id = el.id;
  if (!id) return null;
  const m = id.match(/L_(.+?)_(.+?)_(\d+)$/);
  if (!m) return null;
  return `${m[1]}->${m[2]}#${m[3]}`;
}

/**
 * Hit-test radius (px) for the proximity fallback — edges are 1–2 px wide
 * so pixel-perfect clicks are hostile UX, but too generous a value steals
 * clicks from empty space and adjacent nodes. 12 covers near-line clicks
 * comfortably; edge-label clicks resolve via the dedicated g.edgeLabel
 * walk-up in step 2.
 */
const EDGE_HIT_TOLERANCE_PX = 12;

export function findEdgeIdAtPoint(
  svgRoot: Element,
  clientX: number,
  clientY: number
): string | null {
  const elementsAtPoint = document.elementsFromPoint(clientX, clientY);

  // 1) Direct hit on a bare <path class="flowchart-link"> (mermaid 11).
  for (const el of elementsAtPoint) {
    if (el instanceof SVGPathElement && el.classList.contains('flowchart-link')) {
      const directId = extractEdgeIdFromSvgElement(el);
      if (directId) return directId;
    }
    const edgeGroup = el.closest?.('g.edgePath');
    if (edgeGroup) {
      const id = extractEdgeIdFromSvgElement(edgeGroup);
      if (id) return id;
    }
  }

  // 2) Direct hit on an edge label <g class="edgeLabel"> — labels are
  //    positioned at the edge midpoint with id like "L_A_B_0_lbl" or carry
  //    the user-level edge id on a child.
  for (const el of elementsAtPoint) {
    const label = el.closest?.('g.edgeLabel, .edgeLabel');
    if (label) {
      const id = extractEdgeIdFromSvgElement(label);
      if (id) return id;
    }
  }

  // 3) Proximity fallback: among all flowchart-link paths in this SVG, return
  //    the one whose nearest point is within EDGE_HIT_TOLERANCE_PX of the cursor.
  let bestId: string | null = null;
  let bestDist = EDGE_HIT_TOLERANCE_PX;
  const paths = svgRoot.querySelectorAll<SVGPathElement>('path.flowchart-link');
  for (const path of paths) {
    const dist = distanceFromPointToPath(path, clientX, clientY);
    if (dist < bestDist) {
      const id = extractEdgeIdFromSvgElement(path);
      if (id) {
        bestId = id;
        bestDist = dist;
      }
    }
  }
  return bestId;
}

/**
 * Approximate distance from a viewport point to an SVG path by sampling
 * points along the path's length. Returns Infinity if the path has no length.
 */
function distanceFromPointToPath(path: SVGPathElement, clientX: number, clientY: number): number {
  const totalLength = path.getTotalLength?.() ?? 0;
  if (totalLength === 0) return Infinity;
  const ctm = path.getScreenCTM();
  if (!ctm) return Infinity;
  const SAMPLES = 32;
  let minDist = Infinity;
  for (let i = 0; i <= SAMPLES; i++) {
    const p = path.getPointAtLength((totalLength * i) / SAMPLES);
    const screen = p.matrixTransform(ctm);
    const dx = screen.x - clientX;
    const dy = screen.y - clientY;
    const d = Math.hypot(dx, dy);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export interface AnchorPosition {
  side: 'top' | 'right' | 'bottom' | 'left';
  x: number;
  y: number;
}

export function getNodeAnchors(nodeEl: SVGGElement): AnchorPosition[] {
  const rect = nodeEl.getBoundingClientRect();
  return [
    { side: 'top', x: rect.left + rect.width / 2, y: rect.top },
    { side: 'right', x: rect.right, y: rect.top + rect.height / 2 },
    { side: 'bottom', x: rect.left + rect.width / 2, y: rect.bottom },
    { side: 'left', x: rect.left, y: rect.top + rect.height / 2 }
  ];
}

export function findNodeIdAtPoint(
  _svgRoot: Element,
  clientX: number,
  clientY: number
): string | null {
  // Mermaid nodes contain a <foreignObject> with HTML (<div><span><p>) for the
  // label. elementsFromPoint returns those leaf nodes, not the wrapping
  // <g class="node">. So instead of filtering by element type, walk up from
  // every returned element and take the first that has a g.node ancestor.
  const elementsAtPoint = document.elementsFromPoint(clientX, clientY);
  for (const el of elementsAtPoint) {
    const nodeGroup = el.closest?.('g.node');
    if (nodeGroup) return extractNodeIdFromSvgElement(nodeGroup);
  }
  return null;
}
