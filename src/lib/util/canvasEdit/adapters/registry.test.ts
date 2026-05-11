import { describe, expect, it } from 'vitest';
import { getAdapterFor, listSupportedDiagramTypes } from './registry';

describe('adapter registry', () => {
  it('returns flowchart adapter for flowchart-v2', () => {
    const adapter = getAdapterFor('flowchart-v2');
    expect(adapter?.diagramType).toBe('flowchart-v2');
  });

  it('returns undefined for unsupported types', () => {
    expect(getAdapterFor('pie')).toBeUndefined();
    expect(getAdapterFor('gantt')).toBeUndefined();
  });

  it('lists currently supported types', () => {
    const types = listSupportedDiagramTypes();
    expect(types).toContain('flowchart-v2');
  });
});
