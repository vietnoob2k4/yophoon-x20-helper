import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { cookieTextToNetscapeContent } from '../src/httpClient.js';
import { createAppServer } from '../src/server.js';
import {
  buildGalleryDlArgs,
  buildYtDlpArgs,
  convertImageFileToJpg,
  detectArchivePlatform,
  detectSocialPlatform,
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

  assert.throws(() => parseSocialUrls('https://youtube.com/watch?v=123'));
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

