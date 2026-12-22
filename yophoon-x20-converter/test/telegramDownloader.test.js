import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { detectArchivePlatform, detectSocialPlatform, parseSocialUrls } from '../src/socialDownloader.js';
import {
  detectTelegramPlatform,
  downloadTelegramItem,
  parseTelegramMessagesHtml,
  parseTelegramTarget
} from '../src/telegramDownloader.js';

const execFileAsync = promisify(execFile);

test('detectTelegramPlatform and parseTelegramTarget handle channels, posts, and private invite links', () => {
  assert.equal(detectTelegramPlatform('https://t.me/durov'), 'telegram');
  assert.equal(detectTelegramPlatform('https://t.me/s/durov'), 'telegram');
  assert.equal(detectTelegramPlatform('https://telegram.me/durov/584'), 'telegram');
  assert.equal(detectTelegramPlatform('https://web.telegram.org/a/#-1002148237008'), 'telegram');
  assert.equal(detectSocialPlatform('https://t.me/durov'), 'telegram');
  assert.equal(detectArchivePlatform('https://t.me/durov'), null);

  assert.deepEqual(parseTelegramTarget('https://t.me/durov'), { kind: 'channel', channel: 'durov' });
  assert.deepEqual(parseTelegramTarget('https://t.me/s/durov'), { kind: 'channel', channel: 'durov' });
  assert.deepEqual(parseTelegramTarget('https://web.telegram.org/a/#@durov'), { kind: 'channel', channel: 'durov' });
  assert.deepEqual(parseTelegramTarget('https://t.me/durov/584'), {
    kind: 'post',
    channel: 'durov',
    postId: '584'
  });
  assert.deepEqual(parseTelegramTarget('https://t.me/s/durov/584'), {
    kind: 'post',
    channel: 'durov',
    postId: '584'
  });
  assert.throws(() => parseTelegramTarget('https://t.me/+AbCdEfGh123'));
  assert.throws(() => parseTelegramTarget('https://t.me/c/2148237008/10'), /riêng tư/i);
  assert.throws(() => parseTelegramTarget('https://web.telegram.org/a/#-1002148237008'), /MTProto/i);

  const parsed = parseSocialUrls('https://t.me/durov\nhttps://t.me/durov/584');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].platform, 'telegram');
  assert.equal(parsed[1].platform, 'telegram');
});

test('parseTelegramMessagesHtml extracts photos, videos, timestamps, and nextBefore cursor', () => {
  const html = `
    <a href="/s/demo?before=10" class="tme_messages_more js-messages_more" data-before="10">More</a>
    <div class="tgme_widget_message" data-post="demo/10">
      <time datetime="2026-10-01T12:00:00+00:00"></time>
      <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn.telesco.pe/1.jpg')"></a>
      <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn.telesco.pe/2.webp')"></a>
    </div>
    <div class="tgme_widget_message" data-post="demo/11">
      <time datetime="2026-10-02T12:00:00+00:00"></time>
      <video src="https://cdn.telesco.pe/clip.mp4?token=abc&amp;v=1" class="tgme_widget_message_video"></video>
    </div>
  `;
  const parsed = parseTelegramMessagesHtml(html);
  assert.equal(parsed.nextBefore, '10');
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.messages[0].postId, '10');
  assert.equal(parsed.messages[0].datePrefix, '20261001');
  assert.deepEqual(parsed.messages[0].media, [
    { kind: 'image', url: 'https://cdn.telesco.pe/1.jpg' },
    { kind: 'image', url: 'https://cdn.telesco.pe/2.webp' }
  ]);
  assert.equal(parsed.messages[1].postId, '11');
  assert.deepEqual(parsed.messages[1].media, [
    { kind: 'video', url: 'https://cdn.telesco.pe/clip.mp4?token=abc&v=1' }
  ]);
});

test('downloadTelegramItem paginates channel history and downloads both photos and videos', async () => {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-tg-'));
  const webpFile = path.join(workDir, 'img.webp');
  await execFileAsync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=24x24', '-frames:v', '1', webpFile]);
  const webpBuf = await fs.readFile(webpFile);
  const mp4Bytes = Buffer.from('00000018667479706d703432', 'hex');

  let server;
  try {
    server = http.createServer((req, res) => {
      const origin = `http://${req.headers.host}`;
      if (req.url === '/s/demo') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <a href="/s/demo?before=2" class="tme_messages_more" data-before="2"></a>
          <div class="tgme_widget_message" data-post="demo/2">
            <time datetime="2026-10-02T00:00:00+00:00"></time>
            <video src="${origin}/media/v2.mp4" class="tgme_widget_message_video"></video>
          </div>
        `);
        return;
      }
      if (req.url === '/s/demo?before=2') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <div class="tgme_widget_message" data-post="demo/1">
            <time datetime="2026-10-01T00:00:00+00:00"></time>
            <a class="tgme_widget_message_photo_wrap" style="background-image:url('${origin}/media/p1.webp')"></a>
          </div>
        `);
        return;
      }
      if (req.url === '/media/p1.webp') {
        res.writeHead(200, { 'Content-Type': 'image/webp' });
        res.end(webpBuf);
        return;
      }
      if (req.url === '/media/v2.mp4') {
        res.writeHead(200, { 'Content-Type': 'video/mp4' });
        res.end(mp4Bytes);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const outDir = path.join(workDir, 'out');
    const imgPaths = new Set();
    const vidPaths = new Set();

    const result = await downloadTelegramItem(
      { url: 'https://t.me/demo', platform: 'telegram' },
      {
        outputDir: outDir,
        baseUrl: `http://127.0.0.1:${port}`,
        mediaType: 'both',
        maxItems: 0,
        downloadedImagePaths: imgPaths,
        downloadedVideoPaths: vidPaths
      }
    );

    assert.equal(result.downloadedCount, 2);
    assert.equal(imgPaths.size, 1);
    assert.equal(vidPaths.size, 1);
    const saved = (await fs.readdir(path.join(outDir, 'telegram', 'demo'))).sort();
    assert.deepEqual(saved, ['20261001_msg1_01.webp', '20261002_msg2_01.mp4']);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await fs.rm(workDir, { recursive: true, force: true });
  }
});

test('downloadTelegramItem downloads multi-media posts concurrently while enforcing maxItems', async () => {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-tg-conc-'));
  const mp4Bytes = Buffer.from('00000018667479706d703432', 'hex');
  let server;
  try {
    server = http.createServer((req, res) => {
      const origin = `http://${req.headers.host}`;
      if (req.url?.startsWith('/demo/50')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <div class="tgme_widget_message" data-post="demo/50">
            <time datetime="2026-10-05T00:00:00+00:00"></time>
            <video src="${origin}/media/v1.mp4" class="tgme_widget_message_video"></video>
            <video src="${origin}/media/v2.mp4" class="tgme_widget_message_video"></video>
            <video src="${origin}/media/v3.mp4" class="tgme_widget_message_video"></video>
            <video src="${origin}/media/v4.mp4" class="tgme_widget_message_video"></video>
            <video src="${origin}/media/v5.mp4" class="tgme_widget_message_video"></video>
          </div>
        `);
        return;
      }
      if (req.url?.startsWith('/media/')) {
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'video/mp4' });
          res.end(mp4Bytes);
        }, 40);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const outDir = path.join(workDir, 'out');

    const result = await downloadTelegramItem(
      { url: 'https://t.me/demo/50', platform: 'telegram' },
      {
        outputDir: outDir,
        baseUrl: `http://127.0.0.1:${port}`,
        mediaType: 'video',
        maxItems: 3
      }
    );

    assert.equal(result.downloadedCount, 3);
    const saved = await fs.readdir(path.join(outDir, 'telegram', 'demo'));
    assert.equal(saved.length, 3);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await fs.rm(workDir, { recursive: true, force: true });
  }
});
