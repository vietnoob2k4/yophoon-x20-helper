import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { getSplitParts } from '../src/config.js';
import { analyzeCompatibility, convertVideoParts, probeFile } from '../src/ffmpeg.js';
import { createAppServer } from '../src/server.js';

const exec = promisify(execFile);

test('split settings reject unsupported devices and invalid counts', () => {
  assert.equal(getSplitParts('x20_native', undefined), 0);
  assert.equal(getSplitParts('k8_native', 3), 3);
  for (const value of [-1, 1, 2.5, 1001, 'bad']) assert.throws(() => getSplitParts('k8_native', value));
  assert.throws(() => getSplitParts('x20_native', 3));
});

test('HTTP split produces ordered equal AMV parts with different source intervals, keeps original and old output', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'k8-split-'));
  const server = createAppServer();
  try {
    const input = path.join(root, 'movie.mp4');
    await exec('ffmpeg', ['-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=red:s=160x128:r=15:d=1',
      '-f', 'lavfi', '-i', 'color=c=lime:s=160x128:r=15:d=1',
      '-f', 'lavfi', '-i', 'color=c=blue:s=160x128:r=15:d=1',
      '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]', '-map', '[v]', '-c:v', 'libx264', input]);
    const oldDir = path.join(root, 'converted_k8', 'movie_parts');
    await fs.mkdir(oldDir, { recursive: true });
    await fs.writeFile(path.join(oldDir, 'keep.txt'), 'previous result');
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    const post = async (endpoint, body) => {
      const response = await fetch(url + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      assert.ok(response.ok, await response.clone().text());
      return response.json();
    };
    const scan = await post('/api/scan', { folderPath: root, profileId: 'k8_native', splitParts: 3, outputMode: 'replace' });
    assert.equal(scan.splitParts, 3);
    assert.equal(scan.summary.incompatible, 1);
    assert.equal(scan.files[0].outputPath, oldDir);
    const job = await post('/api/convert', { folderPath: root, filePaths: [input], profileId: 'k8_native', splitParts: 3, outputMode: 'replace' });
    await (await fetch(`${url}/api/jobs/${job.id}/events`)).text();
    const final = await (await fetch(`${url}/api/jobs/${job.id}`)).json();
    assert.equal(final.status, 'completed', JSON.stringify(final));
    assert.equal(final.outputMode, 'subfolder');
    const item = final.items[0];
    assert.equal(item.parts.length, 3);
    assert.equal(item.outputPath, oldDir + '_1');
    assert.deepEqual(await fs.readdir(item.outputPath), ['01.amv', '02.amv', '03.amv']);
    for (const [index, part] of item.parts.entries()) {
      const probe = await probeFile(part.outputPath);
      assert.equal(analyzeCompatibility(part.outputPath, probe, { profileId: 'k8_native' }).compatible, true);
      assert.ok(Math.abs(Number(probe.format.duration) - 1) <= 1 / 15 + 0.01, JSON.stringify(probe));
      const { stdout } = await exec('ffmpeg', ['-v', 'error', '-i', part.outputPath, '-frames:v', '1', '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer' });
      assert.ok(stdout[index] > 180, `Part ${index + 1} must have its expected color: ${[...stdout]}`);
      assert.ok(stdout[(index + 1) % 3] < 80);
    }
    await fs.access(input);
    assert.equal(await fs.readFile(path.join(oldDir, 'keep.txt'), 'utf8'), 'previous result');
    // A compatible AMV still appears in the split queue.
    const rescan = await post('/api/scan', { folderPath: item.outputPath, profileId: 'k8_native', splitParts: 2 });
    assert.equal(rescan.summary.incompatible, 3);
    assert.ok(rescan.files.every((file) => file.reasons.some((reason) => reason.includes('2 phần'))));
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('cancelling a split cleans partial output and preserves its source', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'k8-split-cancel-'));
  try {
    const input = path.join(root, 'source.mp4');
    await exec('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x128:rate=15:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', input]);
    const analysis = analyzeCompatibility(input, await probeFile(input), { profileId: 'k8_native' });
    const controller = new AbortController();
    const output = path.join(root, 'parts');
    await assert.rejects(convertVideoParts(input, output, analysis, { profileId: 'k8_native', splitParts: 2, signal: controller.signal }, () => controller.abort()));
    await fs.access(input);
    await assert.rejects(fs.access(output));
    await assert.rejects(convertVideoParts(input, output, analysis, { profileId: 'k8_native', splitParts: 100 }));
    await assert.rejects(fs.access(output));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('splitting video with audio into fractional intervals keeps durations balanced', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'k8-split-audio-'));
  try {
    const input = path.join(root, 'source.mp4');
    await exec('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x128:rate=30:duration=2.4', '-f', 'lavfi', '-i', 'sine=duration=2.4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', input]);
    const analysis = analyzeCompatibility(input, await probeFile(input), { profileId: 'k8_native' });
    const result = await convertVideoParts(input, path.join(root, 'parts'), analysis, { profileId: 'k8_native', splitParts: 4 });
    const durations = [];
    for (const part of result.parts) {
      const probe = await probeFile(part.outputPath);
      assert.equal(analyzeCompatibility(part.outputPath, probe, { profileId: 'k8_native' }).compatible, true);
      durations.push(Number(probe.format.duration));
    }
    assert.ok(Math.max(...durations) - Math.min(...durations) <= 1 / 15 + 0.001, JSON.stringify(durations));
    assert.ok(durations.every((duration) => Math.abs(duration - analysis.metadata.durationSec / 4) <= 1 / 15 + 0.001), JSON.stringify(durations));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('HTTP AVI split produces ordered equal AVI parts with different source intervals, keeps original and old output', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'k8-split-'));
  const server = createAppServer();
  try {
    const input = path.join(root, 'movie.mp4');
    await exec('ffmpeg', ['-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=red:s=160x128:r=15:d=1',
      '-f', 'lavfi', '-i', 'color=c=lime:s=160x128:r=15:d=1',
      '-f', 'lavfi', '-i', 'color=c=blue:s=160x128:r=15:d=1',
      '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]', '-map', '[v]', '-c:v', 'libx264', input]);
    const oldDir = path.join(root, 'converted_k8', 'movie_parts');
    await fs.mkdir(oldDir, { recursive: true });
    await fs.writeFile(path.join(oldDir, 'keep.txt'), 'previous result');
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    const post = async (endpoint, body) => {
      const response = await fetch(url + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      assert.ok(response.ok, await response.clone().text());
      return response.json();
    };
    const scan = await post('/api/scan', { folderPath: root, profileId: 'k8_avi', splitParts: 3, outputMode: 'replace' });
    assert.equal(scan.splitParts, 3);
    assert.equal(scan.summary.incompatible, 1);
    assert.equal(scan.files[0].outputPath, oldDir);
    const job = await post('/api/convert', { folderPath: root, filePaths: [input], profileId: 'k8_avi', splitParts: 3, outputMode: 'replace' });
    await (await fetch(`${url}/api/jobs/${job.id}/events`)).text();
    const final = await (await fetch(`${url}/api/jobs/${job.id}`)).json();
    assert.equal(final.status, 'completed', JSON.stringify(final));
    assert.equal(final.outputMode, 'subfolder');
    const item = final.items[0];
    assert.equal(item.parts.length, 3);
    assert.equal(item.outputPath, oldDir + '_1');
    assert.deepEqual(await fs.readdir(item.outputPath), ['01.avi', '02.avi', '03.avi']);
    for (const [index, part] of item.parts.entries()) {
      const probe = await probeFile(part.outputPath);
      assert.equal(analyzeCompatibility(part.outputPath, probe, { profileId: 'k8_avi' }).compatible, true);
      assert.ok(Math.abs(Number(probe.format.duration) - 1) <= 1 / 15 + 0.01, JSON.stringify(probe));
      const { stdout } = await exec('ffmpeg', ['-v', 'error', '-i', part.outputPath, '-frames:v', '1', '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer' });
      assert.ok(stdout[index] > 180, `Part ${index + 1} must have its expected color: ${[...stdout]}`);
      assert.ok(stdout[(index + 1) % 3] < 80);
    }
    await fs.access(input);
    assert.equal(await fs.readFile(path.join(oldDir, 'keep.txt'), 'utf8'), 'previous result');
    // A compatible AVI still appears in the split queue.
    const rescan = await post('/api/scan', { folderPath: item.outputPath, profileId: 'k8_avi', splitParts: 2 });
    assert.equal(rescan.summary.incompatible, 3);
    assert.ok(rescan.files.every((file) => file.reasons.some((reason) => reason.includes('2 phần'))));
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});

