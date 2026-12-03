import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { buildRcloneSyncArgs, parseRcloneStatsLine } from '../src/gdriveSync.js';
import { createAppServer } from '../src/server.js';

test('buildRcloneSyncArgs builds copy and sync commands safely', () => {
  const copyArgs = buildRcloneSyncArgs('/tmp/yophoon', 'gdrive', '/Yophoon_X20/Manga/', 'copy');
  assert.equal(copyArgs[0], 'copy');
  assert.equal(copyArgs[1], path.resolve('/tmp/yophoon'));
  assert.equal(copyArgs[2], 'gdrive:Yophoon_X20/Manga');

  const syncArgs = buildRcloneSyncArgs('/tmp/yophoon', 'my_drive:', '', 'sync');
  assert.equal(syncArgs[0], 'sync');
  assert.equal(syncArgs[2], 'my_drive:');

  assert.throws(() => buildRcloneSyncArgs('/tmp/yophoon', 'bad;remote', '', 'copy'));
});

test('parseRcloneStatsLine extracts percentage and summary text', () => {
  const parsed = parseRcloneStatsLine('Transferred: 12.5 MiB / 25 MiB, 50%, 2.5 MiB/s, ETA 5s');
  assert.equal(parsed.percent, 50);
  assert.ok(parsed.summaryLine.includes('50%'));
});

test('HTTP /api/health reports gdriveTooling and /api/gdrive/remotes & /api/gdrive/sync validate input', async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.ok(health.gdriveTooling);
    assert.equal(typeof health.gdriveTooling.available, 'boolean');

    const remotesRes = await fetch(`${baseUrl}/api/gdrive/remotes`);
    assert.equal(remotesRes.status, 200);
    const remotes = await remotesRes.json();
    assert.ok(Array.isArray(remotes.remotes));

    const badSyncRes = await fetch(`${baseUrl}/api/gdrive/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ localFolder: '', remoteName: '' })
    });
    assert.equal(badSyncRes.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

