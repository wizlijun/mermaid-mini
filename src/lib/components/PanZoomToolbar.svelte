<script lang="ts">
  import EditModeToggle from '$lib/components/EditModeToggle.svelte';
  import FloatingToolbar from '$lib/components/FloatingToolbar.svelte';
  import { Button } from '$lib/components/ui/button';
  import { Separator } from '$lib/components/ui/separator';
  import type { PanZoomState } from '$lib/util/panZoom';
  import { urlsStore } from '$lib/util/state';
  import ExpandIcon from '~icons/material-symbols/open-in-full-rounded';
  import ArrowsToCircleIcon from '~icons/material-symbols/screenshot-frame-2';
  import MagnifyingGlassPlusIcon from '~icons/material-symbols/zoom-in';
  import MagnifyingGlassMinusIcon from '~icons/material-symbols/zoom-out';

  let { panZoomState, canEdit = false }: { panZoomState: PanZoomState; canEdit?: boolean } =
    $props();
</script>

<FloatingToolbar>
  <Button variant="ghost" size="icon" title="Reset view" onclick={() => panZoomState.reset()}>
    <ArrowsToCircleIcon />
  </Button>
  <Separator orientation="vertical" />
  <Button
    variant="ghost"
    size="icon"
    class="hidden sm:block"
    onclick={() => panZoomState.zoomOut()}>
    <MagnifyingGlassMinusIcon />
  </Button>
  <Button variant="ghost" size="icon" class="hidden sm:block" onclick={() => panZoomState.zoomIn()}>
    <MagnifyingGlassPlusIcon />
  </Button>
  <Separator orientation="vertical" class="hidden sm:block" />
  <Button variant="ghost" size="icon" title="Full Screen" href={$urlsStore.view} target="_blank">
    <ExpandIcon />
  </Button>
  <Separator orientation="vertical" />
  <EditModeToggle disabled={!canEdit} />
</FloatingToolbar>
