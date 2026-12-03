import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { deleteDuplicateFiles, scanDuplicates } from '../src/duplicateFinder.js';
import { createAppServer } from '../src/server.js';

test('scanDuplicates detects exact image/video duplicates and ignores unique files', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-dup-test-'));
  const subDir = path.join(tmpDir, 'nested');
  await fs.mkdir(subDir, { recursive: true });

  const imgA = path.join(tmpDir, 'photo1.jpg');
  const imgB = path.join(subDir, 'photo1_copy.jpg');
  const imgUnique = path.join(tmpDir, 'unique.png');
  const vidA = path.join(tmpDir, 'clip.mp4');
  const vidB = path.join(subDir, 'clip_dup.mp4');

  const sameImgBytes = Buffer.from('FAKE_JPEG_CONTENT_1234567890');
  const uniqueImgBytes = Buffer.from('DIFFERENT_PNG_CONTENT_123456');
  const sameVidBytes = Buffer.alloc(150 * 1024, 7); // > 64KB to exercise partial+full hash

  await fs.writeFile(imgA, sameImgBytes);
  await fs.writeFile(imgB, sameImgBytes);
  await fs.writeFile(imgUnique, uniqueImgBytes);
  await fs.writeFile(vidA, sameVidBytes);
  await fs.writeFile(vidB, sameVidBytes);

  try {
    const scanAll = await scanDuplicates(tmpDir, { mediaFilter: 'all', includeSubfolders: true });
    assert.equal(scanAll.summary.totalScannedFiles, 5);
    assert.equal(scanAll.summary.duplicateGroups, 2);
    assert.equal(scanAll.summary.duplicateFiles, 2);
    assert.equal(scanAll.summary.reclaimableBytes, sameImgBytes.length + sameVidBytes.length);

    const scanImgOnly = await scanDuplicates(tmpDir, { mediaFilter: 'image', includeSubfolders: true });
    assert.equal(scanImgOnly.summary.duplicateGroups, 1);
    assert.equal(scanImgOnly.groups[0].files[0].filePath, imgA);
    assert.equal(scanImgOnly.groups[0].files[1].filePath, imgB);

    // Ensure deleteDuplicateFiles blocks paths outside rootDir
    const outsideRes = await deleteDuplicateFiles(tmpDir, ['/etc/passwd']);
    assert.equal(outsideRes.deletedCount, 0);
    assert.equal(outsideRes.errors.length, 1);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('end-to-end HTTP duplicate workflow scans, previews, and deletes selected duplicates', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-dup-http-'));
  const f1 = path.join(tmpDir, 'a.jpg');
  const f2 = path.join(tmpDir, 'a_dup.jpg');
  const bytes = Buffer.from('JPEG_DUPLICATE_PAYLOAD_BYTES');
  await fs.writeFile(f1, bytes);
  await fs.writeFile(f2, bytes);

  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const scanRes = await fetch(`${baseUrl}/api/duplicates/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rootPath: tmpDir, mediaFilter: 'all', includeSubfolders: true })
    });
    assert.equal(scanRes.status, 200);
    const scan = await scanRes.json();
    assert.equal(scan.summary.duplicateGroups, 1);

    const previewRes = await fetch(
      `${baseUrl}/api/duplicates/preview?path=${encodeURIComponent(f1)}`
    );
    assert.equal(previewRes.status, 200);

    const delRes = await fetch(`${baseUrl}/api/duplicates/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rootPath: tmpDir, filePaths: [f2] })
    });
    assert.equal(delRes.status, 200);
    const del = await delRes.json();
    assert.equal(del.deletedCount, 1);
    assert.equal(del.freedBytes, bytes.length);

    const remaining = await fs.readdir(tmpDir);
    assert.deepEqual(remaining, ['a.jpg']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

