import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  detectMangaSitePlatform,
  downloadMangaSiteItem,
  parseHentaivnRealChapterHtml,
  parseHentaivnRealMangaHtml,
  parseNhatTruyenChapterHtml,
  parseNhatTruyenChapterListApi,
  parseNhatTruyenMangaHtml,
  parseViHentaiChapterHtml,
  parseViHentaiMangaHtml,
  unpackViHentaiScript
} from '../src/mangaSiteDownloader.js';
import { detectArchivePlatform, detectSocialPlatform, parseSocialUrls } from '../src/socialDownloader.js';

const execFileAsync = promisify(execFile);

function encodeViHentaiPacker(payload, n = 'abcdefghi', t = 12, e = 7) {
  const delimiter = n[e];
  const digits = n.slice(0, e);
  const toBaseE = (num) => {
    if (num === 0) return digits[0];
    let out = '';
    let cur = num;
    while (cur > 0) {
      out = digits[cur % e] + out;
      cur = Math.floor(cur / e);
    }
    return out;
  };
  let h = '';
  for (let i = 0; i < payload.length; i += 1) {
    h += toBaseE(payload.charCodeAt(i) + t) + delimiter;
  }
  return `eval(function(h,u,n,t,e,r){return h}("${h}",0,"${n}",${t},${e},0))`;
}

test('detectMangaSitePlatform and parseSocialUrls support vi-hentai and nhattruyenqq', () => {
  assert.equal(detectMangaSitePlatform('https://vi-hentai.moe/truyen/test'), 'vihentai');
  assert.equal(detectMangaSitePlatform('https://vi-hentai.pro/truyen/test/chap-1'), 'vihentai');
  assert.equal(detectMangaSitePlatform('https://nhattruyenqq.com/truyen-tranh/test'), 'nhattruyenqq');
  assert.equal(detectMangaSitePlatform('https://hentaivnreal.com/truyen/test'), 'hentaivnreal');

  assert.equal(detectArchivePlatform('https://vi-hentai.moe/truyen/test'), 'vihentai');
  assert.equal(detectArchivePlatform('https://nhattruyenqq.com/truyen-tranh/test'), 'nhattruyenqq');
  assert.equal(detectArchivePlatform('https://hentaivnreal.com/truyen/test'), 'hentaivnreal');
  assert.equal(detectSocialPlatform('https://nhattruyenqq.com/truyen-tranh/test'), 'nhattruyenqq');
  assert.equal(detectSocialPlatform('https://vi-hentai.moe/truyen/test'), null);

  const parsed = parseSocialUrls(
    'https://vi-hentai.moe/truyen/test\nhttps://nhattruyenqq.com/truyen-tranh/test',
    { allowArchive: true }
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].platform, 'vihentai');
  assert.equal(parsed[1].platform, 'nhattruyenqq');
});

test('parseViHentaiMangaHtml ignores genre UL and reverses chapters into reading order', () => {
  const html = `
    <html>
      <head><title>Bo Truyen Demo - Việt Hentai</title></head>
      <body>
        <span class="grow text-lg">Bộ Truyện Demo</span>
        <ul class="overflow-y-auto">
          <li><a href="/the-loai/action">Action</a></li>
        </ul>
        <ul class="overflow-y-auto">
          <li>
            <a href="/truyen/bo-truyen-demo/chap-2" class="absolute inset-0"></a>
            <div><a href="/truyen/bo-truyen-demo/chap-2"><span class="truncate text-ellipsis">Chap 2 (End)</span></a></div>
          </li>
          <li>
            <a href="/truyen/bo-truyen-demo/chap-1" class="absolute inset-0"></a>
            <div><a href="/truyen/bo-truyen-demo/chap-1"><span class="truncate text-ellipsis">Chap 1</span></a></div>
          </li>
        </ul>
      </body>
    </html>
  `;
  const parsed = parseViHentaiMangaHtml(html, 'https://vi-hentai.moe/truyen/bo-truyen-demo');
  assert.equal(parsed.title, 'Bộ Truyện Demo');
  assert.equal(parsed.chapters.length, 2);
  assert.equal(parsed.chapters[0].name, 'Chap 1');
  assert.equal(parsed.chapters[0].url, 'https://vi-hentai.moe/truyen/bo-truyen-demo/chap-1');
  assert.equal(parsed.chapters[1].name, 'Chap 2 (End)');
  assert.equal(parsed.chapters[1].url, 'https://vi-hentai.moe/truyen/bo-truyen-demo/chap-2');
});

test('unpackViHentaiScript and parseViHentaiChapterHtml extract unescaped image URLs', () => {
  const payload = `new KuroReader('#chapter-content', ["https:\\/\\/cdn.example.com\\/1.webp","https:\\/\\/cdn.example.com\\/2.png"], 0)`;
  const script = encodeViHentaiPacker(payload);
  assert.deepEqual(unpackViHentaiScript(script), [
    'https://cdn.example.com/1.webp',
    'https://cdn.example.com/2.png'
  ]);

  const html = `<html><body><script>${script}</script></body></html>`;
  assert.deepEqual(parseViHentaiChapterHtml(html), [
    'https://cdn.example.com/1.webp',
    'https://cdn.example.com/2.png'
  ]);
});

test('nhattruyenqq parsers extract full chapter list and chapter images', () => {
  const mangaHtml = `
    <html><body>
      <h1 class="title-detail">Truyện Test</h1>
      <script>var gOpts = {}; gOpts.comicSlug = 'truyen-test';</script>
      <ul id="chapter_list">
        <li><a href="/truyen-tranh/truyen-test/chuong-2">Chapter 2</a></li>
        <li><a href="/truyen-tranh/truyen-test/chuong-1">Chapter 1</a></li>
      </ul>
    </body></html>
  `;
  const parsedManga = parseNhatTruyenMangaHtml(mangaHtml, 'https://nhattruyenqq.com/truyen-tranh/truyen-test');
  assert.equal(parsedManga.title, 'Truyện Test');
  assert.equal(parsedManga.comicSlug, 'truyen-test');
  assert.equal(parsedManga.chapters.length, 2);
  assert.equal(parsedManga.chapters[0].name, 'Chapter 1');

  const apiChapters = parseNhatTruyenChapterListApi(
    {
      data: [
        { chapter_num: 3, chapter_name: 'Chapter 3' },
        { chapter_num: 2, chapter_name: 'Chapter 2' },
        { chapter_num: 1, chapter_name: 'Chapter 1' }
      ]
    },
    'truyen-test',
    'https://nhattruyenqq.com/truyen-tranh/truyen-test'
  );
  assert.deepEqual(
    apiChapters.map((c) => c.url),
    [
      'https://nhattruyenqq.com/truyen-tranh/truyen-test/chuong-1',
      'https://nhattruyenqq.com/truyen-tranh/truyen-test/chuong-2',
      'https://nhattruyenqq.com/truyen-tranh/truyen-test/chuong-3'
    ]
  );

  const chapterHtml = `
    <html><body>
      <h1 class="txt-primary"><a>Truyện Test</a> - Chapter 1</h1>
      <script>gOpts.comicName = 'Truyện Test';</script>
      <div class="reading-detail">
        <div class="page-chapter"><img data-src="https://img1.example.com/0.webp" data-sv2="https://img2.example.com/0.jpg" /></div>
        <div class="page-chapter"><img data-src="https://img1.example.com/1.jpg" data-sv2="https://img2.example.com/1.jpg" /></div>
      </div>
    </body></html>
  `;
  const parsedChap = parseNhatTruyenChapterHtml(
    chapterHtml,
    'https://nhattruyenqq.com/truyen-tranh/truyen-test/chuong-1'
  );
  assert.equal(parsedChap.mangaTitle, 'Truyện Test');
  assert.equal(parsedChap.chapterName, 'Chapter 1');
  assert.deepEqual(parsedChap.pages, [
    { url: 'https://img1.example.com/0.webp', fallbackUrl: 'https://img2.example.com/0.jpg' },
    { url: 'https://img1.example.com/1.jpg', fallbackUrl: 'https://img2.example.com/1.jpg' }
  ]);
});

test('downloadMangaSiteItem downloads all chapters in order and saves every image as valid JPG', async () => {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-manga-site-'));
  const webpPath = path.join(workDir, 'sample.webp');
  const jpgPath = path.join(workDir, 'sample.jpg');

  await execFileAsync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=24x24', '-frames:v', '1', webpPath]);
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=24x24',
    '-frames:v',
    '1',
    '-f',
    'image2',
    jpgPath
  ]);
  const webpBuf = await fs.readFile(webpPath);
  const jpgBuf = await fs.readFile(jpgPath);

  let server;
  try {
    server = http.createServer((req, res) => {
      const origin = `http://${req.headers.host}`;
      if (req.url === '/truyen-tranh/bo-nhieu-tap') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <h1 class="title-detail">Bộ Nhiều Tập</h1>
          <script>var gOpts = {}; gOpts.comicSlug = 'bo-nhieu-tap';</script>
          <ul id="chapter_list">
            <li><a href="/truyen-tranh/bo-nhieu-tap/chuong-2">Chapter 2</a></li>
          </ul>
        `);
        return;
      }
      if (req.url === '/Comic/Services/ComicService.asmx/ChapterList?slug=bo-nhieu-tap') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: [
              { chapter_num: 2, chapter_name: 'Chapter 2' },
              { chapter_num: 1, chapter_name: 'Chapter 1' }
            ]
          })
        );
        return;
      }
      if (req.url === '/truyen-tranh/bo-nhieu-tap/chuong-1') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<div class="page-chapter"><img data-src="${origin}/img/ch1.webp" /></div>`);
        return;
      }
      if (req.url === '/truyen-tranh/bo-nhieu-tap/chuong-2') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<div class="page-chapter"><img data-src="${origin}/img/ch2.jpg" /></div>`);
        return;
      }
      if (req.url === '/img/ch1.webp') {
        res.writeHead(200, { 'Content-Type': 'image/webp' });
        res.end(webpBuf);
        return;
      }
      if (req.url === '/img/ch2.jpg') {
        res.writeHead(200, { 'Content-Type': 'image/jpeg' });
        res.end(jpgBuf);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const outDir = path.join(workDir, 'out');

    const result = await downloadMangaSiteItem(
      { url: `http://127.0.0.1:${port}/truyen-tranh/bo-nhieu-tap`, platform: 'nhattruyenqq' },
      { outputDir: outDir, mediaType: 'both', maxItems: 0 }
    );

    assert.equal(result.downloadedCount, 2);
    const seriesDir = path.join(outDir, 'Bo_Nhieu_Tap');
    const chDirs = (await fs.readdir(seriesDir)).sort();
    assert.deepEqual(chDirs, ['01_Chapter_1', '02_Chapter_2']);

    const ch1Files = await fs.readdir(path.join(seriesDir, '01_Chapter_1'));
    const ch2Files = await fs.readdir(path.join(seriesDir, '02_Chapter_2'));
    assert.deepEqual(ch1Files, ['01.jpg']);
    assert.deepEqual(ch2Files, ['01.jpg']);

    const outBuf = await fs.readFile(path.join(seriesDir, '01_Chapter_1', '01.jpg'));
    assert.equal(outBuf[0], 0xff);
    assert.equal(outBuf[1], 0xd8);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await fs.rm(workDir, { recursive: true, force: true });
  }
});

test('hentaivnreal parsers reverse chapters into reading order and extract manga-images outside scripts', () => {
  const mangaHtml = `
    <html>
      <head><title>Truyện Demo | Hentaivn - HentaivnReal</title></head>
      <body>
        <h1>Truyện Demo</h1>
        <div id="chuong">
          <table class="listing">
            <tr><td><a href="/truyen/truyen-demo/chap-2">Chap 2</a></td></tr>
            <tr><td><a href="/truyen/truyen-demo/chap-1">Chap 1</a></td></tr>
          </table>
        </div>
      </body>
    </html>
  `;
  const parsedManga = parseHentaivnRealMangaHtml(mangaHtml, 'https://hentaivnreal.com/truyen/truyen-demo');
  assert.equal(parsedManga.title, 'Truyện Demo');
  assert.deepEqual(
    parsedManga.chapters.map((c) => c.name),
    ['Chap 1', 'Chap 2']
  );

  const chapterHtml = `
    <html>
      <head><title>Truyện Demo - Chap 1 | Hentaivn - HentaivnReal</title></head>
      <body>
        <img src="https://hentaivnreal.com/logo-hentaivnreal.png" />
        <img src="https://cdn.hentaivnreal.com/manga-images/abc/0001/1.webp" data-idx="0" />
        <img src="https://cdn.hentaivnreal.com/manga-images/abc/0001/2.webp" data-idx="1" />
        <script>var dummy = '<img src="https://cdn.hentaivnreal.com/manga-images/abc/0001/99.webp">';</script>
      </body>
    </html>
  `;
  const parsedChapter = parseHentaivnRealChapterHtml(
    chapterHtml,
    'https://hentaivnreal.com/truyen/truyen-demo/chap-1'
  );
  assert.equal(parsedChapter.chapterName, 'Truyện Demo - Chap 1');
  assert.deepEqual(parsedChapter.pages, [
    { url: 'https://cdn.hentaivnreal.com/manga-images/abc/0001/1.webp', fallbackUrl: '' },
    { url: 'https://cdn.hentaivnreal.com/manga-images/abc/0001/2.webp', fallbackUrl: '' }
  ]);
});
