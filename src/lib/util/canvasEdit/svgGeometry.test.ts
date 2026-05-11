import { beforeEach, describe, expect, it } from 'vitest';
import { getEdgeBoundingRect, getEdgeMidpoint, getNodeBoundingRect } from './svgGeometry';

describe('svgGeometry', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('getNodeBoundingRect returns height/left/top/width', () => {
    const root = document.createElement('div');
    root.innerHTML = `<svg><g class="node" id="flowchart-A-0"></g></svg>`;
    document.body.append(root);
    const nodeEl = root.querySelector<SVGGElement>('g.node');
    if (!nodeEl) throw new Error('test setup failed');
    const rect = getNodeBoundingRect(nodeEl);
    expect(rect).toHaveProperty('height');
    expect(rect).toHaveProperty('left');
    expect(rect).toHaveProperty('top');
    expect(rect).toHaveProperty('width');
  });

  it('getEdgeBoundingRect returns viewport rect', () => {
    const root = document.createElement('div');
    root.innerHTML = `<svg><g class="edgePath" id="L_A_B_0"></g></svg>`;
    document.body.append(root);
    const edgeEl = root.querySelector<SVGGElement>('g.edgePath');
    if (!edgeEl) throw new Error('test setup failed');
    const rect = getEdgeBoundingRect(edgeEl);
    expect(typeof rect.left).toBe('number');
  });

  it('getEdgeMidpoint returns x/y', () => {
    const root = document.createElement('div');
    root.innerHTML = `<svg><g class="edgePath" id="L_A_B_0"></g></svg>`;
    document.body.append(root);
    const edgeEl = root.querySelector<SVGGElement>('g.edgePath');
    if (!edgeEl) throw new Error('test setup failed');
    const mid = getEdgeMidpoint(edgeEl);
    expect(typeof mid.x).toBe('number');
    expect(typeof mid.y).toBe('number');
  });
});
