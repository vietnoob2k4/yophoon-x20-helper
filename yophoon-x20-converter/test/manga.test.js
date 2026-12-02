import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { computePaddingWidth, padNumbersInName } from '../src/mangaRenamer.js';
import { createAppServer } from '../src/server.js';

test('computePaddingWidth and padNumbersInName handle 2-digit, 3-digit, 5-digit (10000), and long IDs safely', () => {
  assert.equal(computePaddingWidth(['1', '2', '10'], 'auto'), 2);
  assert.equal(computePaddingWidth(['1', '99', '105'], 'auto'), 3);
  assert.equal(computePaddingWidth(['1', '500', '10000'], 'auto'), 5);
  assert.equal(computePaddingWidth(['20261129_1', '20261129_12'], 'auto'), 2);
  assert.equal(computePaddingWidth(['1', '2'], 'fixed_3'), 3);
  assert.equal(computePaddingWidth(['1', '2'], 'fixed_5'), 5);

  assert.equal(padNumbersInName('1', 2), '01');
  assert.equal(padNumbersInName('10', 2), '10');
  assert.equal(padNumbersInName('1', 5), '00001');
  assert.equal(padNumbersInName('10000', 5), '10000');
  assert.equal(padNumbersInName('20261129_1', 2), '20261129_01');
  assert.equal(padNumbersInName('Tập 1 - Trang 2', 2, true), 'Tap_01_-_Trang_02');
});

test('manga scanner and renamer process nested manga folders, chapter folders, and conflicts cleanly via HTTP', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-manga-test-'));
  const server = createAppServer();

  try {
    // Manga A: 1.jpg, 2.jpg, 10.jpg, 12.jpg
    const mangaA = path.join(rootDir, 'Naruto');
    await fs.mkdir(mangaA, { recursive: true });
    for (const name of ['1.jpg', '2.jpg', '10.jpg', '12.jpg']) {
      await fs.writeFile(path.join(mangaA, name), `img-${name}`);
    }

    // Manga B: nested Chap 1 (1.png, 2.png, 105.png), Chap 2 (already 001.jpg), Chap 10 (1.jpg)
    const chap1 = path.join(rootDir, 'One Piece', 'Chap 1');
    const chap2 = path.join(rootDir, 'One Piece', 'Chap 2');
    const chap10 = path.join(rootDir, 'One Piece', 'Chap 10');
    await fs.mkdir(chap1, { recursive: true });
    await fs.mkdir(chap2, { recursive: true });
    await fs.mkdir(chap10, { recursive: true });

    await fs.writeFile(path.join(chap1, '1.png'), 'p1');
    await fs.writeFile(path.join(chap1, '2.png'), 'p2');
    await fs.writeFile(path.join(chap1, '105.png'), 'p105');
    await fs.writeFile(path.join(chap2, '001.jpg'), 'c2p1');
    await fs.writeFile(path.join(chap10, '1.jpg'), 'c10p1');

    // Manga Conflict: both 1.jpg and 01.jpg exist plus 2.jpg
    const conflictDir = path.join(rootDir, 'Conflict Manga');
    await fs.mkdir(conflictDir, { recursive: true });
    await fs.writeFile(path.join(conflictDir, '1.jpg'), 'old-1');
    await fs.writeFile(path.join(conflictDir, '01.jpg'), 'existing-01');
    await fs.writeFile(path.join(conflictDir, '2.jpg'), 'old-2');

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Verify UI serves Manga tab & confirmation modal
    const htmlRes = await fetch(baseUrl);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('id="mangaTabPanel"'));
    assert.ok(html.includes('id="mangaConfirmModal"'));

    // Scan entire root manga folder
    const scanRes = await fetch(`${baseUrl}/api/manga/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rootPath: `"${rootDir}"`,
        padMode: 'auto',
        includeSubfolders: true,
        renameFolders: true
      })
    });
    assert.equal(scanRes.status, 200);
    const scan = await scanRes.json();

    assert.equal(scan.summary.mangaFoldersWithImages, 5);
    assert.equal(scan.summary.filesToRename, 6); // Naruto(1,2) + Chap1(1,2) + Chap10(1) + Conflict(2)
    assert.equal(scan.summary.foldersToRename, 2); // Chap 1 -> Chap 01, Chap 2 -> Chap 02
    assert.equal(scan.summary.conflicts, 1); // Conflict Manga/1.jpg

    // Execute rename across all discovered folders
    const renameRes = await fetch(`${baseUrl}/api/manga/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rootPath: scan.rootPath,
        padMode: 'auto',
        includeSubfolders: true,
        renameFolders: true
      })
    });
    assert.equal(renameRes.status, 200);
    const renameResult = await renameRes.json();

    assert.equal(renameResult.renamedFiles, 6);
    assert.equal(renameResult.renamedFolders, 2);
    assert.equal(renameResult.conflictsSkipped, 1);
    assert.deepEqual(renameResult.errors, []);

    // Verify Naruto files on disk sort naturally
    const narutoFiles = (await fs.readdir(mangaA)).sort();
    assert.deepEqual(narutoFiles, ['01.jpg', '02.jpg', '10.jpg', '12.jpg']);

    // Verify One Piece subfolders renamed and Chap 1 padded to 3 digits
    const onePieceDirs = (await fs.readdir(path.join(rootDir, 'One Piece'))).sort();
    assert.deepEqual(onePieceDirs, ['Chap 01', 'Chap 02', 'Chap 10']);

    const chap01Files = (await fs.readdir(path.join(rootDir, 'One Piece', 'Chap 01'))).sort();
    assert.deepEqual(chap01Files, ['001.png', '002.png', '105.png']);

    const chap10Files = (await fs.readdir(path.join(rootDir, 'One Piece', 'Chap 10'))).sort();
    assert.deepEqual(chap10Files, ['01.jpg']);

    // Verify existing-01 was NOT overwritten in Conflict Manga
    assert.equal(await fs.readFile(path.join(conflictDir, '01.jpg'), 'utf8'), 'existing-01');
    assert.equal(await fs.readFile(path.join(conflictDir, '1.jpg'), 'utf8'), 'old-1');
    assert.equal(await fs.readFile(path.join(conflictDir, '02.jpg'), 'utf8'), 'old-2');

    // Re-scan should now report 0 files and 0 folders needing rename
    const rescanRes = await fetch(`${baseUrl}/api/manga/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rootPath: rootDir,
        padMode: 'auto',
        includeSubfolders: true,
        renameFolders: true
      })
    });
    const rescan = await rescanRes.json();
    assert.equal(rescan.summary.filesToRename, 0);
    assert.equal(rescan.summary.foldersToRename, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(rootDir, { recursive: true, force: true });
  }
});
