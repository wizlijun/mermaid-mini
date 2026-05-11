<script lang="ts">
  export interface ContextMenuItem {
    danger?: boolean;
    label: string;
    onclick: () => void;
  }

  let {
    items,
    onClose,
    x,
    y
  }: {
    items: ContextMenuItem[];
    onClose: () => void;
    x: number;
    y: number;
  } = $props();
</script>

<svelte:window onclick={onClose} oncontextmenu={onClose} />

<div
  class="pointer-events-auto fixed z-50 flex flex-col rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
  style="left:{x}px;top:{y}px"
  onclick={(e) => e.stopPropagation()}
  oncontextmenu={(e) => e.preventDefault()}
  role="menu"
  tabindex="-1">
  {#each items as item (item.label)}
    <button
      type="button"
      class="px-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700 {item.danger
        ? 'text-red-600'
        : ''}"
      onclick={() => {
        item.onclick();
        onClose();
      }}>
      {item.label}
    </button>
  {/each}
</div>
