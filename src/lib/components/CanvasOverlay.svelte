<script lang="ts">
  import CanvasContextMenu from '$lib/components/CanvasContextMenu.svelte';
  import DragTimeEdgeTypePicker from '$lib/components/DragTimeEdgeTypePicker.svelte';
  import EdgeFloatingMenu from '$lib/components/EdgeFloatingMenu.svelte';
  import EdgeTypePicker from '$lib/components/EdgeTypePicker.svelte';
  import InlineLabelEditor from '$lib/components/InlineLabelEditor.svelte';
  import NodeFloatingMenu from '$lib/components/NodeFloatingMenu.svelte';
  import PatchErrorModal from '$lib/components/PatchErrorModal.svelte';
  import ShapePicker from '$lib/components/ShapePicker.svelte';
  import { toast } from 'svelte-sonner';
  import {
    applyPatches,
    canvasEditStore,
    findEdgeIdAtPoint,
    findNodeElements,
    findNodeIdAtPoint,
    flowchartLikeDom,
    getEdgeBoundingRect,
    getEdgeMidpoint,
    getNodeAnchors,
    getNodeBoundingRect,
    handleDragRelease,
    type AnchorPosition,
    type AnchorSide,
    type DiagramAdapter,
    type ViewportRect
  } from '$lib/util/canvasEdit';
  import { findTextAtPoint } from '$lib/util/canvasEdit/svgHelpers';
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

  let dom = $derived(adapter?.dom ?? flowchartLikeDom);

  interface ContextMenuItem {
    danger?: boolean;
    label: string;
    onclick: () => void;
  }

  function autofocus(node: HTMLInputElement) {
    node.focus();
    node.select();
  }

  let anchorMap = new SvelteMap<string, AnchorPosition[]>();
  let editMode = $derived($canvasEditStore.editMode);
  let drag = $derived($canvasEditStore.drag);
  let mutationObs: MutationObserver | null = null;
  let resizeObs: ResizeObserver | null = null;
  let touchHoldTimer: number | null = null;
  let touchStartNodeId: string | null = null;
  let touchStartPoint: { x: number; y: number } | null = null;
  let contextMenu: { items: ContextMenuItem[]; x: number; y: number } | null = $state(null);
  let edgeMidpoint: { x: number; y: number } | null = $state(null);
  let errorModalSource: string | null = $state(null);
  let rawTextEdit: {
    initialText: string;
    lookupText: string;
    rect: { height: number; left: number; top: number; width: number };
  } | null = $state(null);
  let selectionRects: ViewportRect[] = $state([]);

  // Primary selection item (first in array) — used for single-item UI like floating menus.
  let primarySelection = $derived($canvasEditStore.selection[0] ?? null);

  function recomputeAnchors() {
    if (!svgRoot) {
      if (anchorMap.size > 0) anchorMap.clear();
      return;
    }
    const seenIds = new SvelteSet<string>();
    // Update or add entries whose positions changed; leave unchanged entries
    // alone so Svelte's keyed each block does not tear down/re-create them.
    for (const nodeEl of findNodeElements(svgRoot, dom)) {
      const id = dom.extractNodeId(nodeEl);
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
    if (sel.length === 0 || !svgRoot) {
      selectionRects = [];
      edgeMidpoint = null;
      return;
    }

    const rects: ViewportRect[] = [];
    let newEdgeMidpoint: { x: number; y: number } | null = null;

    for (const item of sel) {
      if (item.kind === 'node') {
        for (const nodeEl of findNodeElements(svgRoot, dom)) {
          if (dom.extractNodeId(nodeEl) === item.id) {
            rects.push(getNodeBoundingRect(nodeEl));
            break;
          }
        }
      } else {
        const candidates = dom.edgeSelector ? svgRoot.querySelectorAll(dom.edgeSelector) : [];
        for (const edgeEl of candidates) {
          if (dom.extractEdgeId(edgeEl) === item.id) {
            rects.push(getEdgeBoundingRect(edgeEl as SVGGElement));
            // Only expose midpoint for single-edge selection so floating menu positions correctly.
            if (sel.length === 1) {
              newEdgeMidpoint = getEdgeMidpoint(edgeEl as SVGGElement);
            }
            break;
          }
        }
      }
    }

    selectionRects = rects;
    edgeMidpoint = newEdgeMidpoint;
  }

  function showPatchError(err: Error, attemptedSource?: string) {
    console.error('[canvasEdit]', err);
    toast.error(`Canvas edit failed: ${err.message}`);
    if (attemptedSource !== undefined) {
      errorModalSource = attemptedSource;
    }
  }

  function onCanvasDblClick(event: MouseEvent | Event) {
    const me = event as MouseEvent;
    if (!editMode || !svgRoot) return;
    const target = findNodeIdAtPoint(svgRoot, me.clientX, me.clientY, dom);
    if (target) {
      canvasEditStore.selectNode(target);
      handleEditLabel();
      return;
    }
    const edgeId = findEdgeIdAtPoint(svgRoot, me.clientX, me.clientY, dom);
    if (edgeId) {
      canvasEditStore.selectEdge(edgeId);
      handleEditEdgeLabel();
      return;
    }
    // Fallback: visible text edit via plain string-replace.
    const textHit = findTextAtPoint(me.clientX, me.clientY);
    if (textHit) {
      // If the adapter has intelligent click interpretation (e.g. pie's
      // calculated percentages map back to source values), use that.
      const interpreted = adapter?.interpretClickedText?.(textHit.element, textHit.text, source);
      const initial = interpreted?.defaultNewText ?? textHit.text;
      const lookup = interpreted?.oldText ?? textHit.text;
      rawTextEdit = { initialText: initial, lookupText: lookup, rect: textHit.rect };
    }
  }

  function commitRawTextEdit(newText: string) {
    const edit = rawTextEdit;
    rawTextEdit = null;
    if (!edit) return;
    const oldText = edit.lookupText;
    if (newText === edit.initialText || newText.trim().length === 0) return;
    // Plain string-replace in source — first occurrence only to minimize
    // false matches when the same label appears multiple times.
    const idx = source.indexOf(oldText);
    if (idx === -1) {
      showPatchError(new Error(`Could not find '${oldText}' in source`));
      return;
    }
    const next = source.slice(0, idx) + newText + source.slice(idx + oldText.length);
    onUpdateCode(next);
  }

  function onCanvasContextMenu(event: MouseEvent | Event) {
    const me = event as MouseEvent;
    if (!editMode || !svgRoot) return;
    me.preventDefault();
    const nodeId = findNodeIdAtPoint(svgRoot, me.clientX, me.clientY, dom);
    if (nodeId) {
      canvasEditStore.selectNode(nodeId);
      contextMenu = {
        items: [
          { label: 'Edit label', onclick: handleEditLabel },
          { label: 'Add child node', onclick: handleAddChild },
          { danger: true, label: 'Delete', onclick: handleDeleteSelection }
        ],
        x: me.clientX,
        y: me.clientY
      };
      return;
    }
    const edgeId = findEdgeIdAtPoint(svgRoot, me.clientX, me.clientY, dom);
    if (edgeId) {
      canvasEditStore.selectEdge(edgeId);
      contextMenu = {
        items: [
          { label: 'Edit label', onclick: handleEditEdgeLabel },
          { danger: true, label: 'Delete', onclick: handleDeleteSelection }
        ],
        x: me.clientX,
        y: me.clientY
      };
    }
  }

  function onCanvasClick(event: MouseEvent | Event) {
    const mouseEvent = event as MouseEvent;
    if (!editMode || !svgRoot) return;
    // Ignore clicks that originated on anchor buttons (they have their own logic).
    if ((mouseEvent.target as HTMLElement | null)?.closest?.('button[aria-label^="Drag from"]')) {
      return;
    }
    const target = findNodeIdAtPoint(svgRoot, mouseEvent.clientX, mouseEvent.clientY, dom);
    if (target) {
      if (mouseEvent.shiftKey) {
        canvasEditStore.toggleInSelection({ id: target, kind: 'node' });
      } else {
        canvasEditStore.selectNode(target);
      }
      return;
    }
    const edgeId = findEdgeIdAtPoint(svgRoot, mouseEvent.clientX, mouseEvent.clientY, dom);
    if (edgeId) {
      if (mouseEvent.shiftKey) {
        canvasEditStore.toggleInSelection({ id: edgeId, kind: 'edge' });
      } else {
        canvasEditStore.selectEdge(edgeId);
      }
      return;
    }
    canvasEditStore.clearSelection();
  }

  function onTouchStart(event: TouchEvent | Event) {
    if (!editMode || !svgRoot) return;
    const te = event as TouchEvent;
    if (te.touches.length !== 1) return;
    const t = te.touches[0];
    const nodeId = findNodeIdAtPoint(svgRoot, t.clientX, t.clientY, dom);
    if (!nodeId) return;
    touchStartPoint = { x: t.clientX, y: t.clientY };
    touchStartNodeId = nodeId;
    if (touchHoldTimer !== null) clearTimeout(touchHoldTimer);
    touchHoldTimer = window.setTimeout(() => {
      if (!touchStartNodeId || !touchStartPoint) return;
      const anchors = anchorMap.get(touchStartNodeId);
      let side: AnchorSide = 'right';
      if (anchors) {
        let minDist = Infinity;
        for (const a of anchors) {
          const d = Math.hypot(a.x - touchStartPoint.x, a.y - touchStartPoint.y);
          if (d < minDist) {
            minDist = d;
            side = a.side;
          }
        }
      }
      canvasEditStore.startDrag({
        cursorX: touchStartPoint.x,
        cursorY: touchStartPoint.y,
        fromAnchorSide: side,
        fromNodeId: touchStartNodeId
      });
      touchHoldTimer = null;
    }, 500);
  }

  function onTouchMove(event: TouchEvent | Event) {
    const te = event as TouchEvent;
    if (te.touches.length !== 1 || !touchStartPoint) return;
    const t = te.touches[0];
    const dx = t.clientX - touchStartPoint.x;
    const dy = t.clientY - touchStartPoint.y;
    if (Math.hypot(dx, dy) > 10 && touchHoldTimer !== null) {
      clearTimeout(touchHoldTimer);
      touchHoldTimer = null;
    }
  }

  function onTouchEnd() {
    if (touchHoldTimer !== null) {
      clearTimeout(touchHoldTimer);
      touchHoldTimer = null;
    }
    touchStartPoint = null;
    touchStartNodeId = null;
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
    resizeObs = new ResizeObserver(() => {
      recomputeAnchors();
      recomputeSelectionRect();
    });
    resizeObs.observe(svgRoot);
    const onResize = () => {
      recomputeAnchors();
      recomputeSelectionRect();
    };
    window.addEventListener('resize', onResize);
    svgRoot.addEventListener('click', onCanvasClick);
    svgRoot.addEventListener('contextmenu', onCanvasContextMenu);
    svgRoot.addEventListener('dblclick', onCanvasDblClick);
    svgRoot.addEventListener('touchstart', onTouchStart, { passive: true });
    svgRoot.addEventListener('touchmove', onTouchMove, { passive: true });
    svgRoot.addEventListener('touchend', onTouchEnd, { passive: true });
    svgRoot.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      mutationObs?.disconnect();
      mutationObs = null;
      resizeObs?.disconnect();
      resizeObs = null;
      window.removeEventListener('resize', onResize);
      svgRoot?.removeEventListener('click', onCanvasClick);
      svgRoot?.removeEventListener('contextmenu', onCanvasContextMenu);
      svgRoot?.removeEventListener('dblclick', onCanvasDblClick);
      svgRoot?.removeEventListener('touchstart', onTouchStart);
      svgRoot?.removeEventListener('touchmove', onTouchMove);
      svgRoot?.removeEventListener('touchend', onTouchEnd);
      svgRoot?.removeEventListener('touchcancel', onTouchEnd);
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
    resizeObs?.disconnect();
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
    const target = svgRoot ? findNodeIdAtPoint(svgRoot, event.clientX, event.clientY, dom) : null;
    canvasEditStore.setDragHoveredNode(target);
  }

  function onWindowPointerUp(event: PointerEvent) {
    if (!drag) return;
    const dropTargetNodeId = svgRoot
      ? findNodeIdAtPoint(svgRoot, event.clientX, event.clientY, dom)
      : null;
    if (adapter) {
      handleDragRelease({
        adapter,
        dropTargetNodeId,
        fromNodeId: drag.fromNodeId,
        onError: (err) => showPatchError(err),
        selectedEdgeType: drag.selectedEdgeType ?? null,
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

  $effect(() => {
    if (!editMode) return;

    function onKeydown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const sel = $canvasEditStore.selection;
      if (sel.length === 0) return;

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        handleDeleteSelection();
      } else if (event.key === 'F2' && primarySelection?.kind === 'node') {
        event.preventDefault();
        handleEditLabel();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        canvasEditStore.clearSelection();
      }
    }

    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  });

  let isEditingLabel = $state(false);
  let editingLabelInitial = $state('');
  let editingLabelNodeId: string | null = $state(null);
  let currentLabelValue = $state('');
  let isEditingEdgeLabel = $state(false);
  let editingEdgeId: string | null = $state(null);
  let currentEdgeLabelValue = $state('');
  let shapePickerAnchor: HTMLElement | null = $state(null);
  let arrowPickerAnchor: HTMLElement | null = $state(null);

  function handleEditLabel() {
    if (!adapter || !svgRoot) return;
    if (!primarySelection || primarySelection.kind !== 'node') return;
    const index = adapter.extractIndex(source);
    const node = index.nodes.get(primarySelection.id);
    if (!node) return;
    editingLabelInitial = node.label;
    currentLabelValue = node.label;
    editingLabelNodeId = primarySelection.id;
    isEditingLabel = true;
  }

  function commitLabel(newLabel: string) {
    const targetId = editingLabelNodeId;
    isEditingLabel = false;
    editingLabelNodeId = null;
    if (!adapter || !targetId) return;
    if (newLabel !== editingLabelInitial && newLabel.trim().length > 0) {
      try {
        const patches = adapter.buildPatch(source, {
          newLabel,
          nodeId: targetId,
          type: 'renameLabel'
        });
        const next = applyPatches(source, patches);
        onUpdateCode(next);
      } catch (err) {
        showPatchError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  }

  function cancelLabelEdit() {
    isEditingLabel = false;
    editingLabelNodeId = null;
  }

  // When the user switches selection mid-edit, commit (not discard) the in-progress
  // edit to the original target. Calling commit* uses the captured target id, so
  // the patch correctly goes to the previous node/edge even after selection moved.
  $effect(() => {
    const sel = $canvasEditStore.selection;
    const selPrimary = sel[0] ?? null;
    if (
      isEditingLabel &&
      (!selPrimary || selPrimary.kind !== 'node' || selPrimary.id !== editingLabelNodeId)
    ) {
      commitLabel(currentLabelValue);
    }
    if (
      isEditingEdgeLabel &&
      (!selPrimary || selPrimary.kind !== 'edge' || selPrimary.id !== editingEdgeId)
    ) {
      commitEdgeLabel(currentEdgeLabelValue);
    }
  });

  function handleShapePicker(anchorEl: HTMLElement) {
    shapePickerAnchor = anchorEl;
  }

  function selectShape(shapeKey: string) {
    shapePickerAnchor = null;
    if (!adapter) return;
    if (!primarySelection || primarySelection.kind !== 'node') return;
    try {
      const patches = adapter.buildPatch(source, {
        newShape: shapeKey,
        nodeId: primarySelection.id,
        type: 'changeShape'
      });
      const next = applyPatches(source, patches);
      onUpdateCode(next);
    } catch (err) {
      showPatchError(err instanceof Error ? err : new Error(String(err)));
    }
  }

  function handleAddChild() {
    if (!adapter || !svgRoot) return;
    if (!primarySelection || primarySelection.kind !== 'node') return;
    handleDragRelease({
      adapter,
      dropTargetNodeId: null,
      fromNodeId: primarySelection.id,
      onError: (err) => showPatchError(err),
      source,
      updateCode: onUpdateCode
    });
  }

  function handleDeleteSelection() {
    if (!adapter) return;
    const sel = $canvasEditStore.selection;
    if (sel.length === 0) return;
    try {
      let working = source;
      for (const item of sel) {
        const op =
          item.kind === 'node'
            ? { nodeId: item.id, type: 'deleteNode' as const }
            : { edgeId: item.id, type: 'deleteEdge' as const };
        const patches = adapter.buildPatch(working, op);
        working = applyPatches(working, patches);
      }
      onUpdateCode(working);
      canvasEditStore.clearSelection();
    } catch (err) {
      showPatchError(err instanceof Error ? err : new Error(String(err)));
    }
  }

  function handleEditEdgeLabel() {
    if (!adapter) return;
    if (!primarySelection || primarySelection.kind !== 'edge') return;
    const edgeSel = primarySelection;
    const index = adapter.extractIndex(source);
    const edge = index.edges.find((e) => e.edgeId === edgeSel.id);
    if (!edge) return;
    currentEdgeLabelValue = edge.label ?? '';
    editingEdgeId = edgeSel.id;
    isEditingEdgeLabel = true;
  }

  function commitEdgeLabel(newLabel: string) {
    const targetEdgeId = editingEdgeId;
    isEditingEdgeLabel = false;
    editingEdgeId = null;
    if (!adapter || !targetEdgeId) return;
    if (newLabel.trim().length > 0) {
      try {
        const patches = adapter.buildPatch(source, {
          edgeId: targetEdgeId,
          label: newLabel,
          type: 'addEdgeLabel'
        });
        const next = applyPatches(source, patches);
        onUpdateCode(next);
      } catch (err) {
        showPatchError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  }

  function handleArrowPicker(anchorEl: HTMLElement) {
    arrowPickerAnchor = anchorEl;
  }

  function selectArrow(typeKey: string) {
    arrowPickerAnchor = null;
    if (!adapter) return;
    if (!primarySelection || primarySelection.kind !== 'edge') return;
    try {
      const patches = adapter.buildPatch(source, {
        edgeId: primarySelection.id,
        newType: typeKey,
        type: 'changeEdgeType'
      });
      const next = applyPatches(source, patches);
      onUpdateCode(next);
    } catch (err) {
      showPatchError(err instanceof Error ? err : new Error(String(err)));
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

  // Convenience: first selection rect for single-selection floating menu positioning.
  let primarySelectionRect = $derived(selectionRects[0] ?? null);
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

    {#each selectionRects as rect, i (i)}
      <div
        class="pointer-events-none fixed rounded-md border-2 border-dashed border-blue-500"
        style="left:{rect.left - 4}px;top:{rect.top - 4}px;width:{rect.width +
          8}px;height:{rect.height + 8}px">
      </div>
    {/each}

    {#if primarySelectionRect && $canvasEditStore.selection.length === 1 && primarySelection?.kind === 'node'}
      <NodeFloatingMenu
        nodeRect={primarySelectionRect}
        onAddChild={handleAddChild}
        onDelete={handleDeleteSelection}
        onEdit={handleEditLabel}
        onShape={handleShapePicker} />
    {/if}

    {#if edgeMidpoint && $canvasEditStore.selection.length === 1 && primarySelection?.kind === 'edge'}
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

    {#if drag && drag.hoveredNodeId && drag.hoveredNodeId !== drag.fromNodeId && adapter && adapter.getEdgeTypes().length > 1}
      <DragTimeEdgeTypePicker
        cursorX={drag.cursorX}
        cursorY={drag.cursorY}
        options={adapter.getEdgeTypes()}
        selected={drag.selectedEdgeType}
        onSelect={(key) => canvasEditStore.setDragSelectedEdgeType(key)} />
    {/if}

    {#if isEditingLabel && primarySelectionRect && primarySelection?.kind === 'node'}
      <InlineLabelEditor
        initialLabel={editingLabelInitial}
        nodeRect={primarySelectionRect}
        onCancel={cancelLabelEdit}
        onSubmit={commitLabel}
        bind:value={currentLabelValue} />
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

    {#if isEditingEdgeLabel && edgeMidpoint}
      <div
        class="pointer-events-auto fixed"
        style="left:{edgeMidpoint.x}px;top:{edgeMidpoint.y}px;transform:translate(-50%,-50%)">
        <input
          type="text"
          class="w-32 rounded border-2 border-blue-500 bg-white px-2 py-1 text-center text-sm dark:bg-gray-900"
          bind:value={currentEdgeLabelValue}
          onblur={() => commitEdgeLabel(currentEdgeLabelValue)}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitEdgeLabel(currentEdgeLabelValue);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              isEditingEdgeLabel = false;
              editingEdgeId = null;
            }
          }}
          use:autofocus />
      </div>
    {/if}

    {#if rawTextEdit}
      {@const minH = 28}
      {@const useH = Math.max(rawTextEdit.rect.height, minH)}
      {@const yOffset = (useH - rawTextEdit.rect.height) / 2}
      <div
        class="pointer-events-auto fixed"
        style="left:{rawTextEdit.rect.left}px;top:{rawTextEdit.rect.top -
          yOffset}px;min-width:{Math.max(rawTextEdit.rect.width + 20, 80)}px;height:{useH}px">
        <input
          type="text"
          class="h-full w-full rounded border-2 border-blue-500 bg-white px-1 text-center text-sm dark:bg-gray-900"
          value={rawTextEdit.initialText}
          onblur={(e) => commitRawTextEdit(e.currentTarget.value)}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitRawTextEdit(e.currentTarget.value);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              rawTextEdit = null;
            }
          }}
          use:autofocus />
      </div>
    {/if}
  </div>

  {#if contextMenu}
    <CanvasContextMenu
      items={contextMenu.items}
      onClose={() => (contextMenu = null)}
      x={contextMenu.x}
      y={contextMenu.y} />
  {/if}
{/if}

{#if errorModalSource !== null}
  <PatchErrorModal sourceCode={errorModalSource} onClose={() => (errorModalSource = null)} />
{/if}
