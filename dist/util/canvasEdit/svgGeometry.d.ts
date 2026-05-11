export interface ViewportRect {
    height: number;
    left: number;
    top: number;
    width: number;
}
export declare function getNodeBoundingRect(nodeEl: SVGGElement): ViewportRect;
export declare function getEdgeBoundingRect(edgeGroupEl: SVGGElement): ViewportRect;
export declare function getEdgeMidpoint(edgeGroupEl: SVGGElement): {
    x: number;
    y: number;
};
