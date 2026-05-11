import { expect, test } from './test';

test.describe('canvasEdit', () => {
  test.beforeEach(async ({ editPage }) => {
    // The editPage fixture already navigates to /edit and dismisses the
    // editor-chooser modal. Wait for the default flowchart to render.
    await editPage.checkTextInView('Christmas');
  });

  test('edit mode toggle button is visible and enabled for flowchart', async ({ editPage }) => {
    // The EditModeToggle renders a <button title="Enter edit mode"> when edit
    // mode is off. It is only enabled when the diagram type has a registered
    // adapter (flowchart does).
    const editButton = editPage.page.locator('button[title="Enter edit mode"]');
    await expect(editButton).toBeVisible();
    await expect(editButton).toBeEnabled();
  });

  test('clicking edit mode toggle activates edit mode', async ({ editPage }) => {
    const enterBtn = editPage.page.locator('button[title="Enter edit mode"]');
    await enterBtn.click();

    // After activation the title changes to "Exit edit mode" and aria-pressed
    // becomes true, confirming the store flipped.
    const exitBtn = editPage.page.locator('button[title="Exit edit mode"]');
    await expect(exitBtn).toBeVisible();
    await expect(exitBtn).toHaveAttribute('aria-pressed', 'true');
  });

  test('clicking edit mode shows anchor handles on flowchart nodes', async ({ editPage }) => {
    const enterBtn = editPage.page.locator('button[title="Enter edit mode"]');
    await enterBtn.click();

    // CanvasOverlay renders one anchor button per node side once edit mode is on.
    // The default flowchart has 6 nodes × 4 sides = 24 anchors.
    const anchors = editPage.page.locator('button[aria-label^="Drag from"]');
    await expect(anchors.first()).toBeVisible({ timeout: 3000 });
    expect(await anchors.count()).toBeGreaterThan(10);
  });

  test('clicking a node in edit mode shows the floating menu', async ({ editPage }) => {
    const { page } = editPage;

    const enterBtn = page.locator('button[title="Enter edit mode"]');
    await enterBtn.click();

    // Wait for the overlay to be mounted (anchors present).
    await page.waitForSelector('button[aria-label^="Drag from"]', { timeout: 3000 });

    // Mermaid 11 flowchart nodes use <foreignObject> for labels, so we cannot
    // target by text inside SVG. Instead, click the first g.node group element
    // which covers the node's bounding box. The click bubbles to the SVG root
    // and onCanvasClick uses elementsFromPoint to identify which node was hit.
    const firstNode = page.locator('#view svg g.node').first();
    await firstNode.click();

    // NodeFloatingMenu appears above/below the selected node with an "Edit label"
    // button. Allow a brief moment for the reactive state to update.
    const editLabelBtn = page.locator('button[title="Edit label"]');
    await expect(editLabelBtn).toBeVisible({ timeout: 2000 });
  });

  test('toggling edit mode off hides anchor handles', async ({ editPage }) => {
    const { page } = editPage;

    const enterBtn = page.locator('button[title="Enter edit mode"]');
    await enterBtn.click();

    // Confirm anchors appear.
    await page.waitForSelector('button[aria-label^="Drag from"]', { timeout: 3000 });

    // Toggle off.
    const exitBtn = page.locator('button[title="Exit edit mode"]');
    await exitBtn.click();

    // Anchors should vanish.
    const anchors = page.locator('button[aria-label^="Drag from"]');
    await expect(anchors.first()).not.toBeVisible({ timeout: 2000 });
  });

  test('edit mode toggle is skipped for non-flowchart diagrams (pie)', async () => {
    // Interacting with the CodeMirror editor to swap diagram type mid-test is
    // involved and would duplicate coverage already in other spec files.
    // The canEdit reactive binding is unit-tested at the component level.
    test.skip(true, 'TODO: CodeMirror interaction for diagram type swap is covered by unit tests');
  });
});
