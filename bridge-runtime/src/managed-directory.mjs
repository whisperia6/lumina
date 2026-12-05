import { lstat, mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';

export function sameManagedPath(a, b) {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

export async function canonicalManagedDirectory(directory, unsafe, { create = false, recursive = false } = {}) {
  const resolved = path.resolve(directory);
  const { root } = path.parse(resolved);
  const segments = resolved.slice(root.length).split(path.sep).filter(Boolean);
  let canonical = await realpath(root);
  for (const [index, segment] of segments.entries()) {
    const candidate = path.join(canonical, segment);
    const info = await lstat(candidate, { bigint: true }).catch(async error => {
      if (error.code !== 'ENOENT' || !create || (!recursive && index !== segments.length - 1)) throw error;
      await mkdir(candidate).catch(error => { if (error.code !== 'EEXIST') throw error; });
      return lstat(candidate, { bigint: true });
    });
    if (!info.isDirectory() || info.isSymbolicLink()) throw unsafe();
    const actual = await realpath(candidate);
    if (!sameManagedPath(candidate, actual)) {
      // A DOS alias may change the basename, but it still identifies the same
      // directory under the already-verified parent.
      if (process.platform !== 'win32' || !sameManagedPath(canonical, path.dirname(actual))) throw unsafe();
      const identity = await lstat(actual, { bigint: true });
      if (!identity.isDirectory() || identity.isSymbolicLink() || info.dev !== identity.dev || info.ino !== identity.ino) throw unsafe();
    }
    canonical = actual;
  }
  return canonical;
}
