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

  it('returns undefined for genuinely unsupported types', () => {
    expect(getAdapterFor('nonExistentDiagramType')).toBeUndefined();
  });

  it('lists all 26 supported types', () => {
    const types = listSupportedDiagramTypes();
    for (const t of [
      'architecture',
      'block',
      'c4',
      'classDiagram',
      'erDiagram',
      'flowchart-v2',
      'gantt',
      'gitGraph',
      'ishikawa',
      'journey',
      'kanban',
      'mindmap',
      'packet',
      'pie',
      'quadrantChart',
      'radar',
      'requirement',
      'sankey',
      'sequenceDiagram',
      'stateDiagram',
      'timeline',
      'treeView',
      'treemap',
      'venn',
      'wardley',
      'xychart'
    ]) {
      expect(types).toContain(t);
    }
    expect(types).toHaveLength(26);
  });

  it('returns pie adapter', () => {
    expect(getAdapterFor('pie')?.diagramType).toBe('pie');
  });
  it('returns radar adapter', () => {
    expect(getAdapterFor('radar')?.diagramType).toBe('radar');
  });
  it('returns quadrantChart adapter', () => {
    expect(getAdapterFor('quadrantChart')?.diagramType).toBe('quadrantChart');
  });
  it('returns xychart adapter', () => {
    expect(getAdapterFor('xychart')?.diagramType).toBe('xychart');
  });
  it('returns packet adapter', () => {
    expect(getAdapterFor('packet')?.diagramType).toBe('packet');
  });
  it('returns venn adapter', () => {
    expect(getAdapterFor('venn')?.diagramType).toBe('venn');
  });
  it('returns wardley adapter', () => {
    expect(getAdapterFor('wardley')?.diagramType).toBe('wardley');
  });

  it('returns mindmap adapter', () => {
    expect(getAdapterFor('mindmap')?.diagramType).toBe('mindmap');
  });
  it('returns timeline adapter', () => {
    expect(getAdapterFor('timeline')?.diagramType).toBe('timeline');
  });
  it('returns treemap adapter', () => {
    expect(getAdapterFor('treemap')?.diagramType).toBe('treemap');
  });
  it('returns treeView adapter', () => {
    expect(getAdapterFor('treeView')?.diagramType).toBe('treeView');
  });
  it('returns ishikawa adapter', () => {
    expect(getAdapterFor('ishikawa')?.diagramType).toBe('ishikawa');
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

  it('returns sequence adapter', () => {
    expect(getAdapterFor('sequenceDiagram')?.diagramType).toBe('sequenceDiagram');
  });

  it('returns sankey adapter', () => {
    expect(getAdapterFor('sankey')?.diagramType).toBe('sankey');
  });

  it('returns gantt adapter', () => {
    expect(getAdapterFor('gantt')?.diagramType).toBe('gantt');
  });

  it('returns gitGraph adapter', () => {
    expect(getAdapterFor('gitGraph')?.diagramType).toBe('gitGraph');
  });

  it('returns kanban adapter', () => {
    expect(getAdapterFor('kanban')?.diagramType).toBe('kanban');
  });

  it('returns user-journey adapter', () => {
    expect(getAdapterFor('journey')?.diagramType).toBe('journey');
  });
});
