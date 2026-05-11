import type { DomAdapter } from './types';
import { flowchartLikeDom } from './domAdapters/flowchartLikeDom';

/**
 * @deprecated Use `dom.extractNodeId(el)` from a DomAdapter instead.
 * Kept as a thin wrapper around flowchartLikeDom for backwards compatibility.
 */
export function extractNodeIdFromSvgElement(el: Element): string | null {
  return flowchartLikeDom.extractNodeId(el);
}

/**
 * @deprecated Use `dom.extractEdgeId(el)` from a DomAdapter instead.
 * Kept as a thin wrapper around flowchartLikeDom for backwards compatibility.
 */
export function extractEdgeIdFromSvgElement(el: Element): string | null {
  return flowchartLikeDom.extractEdgeId(el);
}

export function findNodeElements(svgRoot: SVGSVGElement | Element, dom: DomAdapter): SVGGElement[] {
  return [...svgRoot.querySelectorAll<SVGGElement>(dom.nodeSelector)];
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
  clientY: number,
  dom: DomAdapter
): string | null {
  if (!dom.edgeSelector) return null;

  const elementsAtPoint = document.elementsFromPoint(clientX, clientY);

  // 1) Direct hit on edge element or walk up to edge ancestor
  for (const el of elementsAtPoint) {
    if (el.matches?.(dom.edgeSelector)) {
      const id = dom.extractEdgeId(el);
      if (id) return id;
    }
    const edgeAncestor = el.closest?.(dom.edgeSelector);
    if (edgeAncestor) {
      const id = dom.extractEdgeId(edgeAncestor);
      if (id) return id;
    }
  }

  // 2) Proximity fallback (only for path edges — skip for other shapes)
  const paths = svgRoot.querySelectorAll<SVGPathElement>(dom.edgeSelector);
  let bestId: string | null = null;
  let bestDist = EDGE_HIT_TOLERANCE_PX;
  for (const path of paths) {
    if (!(path instanceof SVGPathElement)) continue;
    const dist = distanceFromPointToPath(path, clientX, clientY);
    if (dist < bestDist) {
      const id = dom.extractEdgeId(path);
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

/**
 * Find the visible text content of the SVG element at a viewport point.
 * Looks for <text>, <tspan>, or HTML <span>/<div>/<p> inside a <foreignObject>.
 * Returns the trimmed text plus a ViewportRect of the element's bounding box.
 *
 * Used as a fallback when adapter-specific node id extraction returns null —
 * lets the user click any visible label to edit it via plain string-replace.
 */
export interface TextElementHit {
  element: Element;
  rect: { height: number; left: number; top: number; width: number };
  text: string;
}

export function findTextAtPoint(clientX: number, clientY: number): TextElementHit | null {
  const candidates = document.elementsFromPoint(clientX, clientY);
  for (const el of candidates) {
    // SVG text element
    if (el.tagName === 'text' || el.tagName === 'tspan') {
      const text = el.textContent?.trim();
      if (text) {
        const r = el.getBoundingClientRect();
        return {
          element: el,
          rect: { height: r.height, left: r.left, top: r.top, width: r.width },
          text
        };
      }
    }
    // HTML inside foreignObject (flowchart-style labels)
    if (el instanceof HTMLElement && el.closest('foreignObject')) {
      const text = el.textContent?.trim();
      if (text && text.length < 200) {
        const r = el.getBoundingClientRect();
        return {
          element: el,
          rect: { height: r.height, left: r.left, top: r.top, width: r.width },
          text
        };
      }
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
  clientY: number,
  dom: DomAdapter
): string | null {
  // Mermaid nodes contain a <foreignObject> with HTML (<div><span><p>) for the
  // label. elementsFromPoint returns those leaf nodes, not the wrapping
  // <g class="node">. So instead of filtering by element type, walk up from
  // every returned element and take the first that has a g.node ancestor.
  const elementsAtPoint = document.elementsFromPoint(clientX, clientY);
  for (const el of elementsAtPoint) {
    const nodeGroup = el.closest?.(dom.nodeSelector);
    if (nodeGroup) return dom.extractNodeId(nodeGroup);
  }
  return null;
}
