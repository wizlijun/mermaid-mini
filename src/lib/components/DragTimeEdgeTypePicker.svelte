<script lang="ts">
  import type { EdgeTypeOption } from '$lib/util/canvasEdit';

  let {
    cursorX,
    cursorY,
    onSelect,
    options,
    selected
  }: {
    cursorX: number;
    cursorY: number;
    onSelect: (key: string) => void;
    options: EdgeTypeOption[];
    selected: string | null;
  } = $props();
</script>

<div
  class="pointer-events-auto fixed z-50 flex flex-col rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
  style="left:{cursorX + 16}px;top:{cursorY + 16}px"
  role="menu"
  tabindex="-1">
  {#each options as opt (opt.key)}
    <button
      type="button"
      class="flex items-center gap-2 px-2 py-1 text-left text-xs hover:bg-gray-100 dark:hover:bg-gray-700 {selected ===
      opt.key
        ? 'bg-blue-50 dark:bg-blue-900'
        : ''}"
      onclick={(e) => {
        e.stopPropagation();
        onSelect(opt.key);
      }}>
      <span class="font-mono text-gray-500">{opt.syntax}</span>
      <span>{opt.displayName}</span>
    </button>
  {/each}
</div>
