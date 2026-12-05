import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { AssetLibrary } from '../bridge-runtime/src/asset-library.mjs';
import { ConfigStore } from '../bridge-runtime/src/config-store.mjs';
import { ManagedCache } from '../bridge-runtime/src/managed-cache.mjs';

async function fixture(t) {
  const temp = await mkdtemp(path.join(await realpath(os.tmpdir()), 'cwb-managed-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const parent = path.join(temp, 'Managed Long Directory');
  await mkdir(parent);
  const store = new ConfigStore({ filePath: path.join(temp, 'config.json') });
  await store.load();
  const library = new AssetLibrary({ configStore: store });
  t.after(() => library.close());
  const cache = new ManagedCache({ configStore: store, env: {} });
  t.after(() => cache.close());
  return { temp, parent, store, library, cache };
}

test('managed roots accept Windows DOS aliases', { skip: process.platform !== 'win32' }, async t => {
  const { parent, store, library, cache } = await fixture(t);
  const { stdout } = await promisify(execFile)('cmd.exe',
    ['/d', '/c', 'for %I in ("%CWB_FIXTURE_DIR%") do @echo %~sI'],
    { env: { ...process.env, CWB_FIXTURE_DIR: parent }, windowsHide: true, windowsVerbatimArguments: true });
  const alias = stdout.trim();
  if (alias.toLowerCase() === parent.toLowerCase()) {
    t.skip('The fixture volume exposes no 8.3 alias for this path');
    return;
  }
  assert.equal(await realpath(alias), parent);
  const migration = await library.beginMigration(alias);
  assert.equal((await library.wait(migration.id)).status, 'completed');
  assert.equal(store.get().library.directory, path.join(parent, 'CodexWallpaperBridge-library'));
  const moved = await cache.beginMigration(alias);
  await cache.wait();
  assert.equal(cache.job(moved.id).status, 'completed', cache.job(moved.id).error);
  assert.equal(store.get().cache.directory, path.join(parent, 'CodexWallpaperBridge-cache'));
});

test('managed roots reject junctions or symlinks at an ancestor', async t => {
  const { temp, parent, store, library } = await fixture(t);
  const link = path.join(temp, 'redirect');
  await symlink(parent, link, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(library.beginMigration(link), /重解析目录/);
  const linked = new ManagedCache({ configStore: store, env: { CWB_CACHE_ROOT: path.join(link, 'CodexWallpaperBridge-cache') } });
  await assert.rejects(linked.init(), /cache_unsafe_directory/);
  await linked.close();
});
