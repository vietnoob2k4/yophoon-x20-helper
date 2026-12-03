import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  OUTPUT_MODES,
  cleanPathInput,
  ensureDirectory,
  hasUnsafeFilename,
  sanitizeFilenameStem
} from '../src/config.js';
import { analyzeCompatibility, parseFrameRate, probeFile } from '../src/ffmpeg.js';
import { resolveOutputPath } from '../src/scanner.js';
import { createAppServer } from '../src/server.js';

const execFileAsync = promisify(execFile);

test('cleanPathInput removes surrounding quotes and whitespace', () => {
  assert.equal(cleanPathInput('  "C:\\Users\\Demo\\Videos"  '), 'C:\\Users\\Demo\\Videos');
  assert.equal(cleanPathInput(" 'D:\\Media' "), 'D:\\Media');
  assert.equal(cleanPathInput('D:\\Plain'), 'D:\\Plain');
  assert.equal(cleanPathInput(null), '');
});

test('ensureDirectory succeeds on existing filesystem root and creates nested directories', async () => {
  const rootDir = path.parse(os.tmpdir()).root;
  assert.equal(await ensureDirectory(rootDir), rootDir);

  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-ensure-dir-'));
  try {
    const nested = path.join(baseDir, 'a', 'b');
    assert.equal(await ensureDirectory(nested), nested);
    const stat = await fs.stat(nested);
    assert.equal(stat.isDirectory(), true);
  } finally {
    await fs.rm(baseDir, { recursive: true, force: true });
  }
});

test('sanitizeFilenameStem removes Vietnamese diacritics and special characters', () => {
  assert.equal(sanitizeFilenameStem('Nhạc Trẻ Remix Đặc Biệt (2026)!'), 'Nhac_Tre_Remix_Dac_Biet_2026');
  assert.equal(sanitizeFilenameStem('Đường về nhà'), 'Duong_ve_nha');
  assert.equal(sanitizeFilenameStem('***'), 'video');
  assert.equal(hasUnsafeFilename('Nhạc_01.mp4'), true);
  assert.equal(hasUnsafeFilename('Nhac_01.mp4'), false);
});

test('parseFrameRate handles FFmpeg fraction strings safely', () => {
  assert.equal(parseFrameRate('30000/1001'), 29.97);
  assert.equal(parseFrameRate('60/1'), 60);
  assert.equal(parseFrameRate('25'), 25);
  assert.equal(parseFrameRate('0/0'), null);
  assert.equal(parseFrameRate('invalid'), null);
});

test('analyzeCompatibility detects compatible and incompatible specs accurately', () => {
  const validProbe = {
    format: { format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: '12.5', bit_rate: '1200000' },
    streams: [
      {
        codec_type: 'video',
        codec_name: 'h264',
        profile: 'Main',
        pix_fmt: 'yuv420p',
        width: 800,
        height: 450,
        avg_frame_rate: '30/1'
      },
      {
        codec_type: 'audio',
        codec_name: 'aac',
        channels: 2
      }
    ]
  };

  const ok = analyzeCompatibility('C:\\Videos\\sample.mp4', validProbe, { profileId: 'x20_native' });
  assert.equal(ok.compatible, true);
  assert.equal(ok.status, 'compatible');
  assert.deepEqual(ok.reasons, []);

  // Silent video should also pass if video stream is compatible
  const silentProbe = {
    ...validProbe,
    streams: [validProbe.streams[0]]
  };
  assert.equal(
    analyzeCompatibility('C:\\Videos\\silent.mp4', silentProbe, { profileId: 'x20_native' }).compatible,
    true
  );

  // HEVC + 1080p + 60fps + 10-bit + opus 6ch + mkv should report all reasons
  const badProbe = {
    format: { format_name: 'matroska,webm', duration: '60', bit_rate: '4000000' },
    streams: [
      {
        codec_type: 'video',
        codec_name: 'hevc',
        profile: 'Main 10',
        pix_fmt: 'yuv420p10le',
        width: 1920,
        height: 1080,
        avg_frame_rate: '60/1'
      },
      {
        codec_type: 'audio',
        codec_name: 'opus',
        channels: 6
      }
    ]
  };

  const bad = analyzeCompatibility('C:\\Videos\\Phim Hay.mkv', badProbe, {
    profileId: 'x20_native',
    strictAsciiNames: true
  });
  assert.equal(bad.compatible, false);
  assert.equal(bad.status, 'incompatible');
  assert.ok(bad.reasons.some((r) => r.includes('.mkv')));
  assert.ok(bad.reasons.some((r) => r.includes('HEVC')));
  assert.ok(bad.reasons.some((r) => r.includes('yuv420p10le')));
  assert.ok(bad.reasons.some((r) => r.includes('10-bit')));
  assert.ok(bad.reasons.some((r) => r.includes('1920×1080')));
  assert.ok(bad.reasons.some((r) => r.includes('60 fps')));
  assert.ok(bad.reasons.some((r) => r.includes('OPUS')));
  assert.ok(bad.reasons.some((r) => r.includes('6 kênh')));
});

test('resolveOutputPath prevents filename collisions across modes', () => {
  const used = new Set();
  const root = path.resolve('C:\\TestFolder');

  const out1 = resolveOutputPath(
    path.join(root, 'Clip Mới.mkv'),
    root,
    { outputMode: OUTPUT_MODES.SUBFOLDER, normalizeNames: true },
    used
  );
  const out2 = resolveOutputPath(
    path.join(root, 'Clip Mới.avi'),
    root,
    { outputMode: OUTPUT_MODES.SUBFOLDER, normalizeNames: true },
    used
  );

  assert.equal(out1, path.join(root, 'converted_x20', 'Clip_Moi.mp4'));
  assert.equal(out2, path.join(root, 'converted_x20', 'Clip_Moi_1.mp4'));
});

test('end-to-end HTTP workflow scans folder, detects incompatible video, and converts it cleanly', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-e2e-'));
  const server = createAppServer();
  let baseUrl = '';

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Create 1 compatible video (640x360 H.264 25fps AAC .mp4)
    const validFile = path.join(tempDir, 'hop_le.mp4');
    await execFileAsync('ffmpeg', [
      '-hide_banner', '-y',
      '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25:duration=1',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ac', '2',
      validFile
    ]);

    // Create 1 incompatible video (1280x720 60fps .mkv with Vietnamese name)
    const badFile = path.join(tempDir, 'Video Cần Đổi.mkv');
    await execFileAsync('ffmpeg', [
      '-hide_banner', '-y',
      '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=60:duration=1',
      '-f', 'lavfi', '-i', 'sine=frequency=660:duration=1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'libopus', '-ac', '2',
      badFile
    ]);

    // Create a non-video file that should be ignored
    await fs.writeFile(path.join(tempDir, 'readme.txt'), 'ignore me', 'utf8');

    // Verify web page and health endpoint
    const htmlRes = await fetch(baseUrl);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('id="confirmModal"'));
    assert.ok(html.includes('Xác nhận chuyển đổi'));

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.tooling.ready, true);

    // Verify static assets and folder browser endpoint
    const cssRes = await fetch(`${baseUrl}/styles.css`);
    assert.equal(cssRes.status, 200);
    const jsRes = await fetch(`${baseUrl}/app.js`);
    assert.equal(jsRes.status, 200);

    const browseRes = await fetch(`${baseUrl}/api/browse?path=${encodeURIComponent(path.dirname(tempDir))}`);
    assert.equal(browseRes.status, 200);
    const browseData = await browseRes.json();
    assert.ok(browseData.directories.some((d) => d.path === tempDir));

    // Scan folder via API
    const scanRes = await fetch(`${baseUrl}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath: `"${tempDir}"`,
        profileId: 'x20_native',
        outputMode: 'subfolder',
        normalizeNames: true
      })
    });
    assert.equal(scanRes.status, 200);
    const scanData = await scanRes.json();
    assert.equal(scanData.summary.total, 2);
    assert.equal(scanData.summary.compatible, 1);
    assert.equal(scanData.summary.incompatible, 1);

    const incompatible = scanData.files.find((f) => f.status === 'incompatible');
    assert.ok(incompatible);
    assert.equal(incompatible.fileName, 'Video Cần Đổi.mkv');
    assert.ok(incompatible.reasons.length >= 3);

    // Trigger conversion via API
    const convertRes = await fetch(`${baseUrl}/api/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath: scanData.folderPath,
        filePaths: [incompatible.filePath],
        profileId: 'x20_native',
        outputMode: 'subfolder',
        normalizeNames: true
      })
    });
    assert.equal(convertRes.status, 202);
    let job = await convertRes.json();

    // Consume SSE stream until job_done
    const sseRes = await fetch(`${baseUrl}/api/jobs/${job.id}/events`);
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);
    const sseText = await sseRes.text();
    assert.ok(sseText.includes('event: job_done'));

    const finalRes = await fetch(`${baseUrl}/api/jobs/${job.id}`);
    job = await finalRes.json();

    assert.equal(job.status, 'completed');
    assert.equal(job.completedCount, 1);

    const convertedPath = job.items[0].outputPath;
    assert.equal(path.basename(convertedPath), 'Video_Can_Doi.mp4');

    // Verify converted output passes compatibility inspection
    const convertedProbe = await probeFile(convertedPath);
    const convertedAnalysis = analyzeCompatibility(convertedPath, convertedProbe, {
      profileId: 'x20_native'
    });
    assert.equal(convertedAnalysis.compatible, true);
    assert.equal(convertedAnalysis.metadata.videoCodec, 'h264');
    assert.equal(convertedAnalysis.metadata.audioCodec, 'aac');
    assert.ok(convertedAnalysis.metadata.width <= 800);
    assert.ok(convertedAnalysis.metadata.height <= 480);
    assert.ok(convertedAnalysis.metadata.fps <= 30.5);

    // Scanning again with includeSubfolders: true should skip converted_x20 folder
    const rescanRes = await fetch(`${baseUrl}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath: tempDir,
        profileId: 'x20_native',
        includeSubfolders: true
      })
    });
    const rescanData = await rescanRes.json();
    assert.equal(rescanData.summary.total, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
