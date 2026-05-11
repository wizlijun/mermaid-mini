<script lang="ts">
  import type { EdgeTypeOption } from '$lib/util/canvasEdit';

  let {
    anchor,
    onClose,
    onSelect,
    options
  }: {
    anchor: HTMLElement;
    onClose: () => void;
    onSelect: (key: string) => void;
    options: EdgeTypeOption[];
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
      class="flex items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700"
      onclick={() => onSelect(opt.key)}>
      <span class="font-mono text-xs text-gray-500 dark:text-gray-400">{opt.syntax}</span>
      <span>{opt.displayName}</span>
    </button>
  {/each}
</div>
