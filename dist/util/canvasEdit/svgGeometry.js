export function getNodeBoundingRect(nodeEl) {
    const r = nodeEl.getBoundingClientRect();
    return { height: r.height, left: r.left, top: r.top, width: r.width };
}
export function getEdgeBoundingRect(edgeGroupEl) {
    const r = edgeGroupEl.getBoundingClientRect();
    return { height: r.height, left: r.left, top: r.top, width: r.width };
}
export function getEdgeMidpoint(edgeGroupEl) {
    const r = edgeGroupEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
