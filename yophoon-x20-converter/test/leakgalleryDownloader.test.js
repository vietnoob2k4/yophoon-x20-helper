import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  downloadLeakGalleryItem,
  extractLeakGalleryState,
  parseLeakGalleryTarget
} from '../src/leakgalleryDownloader.js';
import { detectArchivePlatform, parseSocialUrls } from '../src/socialDownloader.js';

const execFileAsync = promisify(execFile);

test('parseLeakGalleryTarget supports localized and root creator URLs', () => {
  assert.equal(detectArchivePlatform('https://leakgallery.com/fr/xxapple'), 'leakgallery');
  assert.deepEqual(parseLeakGalleryTarget('https://leakgallery.com/fr/xxapple'), { username: 'xxapple' });
  assert.deepEqual(parseLeakGalleryTarget('https://leakgallery.com/xxapple'), { username: 'xxapple' });
  assert.throws(() => parseLeakGalleryTarget('https://leakgallery.com/trending'));

  const [parsed] = parseSocialUrls('https://leakgallery.com/fr/xxapple', { allowArchive: true });
  assert.equal(parsed.platform, 'leakgallery');
});

test('extractLeakGalleryState parses APP_TOKEN and ng-state profile medias', () => {
  const html = `
    <html><body>
      <script id="ng-state" type="application/json">${JSON.stringify({
        APP_TOKEN: 'tok_123',
        'httpGet:profile/xxapple?type=All&sort=MostRecent&tag=0': {
          profile: { username: 'xxapple' },
          mediaCount: 2,
          medias: [{ id: 101, file_path: 'content/xxapple/a.jpg', is_video: false }]
        }
      })}</script>
    </body></html>
  `;
  const state = extractLeakGalleryState(html);
  assert.equal(state.appToken, 'tok_123');
  assert.equal(state.mediaCount, 2);
  assert.equal(state.medias.length, 1);
  assert.equal(state.medias[0].id, 101);
});

test('downloadLeakGalleryItem downloads SSR page 1 and paginates API with x-app-token', async () => {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-lg-'));
  const jpgFile = path.join(workDir, 'fixture.jpg');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=red:s=24x24',
    '-frames:v',
    '1',
    '-f',
    'image2',
    jpgFile
  ]);
  const jpgBuf = await fs.readFile(jpgFile);
  const mp4Bytes = Buffer.from('00000018667479706d703432', 'hex');

  let server;
  try {
    server = http.createServer((req, res) => {
      if (req.url === '/xxapple') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <script id="ng-state" type="application/json">${JSON.stringify({
            APP_TOKEN: 'tok_abc',
            'httpGet:profile/xxapple?type=All&sort=MostRecent&tag=0': {
              profile: { username: 'xxapple' },
              mediaCount: 2,
              medias: [
                {
                  id: 1001,
                  file_path: 'content/xxapple/1001.jpg',
                  added: '2026-12-30T10:00:00.000Z',
                  is_video: false
                }
              ]
            }
          })}</script>
        `);
        return;
      }
      if (req.url === '/api/profile/xxapple/2?type=All&sort=MostRecent&tag=0') {
        assert.equal(req.headers['x-app-token'], 'tok_abc');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            medias: [
              {
                id: 1002,
                file_path: 'content/xxapple/1002.mp4',
                added: '2026-12-31T10:00:00.000Z',
                is_video: true
              }
            ]
          })
        );
        return;
      }
      if (req.url === '/api/profile/xxapple/3?type=All&sort=MostRecent&tag=0') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ medias: [] }));
        return;
      }
      if (req.url === '/cdn/content/xxapple/1001.jpg') {
        res.writeHead(200, { 'Content-Type': 'image/jpeg' });
        res.end(jpgBuf);
        return;
      }
      if (req.url === '/cdn/content/xxapple/1002.mp4') {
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

    const result = await downloadLeakGalleryItem(
      { url: 'https://leakgallery.com/fr/xxapple', platform: 'leakgallery' },
      {
        outputDir: outDir,
        webBaseUrl: `http://127.0.0.1:${port}`,
        apiBaseUrl: `http://127.0.0.1:${port}/api`,
        cdnBaseUrl: `http://127.0.0.1:${port}/cdn`,
        mediaType: 'both',
        maxItems: 0,
        skipDuplicates: false,
        downloadedImagePaths: imgPaths,
        downloadedVideoPaths: vidPaths
      }
    );

    assert.equal(result.downloadedCount, 2);
    assert.equal(imgPaths.size, 1);
    assert.equal(vidPaths.size, 1);
    const saved = (await fs.readdir(path.join(outDir, 'leakgallery', 'xxapple'))).sort();
    assert.deepEqual(saved, ['20261230_1001.jpg', '20261231_1002.mp4']);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await fs.rm(workDir, { recursive: true, force: true });
  }
});
