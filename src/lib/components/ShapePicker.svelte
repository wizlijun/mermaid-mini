<script lang="ts">
  import type { ShapeOption } from '$lib/util/canvasEdit';

  let {
    anchor,
    onClose,
    onSelect,
    options
  }: {
    anchor: HTMLElement;
    onClose: () => void;
    onSelect: (key: string) => void;
    options: ShapeOption[];
  } = $props();

  let rect = $derived(anchor.getBoundingClientRect());
</script>

<svelte:window onclick={onClose} />

<div
  class="pointer-events-auto fixed z-40 flex flex-col rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
  style="left:{rect.left}px;top:{rect.bottom + 4}px"
  onclick={(e) => e.stopPropagation()}
  onkeydown={(e) => e.key === 'Escape' && onClose()}
  role="menu"
  tabindex="-1">
  {#each options as opt (opt.key)}
    <button
      type="button"
      class="px-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700"
      onclick={() => onSelect(opt.key)}>
      {opt.displayName}
    </button>
  {/each}
</div>
