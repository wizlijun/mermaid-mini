<script lang="ts">
  import { CLOSE_ICON, COPY_ICON } from './icons';

  let {
    onClose,
    sourceCode
  }: {
    onClose: () => void;
    sourceCode: string;
  } = $props();

  let copied = $state(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(sourceCode);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch (err) {
      console.error('clipboard write failed', err);
    }
  }
</script>

<div
  class="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/40"
  role="dialog"
  aria-modal="true"
  onclick={(e) => {
    if (e.target === e.currentTarget) onClose();
  }}>
  <div class="w-full max-w-2xl rounded-lg bg-white p-4 shadow-xl dark:bg-gray-800">
    <div class="mb-3 flex items-center justify-between">
      <h3 class="text-lg font-semibold">Canvas edit failed</h3>
      <button
        type="button"
        class="rounded p-1 hover:bg-gray-100 dark:hover:bg-gray-700"
        onclick={onClose}
        title="Close">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
        <span class="inline-flex">{@html CLOSE_ICON}</span>
      </button>
    </div>
    <p class="mb-3 text-sm text-gray-600 dark:text-gray-300">
      The patch that would have been written produced invalid mermaid source. Your textarea was not
      modified.
    </p>
    <pre class="max-h-96 overflow-auto rounded bg-gray-50 p-3 text-xs dark:bg-gray-900"><code
        >{sourceCode}</code></pre>
    <div class="mt-3 flex justify-end gap-2">
      <button
        type="button"
        class="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
        onclick={handleCopy}>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted compile-time SVG constant -->
        <span class="mr-1 inline-flex">{@html COPY_ICON}</span>
        {copied ? 'Copied!' : 'Copy source'}
      </button>
    </div>
  </div>
</div>
