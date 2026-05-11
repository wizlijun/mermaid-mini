# mermaid-mini

Drop-in replacement for `mermaid` 11.x that adds canvas-edit interactivity — click and drag the rendered SVG to edit the underlying mermaid source. Designed for Svelte 5 hosts that do **not** use Tailwind.

## Install

```bash
pnpm add github:wizlijun/mermaid-mini#v11.14.0-mdeditor.1
```

`mermaid-mini` carries `mermaid` as a regular dependency, so you can drop your existing `"mermaid"` line and use this one instead. `svelte` is the only `peerDependency` and must be `^5`.

`pnpm install` triggers our `prepare` script which runs `svelte-package` and the Tailwind CSS compile, producing `dist/`.

## Entry points

| Specifier                 | What you get                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| `mermaid-mini`            | Default export from upstream `mermaid` — `initialize` + `render` API, **fully 11.x compatible** |
| `mermaid-mini/components` | Svelte 5 components: `CanvasOverlay`, `EditModeToggle`, etc.                                    |
| `mermaid-mini/canvasEdit` | Pure-TS API: `getAdapterFor`, `applyPatches`, adapter types                                     |
| `mermaid-mini/style.css`  | Pre-compiled stylesheet for the components — **import once**                                    |

## No Tailwind required

Components ship with a pre-compiled `dist/style.css` containing exactly the utility classes they use. Consumers do **not** need to install or configure Tailwind. Just import the stylesheet once:

```svelte
<script>
  import 'mermaid-mini/style.css';
</script>
```

## Usage

### 1. Drop-in replacement for `mermaid`

```svelte
<script lang="ts">
  import mermaid from 'mermaid-mini';

  mermaid.initialize({ startOnLoad: false, securityLevel: 'loose' });
  let svg = $state('');
  mermaid.render('id1', 'flowchart TD\nA-->B').then((r) => (svg = r.svg));
</script>

<!-- eslint-disable-next-line svelte/no-at-html-tags -->
{@html svg}
```

The `render()` SVG string is self-contained — works offline, PDF export, and HTML embed scenarios.

### 2. Canvas-edit UI

```svelte
<script lang="ts">
  import 'mermaid-mini/style.css';
  import { CanvasOverlay, EditModeToggle } from 'mermaid-mini/components';
  import { getAdapterFor } from 'mermaid-mini/canvasEdit';
  import mermaid from 'mermaid-mini';

  let source = $state('flowchart TD\n  A --> B\n  B --> C');
  let svgRoot: SVGSVGElement | null = $state(null);
  let diagramType = $state('flowchart-v2');
  let container: HTMLDivElement;

  let adapter = $derived(getAdapterFor(diagramType) ?? null);
  let canEdit = $derived(adapter !== null);

  async function rerender(code: string) {
    const { svg, diagramType: dt } = await mermaid.render('m-' + Date.now(), code);
    container.innerHTML = svg;
    svgRoot = container.querySelector('svg');
    diagramType = dt ?? 'flowchart-v2';
  }

  $effect(() => {
    rerender(source);
  });
</script>

<EditModeToggle editing={canEdit} onToggle={() => {}} />

<div class="relative h-full w-full">
  <div bind:this={container} class="h-full w-full"></div>
  <CanvasOverlay {svgRoot} {adapter} {source} onUpdateCode={(next) => (source = next)} />
</div>
```

### 3. Pure source-code API (no UI)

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
const next = applyPatches(source, patches);
// 'flowchart TD\n  A --> B\n  B --> C[New]\n'
```

## Supported diagram types

26 total. Canvas-edit fidelity depends on what each mermaid renderer exposes in its SVG output:

| Tier         | Interaction                                                                               | Diagram types                                                                                      |
| ------------ | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Full**     | Click select, anchors, drag-to-connect, menus, double-click rename                        | flowchart, classDiagram, state, er, block, requirement, mindmap, kanban                            |
| **Partial**  | Double-click any visible text to edit it via plain string-replace in source               | c4, architecture, ishikawa, journey, gantt, treemap, timeline, sequence, sankey, wardley, gitGraph |
| **Data-viz** | Same fallback — pie's percentage maps back to the source value via `interpretClickedText` | pie, radar, quadrantChart, xychart, packet, venn, treeView                                         |

## Differences from upstream `mermaid` 11.x

- Adds `/components` and `/canvasEdit` entries
- Default entry re-exports `mermaid` verbatim — `initialize`, `render`, `parse`, `mermaidAPI`, etc. all unchanged
- No new global side-effects on import; canvas-edit modules are only loaded if you import them explicitly

## Versioning

`v<upstream-mermaid-version>-mdeditor.<patch>`. Current: `v11.14.0-mdeditor.1`. Bump the patch for canvas-edit-only fixes; bump the upstream prefix when re-basing on a newer mermaid release.

## License

MIT (same as upstream).
