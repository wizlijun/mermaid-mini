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
  import { SvelteMap } from 'svelte/reactivity';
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
  let rafId: number | null = null;

  function recomputeAnchors() {
    anchorMap.clear();
    if (!svgRoot) return;
    for (const nodeEl of findNodeElements(svgRoot)) {
      const id = extractNodeIdFromSvgElement(nodeEl);
      if (!id) continue;
      anchorMap.set(id, getNodeAnchors(nodeEl));
    }
  }

  function tick() {
    recomputeAnchors();
    rafId = requestAnimationFrame(tick);
  }

  $effect(() => {
    if (editMode && svgRoot) {
      tick();
      return () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      };
    }
  });

  onDestroy(() => {
    if (rafId !== null) cancelAnimationFrame(rafId);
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
