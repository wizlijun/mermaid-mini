<script lang="ts">
  import { ARROW_RIGHT_ICON, DELETE_ICON, EDIT_ICON } from './icons';

  let {
    midpoint,
    onArrow,
    onDelete,
    onEdit
  }: {
    midpoint: { x: number; y: number };
    onArrow: (anchor: HTMLElement) => void;
    onDelete: () => void;
    onEdit: () => void;
  } = $props();

  let arrowBtn: HTMLButtonElement | undefined = $state();
</script>

<div
  class="pointer-events-auto fixed flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2 py-1 shadow-md dark:border-gray-700 dark:bg-gray-800"
  style="left:{midpoint.x}px;top:{midpoint.y - 50}px;transform:translateX(-50%)">
  <button
    type="button"
    class="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
    title="Edit label"
    onclick={onEdit}>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
    <span class="inline-flex">{@html EDIT_ICON}</span>
  </button>
  <button
    bind:this={arrowBtn}
    type="button"
    class="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
    title="Change arrow type"
    onclick={() => arrowBtn && onArrow(arrowBtn)}>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
    <span class="inline-flex">{@html ARROW_RIGHT_ICON}</span>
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
