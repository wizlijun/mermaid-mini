<script lang="ts">
  import { Button } from '$/components/ui/button';
  import { canvasEditStore } from '$/util/canvasEdit';
  import EditIcon from '~icons/material-symbols/edit-outline-rounded';

  let { disabled = false }: { disabled?: boolean } = $props();
  let editMode = $derived($canvasEditStore.editMode);
</script>

<Button
  variant={editMode ? 'default' : 'ghost'}
  size="icon"
  title={editMode ? 'Exit edit mode' : 'Enter edit mode'}
  aria-pressed={editMode}
  {disabled}
  onclick={() => canvasEditStore.toggleEditMode()}>
  <EditIcon />
</Button>
