import { describe, expect, it } from 'vitest';
import { getAdapterFor, listSupportedDiagramTypes } from './registry';

describe('adapter registry', () => {
  it('returns flowchart adapter for flowchart-v2', () => {
    const adapter = getAdapterFor('flowchart-v2');
    expect(adapter?.diagramType).toBe('flowchart-v2');
  });

  it('returns class adapter for classDiagram', () => {
    expect(getAdapterFor('classDiagram')?.diagramType).toBe('classDiagram');
  });

  it('returns state adapter for stateDiagram', () => {
    expect(getAdapterFor('stateDiagram')?.diagramType).toBe('stateDiagram');
  });

  it('returns er adapter for erDiagram', () => {
    expect(getAdapterFor('erDiagram')?.diagramType).toBe('erDiagram');
  });

  it('returns undefined for unsupported types', () => {
    expect(getAdapterFor('pie')).toBeUndefined();
    expect(getAdapterFor('gantt')).toBeUndefined();
  });

  it('lists all 8 supported types', () => {
    const types = listSupportedDiagramTypes();
    expect(types).toContain('flowchart-v2');
    expect(types).toContain('classDiagram');
    expect(types).toContain('stateDiagram');
    expect(types).toContain('erDiagram');
    expect(types).toContain('c4');
    expect(types).toContain('architecture');
    expect(types).toContain('block');
    expect(types).toContain('requirement');
    expect(types).toHaveLength(8);
  });

  it('returns c4 adapter for c4', () => {
    expect(getAdapterFor('c4')?.diagramType).toBe('c4');
  });

  it('returns architecture adapter for architecture', () => {
    expect(getAdapterFor('architecture')?.diagramType).toBe('architecture');
  });

  it('returns block adapter for block', () => {
    expect(getAdapterFor('block')?.diagramType).toBe('block');
  });

  it('returns requirement adapter for requirement', () => {
    expect(getAdapterFor('requirement')?.diagramType).toBe('requirement');
  });
});
