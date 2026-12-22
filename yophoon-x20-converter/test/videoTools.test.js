import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { probeFile } from '../src/ffmpeg.js';
import { createAppServer } from '../src/server.js';
import { formatSplitPartName } from '../src/videoTools.js';

const exec = promisify(execFile);

async function waitForVideoToolJob(baseUrl, jobId) {
  for (let i = 0; i < 80; i += 1) {
    const res = await fetch(`${baseUrl}/api/video-tools/jobs/${encodeURIComponent(jobId)}`);
    const job = await res.json();
    if (['completed', 'failed', 'cancelled'].includes(job.status)) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('Video tool job timed out');
}

async function sampleRgbAtSecond(filePath, sec) {
  const { stdout } = await exec(
    'ffmpeg',
    [
      '-v', 'error',
      '-ss', String(sec),
      '-i', filePath,
      '-frames:v', '1',
      '-vf', 'scale=1:1',
      '-pix_fmt', 'rgb24',
      '-f', 'rawvideo',
      'pipe:1'
    ],
    { encoding: 'buffer' }
  );
  return [stdout[0], stdout[1], stdout[2]];
}

test('formatSplitPartName zero-pads part numbers based on total count', () => {
  assert.equal(formatSplitPartName(1, 3, 'movie'), '01_movie.mp4');
  assert.equal(formatSplitPartName(9, 10, 'movie'), '09_movie.mp4');
  assert.equal(formatSplitPartName(5, 120, 'movie'), '005_movie.mp4');
});

test('HTTP /api/video-tools/split and /merge split a long video into numbered parts and merge in custom order', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-vtools-'));
  const server = createAppServer();

  try {
    // 3-second video: Red (0-1s), Green (1-2s), Blue (2-3s) + silent audio
    const input = path.join(root, 'sample.mp4');
    await exec('ffmpeg', [
      '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=red:s=320x240:r=15:d=1',
      '-f', 'lavfi', '-i', 'color=c=lime:s=320x240:r=15:d=1',
      '-f', 'lavfi', '-i', 'color=c=blue:s=320x240:r=15:d=1',
      '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100:d=3',
      '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]',
      '-map', '[v]', '-map', '3:a',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      input
    ]);

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Split into 3 parts
    const splitRes = await fetch(`${baseUrl}/api/video-tools/split`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath: input, partsCount: 3 })
    });
    assert.equal(splitRes.status, 202);
    const splitJob = await waitForVideoToolJob(baseUrl, (await splitRes.json()).id);
    assert.equal(splitJob.status, 'completed', splitJob.error);
    assert.equal(splitJob.parts.length, 3);
    assert.deepEqual(
      splitJob.parts.map((p) => p.fileName),
      ['01_sample.mp4', '02_sample.mp4', '03_sample.mp4']
    );

    // 2. Merge back in custom reordered sequence: Blue (03), Red (01), Green (02)
    const reordered = [
      splitJob.parts[2].outputPath,
      splitJob.parts[0].outputPath,
      splitJob.parts[1].outputPath
    ];
    const mergeRes = await fetch(`${baseUrl}/api/video-tools/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filePaths: reordered,
        outputDir: root,
        outputName: 'reordered_merge'
      })
    });
    assert.equal(mergeRes.status, 202);
    const mergeJob = await waitForVideoToolJob(baseUrl, (await mergeRes.json()).id);
    assert.equal(mergeJob.status, 'completed', mergeJob.error);
    assert.equal(path.basename(mergeJob.outputPath), 'reordered_merge.mp4');

    const probe = await probeFile(mergeJob.outputPath);
    const duration = Number(probe.format.duration);
    assert.ok(duration >= 2.7 && duration <= 3.3, `Expected ~3s duration, got ${duration}`);

    // Verify order: 0.4s = Blue, 1.4s = Red, 2.4s = Green
    const [r0, g0, b0] = await sampleRgbAtSecond(mergeJob.outputPath, 0.4);
    assert.ok(b0 > 180 && r0 < 80, `Expected Blue first, got ${[r0, g0, b0]}`);

    const [r1, g1, b1] = await sampleRgbAtSecond(mergeJob.outputPath, 1.4);
    assert.ok(r1 > 180 && b1 < 80, `Expected Red second, got ${[r1, g1, b1]}`);

    const [r2, g2, b2] = await sampleRgbAtSecond(mergeJob.outputPath, 2.4);
    assert.ok(g2 > 180 && r2 < 80, `Expected Green third, got ${[r2, g2, b2]}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('HTTP /api/video-tools/split-audio and /merge-audio split audio into numbered parts and merge in order', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-atools-'));
  const server = createAppServer();

  try {
    const input = path.join(root, 'podcast.mp3');
    await exec('ffmpeg', [
      '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
      '-c:a', 'libmp3lame', '-b:a', '128k',
      input
    ]);

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Split audio into 3 numbered MP3 parts
    const splitRes = await fetch(`${baseUrl}/api/video-tools/split-audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath: input, partsCount: 3, outputFormat: 'mp3' })
    });
    assert.equal(splitRes.status, 202);
    const splitJob = await waitForVideoToolJob(baseUrl, (await splitRes.json()).id);
    assert.equal(splitJob.status, 'completed', splitJob.error);
    assert.deepEqual(
      splitJob.parts.map((p) => p.fileName),
      ['01_podcast.mp3', '02_podcast.mp3', '03_podcast.mp3']
    );

    // 2. Merge parts back into 1 M4A file in custom order
    const mergeRes = await fetch(`${baseUrl}/api/video-tools/merge-audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filePaths: [splitJob.parts[2].outputPath, splitJob.parts[0].outputPath],
        outputDir: root,
        outputName: 'merged_podcast',
        outputFormat: 'm4a'
      })
    });
    assert.equal(mergeRes.status, 202);
    const mergeJob = await waitForVideoToolJob(baseUrl, (await mergeRes.json()).id);
    assert.equal(mergeJob.status, 'completed', mergeJob.error);
    assert.equal(path.basename(mergeJob.outputPath), 'merged_podcast.m4a');

    const probe = await probeFile(mergeJob.outputPath);
    const duration = Number(probe.format.duration);
    assert.ok(duration >= 1.7 && duration <= 2.3, `Expected ~2s duration, got ${duration}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('HTTP /api/video-tools/slideshow creates MP4 slideshow from images with custom timing and transition', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-slide-'));
  const server = createAppServer();

  try {
    const img1 = path.join(root, '01_red.png');
    const img2 = path.join(root, '02_blue.png');
    await exec('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x240:d=1', '-frames:v', '1', img1]);
    await exec('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=320x240:d=1', '-frames:v', '1', img2]);

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 2 images * 1.5s - 0.5s transition = ~2.5s slideshow
    const res = await fetch(`${baseUrl}/api/video-tools/slideshow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imagePaths: [img1, img2],
        secondsPerImage: 1.5,
        transitionSeconds: 0.5,
        resolution: '320x240',
        outputDir: root,
        outputName: 'my_slideshow'
      })
    });
    assert.equal(res.status, 202);
    const job = await waitForVideoToolJob(baseUrl, (await res.json()).id);
    assert.equal(job.status, 'completed', job.error);
    assert.equal(path.basename(job.outputPath), 'my_slideshow.mp4');

    const probe = await probeFile(job.outputPath);
    const duration = Number(probe.format.duration);
    assert.ok(duration >= 2.2 && duration <= 2.8, `Expected ~2.5s slideshow, got ${duration}`);

    const [r0, , b0] = await sampleRgbAtSecond(job.outputPath, 0.3);
    assert.ok(r0 > 180 && b0 < 80, `Expected red at start, got ${r0},${b0}`);
    const [r1, , b1] = await sampleRgbAtSecond(job.outputPath, 2.0);
    assert.ok(b1 > 180 && r1 < 80, `Expected blue at end, got ${r1},${b1}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});
