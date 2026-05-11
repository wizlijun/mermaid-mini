<script lang="ts">
  import EdgeFloatingMenu from '$/components/EdgeFloatingMenu.svelte';
  import EdgeTypePicker from '$/components/EdgeTypePicker.svelte';
  import InlineLabelEditor from '$/components/InlineLabelEditor.svelte';
  import NodeFloatingMenu from '$/components/NodeFloatingMenu.svelte';
  import ShapePicker from '$/components/ShapePicker.svelte';
  import {
    applyPatches,
    canvasEditStore,
    extractEdgeIdFromSvgElement,
    extractNodeIdFromSvgElement,
    findEdgeIdAtPoint,
    findNodeElements,
    findNodeIdAtPoint,
    getEdgeBoundingRect,
    getEdgeMidpoint,
    getNodeAnchors,
    getNodeBoundingRect,
    handleDragRelease,
    type AnchorPosition,
    type AnchorSide,
    type DiagramAdapter,
    type ViewportRect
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
  let edgeMidpoint: { x: number; y: number } | null = $state(null);
  let selectionRect: ViewportRect | null = $state(null);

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

  function recomputeSelectionRect() {
    const sel = $canvasEditStore.selection;
    if (!sel || !svgRoot) {
      selectionRect = null;
      edgeMidpoint = null;
      return;
    }
    if (sel.kind === 'node') {
      for (const nodeEl of findNodeElements(svgRoot)) {
        if (extractNodeIdFromSvgElement(nodeEl) === sel.id) {
          selectionRect = getNodeBoundingRect(nodeEl);
          edgeMidpoint = null;
          return;
        }
      }
    } else {
      for (const edgeEl of svgRoot.querySelectorAll<SVGGElement>('g.edgePath')) {
        if (extractEdgeIdFromSvgElement(edgeEl) === sel.id) {
          selectionRect = getEdgeBoundingRect(edgeEl);
          edgeMidpoint = getEdgeMidpoint(edgeEl);
          return;
        }
      }
    }
    selectionRect = null;
    edgeMidpoint = null;
  }

  function onCanvasDblClick(event: MouseEvent | Event) {
    const me = event as MouseEvent;
    if (!editMode || !svgRoot) return;
    const target = findNodeIdAtPoint(svgRoot, me.clientX, me.clientY);
    if (target) {
      canvasEditStore.selectNode(target);
      handleEditLabel();
    }
  }

  function onCanvasClick(event: MouseEvent | Event) {
    const mouseEvent = event as MouseEvent;
    if (!editMode || !svgRoot) return;
    // Ignore clicks that originated on anchor buttons (they have their own logic).
    if ((mouseEvent.target as HTMLElement | null)?.closest?.('button[aria-label^="Drag from"]')) {
      return;
    }
    const target = findNodeIdAtPoint(svgRoot, mouseEvent.clientX, mouseEvent.clientY);
    if (target) {
      canvasEditStore.selectNode(target);
      return;
    }
    const edgeId = findEdgeIdAtPoint(svgRoot, mouseEvent.clientX, mouseEvent.clientY);
    if (edgeId) {
      canvasEditStore.selectEdge(edgeId);
      return;
    }
    canvasEditStore.clearSelection();
  }

  $effect(() => {
    if (!editMode || !svgRoot) return;
    recomputeAnchors();
    recomputeSelectionRect();
    mutationObs = new MutationObserver(() => {
      recomputeAnchors();
      recomputeSelectionRect();
    });
    mutationObs.observe(svgRoot, {
      attributeFilter: ['transform'],
      attributes: true,
      subtree: true
    });
    intervalId = window.setInterval(() => {
      recomputeAnchors();
      recomputeSelectionRect();
    }, 200);
    const onResize = () => {
      recomputeAnchors();
      recomputeSelectionRect();
    };
    window.addEventListener('resize', onResize);
    svgRoot.addEventListener('click', onCanvasClick);
    svgRoot.addEventListener('dblclick', onCanvasDblClick);
    return () => {
      mutationObs?.disconnect();
      mutationObs = null;
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
      window.removeEventListener('resize', onResize);
      svgRoot?.removeEventListener('click', onCanvasClick);
      svgRoot?.removeEventListener('dblclick', onCanvasDblClick);
    };
  });

  $effect(() => {
    // Subscribe to selection changes so we recompute when it changes
    // (the store is reactive in component context).
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    $canvasEditStore.selection;
    recomputeSelectionRect();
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

  let isEditingLabel = $state(false);
  let editingLabelInitial = $state('');
  let shapePickerAnchor: HTMLElement | null = $state(null);
  let arrowPickerAnchor: HTMLElement | null = $state(null);

  function handleEditLabel() {
    if (!adapter || !svgRoot) return;
    const sel = $canvasEditStore.selection;
    if (!sel || sel.kind !== 'node') return;
    const index = adapter.extractIndex(source);
    const node = index.nodes.get(sel.id);
    if (!node) return;
    editingLabelInitial = node.label;
    isEditingLabel = true;
  }

  function commitLabel(newLabel: string) {
    if (!adapter) {
      isEditingLabel = false;
      return;
    }
    const sel = $canvasEditStore.selection;
    if (!sel || sel.kind !== 'node') {
      isEditingLabel = false;
      return;
    }
    if (newLabel !== editingLabelInitial && newLabel.trim().length > 0) {
      try {
        const patches = adapter.buildPatch(source, {
          newLabel,
          nodeId: sel.id,
          type: 'renameLabel'
        });
        onUpdateCode(applyPatches(source, patches));
      } catch (err) {
        console.error('[canvasEdit] renameLabel failed:', err);
      }
    }
    isEditingLabel = false;
  }

  function cancelLabelEdit() {
    isEditingLabel = false;
  }

  function handleShapePicker(anchorEl: HTMLElement) {
    shapePickerAnchor = anchorEl;
  }

  function selectShape(shapeKey: string) {
    shapePickerAnchor = null;
    if (!adapter) return;
    const sel = $canvasEditStore.selection;
    if (!sel || sel.kind !== 'node') return;
    try {
      const patches = adapter.buildPatch(source, {
        newShape: shapeKey,
        nodeId: sel.id,
        type: 'changeShape'
      });
      onUpdateCode(applyPatches(source, patches));
    } catch (err) {
      console.error('[canvasEdit] changeShape failed:', err);
    }
  }

  function handleAddChild() {
    if (!adapter || !svgRoot) return;
    const sel = $canvasEditStore.selection;
    if (!sel || sel.kind !== 'node') return;
    handleDragRelease({
      adapter,
      dropTargetNodeId: null,
      fromNodeId: sel.id,
      onError: (err) => console.error('[canvasEdit]', err),
      source,
      updateCode: onUpdateCode
    });
  }

  function handleDeleteSelection() {
    if (!adapter) return;
    const sel = $canvasEditStore.selection;
    if (!sel) return;
    try {
      const op =
        sel.kind === 'node'
          ? { nodeId: sel.id, type: 'deleteNode' as const }
          : { edgeId: sel.id, type: 'deleteEdge' as const };
      const patches = adapter.buildPatch(source, op);
      onUpdateCode(applyPatches(source, patches));
      canvasEditStore.clearSelection();
    } catch (err) {
      console.error('[canvasEdit] delete failed:', err);
    }
  }

  function handleEditEdgeLabel() {
    // To be implemented in T9 (edge label inline)
    console.log('[canvasEdit] edit edge label requested');
  }

  function handleArrowPicker(anchorEl: HTMLElement) {
    arrowPickerAnchor = anchorEl;
  }

  function selectArrow(typeKey: string) {
    arrowPickerAnchor = null;
    if (!adapter) return;
    const sel = $canvasEditStore.selection;
    if (!sel || sel.kind !== 'edge') return;
    try {
      const patches = adapter.buildPatch(source, {
        edgeId: sel.id,
        newType: typeKey,
        type: 'changeEdgeType'
      });
      onUpdateCode(applyPatches(source, patches));
    } catch (err) {
      console.error('[canvasEdit] changeEdgeType failed:', err);
    }
  }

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

    {#if selectionRect}
      <div
        class="pointer-events-none fixed rounded-md border-2 border-dashed border-blue-500"
        style="left:{selectionRect.left - 4}px;top:{selectionRect.top -
          4}px;width:{selectionRect.width + 8}px;height:{selectionRect.height + 8}px">
      </div>
    {/if}

    {#if selectionRect && $canvasEditStore.selection?.kind === 'node'}
      <NodeFloatingMenu
        nodeRect={selectionRect}
        onAddChild={handleAddChild}
        onDelete={handleDeleteSelection}
        onEdit={handleEditLabel}
        onShape={handleShapePicker} />
    {/if}

    {#if edgeMidpoint && $canvasEditStore.selection?.kind === 'edge'}
      <EdgeFloatingMenu
        midpoint={edgeMidpoint}
        onArrow={handleArrowPicker}
        onDelete={handleDeleteSelection}
        onEdit={handleEditEdgeLabel} />
    {/if}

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

    {#if isEditingLabel && selectionRect && $canvasEditStore.selection?.kind === 'node'}
      <InlineLabelEditor
        initialLabel={editingLabelInitial}
        nodeRect={selectionRect}
        onCancel={cancelLabelEdit}
        onSubmit={commitLabel} />
    {/if}

    {#if shapePickerAnchor && adapter}
      <ShapePicker
        anchor={shapePickerAnchor}
        options={adapter.getNodeShapes()}
        onClose={() => (shapePickerAnchor = null)}
        onSelect={selectShape} />
    {/if}

    {#if arrowPickerAnchor && adapter}
      <EdgeTypePicker
        anchor={arrowPickerAnchor}
        options={adapter.getEdgeTypes()}
        onClose={() => (arrowPickerAnchor = null)}
        onSelect={selectArrow} />
    {/if}
  </div>
{/if}
