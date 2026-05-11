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

  it('lists all 4 supported types', () => {
    const types = listSupportedDiagramTypes();
    expect(types).toContain('flowchart-v2');
    expect(types).toContain('classDiagram');
    expect(types).toContain('stateDiagram');
    expect(types).toContain('erDiagram');
    expect(types).toHaveLength(4);
  });
});
