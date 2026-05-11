<script lang="ts">
  import type { ViewportRect } from '$/util/canvasEdit';

  let {
    initialLabel,
    nodeRect,
    onCancel,
    onSubmit,
    value = $bindable(initialLabel)
  }: {
    initialLabel: string;
    nodeRect: ViewportRect;
    onCancel: () => void;
    onSubmit: (value: string) => void;
    value?: string;
  } = $props();

  let isMultiline = $derived(initialLabel.includes('<br>') || initialLabel.includes('\n'));
  let inputEl: HTMLInputElement | HTMLTextAreaElement | undefined = $state();

  $effect(() => {
    if (inputEl) {
      inputEl.focus();
      inputEl.select();
    }
  });

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !isMultiline) {
      event.preventDefault();
      onSubmit(value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  }

  function handleBlur() {
    onSubmit(value);
  }
</script>

<div
  class="pointer-events-auto fixed"
  style="left:{nodeRect.left}px;top:{nodeRect.top}px;width:{nodeRect.width}px;height:{nodeRect.height}px">
  {#if isMultiline}
    <textarea
      bind:this={inputEl}
      bind:value
      class="h-full w-full resize-none rounded border-2 border-blue-500 bg-white px-2 py-1 text-center text-sm dark:bg-gray-900"
      onblur={handleBlur}
      onkeydown={handleKeydown}>
    </textarea>
  {:else}
    <input
      type="text"
      bind:this={inputEl}
      bind:value
      class="h-full w-full rounded border-2 border-blue-500 bg-white px-2 text-center text-sm dark:bg-gray-900"
      onblur={handleBlur}
      onkeydown={handleKeydown} />
  {/if}
</div>
