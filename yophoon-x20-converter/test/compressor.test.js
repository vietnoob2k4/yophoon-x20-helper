import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { computeTargetVideoBitrateKbps } from '../src/compressor.js';
import { createAppServer } from '../src/server.js';

const exec = promisify(execFile);

async function waitForCompressJob(baseUrl, jobId) {
  for (let i = 0; i < 80; i += 1) {
    const res = await fetch(`${baseUrl}/api/compress/jobs/${encodeURIComponent(jobId)}`);
    const job = await res.json();
    if (['completed', 'completed_with_errors', 'failed', 'cancelled'].includes(job.status)) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('Compress job timed out');
}

test('computeTargetVideoBitrateKbps calculates bitrate with safe minimum', () => {
  const kbps = computeTargetVideoBitrateKbps(60, 10, 96);
  // (10 * 8192 * 0.94) / 60 - 96 = 1187 kbps
  assert.ok(kbps >= 1150 && kbps <= 1220, `Got ${kbps}`);
  assert.equal(computeTargetVideoBitrateKbps(10000, 1, 96), 120);
});

test('HTTP /api/compress/scan and /start compress video and image while preserving originals', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-compress-'));
  const server = createAppServer();

  try {
    const vidPath = path.join(root, 'big_video.mp4');
    const imgPath = path.join(root, 'big_photo.png');

    // Create a high-bitrate noisy video and an uncompressed PNG
    await exec('ffmpeg', [
      '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=640x480:rate=25:duration=2',
      '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p',
      vidPath
    ]);
    await exec('ffmpeg', [
      '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=1280x960:d=1',
      '-frames:v', '1',
      imgPath
    ]);

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const scanRes = await fetch(`${baseUrl}/api/compress/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetPath: root, mediaFilter: 'all' })
    });
    assert.equal(scanRes.status, 200);
    const scan = await scanRes.json();
    assert.equal(scan.totalFiles, 2);
    assert.equal(scan.videoCount, 1);
    assert.equal(scan.imageCount, 1);

    const startRes = await fetch(`${baseUrl}/api/compress/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: root,
        videoMode: 'strong',
        videoMaxHeight: 480,
        imageQuality: 75,
        imageFormat: 'jpg',
        imageMaxSide: 800
      })
    });
    assert.equal(startRes.status, 202);
    const job = await waitForCompressJob(baseUrl, (await startRes.json()).id);
    assert.equal(job.status, 'completed', JSON.stringify(job));
    assert.equal(job.completedCount, 2);
    assert.ok(job.totalAfterBytes < job.totalBeforeBytes, `Expected smaller total: ${job.totalAfterBytes} vs ${job.totalBeforeBytes}`);

    // Originals still exist untouched
    await fs.access(vidPath);
    await fs.access(imgPath);
    for (const item of job.items) {
      await fs.access(item.outputPath);
      assert.ok(item.afterBytes > 0 && item.afterBytes < item.beforeBytes);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});
