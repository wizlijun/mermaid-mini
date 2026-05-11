<script lang="ts">
  import { canvasEditStore } from '$lib/util/canvasEdit';
  import { EDIT_ICON } from './icons';

  let { disabled = false }: { disabled?: boolean } = $props();
  let editMode = $derived($canvasEditStore.editMode);
</script>

<!--
  Native button to avoid coupling to the project's shadcn Button. Styling
  mirrors the size="icon" ghost/default variants used elsewhere in the app
  toolbar. Consumers can override via CSS if needed.
-->
<button
  type="button"
  class="inline-flex h-9 w-9 items-center justify-center rounded-md text-sm transition-colors disabled:pointer-events-none disabled:opacity-50 {editMode
    ? 'bg-blue-600 text-white hover:bg-blue-700'
    : 'hover:bg-gray-100 dark:hover:bg-gray-700'}"
  title={editMode ? 'Exit edit mode' : 'Enter edit mode'}
  aria-pressed={editMode}
  {disabled}
  onclick={() => canvasEditStore.toggleEditMode()}>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
  <span class="inline-flex">{@html EDIT_ICON}</span>
</button>
