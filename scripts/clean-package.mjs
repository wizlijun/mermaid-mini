#!/usr/bin/env node
/**
 * Post-process the `dist/` output from `svelte-package`:
 *   - Remove all *.test.* files (unit tests aren't useful to consumers)
 *   - Remove app-specific files that aren't part of the canvas-edit library
 *
 * Library entry points kept:
 *   dist/index.{js,d.ts}
 *   dist/components/index.{js,d.ts}
 *   dist/components/{CanvasOverlay,CanvasContextMenu,DragTimeEdgeTypePicker,
 *                    EdgeFloatingMenu,EdgeTypePicker,EditModeToggle,
 *                    InlineLabelEditor,NodeFloatingMenu,PatchErrorModal,
 *                    ShapePicker}.svelte (+ .d.ts)
 *   dist/util/canvasEdit/**           (all of canvasEdit minus tests)
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

const DIST = path.resolve('dist');

const KEEP_COMPONENTS = new Set([
  'CanvasContextMenu',
  'CanvasOverlay',
  'DragTimeEdgeTypePicker',
  'EdgeFloatingMenu',
  'EdgeTypePicker',
  'EditModeToggle',
  'InlineLabelEditor',
  'NodeFloatingMenu',
  'PatchErrorModal',
  'ShapePicker',
  'index'
]);

async function walk(dir, fn) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      await walk(full, fn);
    } else {
      await fn(full);
    }
  }
}

async function rmIfExists(p) {
  try {
    await fs.rm(p, { force: true, recursive: true });
  } catch {}
}

async function pruneEmptyDirs(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.isDirectory()) await pruneEmptyDirs(path.join(dir, e.name));
  }
  const remaining = await fs.readdir(dir);
  if (remaining.length === 0 && dir !== DIST) {
    await fs.rmdir(dir);
  }
}

async function main() {
  // 1) Remove test files
  await walk(DIST, async (file) => {
    if (/\.test\.(ts|js|d\.ts|svelte)$/.test(file)) {
      await rmIfExists(file);
    }
  });

  // 2) Trim components/ to only the canvas-edit components (and shared `index`).
  //    Also nuke subdirectories (Card/, History/, ui/, migration/) — none are
  //    referenced by the kept canvas components after the EditModeToggle
  //    refactor that dropped the shadcn Button dep.
  const componentsDir = path.join(DIST, 'components');
  if (await fs.stat(componentsDir).catch(() => null)) {
    const entries = await fs.readdir(componentsDir, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(componentsDir, e.name);
      if (e.isDirectory()) {
        await rmIfExists(full);
        continue;
      }
      const base = e.name.replace(/\.(svelte|d\.ts|js)$/, '');
      if (
        ['.svelte', '.js', '.d.ts'].some((s) => e.name.endsWith(s)) &&
        !KEEP_COMPONENTS.has(base)
      ) {
        await rmIfExists(full);
      }
    }
  }

  // 3) Remove top-level app helpers we don't want exported. We KEEP style.css
  //    (compiled by `build:lib-css`) and styles.css.d.ts if svelte-package
  //    emitted one.
  for (const f of [
    'constants.js',
    'constants.d.ts',
    'utils.js',
    'utils.d.ts',
    'types.d.ts',
    'styles.css'
  ]) {
    await rmIfExists(path.join(DIST, f));
  }

  // 4) Remove app-only util files (keep canvasEdit/)
  const utilDir = path.join(DIST, 'util');
  if (await fs.stat(utilDir).catch(() => null)) {
    const entries = await fs.readdir(utilDir, { withFileTypes: true });
    for (const e of entries) {
      if (e.isFile()) {
        // top-level util/*.{js,d.ts} are app helpers (state, mermaid, autoSync, etc)
        await rmIfExists(path.join(utilDir, e.name));
      } else if (e.isDirectory() && e.name !== 'canvasEdit') {
        await rmIfExists(path.join(utilDir, e.name));
      }
    }
  }

  // 5) Remove now-empty directories
  await pruneEmptyDirs(DIST);

  // 6) Final summary
  let count = 0;
  await walk(DIST, async () => {
    count++;
  });
  console.log(`[clean-package] dist/ pruned — ${count} files remain`);
}

main().catch((err) => {
  console.error('[clean-package] failed:', err);
  process.exit(1);
});
