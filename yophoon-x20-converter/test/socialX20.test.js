import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { convertDownloadedVideoToX20 } from '../src/downloadCompatibility.js';
import { analyzeCompatibility, probeFile } from '../src/ffmpeg.js';
const exec = promisify(execFile);

async function video(dir) {
  const file = path.join(dir, 'source.webm');
  await exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=96x64:r=48', '-f', 'lavfi', '-i', 'sine=frequency=1000:sample_rate=44100', '-t', '0.3', '-c:v', 'libvpx-vp9', '-c:a', 'libopus', file]);
  return file;
}

test('social checkbox flows through HTTP jobs for both downloaders, normalizes mixed media, and leaves unchecked videos alone', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'social x20 '));
  try {
    const source = await video(dir);
    const png = path.join(dir, 'source.png');
    await exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=32x32', '-frames:v', '1', png]);
    const mock = path.join(dir, 'downloader');
    await fs.writeFile(mock, `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('mock'); process.exit(0); }
const gallery = args.includes('-d');
const root = gallery ? args[args.indexOf('-d') + 1] : path.dirname(path.dirname(args[args.indexOf('-o') + 1]));
const folder = path.join(root, 'author'); fs.mkdirSync(folder, {recursive:true});
const file = path.join(folder, 'clip.webm'); fs.copyFileSync(process.env.VIDEO_FIXTURE, file);
console.log(gallery ? file : args.includes('--print') ? '__X20_FILE__' + file : '[download] Destination: ' + file);
if (gallery) { const image = path.join(folder, 'photo.png'); fs.copyFileSync(process.env.PNG_FIXTURE, image); console.log(image); }
`, { mode: 0o755 });
    const serverUrl = new URL('../src/server.js', import.meta.url).href;
    const { stdout } = await exec(process.execPath, ['--input-type=module', '-e', `
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createAppServer} from ${JSON.stringify(serverUrl)};
const server = createAppServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
try {
  for (const [name, mediaType, convertForX20, deviceId] of [['off','both',false,'x20'], ['mixed','both',true,'x20'], ['video','video',true,'k8']]) {
    const outputDir = path.join(process.env.FIXTURE_ROOT, name);
    await fs.mkdir(outputDir);
    await fs.writeFile(path.join(outputDir, 'unrelated.webm'), 'not a download');
    const response = await fetch(base + '/api/social/download', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({urlsText:'https://www.instagram.com/test/', outputDir, mediaType, convertForX20, deviceId})});
    assert.equal(response.status,202);
    let job = await response.json();
    assert.equal(job.convertForX20, convertForX20);
    const deadline = Date.now() + 20000;
    while (job.status === 'running' && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve,30));
      job = await (await fetch(base + '/api/social/jobs/' + job.id)).json();
    }
    assert.equal(job.status, 'completed', JSON.stringify(job));
    await fs.access(path.join(outputDir, 'author/clip.webm'));
    assert.equal(await fs.readFile(path.join(outputDir, 'unrelated.webm'), 'utf8'), 'not a download');
  }
  console.log('PASS HTTP conversion');
} finally { await new Promise(resolve => server.close(resolve)); }
`], { env: { ...process.env, GALLERYDL_PATH: mock, YTDLP_PATH: mock, VIDEO_FIXTURE: source, PNG_FIXTURE: png, FIXTURE_ROOT: dir }, timeout: 60000 });
    assert.match(stdout, /PASS HTTP/);
    await assert.rejects(fs.access(path.join(dir, 'off/converted_x20')));
    await fs.access(path.join(dir, 'off/author/photo.png'));
    await fs.access(path.join(dir, 'mixed/author/photo.jpg'));
    await assert.rejects(fs.access(path.join(dir, 'mixed/author/photo.png')));
    for (const name of ['mixed', 'video']) {
      const output = path.join(dir, name, 'converted_x20/author/clip.mp4');
      const probe = await probeFile(output);
      assert.equal(analyzeCompatibility(output, probe, { profileId: 'x20_native' }).compatible, true);
      assert.equal(probe.streams[0].codec_name, 'h264');
      assert.equal(probe.streams.find(stream => stream.codec_type === 'audio').codec_name, 'aac');
    }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('download video conversion preserves originals and prior outputs, rejects outside files, and cleans failures/cancellation', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'social x20 safety '));
  try {
    const input = await video(dir);
    const bytes = await fs.readFile(input);
    const output = path.join(dir, 'converted_x20');
    await fs.mkdir(output);
    await fs.writeFile(path.join(output, 'source.mp4'), 'previous output');
    const target = await convertDownloadedVideoToX20(input, dir);
    assert.equal(target, path.join(output, 'source_1.mp4'));
    assert.equal(await fs.readFile(path.join(output, 'source.mp4'), 'utf8'), 'previous output');
    assert.deepEqual(await fs.readFile(input), bytes);
    await fs.mkdir(path.join(dir, 'other'));
    await assert.rejects(convertDownloadedVideoToX20(input, path.join(dir, 'other')), /ngoài/);
    const bad = path.join(dir, 'bad.webm');
    await fs.writeFile(bad, 'invalid');
    await assert.rejects(convertDownloadedVideoToX20(bad, dir));
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(convertDownloadedVideoToX20(input, dir, { signal: controller.signal }));
    assert.deepEqual((await fs.readdir(output)).sort(), ['source.mp4', 'source_1.mp4']);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
