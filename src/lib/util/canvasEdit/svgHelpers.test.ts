import { beforeEach, describe, expect, it } from 'vitest';
import { flowchartLikeDom } from './domAdapters/flowchartLikeDom';
import {
  extractEdgeIdFromSvgElement,
  extractNodeIdFromSvgElement,
  findEdgeIdAtPoint,
  findNodeElements
} from './svgHelpers';

describe('extractNodeIdFromSvgElement', () => {
  it('parses flowchart-v2 node id "flowchart-A-0" → "A"', () => {
    const el = document.createElement('div');
    el.id = 'flowchart-A-0';
    expect(extractNodeIdFromSvgElement(el)).toBe('A');
  });

  it('parses ID with hyphens "flowchart-some-node-3"', () => {
    const el = document.createElement('div');
    el.id = 'flowchart-some-node-3';
    expect(extractNodeIdFromSvgElement(el)).toBe('some-node');
  });

  it('parses ID with viewId prefix "graph-1-flowchart-A-0" → "A" (actual mermaid 11 output)', () => {
    const el = document.createElement('div');
    el.id = 'graph-1-flowchart-A-0';
    expect(extractNodeIdFromSvgElement(el)).toBe('A');
  });

  it('returns null when no match', () => {
    const el = document.createElement('div');
    el.id = 'not-a-node-id';
    expect(extractNodeIdFromSvgElement(el)).toBeNull();
  });

  it('returns null when id is empty', () => {
    const el = document.createElement('div');
    expect(extractNodeIdFromSvgElement(el)).toBeNull();
  });
});

describe('findNodeElements', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('returns all .node descendants of the svg root', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <svg>
        <g class="node" id="flowchart-A-0"></g>
        <g class="node" id="flowchart-B-1"></g>
        <g class="edgePath"></g>
      </svg>`;
    document.body.append(root);
    const svg = root.querySelector('svg');
    if (!svg) throw new Error('svg not found');
    const nodes = findNodeElements(svg, flowchartLikeDom);
    expect(nodes.length).toBe(2);
    expect(nodes.map((n) => n.id)).toEqual(['flowchart-A-0', 'flowchart-B-1']);
  });
});

// findEdgeIdAtPoint is imported to verify the export exists; DOM hit-testing in jsdom is unreliable
void findEdgeIdAtPoint;

describe('extractEdgeIdFromSvgElement', () => {
  it('parses mermaid edge id "L_A_B_0" → "A->B#0"', () => {
    const el = document.createElement('g');
    el.id = 'L_A_B_0';
    expect(extractEdgeIdFromSvgElement(el)).toBe('A->B#0');
  });

  it('parses edge id with viewId prefix', () => {
    const el = document.createElement('g');
    el.id = 'graph-1-L_A_B_2';
    expect(extractEdgeIdFromSvgElement(el)).toBe('A->B#2');
  });

  it('returns null when no match', () => {
    const el = document.createElement('g');
    el.id = 'not-an-edge';
    expect(extractEdgeIdFromSvgElement(el)).toBeNull();
  });
});
