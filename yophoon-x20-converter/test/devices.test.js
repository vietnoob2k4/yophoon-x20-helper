import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { analyzeCompatibility, convertVideo, probeFile } from '../src/ffmpeg.js';
import { resolveOutputPath, scanFolder } from '../src/scanner.js';
import { createAppServer } from '../src/server.js';
import { processComicImageBuffer } from '../src/comicConverter.js';
import * as mupdf from 'mupdf';

const exec = promisify(execFile);

test('K8 outputs use their own extension and directory in every mode', () => {
  const root = path.resolve('/tmp/player-test');
  const file = path.join(root, 'chapter', 'Clip.mp4');
  assert.equal(resolveOutputPath(file, root, { profileId: 'k8_native' }), path.join(root, 'converted_k8', 'chapter', 'Clip.amv'));
  assert.equal(resolveOutputPath(file, root, { profileId: 'k8_native', outputMode: 'alongside' }), path.join(root, 'chapter', 'Clip_k8.amv'));
  assert.equal(resolveOutputPath(file, root, { profileId: 'k8_native', outputMode: 'replace' }), path.join(root, 'chapter', 'Clip.amv'));
});

test('K8 HTTP workflow converts to AMV, preserves originals, and skips both output folders', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'k8-test-'));
  const server = createAppServer();
  try {
    const source = path.join(root, 'source.mp4');
    await exec('ffmpeg', ['-hide_banner', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=30:duration=0.5', '-f', 'lavfi', '-i', 'sine=duration=0.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', source]);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    const post = async (endpoint, body) => {
      const res = await fetch(url + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      assert.ok(res.ok);
      return res.json();
    };
    const scan = await post('/api/scan', { folderPath: root, profileId: 'k8_native' });
    assert.equal(scan.summary.incompatible, 1);
    const job = await post('/api/convert', { folderPath: root, filePaths: [source], profileId: scan.profile.id });
    await (await fetch(`${url}/api/jobs/${job.id}/events`)).text();
    const final = await (await fetch(`${url}/api/jobs/${job.id}`)).json();
    assert.equal(final.status, 'completed', JSON.stringify(final.items));
    assert.equal(final.outputFolder, path.join(root, 'converted_k8'));
    const output = final.items[0].outputPath;
    const probe = await probeFile(output);
    const analysis = analyzeCompatibility(output, probe, { profileId: 'k8_native' });
    assert.equal(analysis.compatible, true, analysis.reasons.join('; '));
    assert.equal(analysis.metadata.videoCodec, 'amv');
    assert.equal(analysis.metadata.audioCodec, 'adpcm_ima_amv');
    assert.equal(analysis.metadata.width, 160);
    assert.equal(analysis.metadata.height, 128);
    assert.equal(analysis.metadata.fps, 15);
    assert.equal(analyzeCompatibility(output, probe, { profileId: 'x20_native' }).compatible, false);
    await fs.access(source);
    await fs.mkdir(path.join(root, 'converted_x20'));
    await fs.copyFile(source, path.join(root, 'converted_x20', 'ignore.mp4'));
    const rescan = await scanFolder(root, { profileId: 'k8_native', includeSubfolders: true });
    assert.equal(rescan.summary.total, 1);
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('K8 portrait conversion handles a silent source by adding the required AMV audio stream', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'k8-silent-'));
  try {
    const source = path.join(root, 'silent.mp4');
    await exec('ffmpeg', ['-hide_banner', '-y', '-f', 'lavfi', '-i', 'testsrc=size=128x160:rate=10:duration=0.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source]);
    const analysis = analyzeCompatibility(source, await probeFile(source), { profileId: 'k8_portrait' });
    const output = path.join(root, 'portrait.amv');
    await convertVideo(source, output, analysis, { profileId: 'k8_portrait' });
    const result = analyzeCompatibility(output, await probeFile(output), { profileId: 'k8_portrait' });
    assert.equal(result.compatible, true, result.reasons.join('; '));
    assert.equal(result.metadata.width, 128);
    assert.equal(result.metadata.height, 160);
    assert.equal(result.metadata.hasAudio, true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});


test('K8 comic presets resize pages to the selected image bounds', () => {
  const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 800, 1200], false);
  pixmap.clear(180);
  const input = Buffer.from(pixmap.asPNG());
  pixmap.destroy();
  for (const [optimizeMode, width, height] of [['k8_128', 128, 160], ['k8_256', 256, 320]]) {
    const [result] = processComicImageBuffer(input, '.png', { optimizeMode, imageFormat: 'jpg' });
    assert.equal(result.ext, 'jpg');
    const image = new mupdf.Image(result.buffer);
    try {
      assert.ok(image.getWidth() <= width);
      assert.ok(image.getHeight() <= height);
    } finally { image.destroy(); }
  }
});


test('K8 AVI converts with MJPEG video and PCM audio and uses AVI output paths', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'k8-avi-'));
  try {
    const source = path.join(root, 'source.mp4');
    await exec('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=30:duration=1', '-f', 'lavfi', '-i', 'sine=duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', source]);
    const analysis = analyzeCompatibility(source, await probeFile(source), { profileId: 'k8_avi_portrait' });
    const output = resolveOutputPath(source, root, { profileId: 'k8_avi_portrait', outputMode: 'alongside' });
    assert.equal(path.basename(output), 'source_k8.avi');
    await convertVideo(source, output, analysis, { profileId: 'k8_avi_portrait' });
    const probe = await probeFile(output);
    const result = analyzeCompatibility(output, probe, { profileId: 'k8_avi_portrait' });
    assert.equal(result.compatible, true, result.reasons.join('; '));
    assert.equal(result.metadata.videoCodec, 'mjpeg');
    assert.equal(result.metadata.audioCodec, 'pcm_s16le');
    assert.equal(result.metadata.width, 128);
    assert.equal(result.metadata.height, 160);
    assert.equal(analyzeCompatibility(output, probe, { profileId: 'k8_native' }).compatible, false);
    await fs.access(source);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
