import type { DomAdapter } from './types';
/**
 * @deprecated Use `dom.extractNodeId(el)` from a DomAdapter instead.
 * Kept as a thin wrapper around flowchartLikeDom for backwards compatibility.
 */
export declare function extractNodeIdFromSvgElement(el: Element): string | null;
/**
 * @deprecated Use `dom.extractEdgeId(el)` from a DomAdapter instead.
 * Kept as a thin wrapper around flowchartLikeDom for backwards compatibility.
 */
export declare function extractEdgeIdFromSvgElement(el: Element): string | null;
export declare function findNodeElements(svgRoot: SVGSVGElement | Element, dom: DomAdapter): SVGGElement[];
export declare function findEdgeIdAtPoint(svgRoot: Element, clientX: number, clientY: number, dom: DomAdapter): string | null;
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
    rect: {
        height: number;
        left: number;
        top: number;
        width: number;
    };
    text: string;
}
export declare function findTextAtPoint(clientX: number, clientY: number): TextElementHit | null;
export interface AnchorPosition {
    side: 'top' | 'right' | 'bottom' | 'left';
    x: number;
    y: number;
}
export declare function getNodeAnchors(nodeEl: SVGGElement): AnchorPosition[];
export declare function findNodeIdAtPoint(_svgRoot: Element, clientX: number, clientY: number, dom: DomAdapter): string | null;
