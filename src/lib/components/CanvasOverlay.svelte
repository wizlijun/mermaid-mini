<script lang="ts">
  import {
    canvasEditStore,
    extractNodeIdFromSvgElement,
    findNodeElements,
    findNodeIdAtPoint,
    getNodeAnchors,
    handleDragRelease,
    type AnchorPosition,
    type AnchorSide,
    type DiagramAdapter
  } from '$/util/canvasEdit';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { onDestroy } from 'svelte';

  let {
    adapter,
    onUpdateCode,
    source,
    svgRoot
  }: {
    adapter: DiagramAdapter | null;
    onUpdateCode: (next: string) => void;
    source: string;
    svgRoot: SVGSVGElement | null;
  } = $props();

  let anchorMap = new SvelteMap<string, AnchorPosition[]>();
  let editMode = $derived($canvasEditStore.editMode);
  let drag = $derived($canvasEditStore.drag);
  let intervalId: number | null = null;
  let mutationObs: MutationObserver | null = null;

  function recomputeAnchors() {
    if (!svgRoot) {
      if (anchorMap.size > 0) anchorMap.clear();
      return;
    }
    const seenIds = new SvelteSet<string>();
    // Update or add entries whose positions changed; leave unchanged entries
    // alone so Svelte's keyed each block does not tear down/re-create them.
    for (const nodeEl of findNodeElements(svgRoot)) {
      const id = extractNodeIdFromSvgElement(nodeEl);
      if (!id) continue;
      seenIds.add(id);
      const anchors = getNodeAnchors(nodeEl);
      const existing = anchorMap.get(id);
      if (!existing || !sameAnchors(existing, anchors)) {
        anchorMap.set(id, anchors);
      }
    }
    for (const id of [...anchorMap.keys()]) {
      if (!seenIds.has(id)) anchorMap.delete(id);
    }
  }

  function sameAnchors(a: AnchorPosition[], b: AnchorPosition[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i].x !== b[i].x || a[i].y !== b[i].y) return false;
    }
    return true;
  }

  $effect(() => {
    if (!editMode || !svgRoot) return;
    recomputeAnchors();
    // Watch SVG transform changes (pan/zoom) via MutationObserver.
    mutationObs = new MutationObserver(() => recomputeAnchors());
    mutationObs.observe(svgRoot, {
      attributeFilter: ['transform'],
      attributes: true,
      subtree: true
    });
    // Fallback periodic refresh (catches scroll, resize, font-loading reflow).
    intervalId = window.setInterval(recomputeAnchors, 200);
    const onResize = () => recomputeAnchors();
    window.addEventListener('resize', onResize);
    return () => {
      mutationObs?.disconnect();
      mutationObs = null;
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
      window.removeEventListener('resize', onResize);
    };
  });

  onDestroy(() => {
    mutationObs?.disconnect();
    if (intervalId !== null) clearInterval(intervalId);
  });

  function onAnchorPointerDown(event: PointerEvent, nodeId: string, side: AnchorSide) {
    if (!editMode) return;
    event.preventDefault();
    event.stopPropagation();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    canvasEditStore.startDrag({
      cursorX: event.clientX,
      cursorY: event.clientY,
      fromAnchorSide: side,
      fromNodeId: nodeId
    });
  }

  function onWindowPointerMove(event: PointerEvent) {
    if (!drag) return;
    canvasEditStore.updateDragCursor(event.clientX, event.clientY);
    const target = svgRoot ? findNodeIdAtPoint(svgRoot, event.clientX, event.clientY) : null;
    canvasEditStore.setDragHoveredNode(target);
  }

  function onWindowPointerUp(event: PointerEvent) {
    if (!drag) return;
    const dropTargetNodeId = svgRoot
      ? findNodeIdAtPoint(svgRoot, event.clientX, event.clientY)
      : null;
    if (adapter) {
      handleDragRelease({
        adapter,
        dropTargetNodeId,
        fromNodeId: drag.fromNodeId,
        onError: (err) => console.error('[canvasEdit] drag release failed:', err),
        source,
        updateCode: onUpdateCode
      });
    }
    canvasEditStore.endDrag();
  }

  // Cancel any in-progress drag if the underlying source changes
  // (e.g., user typed in the textarea concurrently).
  let lastSeenSource = $state(source);
  $effect(() => {
    if (source !== lastSeenSource) {
      lastSeenSource = source;
      if (drag) canvasEditStore.endDrag();
    }
  });

  $effect(() => {
    if (drag) {
      window.addEventListener('pointermove', onWindowPointerMove);
      window.addEventListener('pointerup', onWindowPointerUp);
      return () => {
        window.removeEventListener('pointermove', onWindowPointerMove);
        window.removeEventListener('pointerup', onWindowPointerUp);
      };
    }
  });

  function ghostLineFromAnchor(): AnchorPosition | null {
    const currentDrag = drag;
    if (!currentDrag) return null;
    const anchors = anchorMap.get(currentDrag.fromNodeId);
    if (!anchors) return null;
    return anchors.find((a) => a.side === currentDrag.fromAnchorSide) ?? null;
  }

  let ghostFrom = $derived(ghostLineFromAnchor());
</script>

{#if editMode}
  <div class="pointer-events-none fixed inset-0 z-30" aria-hidden="true">
    {#each [...anchorMap.entries()] as [nodeId, anchors] (nodeId)}
      {#each anchors as a (a.side)}
        <button
          type="button"
          class="pointer-events-auto absolute rounded-full bg-blue-500 opacity-50 transition-opacity hover:opacity-100"
          style="width:14px;height:14px;left:{a.x - 7}px;top:{a.y - 7}px"
          onpointerdown={(e) => onAnchorPointerDown(e, nodeId, a.side)}
          aria-label="Drag from {nodeId} {a.side}">
        </button>
      {/each}
    {/each}

    {#if drag && ghostFrom}
      <svg class="pointer-events-none absolute inset-0 h-full w-full" style="overflow:visible">
        <line
          x1={ghostFrom.x}
          y1={ghostFrom.y}
          x2={drag.cursorX}
          y2={drag.cursorY}
          stroke={drag.hoveredNodeId === drag.fromNodeId ? '#ef4444' : '#3b82f6'}
          stroke-width="2"
          stroke-dasharray={drag.hoveredNodeId && drag.hoveredNodeId !== drag.fromNodeId
            ? '0'
            : '4 4'} />
      </svg>
    {/if}
  </div>
{/if}
