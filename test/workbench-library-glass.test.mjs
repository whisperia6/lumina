import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import electron from 'electron';

test('wallpaper ordering and one-save glass styles in Electron across both locales, themes and viewport sizes', async t => {
  const profile = await mkdtemp(path.join(os.tmpdir(), 'cwb-library-glass-'));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const fixture = fileURLToPath(new URL('../test-support/workbench-library-glass.cjs', import.meta.url));
  const { stdout } = await promisify(execFile)(electron, [fixture, profile], { env, windowsHide: true, timeout: 45_000 });
  assert.match(stdout, /^CWB_LIBRARY_GLASS 8 layouts, 24 preset saves$/m);
});
