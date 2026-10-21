import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { lstat, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const hashBytes = value => createHash('sha256').update(value).digest('hex');
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
export async function downloadRanges(url, target, expected, { fetchImpl = fetch, signal = AbortSignal.timeout(3600000), chunkBytes = 16777216, concurrency = 4, onProgress = () => {}, onRetry = () => {} } = {}) {
  if (!Number.isSafeInteger(chunkBytes) || chunkBytes < 1 || chunkBytes > 16777216 || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16 || !Number.isSafeInteger(expected.bytes) || expected.bytes < 1 || expected.bytes > 6000000000 || !/^[a-f0-9]{64}$/.test(expected.sha256)) throw new Error('Invalid download limits');
  target = path.resolve(target);
  if (existsSync(target)) {
    if ((await stat(target)).size === expected.bytes && await digest(target) === expected.sha256) return;
    throw new Error('Existing model differs; retained.');
  }
  if (Math.ceil(expected.bytes / chunkBytes) > 10000) throw new Error('Too many download ranges');
  signal.throwIfAborted();
  const partial = target + '.partial', checkpoint = target + '.download.json', lock = target + '.lock', identity = randomUUID();
  for (const name of [partial, checkpoint, lock]) if (existsSync(name)) { const info = await lstat(name); if (!info.isFile() || info.isSymbolicLink() || name === lock && info.size > 1000) throw new Error('Unsafe existing download state retained'); }
  if (existsSync(lock)) {
    const previous = JSON.parse(await readFile(lock, 'utf8'));
    if (previous.version !== 1 || !Number.isSafeInteger(previous.pid) || previous.pid < 1 || typeof previous.identity !== 'string') throw new Error('Unknown download lock retained');
    let alive = true;
    try { process.kill(previous.pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; }
    if (alive) throw new Error('Another download process owns this target');
    await unlink(lock);
  }
  await writeFile(lock, JSON.stringify({ version: 1, pid: process.pid, identity }), { flag: 'wx' });
  let file, saving = Promise.resolve();
  const completed = new Map(), stopped = new AbortController(), activeSignal = AbortSignal.any([signal, stopped.signal]);
  const total = Math.ceil(expected.bytes / chunkBytes);
  let next = 0, written = 0, announced = -1;
  const publishProgress = () => {
    const percent = Math.floor(written * 100 / expected.bytes / 10) * 10;
    if (percent > announced) { announced = percent; onProgress(percent); }
  };
  async function saveCheckpoint() {
    const temporary = checkpoint + '.new-' + randomUUID();
    await writeFile(temporary, JSON.stringify({ version: 1, sha256: expected.sha256, bytes: expected.bytes, chunkBytes, completed: [...completed] }), { flag: 'wx' });
    await rename(temporary, checkpoint);
  }
  async function receive(start, end) {
    const response = await fetchImpl(url, { headers: { Range: 'bytes=' + start + '-' + end }, signal: AbortSignal.any([activeSignal, AbortSignal.timeout(90000)]) });
    if (response.status !== 206 || new URL(response.url || url).protocol !== 'https:' || response.headers.get('content-range') !== 'bytes ' + start + '-' + end + '/' + expected.bytes || !response.body) {
      await response.body?.cancel();
      const error = new Error('Server did not honor the bounded byte range');
      error.terminal = response.status !== 429 && response.status < 500;
      throw error;
    }
    const reader = response.body.getReader(), buffer = Buffer.alloc(end - start + 1);
    let length = 0;
    try {
      while (true) {
        const item = await reader.read(); if (item.done) break;
        if (length + item.value.length > buffer.length) throw new Error('Range exceeded byte budget');
        buffer.set(item.value, length); length += item.value.length;
      }
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    activeSignal.throwIfAborted();
    if (length !== buffer.length) throw new Error('Incomplete byte range');
    return buffer;
  }
  async function worker() {
    while (true) {
      activeSignal.throwIfAborted();
      const index = next++;
      if (index >= total) return;
      if (completed.has(index)) continue;
      const start = index * chunkBytes, end = Math.min(start + chunkBytes, expected.bytes) - 1;
      let buffer;
      for (let attempt = 0; attempt < 3; attempt++) {
        try { buffer = await receive(start, end); break; }
        catch (error) {
          activeSignal.throwIfAborted();
          if (error.terminal || attempt === 2) throw error;
          onRetry(index, attempt + 2);
          await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 1000));
        }
      }
      let offset = 0;
      while (offset < buffer.length) { const result = await file.write(buffer, offset, buffer.length - offset, start + offset); if (!result.bytesWritten) throw new Error('Model file write stalled'); offset += result.bytesWritten; }
      completed.set(index, hashBytes(buffer)); written += buffer.length; publishProgress();
      saving = saving.then(saveCheckpoint); await saving;
    }
  }
  try {
    if (existsSync(partial) !== existsSync(checkpoint)) throw new Error('Incomplete unknown download state retained; use a new target directory');
    file = await open(partial, existsSync(partial) ? 'r+' : 'wx');
    if (existsSync(checkpoint)) {
      if ((await stat(checkpoint)).size > 2000000) throw new Error('Download checkpoint too large');
      const previous = JSON.parse(await readFile(checkpoint, 'utf8'));
      if (previous.version !== 1 || previous.sha256 !== expected.sha256 || previous.bytes !== expected.bytes || previous.chunkBytes !== chunkBytes || !Array.isArray(previous.completed) || previous.completed.length > total) throw new Error('Different download checkpoint retained');
      for (const entry of previous.completed) {
        if (!Array.isArray(entry) || entry.length !== 2 || !Number.isInteger(entry[0]) || entry[0] < 0 || entry[0] >= total || !/^[a-f0-9]{64}$/.test(entry[1]) || completed.has(entry[0])) throw new Error('Invalid download checkpoint');
        const start = entry[0] * chunkBytes, buffer = Buffer.alloc(Math.min(chunkBytes, expected.bytes - start));
        const result = await file.read(buffer, 0, buffer.length, start);
        if (result.bytesRead === buffer.length && hashBytes(buffer) === entry[1]) { completed.set(entry[0], entry[1]); written += buffer.length; }
      }
    } else await saveCheckpoint();
    publishProgress();
    const workers = Array.from({ length: concurrency }, worker);
    try { await Promise.all(workers); }
    catch (error) { stopped.abort(); await Promise.allSettled(workers); throw error; }
    await saving;
    await file.close(); file = null;
    activeSignal.throwIfAborted();
    if (written !== expected.bytes || (await stat(partial)).size !== expected.bytes || await digest(partial) !== expected.sha256) throw new Error('Model integrity failed; partial retained and never published.');
    if (existsSync(target)) throw new Error('Target appeared during download; existing file retained.');
    await rename(partial, target);
  } finally {
    await file?.close();
    const currentLock = JSON.parse(await readFile(lock, 'utf8'));
    if (currentLock.identity === identity) await unlink(lock);
  }
}
