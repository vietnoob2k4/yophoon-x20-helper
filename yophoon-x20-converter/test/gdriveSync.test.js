import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  buildRcloneDriveToDriveArgs,
  buildRcloneSyncArgs,
  parseGdriveSourceSpec,
  parseRcloneStatsLine,
  suggestNextRemoteName
} from '../src/gdriveSync.js';
import { createAppServer } from '../src/server.js';

const execFileAsync = promisify(execFile);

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

test('suggestNextRemoteName and parseGdriveSourceSpec handle multi-account names, URLs, and Folder IDs', () => {
  assert.equal(suggestNextRemoteName([]), 'gdrive');
  assert.equal(suggestNextRemoteName(['gdrive']), 'gdrive_2');
  assert.equal(suggestNextRemoteName(['gdrive', 'gdrive_2']), 'gdrive_3');

  assert.deepEqual(parseGdriveSourceSpec(''), { kind: 'path', folderPath: '' });
  assert.deepEqual(parseGdriveSourceSpec('/Backup/Manga/'), {
    kind: 'path',
    folderPath: 'Backup/Manga'
  });

  assert.deepEqual(
    parseGdriveSourceSpec('https://drive.google.com/drive/folders/1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-?usp=sharing'),
    {
      kind: 'folderId',
      folderId: '1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-',
      resourceKey: ''
    }
  );

  assert.deepEqual(
    parseGdriveSourceSpec('https://drive.google.com/drive/u/0/folders/1AbCdEfGhIjKlMnOp?resourcekey=0-xyz_123'),
    {
      kind: 'folderId',
      folderId: '1AbCdEfGhIjKlMnOp',
      resourceKey: '0-xyz_123'
    }
  );

  assert.deepEqual(parseGdriveSourceSpec('id:1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-'), {
    kind: 'folderId',
    folderId: '1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-',
    resourceKey: ''
  });

  assert.deepEqual(
    parseGdriveSourceSpec('1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-', { isFolderId: true }),
    {
      kind: 'folderId',
      folderId: '1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-',
      resourceKey: ''
    }
  );

  assert.throws(() => parseGdriveSourceSpec('https://example.com/folders/123'));
  assert.throws(() => parseGdriveSourceSpec('bad folder id', { isFolderId: true }));
});

test('buildRcloneDriveToDriveArgs builds two-account copy/sync commands safely', () => {
  const args = buildRcloneDriveToDriveArgs({
    sourceRemoteName: 'gdrive_1',
    destRemoteName: 'gdrive_2',
    sourceFolder: 'https://drive.google.com/drive/folders/1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-',
    destFolder: '/Copied_Folder_Backup/',
    mode: 'copy',
    sharedWithMe: true,
    serverSide: true,
    skipGoogleDocs: true
  });

  assert.equal(args[0], 'copy');
  assert.equal(args[1], 'gdrive_1,root_folder_id=1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-,shared_with_me=true:');
  assert.equal(args[2], 'gdrive_2:Copied_Folder_Backup');
  assert.ok(args.includes('--drive-server-side-across-configs'));
  assert.ok(args.includes('--drive-skip-gdocs'));

  assert.throws(
    () =>
      buildRcloneDriveToDriveArgs({
        sourceRemoteName: 'gdrive',
        destRemoteName: 'gdrive',
        sourceFolder: 'SameFolder',
        destFolder: 'SameFolder',
        mode: 'sync'
      }),
    /trùng nhau/i
  );

  // Same remote is allowed when source is a different folder or a shared Folder ID
  const sameAccountDifferentFolder = buildRcloneDriveToDriveArgs({
    sourceRemoteName: 'gdrive',
    destRemoteName: 'gdrive',
    sourceFolder: '1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-',
    sourceIsFolderId: true,
    destFolder: 'Copied_Folder_Backup',
    mode: 'copy'
  });
  assert.equal(sameAccountDifferentFolder[1], 'gdrive,root_folder_id=1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-:');
  assert.equal(sameAccountDifferentFolder[2], 'gdrive:Copied_Folder_Backup');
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

test('HTTP drive-to-drive endpoints list remotes/folders and execute two-account sync via rclone', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-gdrive-d2d-'));
  try {
    const logFile = path.join(dir, 'rclone-calls.json');
    const mockRclone = path.join(dir, 'mock-rclone');
    await fs.writeFile(
      mockRclone,
      `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'version') { console.log('rclone v1.60.1-mock'); process.exit(0); }
if (args[0] === 'listremotes') { console.log('gdrive_a:\\ngdrive_b:\\n'); process.exit(0); }
if (args[0] === 'lsjson') {
  console.log(JSON.stringify([
    { Name: 'MangaBackup', Path: 'MangaBackup', ID: 'folder_123', IsDir: true },
    { Name: 'Videos', Path: 'Videos', ID: 'folder_456', IsDir: true }
  ]));
  process.exit(0);
}
fs.writeFileSync(process.env.RCLONE_LOG, JSON.stringify(args));
console.log('Transferred: 10 MiB / 10 MiB, 100%, 5 MiB/s, ETA 0s');
`,
      { mode: 0o755 }
    );

    const serverUrl = new URL('../src/server.js', import.meta.url).href;
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
import assert from 'node:assert/strict';
import { createAppServer } from ${JSON.stringify(serverUrl)};
const server = createAppServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
try {
  const remotes = await (await fetch(base + '/api/gdrive/remotes')).json();
  assert.deepEqual(remotes.remotes, ['gdrive_a', 'gdrive_b']);

  const foldersRes = await fetch(base + '/api/gdrive/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ remoteName: 'gdrive_a', folderPath: '' })
  });
  assert.equal(foldersRes.status, 200);
  const foldersData = await foldersRes.json();
  assert.equal(foldersData.folders.length, 2);
  assert.equal(foldersData.folders[0].name, 'MangaBackup');

  const badRes = await fetch(base + '/api/gdrive/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      syncType: 'drive_to_drive',
      sourceRemoteName: 'gdrive_a',
      sourceFolder: 'Same',
      remoteName: 'gdrive_a',
      remoteFolder: 'Same',
      mode: 'copy'
    })
  });
  assert.equal(badRes.status, 400);

  const syncRes = await fetch(base + '/api/gdrive/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      syncType: 'drive_to_drive',
      sourceRemoteName: 'gdrive_a',
      sourceFolder: '1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-',
      sourceIsFolderId: true,
      remoteName: 'gdrive_b',
      remoteFolder: 'Copied_Folder_Backup',
      mode: 'copy',
      serverSide: true,
      skipGoogleDocs: true
    })
  });
  assert.equal(syncRes.status, 202);
  let job = await syncRes.json();
  assert.equal(job.syncType, 'drive_to_drive');
  while (job.status === 'running') {
    await new Promise((r) => setTimeout(r, 25));
    job = await (await fetch(base + '/api/gdrive/jobs/' + job.id)).json();
  }
  assert.equal(job.status, 'completed');
  assert.equal(job.percent, 100);
  console.log('D2D_HTTP_OK');
} finally {
  await new Promise((r) => server.close(r));
}
`
      ],
      {
        env: { ...process.env, RCLONE_PATH: mockRclone, RCLONE_LOG: logFile },
        timeout: 30000
      }
    );

    assert.match(stdout, /D2D_HTTP_OK/);
    const invokedArgs = JSON.parse(await fs.readFile(logFile, 'utf8'));
    assert.equal(invokedArgs[0], 'copy');
    assert.equal(invokedArgs[1], 'gdrive_a,root_folder_id=1FfYhW9tIBGIomrg7NkYAzQ4MckXHfQd-:');
    assert.equal(invokedArgs[2], 'gdrive_b:Copied_Folder_Backup');
    assert.ok(invokedArgs.includes('--drive-server-side-across-configs'));
    assert.ok(invokedArgs.includes('--drive-skip-gdocs'));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

