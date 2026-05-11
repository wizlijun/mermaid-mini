<script lang="ts">
  import { ADD_BOX_ICON, DELETE_ICON, EDIT_ICON, SHAPES_ICON } from './icons';
  import type { ViewportRect } from '$lib/util/canvasEdit';

  let {
    nodeRect,
    onAddChild,
    onDelete,
    onEdit,
    onShape
  }: {
    nodeRect: ViewportRect;
    onAddChild: () => void;
    onDelete: () => void;
    onEdit: () => void;
    onShape: (anchor: HTMLElement) => void;
  } = $props();

  let placeBelow = $derived(nodeRect.top < 50);
  let menuTop = $derived(placeBelow ? nodeRect.top + nodeRect.height + 8 : nodeRect.top - 44);
  let menuLeft = $derived(nodeRect.left + nodeRect.width / 2);
  let shapeBtn: HTMLButtonElement | undefined = $state();
</script>

<div
  class="pointer-events-auto fixed flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2 py-1 shadow-md dark:border-gray-700 dark:bg-gray-800"
  style="left:{menuLeft}px;top:{menuTop}px;transform:translateX(-50%)">
  <button
    type="button"
    class="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
    title="Edit label"
    onclick={onEdit}>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
    <span class="inline-flex">{@html EDIT_ICON}</span>
  </button>
  <button
    bind:this={shapeBtn}
    type="button"
    class="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
    title="Change shape"
    onclick={() => shapeBtn && onShape(shapeBtn)}>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
    <span class="inline-flex">{@html SHAPES_ICON}</span>
  </button>
  <button
    type="button"
    class="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
    title="Add child node"
    onclick={onAddChild}>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
    <span class="inline-flex">{@html ADD_BOX_ICON}</span>
  </button>
  <button
    type="button"
    class="rounded-md p-1.5 text-red-600 hover:bg-red-100 dark:hover:bg-red-900"
    title="Delete (Del)"
    onclick={onDelete}>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
    <span class="inline-flex">{@html DELETE_ICON}</span>
  </button>
</div>
