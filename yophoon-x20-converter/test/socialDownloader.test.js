import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { cookieTextToNetscapeContent } from '../src/httpClient.js';
import {
  deleteFailedDownload,
  getHistoryPaths,
  hasHistoryKey,
  readDownloadHistory,
  readFailedDownloads,
  recordDownloadHistory,
  recordFailedDownload
} from '../src/downloadHistory.js';
import {
  DEFAULT_SOCIAL_CONCURRENCY,
  MAX_SOCIAL_CONCURRENCY,
  normalizeSocialConcurrency,
  socialJobManager
} from '../src/socialJobs.js';
import { createAppServer } from '../src/server.js';
import {
  buildGalleryDlArgs,
  buildYtDlpArgs,
  convertImageFileToJpg,
  detectArchivePlatform,
  detectSocialPlatform,
  extractBrowserCookiesToFile,
  isNetscapeCookiesText,
  parseSocialUrls
} from '../src/socialDownloader.js';

const execFileAsync = promisify(execFile);

test('detectSocialPlatform identifies Instagram, Facebook, and X URLs and rejects others', () => {
  assert.equal(detectSocialPlatform('https://www.instagram.com/nasa/'), 'instagram');
  assert.equal(detectSocialPlatform('https://www.facebook.com/reel/123456'), 'facebook');
  assert.equal(detectSocialPlatform('https://fb.watch/abc123/'), 'facebook');
  assert.equal(detectSocialPlatform('https://x.com/user/status/123'), 'x');
  assert.equal(detectSocialPlatform('https://twitter.com/user/media'), 'x');
  assert.equal(detectSocialPlatform('https://www.tiktok.com/@creator/video/123'), 'tiktok');
  assert.equal(detectSocialPlatform('https://vm.tiktok.com/ZM12345/'), 'tiktok');
  assert.equal(detectSocialPlatform('https://example.com/photo'), null);
  assert.equal(detectSocialPlatform('file:///etc/passwd'), null);
});

test('parseSocialUrls deduplicates valid URLs and throws on unsupported URLs', () => {
  const parsed = parseSocialUrls(
    'https://www.instagram.com/a/\nhttps://x.com/b/media\nhttps://www.instagram.com/a/'
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].platform, 'instagram');
  assert.equal(parsed[1].platform, 'x');

  assert.throws(() => parseSocialUrls('https://example.com/video'));
  assert.throws(() => parseSocialUrls('   '));
});

test('buildYtDlpArgs and buildGalleryDlArgs include limits and cookies safely', () => {
  const ytArgs = buildYtDlpArgs('https://x.com/user/status/1', {
    outputDir: '/tmp/out',
    maxItems: 25,
    cookieMode: 'browser',
    cookieBrowser: 'firefox'
  });
  assert.ok(ytArgs.includes('--max-downloads'));
  assert.ok(ytArgs.includes('25'));
  assert.ok(ytArgs.includes('--cookies-from-browser'));
  assert.ok(ytArgs.includes('firefox'));

  const gdlArgs = buildGalleryDlArgs('https://www.instagram.com/user/', {
    outputDir: '/tmp/out',
    mediaType: 'image',
    maxItems: 50,
    cookieMode: 'file',
    cookieFile: '/tmp/cookies.txt'
  });
  assert.ok(gdlArgs.includes('--range'));
  assert.ok(gdlArgs.includes('1-50'));
  assert.ok(gdlArgs.includes('--filter'));
  assert.ok(gdlArgs.includes('--cookies'));

  // Raw Cookie header paste
  const ytPasteArgs = buildYtDlpArgs('https://x.com/user/status/1', {
    outputDir: '/tmp/out',
    cookieMode: 'paste',
    cookieText: 'Cookie: auth_token=abc; ct0=xyz'
  });
  assert.ok(ytPasteArgs.includes('--add-header'));
  assert.ok(ytPasteArgs.includes('Cookie:auth_token=abc; ct0=xyz'));

  const gdlPasteArgs = buildGalleryDlArgs('https://www.instagram.com/user/', {
    outputDir: '/tmp/out',
    cookieMode: 'paste',
    cookieText: 'sessionid=123; csrftoken=456'
  });
  assert.ok(gdlPasteArgs.includes('-o'));
  assert.ok(gdlPasteArgs.includes('headers.Cookie=sessionid=123; csrftoken=456'));

  assert.equal(
    isNetscapeCookiesText('# Netscape HTTP Cookie File\n.x.com\tTRUE\t/\tTRUE\t1799999999\tct0\txyz'),
    true
  );
  assert.equal(isNetscapeCookiesText('sessionid=123; csrftoken=456'), false);
});

test('HTTP /api/health reports socialTooling and /api/social/download validates inputs', async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.ok(health.socialTooling);
    assert.equal(typeof health.socialTooling.ytDlp.available, 'boolean');
    assert.equal(typeof health.socialTooling.galleryDl.available, 'boolean');

    const badRes = await fetch(`${baseUrl}/api/social/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urlsText: 'https://example.com', outputDir: '/tmp/out' })
    });
    assert.equal(badRes.status, 400);

    // Ensure r34 & pawchive are rejected on public /api/social/download but accepted by archive parser
    assert.equal(detectArchivePlatform('https://rule34.xxx/index.php?page=post&s=list'), 'r34');
    assert.equal(detectArchivePlatform('https://pawchive.pw/patreon/user/123'), 'pawchive');
    assert.equal(detectArchivePlatform('https://imhentai.xxx/gallery/123456/'), 'imhentai');
    assert.throws(() => parseSocialUrls('https://rule34.xxx/index.php?page=post&s=list'));
    const vaultParsed = parseSocialUrls(
      'https://rule34.xxx/index.php?page=post&s=list\nhttps://pawchive.pw/patreon/user/123\nhttps://imhentai.xxx/gallery/123456/',
      { allowArchive: true }
    );
    assert.equal(vaultParsed.length, 3);
    assert.equal(vaultParsed[0].platform, 'r34');
    assert.equal(vaultParsed[1].platform, 'pawchive');
    assert.equal(vaultParsed[2].platform, 'imhentai');

    const badVaultRes = await fetch(`${baseUrl}/api/vault/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urlsText: 'https://example.com', outputDir: '/tmp/out' })
    });
    assert.equal(badVaultRes.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('convertImageFileToJpg converts webp, png, and jpeg to jpg without overwriting batch collisions', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-jpg-conv-'));
  try {
    const webpPath = path.join(dir, '001.webp');
    const pngPath = path.join(dir, '001.png');
    const jpegPath = path.join(dir, '002.jpeg');

    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=red:s=32x32',
      '-frames:v',
      '1',
      webpPath
    ]);
    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x00000000:s=33x45,format=rgba',
      '-frames:v',
      '1',
      pngPath
    ]);
    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=32x32',
      '-frames:v',
      '1',
      '-f',
      'image2',
      jpegPath
    ]);

    const usedTargets = new Set();
    const res1 = await convertImageFileToJpg(webpPath, { usedTargets });
    assert.equal(res1.converted, true);
    assert.equal(res1.outputPath, path.join(dir, '001.jpg'));
    await assert.rejects(() => fs.stat(webpPath));

    const res2 = await convertImageFileToJpg(pngPath, { usedTargets });
    assert.equal(res2.converted, true);
    assert.equal(res2.outputPath, path.join(dir, '001_1.jpg'));
    await assert.rejects(() => fs.stat(pngPath));

    const res3 = await convertImageFileToJpg(jpegPath, { usedTargets });
    assert.equal(res3.converted, true);
    assert.equal(res3.outputPath, path.join(dir, '002.jpg'));
    await assert.rejects(() => fs.stat(jpegPath));

    const jpgBuf = await fs.readFile(res1.outputPath);
    assert.equal(jpgBuf[0], 0xff);
    assert.equal(jpgBuf[1], 0xd8);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('cookieTextToNetscapeContent converts raw Cookie header and bare X auth_token to Netscape format', () => {
  const bareHex = 'a'.repeat(40);
  const netscapeFromBare = cookieTextToNetscapeContent(bareHex, 'https://x.com/user1', 'x');
  assert.match(netscapeFromBare, /^# Netscape HTTP Cookie File/m);
  assert.match(netscapeFromBare, new RegExp(`\\.x\\.com\\tTRUE\\t/\\tTRUE\\t2147483647\\tauth_token\\t${bareHex}`));
  assert.match(netscapeFromBare, new RegExp(`\\.twitter\\.com\\tTRUE\\t/\\tTRUE\\t2147483647\\tauth_token\\t${bareHex}`));

  const headerStr = 'Cookie: auth_token=tok123; ct0=csrf456';
  const netscapeFromHeader = cookieTextToNetscapeContent(headerStr, 'https://x.com/user1', 'x');
  assert.match(netscapeFromHeader, /\.x\.com\tTRUE\t\/\tTRUE\t2147483647\tauth_token\ttok123/);
  assert.match(netscapeFromHeader, /\.x\.com\tTRUE\t\/\tTRUE\t2147483647\tct0\tcsrf456/);
});

test('extractBrowserCookiesToFile and /api/social/check-browser-cookies validate browser input', async () => {
  await assert.rejects(() => extractBrowserCookiesToFile('invalid_browser'), /không được hỗ trợ/i);

  const server = createAppServer();
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}/api/social/check-browser-cookies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `http://127.0.0.1:${port}`
      },
      body: JSON.stringify({ cookieBrowser: 'unknown_browser' })
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.match(data.error, /không được hỗ trợ/i);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('detectSocialPlatform and buildYtDlpArgs support YouTube channels, playlists, shorts, and videos', () => {
  assert.equal(detectSocialPlatform('https://www.youtube.com/@SomeChannel'), 'youtube');
  assert.equal(detectSocialPlatform('https://www.youtube.com/@SomeChannel/videos'), 'youtube');
  assert.equal(detectSocialPlatform('https://www.youtube.com/channel/UC123456'), 'youtube');
  assert.equal(detectSocialPlatform('https://www.youtube.com/playlist?list=PL123456'), 'youtube');
  assert.equal(detectSocialPlatform('https://m.youtube.com/shorts/abc123'), 'youtube');
  assert.equal(detectSocialPlatform('https://youtu.be/dQw4w9WgXcQ'), 'youtube');

  const parsed = parseSocialUrls('https://www.youtube.com/@SomeChannel\nhttps://youtu.be/dQw4w9WgXcQ');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].platform, 'youtube');
  assert.equal(parsed[1].platform, 'youtube');

  const args = buildYtDlpArgs('https://www.youtube.com/@SomeChannel/videos', {
    outputDir: '/tmp/yt-out',
    maxItems: 25
  });
  assert.ok(args.includes('--max-downloads'));
  assert.ok(args.includes('25'));
  assert.equal(args[args.length - 1], 'https://www.youtube.com/@SomeChannel/videos');
});

test('detectArchivePlatform and parseSocialUrls support leakgallery in archive mode', () => {
  assert.equal(detectArchivePlatform('https://leakgallery.com/creator'), 'leakgallery');
  assert.equal(detectArchivePlatform('https://www.leakgallery.com/CREATOR/12345'), 'leakgallery');
  assert.equal(detectArchivePlatform('https://leakgallery.com/trending-medias/Week'), 'leakgallery');
  assert.throws(() => parseSocialUrls('https://leakgallery.com/creator'));

  const parsed = parseSocialUrls('https://leakgallery.com/creator\nhttps://leakgallery.com/most-liked', {
    allowArchive: true
  });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].platform, 'leakgallery');
  assert.equal(parsed[1].platform, 'leakgallery');
});

test('downloadHistory records unique entries to JSON file and CLI builders include --download-archive', async () => {
  const histDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-history-test-'));
  try {
    const paths = getHistoryPaths(histDir);
    await recordDownloadHistory(
      [
        { key: 'youtube:abc', url: 'https://youtu.be/abc', platform: 'youtube', filePath: '/tmp/abc.mp4' },
        { key: 'youtube:abc', url: 'https://youtu.be/abc', platform: 'youtube', filePath: '/tmp/abc.mp4' },
        { key: 'instagram:def', url: 'https://instagram.com/p/def', platform: 'instagram', filePath: '/tmp/def.jpg' }
      ],
      histDir
    );

    const data = await readDownloadHistory(paths.historyFile);
    assert.equal(data.entries.length, 2);
    assert.equal(await hasHistoryKey('youtube:abc', histDir), true);
    assert.equal(await hasHistoryKey('youtube:missing', histDir), false);

    const ytArgs = buildYtDlpArgs('https://www.youtube.com/@SomeChannel', {
      outputDir: '/tmp/out',
      downloadArchiveFile: paths.ytDlpArchive
    });
    assert.ok(ytArgs.includes('--download-archive'));
    assert.ok(ytArgs.includes(paths.ytDlpArchive));

    const gdlArgs = buildGalleryDlArgs('https://leakgallery.com/creator', {
      outputDir: '/tmp/out',
      downloadArchiveFile: paths.galleryDlArchive
    });
    assert.ok(gdlArgs.includes('--download-archive'));
    assert.ok(gdlArgs.includes(paths.galleryDlArchive));
  } finally {
    await fs.rm(histDir, { recursive: true, force: true });
  }
});

test('buildYtDlpArgs supports audio-only YouTube downloads with mp3/m4a format selection', () => {
  const mp3Args = buildYtDlpArgs('https://www.youtube.com/@SomeChannel', {
    outputDir: '/tmp/yt-audio',
    mediaType: 'audio',
    audioFormat: 'mp3'
  });
  assert.ok(mp3Args.includes('-x'));
  assert.ok(mp3Args.includes('--audio-format'));
  assert.equal(mp3Args[mp3Args.indexOf('--audio-format') + 1], 'mp3');
  assert.equal(mp3Args[mp3Args.indexOf('-f') + 1], 'bestaudio/best');

  const m4aArgs = buildYtDlpArgs('https://youtu.be/abc123', {
    outputDir: '/tmp/yt-audio',
    mediaType: 'audio',
    audioFormat: 'm4a'
  });
  assert.equal(m4aArgs[m4aArgs.indexOf('--audio-format') + 1], 'm4a');

  const fallbackArgs = buildYtDlpArgs('https://youtu.be/abc123', {
    outputDir: '/tmp/yt-audio',
    mediaType: 'audio',
    audioFormat: 'invalid_fmt'
  });
  assert.equal(fallbackArgs[fallbackArgs.indexOf('--audio-format') + 1], 'mp3');
});

test('failed downloads are recorded with full config and can be listed, deleted, or cleared', async () => {
  const histDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-failed-test-'));
  try {
    const { failedFile } = getHistoryPaths(histDir);

    await recordFailedDownload(
      {
        id: 'fail-1',
        url: 'https://www.youtube.com/@FailedChan',
        platform: 'youtube',
        sourceTab: 'social',
        error: 'Sign in to confirm',
        config: {
          outputDir: '/tmp/out',
          mediaType: 'audio',
          audioFormat: 'mp3',
          maxItems: 50,
          cookieMode: 'browser',
          cookieBrowser: 'firefox',
          proxyEnabled: true,
          proxyUrl: 'http://127.0.0.1:40000'
        }
      },
      histDir
    );

    let data = await readFailedDownloads(failedFile);
    assert.equal(data.entries.length, 1);
    assert.equal(data.entries[0].config.mediaType, 'audio');
    assert.equal(data.entries[0].config.audioFormat, 'mp3');
    assert.equal(data.entries[0].config.cookieBrowser, 'firefox');
    assert.equal(data.entries[0].config.proxyEnabled, true);

    // Deleting by id removes only that entry
    await deleteFailedDownload({ id: 'fail-1' }, histDir);
    data = await readFailedDownloads(failedFile);
    assert.equal(data.entries.length, 0);

    // SocialJobManager records failed job into historyDir when download fails
    const job = await socialJobManager.startJob({
      urlsText: 'https://www.instagram.com/nonexistent_test_profile_xyz/',
      outputDir: histDir,
      mediaType: 'both',
      cookieMode: 'browser',
      cookieBrowser: 'unknown_browser_fail',
      historyDir: histDir
    });
    for (let i = 0; i < 60; i += 1) {
      const cur = socialJobManager.getJob(job.id);
      if (['completed', 'failed', 'completed_with_errors', 'cancelled'].includes(cur.status)) break;
      await new Promise((r) => setTimeout(r, 30));
    }
    data = await readFailedDownloads(failedFile);
    assert.equal(data.entries.length, 1);
    assert.equal(data.entries[0].url, 'https://www.instagram.com/nonexistent_test_profile_xyz/');
    assert.equal(data.entries[0].config.cookieMode, 'browser');
    assert.equal(data.entries[0].config.cookieBrowser, 'unknown_browser_fail');

    // Clear all
    await deleteFailedDownload({ all: true }, histDir);
    data = await readFailedDownloads(failedFile);
    assert.equal(data.entries.length, 0);
  } finally {
    await fs.rm(histDir, { recursive: true, force: true });
  }
});

test('HTTP /api/social/failed and /api/social/failed/delete respond with valid JSON', async () => {
  const server = createAppServer();
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}/api/social/failed`, {
      headers: { Origin: `http://127.0.0.1:${port}` }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.ok(Array.isArray(data.entries));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('normalizeSocialConcurrency clamps bounds and buildYtDlpArgs enables concurrent fragments', () => {
  assert.equal(normalizeSocialConcurrency(undefined), DEFAULT_SOCIAL_CONCURRENCY);
  assert.equal(normalizeSocialConcurrency(0), DEFAULT_SOCIAL_CONCURRENCY);
  assert.equal(normalizeSocialConcurrency(2), 2);
  assert.equal(normalizeSocialConcurrency(99), MAX_SOCIAL_CONCURRENCY);

  const ytArgs = buildYtDlpArgs('https://www.youtube.com/watch?v=dQw4w9WgXcQ', {
    outputDir: '/tmp/out'
  });
  const idx = ytArgs.indexOf('--concurrent-fragments');
  assert.notEqual(idx, -1);
  assert.equal(ytArgs[idx + 1], '4');
});

test('socialJobManager processes multiple URLs concurrently via worker pool', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-social-concurrency-'));
  try {
    const outDir = path.join(dir, 'out');
    await fs.mkdir(outDir);
    const activeLog = path.join(dir, 'active.log');
    const mock = path.join(dir, 'mock-dl');
    await fs.writeFile(
      mock,
      `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('mock'); process.exit(0); }
const url = args[args.length - 1];
const id = url.split('/').filter(Boolean).pop();
fs.appendFileSync(process.env.ACTIVE_LOG, 'start:' + id + '\\n');
setTimeout(() => {
  const root = args.includes('-d') ? args[args.indexOf('-d') + 1] : path.dirname(path.dirname(args[args.indexOf('-o') + 1]));
  const folder = path.join(root, 'creator');
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, id + '.mp4');
  fs.writeFileSync(file, 'ok');
  fs.appendFileSync(process.env.ACTIVE_LOG, 'end:' + id + '\\n');
  console.log(args.includes('-d') ? file : '[download] Destination: ' + file);
}, 150);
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
  const res = await fetch(base + '/api/social/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      urlsText: 'https://www.tiktok.com/@a/video/1\\nhttps://www.tiktok.com/@a/video/2\\nhttps://www.tiktok.com/@a/video/3\\nhttps://www.tiktok.com/@a/video/4',
      outputDir: ${JSON.stringify(outDir)},
      mediaType: 'video',
      concurrency: 3,
      skipDuplicates: false
    })
  });
  assert.equal(res.status, 202);
  let job = await res.json();
  assert.equal(job.concurrency, 3);
  while (job.status === 'running') {
    await new Promise((r) => setTimeout(r, 25));
    job = await (await fetch(base + '/api/social/jobs/' + job.id)).json();
  }
  assert.equal(job.status, 'completed');
  assert.equal(job.completedCount, 4);
  console.log('CONCURRENT_OK');
} finally {
  await new Promise((r) => server.close(r));
}
`
      ],
      {
        env: { ...process.env, YTDLP_PATH: mock, GALLERYDL_PATH: mock, ACTIVE_LOG: activeLog },
        timeout: 30000
      }
    );

    assert.match(stdout, /CONCURRENT_OK/);
    const lines = (await fs.readFile(activeLog, 'utf8')).trim().split(/\r?\n/);
    let currentActive = 0;
    let maxActive = 0;
    for (const line of lines) {
      if (line.startsWith('start:')) currentActive += 1;
      else if (line.startsWith('end:')) currentActive -= 1;
      if (currentActive > maxActive) maxActive = currentActive;
    }
    assert.ok(maxActive >= 2 && maxActive <= 3, `Expected max concurrent workers between 2 and 3, got ${maxActive}`);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

