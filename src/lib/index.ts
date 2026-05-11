/**
 * mermaid-mini — public library entry.
 *
 * Consumers (Svelte 5 only for now) install via:
 *   "mermaid-mini": "github:wizlijun/mermaid-mini#vX.Y.Z"
 *
 * Then import:
 *   import { CanvasOverlay, EditModeToggle } from 'mermaid-mini/components';
 *   import { getAdapterFor, applyPatches } from 'mermaid-mini/canvasEdit';
 *   import type { DiagramAdapter, CanvasOp } from 'mermaid-mini/canvasEdit';
 */

// Re-export the canvasEdit barrel (pure TS — types, adapters, helpers, store)
export * from './util/canvasEdit';
