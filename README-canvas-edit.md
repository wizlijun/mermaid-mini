# mermaid-mini (canvas-edit fork)

A fork of [mermaid-live-editor](https://github.com/mermaid-js/mermaid-live-editor) with an additional **canvas-edit** module that lets users edit mermaid diagrams directly on the rendered SVG (drag nodes, double-click labels, etc.) for 26 diagram types.

## Status

This is **also a Svelte 5 component library** — other Svelte 5 / SvelteKit applications can install it as a dependency to get the canvas-edit UI plus the source-patching engine.

## Installation in your app (consumer side)

In your consumer app's `package.json`:

```json
{
  "dependencies": {
    "mermaid-mini": "github:wizlijun/mermaid-mini#v11.14.0-mdeditor.1",
    "mermaid": "^11.14.0",
    "svelte": "^5.0.0"
  }
}
```

Then:

```bash
pnpm install
```

`pnpm` will clone the repo at the tag, run our `prepare` script (which calls `svelte-kit sync && svelte-package`), and the built library lands in `node_modules/mermaid-mini/dist/`.

### Tailwind setup (consumer side)

Our components use Tailwind 4 utility classes. In your consumer's `tailwind.config` / `app.css`:

```css
@import 'tailwindcss';

/* scan our library for Tailwind classes */
@source '../node_modules/mermaid-mini/dist';
```

(For Tailwind 3 with content scan: add `"./node_modules/mermaid-mini/dist/**/*.{svelte,js,ts}"` to `content`.)

### Optional dependency

Components that surface toast errors use `svelte-sonner`. Install it if you want the toast UX:

```bash
pnpm add svelte-sonner
```

If you don't, the toast call becomes a no-op (does nothing visible).

## Usage

### 1. Wrap your mermaid `<svg>` with `CanvasOverlay`

```svelte
<script lang="ts">
  import { CanvasOverlay, EditModeToggle } from 'mermaid-mini/components';
  import { getAdapterFor, applyPatches } from 'mermaid-mini/canvasEdit';
  import mermaid from 'mermaid';
  import { onMount } from 'svelte';

  let source = $state('flowchart TD\n  A --> B\n  B --> C');
  let svgRoot: SVGSVGElement | null = $state(null);
  let diagramType = $state('flowchart-v2');
  let mermaidContainer: HTMLDivElement;

  let adapter = $derived(getAdapterFor(diagramType) ?? null);
  let canEdit = $derived(adapter !== null);

  async function rerender(code: string) {
    const id = 'mermaid-' + Date.now();
    const { svg, diagramType: dt } = await mermaid.render(id, code);
    mermaidContainer.innerHTML = svg;
    svgRoot = mermaidContainer.querySelector('svg');
    diagramType = dt;
  }

  $effect(() => {
    rerender(source);
  });
</script>

<EditModeToggle disabled={!canEdit} />

<div class="relative h-full w-full">
  <div bind:this={mermaidContainer} class="h-full w-full"></div>
  <CanvasOverlay {svgRoot} {adapter} {source} onUpdateCode={(next) => (source = next)} />
</div>
```

That's it. The `CanvasOverlay` reads the active adapter for the current diagram type, attaches anchors / click handlers to the rendered SVG, and produces source-code patches that you echo back via `onUpdateCode`.

### 2. Pure source-code API (no UI)

If you only need the source-patching engine (for example, building your own UI or running code-mod operations server-side):

```ts
import { getAdapterFor, applyPatches } from 'mermaid-mini/canvasEdit';
import type { CanvasOp } from 'mermaid-mini/canvasEdit';

const adapter = getAdapterFor('flowchart-v2');
if (!adapter) throw new Error('No adapter for diagram type');

const source = 'flowchart TD\n  A --> B';
const op: CanvasOp = {
  type: 'createNodeAndEdge',
  fromId: 'B',
  newNodeId: 'C',
  newNodeLabel: 'New',
  newNodeShape: 'rect'
};

const patches = adapter.buildPatch(source, op);
const newSource = applyPatches(source, patches);
// 'flowchart TD\n  A --> B\n  B --> C[New]\n'
```

## Supported diagram types

26 total (full mermaid 11 coverage). Canvas interaction quality varies by type:

| Tier         | Interaction                                                                                                 | Diagram types                                                                                      |
| ------------ | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Full**     | Click select, anchors, drag-to-connect, menus                                                               | flowchart, classDiagram, state, er, block, requirement, mindmap, kanban                            |
| **Partial**  | Visible-text double-click edit only (mermaid doesn't expose node-level DOM)                                 | c4, architecture, ishikawa, journey, gantt, treemap, timeline, sequence, sankey, wardley, gitGraph |
| **Data-viz** | Same double-click-text fallback (pie's percentage maps back to the source value via `interpretClickedText`) | pie, radar, quadrantChart, xychart, packet, venn, treeView                                         |

## Releasing a new version (fork maintainer side)

1. Bump `version` in `package.json` to `v11.14.0-mdeditor.X`
2. Commit the bump
3. Tag: `git tag v11.14.0-mdeditor.X && git push --tags`
4. Consumer updates the tag in their package.json and runs `pnpm install`

The `prepare` script (already in `package.json`) automatically runs `svelte-kit sync && svelte-package` so `dist/` is built fresh on every install — no need to commit `dist/` to the repo.

## What's in `dist/`

```
dist/
├── index.{js,d.ts}                    # barrel: re-exports canvasEdit
├── components/
│   ├── index.{js,d.ts}                # barrel: re-exports all components
│   ├── CanvasOverlay.svelte
│   ├── EditModeToggle.svelte
│   ├── NodeFloatingMenu.svelte
│   ├── EdgeFloatingMenu.svelte
│   ├── InlineLabelEditor.svelte
│   ├── CanvasContextMenu.svelte
│   ├── ShapePicker.svelte
│   ├── EdgeTypePicker.svelte
│   ├── DragTimeEdgeTypePicker.svelte
│   └── PatchErrorModal.svelte
└── util/
    └── canvasEdit/
        ├── index.{js,d.ts}            # public API
        ├── types.{js,d.ts}            # all interfaces
        ├── sourcePatch.{js,d.ts}      # applyPatches engine
        ├── canvasEditStore.{js,d.ts}  # Svelte store
        ├── orchestrator.{js,d.ts}     # drag-release handler
        ├── svgHelpers.{js,d.ts}       # DOM hit-testing
        ├── svgGeometry.{js,d.ts}      # ViewportRect helpers
        ├── adapters/                  # 26 DiagramAdapter implementations
        └── domAdapters/               # 7 DomAdapter implementations
```

## License

MIT (same as mermaid-live-editor upstream).
