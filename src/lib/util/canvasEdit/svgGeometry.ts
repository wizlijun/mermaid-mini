export interface ViewportRect {
  height: number;
  left: number;
  top: number;
  width: number;
}

export function getNodeBoundingRect(nodeEl: SVGGElement): ViewportRect {
  const r = nodeEl.getBoundingClientRect();
  return { height: r.height, left: r.left, top: r.top, width: r.width };
}

export function getEdgeBoundingRect(edgeGroupEl: SVGGElement): ViewportRect {
  const r = edgeGroupEl.getBoundingClientRect();
  return { height: r.height, left: r.left, top: r.top, width: r.width };
}

export function getEdgeMidpoint(edgeGroupEl: SVGGElement): { x: number; y: number } {
  const r = edgeGroupEl.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
