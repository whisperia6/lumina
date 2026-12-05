import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createMediaServer } from '../bridge-runtime/src/media-server.mjs';

test('disconnect during preview resolution opens no stream and disconnect during transfer closes its FD', { timeout: 5000 }, async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cwb-disconnect-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'preview.png');
  await writeFile(file, '');
  await truncate(file, 32 * 1024 * 1024);
  const projects = [{ id: 'preview', type: 'image', previewPath: file, rootPath: dir }];
  const streams = [];
  const stream = fs.createReadStream;
  t.mock.method(fs, 'createReadStream', (...args) => {
    const reader = stream(...args);
    streams.push({ reader, closed: new Promise(resolve => reader.once('close', resolve)) });
    return reader;
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  let pendingResolution = false;
  const server = createMediaServer({ getProjects: async () => {
    if (pendingResolution) {
      entered.resolve();
      await release.promise;
    }
    return projects;
  } });
  await server.start();
  t.after(() => server.close());
  pendingResolution = true;
  const url = new URL('api/preview/preview', server.baseUrl);
  const aborted = get(url);
  aborted.on('error', () => {});
  await entered.promise;
  const socketClosed = new Promise(resolve => aborted.socket.once('close', resolve));
  aborted.destroy();
  await socketClosed;
  // Give the server time to observe the peer close before releasing lookup.
  await new Promise(resolve => setTimeout(resolve, 50));
  pendingResolution = false;
  release.resolve();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(streams.length, 0);

  const transfer = get(url);
  const [response] = await once(transfer, 'response');
  assert.equal(response.statusCode, 200);
  response.destroy();
  assert.equal(streams.length, 1);
  await streams[0].closed;
  assert.equal(streams[0].reader.destroyed, true);
  assert.equal(streams[0].reader.fd, null);
});
