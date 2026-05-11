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

export function findEdgeIdAtPoint(
  _svgRoot: Element,
  clientX: number,
  clientY: number
): SVGPathElement | null {
  const elementsAtPoint = document.elementsFromPoint(clientX, clientY);
  for (const el of elementsAtPoint) {
    if (el instanceof SVGPathElement && el.closest('g.edgePath')) {
      return el;
    }
  }
  return null;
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
  const elementsAtPoint = document.elementsFromPoint(clientX, clientY);
  for (const el of elementsAtPoint) {
    if (el instanceof SVGGElement) {
      const nodeGroup = el.closest<SVGGElement>('g.node');
      if (nodeGroup) return extractNodeIdFromSvgElement(nodeGroup);
    }
  }
  return null;
}
