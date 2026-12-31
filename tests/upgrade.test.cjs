const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { Store } = require('../src/storage.cjs');
const { DownloadQueue } = require('../src/queue.cjs');
const { DownloadManager } = require('../src/downloads.cjs');
const { filenameFor } = require('../src/video.cjs');
const { bookmarkUrl, importBookmarks, exportBookmarks } = require('../src/library.cjs');
const { plan, due, profileList } = require('../src/creator.cjs');
const dir = () => fs.mkdtemp(path.join(os.tmpdir(), 'tikdesk-upgrade-'));
const args = {
  filePath: path.resolve('one.mp4'),
  pageUrl: 'https://www.tiktok.com/@a/video/123456',
  videoId: '123456',
  url: 'https://v.tiktokcdn.com/video.mp4',
};
const finish = async (q) => {
  await q.setPaused(false);
  while (q.pumping) await new Promise((r) => setTimeout(r, 5));
};
test('Backup recovers valid settings and refuses to replace two damaged copies', async () => {
  const root = await dir(),
    store = new Store(root),
    file = path.join(root, 'demo.json');
  await store.save('demo.json', [1]);
  await store.save('demo.json', [2]);
  await fs.writeFile(file, 'bad');
  assert.deepEqual(await store.read('demo.json', [], Array.isArray), [1]);
  assert.equal(await fs.readFile(file, 'utf8'), '[1]');
  await fs.writeFile(file, 'bad');
  await fs.writeFile(file + '.bak', '{}');
  await store.read('demo.json', [], Array.isArray);
  await assert.rejects(store.save('demo.json', []));
  assert.equal(await fs.readFile(file, 'utf8'), 'bad');
});
test('Queue rollback on storage failure, pause and restore message', async () => {
  const q = new DownloadQueue({ run: async () => ({ status: 'completed' }) });
  const row = await q.add(args);
  q.persist = async () => {
    throw Error('ENOSPC');
  };
  await assert.rejects(q.cancel(row.id));
  assert.equal(row.status, 'queued');
  await assert.rejects(q.remove(row.id));
  assert.equal(q.rows.length, 1);
  assert.ok(q.paused);
  q.restore([{ ...row, status: 'failed', error: 'Offline' }]);
  assert.equal(q.rows[0].error, 'Offline');
});
test('Queue reorder, bounded retry, retry all and stop on empty', async () => {
  let count = 0;
  const q = new DownloadQueue({
    retryDelay: 1,
    run: async () => (++count < 4 ? { status: 'failed', transient: true } : { status: 'completed' }),
  });
  await q.add(args);
  const row = await q.add({ ...args, filePath: path.resolve('second.mp4') });
  await q.move(row.id, -1);
  assert.equal(q.rows[0], row);
  await finish(q);
  assert.equal(count, 4);
  assert.equal(row.status, 'failed');
  assert.ok(q.paused);
  await q.retry();
  await finish(q);
  assert.equal(row.status, 'completed');
  assert.equal(count, 5);
});
test('No queue task is lost at the history limit', async () => {
  const q = new DownloadQueue({ capacity: () => false, run: () => assert.fail() });
  const row = await q.add(args);
  await finish(q);
  assert.equal(row.status, 'queued');
  assert.match(q.message, /pełna/);
});
test('Late file conflict preserves original, optional copy receives new name', async () => {
  const root = await dir(),
    filePath = path.join(root, 'film.mp4'),
    clip = await fs.readFile(path.join(__dirname, 'fixtures/clip.mp4'));
  const manager = new DownloadManager({
    conflict: async () => true,
    fetch: async () => {
      await fs.writeFile(filePath, 'keep', { flag: 'wx' });
      return new Response(clip, { headers: { 'content-type': 'video/mp4' } });
    },
  });
  const result = await manager.start({ ...args, filePath });
  assert.equal(result.status, 'completed');
  assert.equal(result.filename, 'film (1).mp4');
  assert.equal(await fs.readFile(filePath, 'utf8'), 'keep');
  assert.deepEqual(await fs.readFile(result.filePath), clip);
});
test('Reject size mismatch even if container is valid', async () => {
  const filePath = path.join(await dir(), 'film.mp4');
  const manager = new DownloadManager({
    fetch: async () =>
      new Response(await fs.readFile(path.join(__dirname, 'fixtures/clip.mp4')), {
        headers: { 'content-type': 'video/mp4', 'content-length': '90000' },
      }),
  });
  assert.equal((await manager.start({ ...args, filePath })).status, 'failed');
  await assert.rejects(fs.access(filePath));
});
test('Bookmarks retain searches and collections without tracking', () => {
  const url = bookmarkUrl('https://www.tiktok.com/search?q=kot&tracking=other');
  assert.equal(url, 'https://www.tiktok.com/search?q=kot');
  const data = exportBookmarks([
    { title: 'Kot', url, folder: 'Zwierzęta', favorite: true, note: 'Test', tags: 'kot' },
  ]);
  const r = importBookmarks(data, []).rows[0];
  assert.equal(r.note, 'Test');
  assert.equal(r.folder, 'Zwierzęta');
  assert.ok(r.favorite);
});
test('Creator date, duplicate reminders and profile path validation', () => {
  const r = plan({ title: 'Test', status: 'Zaplanowane', date: '2020-01-01T10:00', remind: true });
  assert.ok(due(r));
  assert.ok(!due({ ...r, notified: true }));
  assert.ok(!due({ ...r, status: 'Opublikowane' }));
  assert.throws(() => plan({ ...r, date: '' }));
  assert.ok(
    !profileList({
      active: 'default',
      rows: [
        { name: 'Główny', id: 'default' },
        { name: 'bad', id: '../' },
      ],
    }),
  );
});
test('Naming handles forbidden characters and Windows reserved names', () => {
  assert.equal(filenameFor({ author: 'A/B', id: '123456' }, '{autor}-{id}'), 'A_B-123456.mp4');
  assert.equal(filenameFor({}, 'CON'), '_CON.mp4');
});
