import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  downloadInstagramBulk,
  extractInstagramJsUrlsFromHtml,
  extractInstagramTokens,
  extractMediaFromInstagramNode,
  parseInstagramJson,
  parseInstagramTarget,
  parseRelayDocIdsFromJs
} from '../src/instagramDownloader.js';

const execFileAsync = promisify(execFile);

test('parseInstagramTarget identifies profiles, reels, and individual posts', () => {
  assert.deepEqual(parseInstagramTarget('https://www.instagram.com/chiiinsujee/'), {
    kind: 'profile_posts',
    username: 'chiiinsujee',
    photosOnly: false
  });
  assert.deepEqual(parseInstagramTarget('https://www.instagram.com/chiiinsujee/reels/'), {
    kind: 'profile_reels',
    username: 'chiiinsujee',
    photosOnly: false
  });
  assert.deepEqual(parseInstagramTarget('https://www.instagram.com/p/C12345abc/'), {
    kind: 'post',
    shortcode: 'C12345abc',
    username: 'instagram'
  });
  assert.throws(() => parseInstagramTarget('https://www.instagram.com/explore/'));
});

test('extractInstagramTokens, JS bundle extraction, and Relay doc_id parser work on HTML & JS', () => {
  const html = `
    <html>
      <head>
        <link href="https://static.cdninstagram.com/rsrc.php/v4/aa/r/bundle1.js" />
      </head>
      <body>
        <script>
          ["LSD",[],{"token":"lsd_tok_1"}],["DTSGInitialData",[],{"token":"dtsg_tok_2"}],{"profile_id":"289042380"}
        </script>
      </body>
    </html>
  `;
  const tokens = extractInstagramTokens(html, 'ds_user_id=50609970299; csrftoken=csrf_3; sessionid=abc');
  assert.deepEqual(tokens, {
    lsd: 'lsd_tok_1',
    fbDtsg: 'dtsg_tok_2',
    profileId: '289042380',
    actorId: '50609970299',
    csrfToken: 'csrf_3'
  });
  assert.deepEqual(parseInstagramJson('for (;;);{"ok":true}'), { ok: true });
  assert.deepEqual(extractInstagramJsUrlsFromHtml(html), [
    'https://static.cdninstagram.com/rsrc.php/v4/aa/r/bundle1.js'
  ]);

  const escapedHtml = `{"url":"https:\\/\\/static.cdninstagram.com\\/rsrc.php\\/v4\\/bb\\/r\\/bundle2.js"}`;
  assert.deepEqual(extractInstagramJsUrlsFromHtml(escapedHtml), [
    'https://static.cdninstagram.com/rsrc.php/v4/bb/r/bundle2.js'
  ]);

  const relayParams = {};
  const docIds = parseRelayDocIdsFromJs(
    `__d("PolarisProfilePostsTabContentQuery_connection_instagramRelayOperation",[],(function(a,b,c){a.exports="29749312201367644"}));
     __d("PolarisProfilePostsTabContentQuery_connection.graphql",["PolarisProfilePostsTabContentQuery_connection_instagramRelayOperation","PolarisMultiCaptionCarouselEnabled.relayprovider","PolarisSEOIsCrawler.relayprovider"],(function(){}));`,
    {},
    relayParams
  );
  assert.equal(docIds.PolarisProfilePostsTabContentQuery_connection, '29749312201367644');
  assert.deepEqual(relayParams.PolarisProfilePostsTabContentQuery_connection, [
    'PolarisMultiCaptionCarouselEnabled',
    'PolarisSEOIsCrawler'
  ]);
});

test('extractMediaFromInstagramNode handles carousels, highest resolution selection, and media filters', () => {
  const carouselNode = {
    code: 'ABC123',
    taken_at: 1700000000,
    carousel_media: [
      {
        image_versions2: {
          candidates: [
            { width: 640, height: 640, url: 'https://cdn.ig/small.jpg' },
            { width: 1080, height: 1350, url: 'https://cdn.ig/large.jpg' }
          ]
        }
      },
      {
        image_versions2: { candidates: [{ width: 720, height: 1280, url: 'https://cdn.ig/poster.jpg' }] },
        video_versions: [
          { width: 480, height: 854, url: 'https://cdn.ig/low.mp4' },
          { width: 720, height: 1280, url: 'https://cdn.ig/hd.mp4' }
        ]
      }
    ]
  };

  const both = extractMediaFromInstagramNode(carouselNode, 'both');
  assert.equal(both.length, 2);
  assert.equal(both[0].url, 'https://cdn.ig/large.jpg');
  assert.equal(both[1].url, 'https://cdn.ig/hd.mp4');

  const imagesOnly = extractMediaFromInstagramNode(carouselNode, 'image');
  assert.equal(imagesOnly.length, 1);
  assert.equal(imagesOnly[0].url, 'https://cdn.ig/large.jpg');

  const videosOnly = extractMediaFromInstagramNode(carouselNode, 'video');
  assert.equal(videosOnly.length, 1);
  assert.equal(videosOnly[0].url, 'https://cdn.ig/hd.mp4');

  const reelWrapped = extractMediaFromInstagramNode(
    {
      media: {
        code: 'REEL1',
        taken_at: 1700000000,
        image_versions2: { candidates: [{ width: 720, height: 1280, url: 'https://cdn.ig/reel.jpg' }] },
        video_versions: [{ width: 720, height: 1280, url: 'https://cdn.ig/reel.mp4' }]
      }
    },
    'both'
  );
  assert.equal(reelWrapped.length, 1);
  assert.equal(reelWrapped[0].url, 'https://cdn.ig/reel.mp4');
});

test('downloadInstagramBulk requires sessionid cookie and paginates multi-page profile GraphQL results', async () => {
  await assert.rejects(
    () =>
      downloadInstagramBulk(
        { url: 'https://www.instagram.com/chiiinsujee/', platform: 'instagram' },
        { outputDir: os.tmpdir(), cookieMode: 'none' }
      ),
    /sessionid/i
  );

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-ig-bulk-'));
  const webpFile = path.join(workDir, 'fixture.webp');
  const jpgFile = path.join(workDir, 'fixture.jpg');
  await execFileAsync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=24x24', '-frames:v', '1', webpFile]);
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=green:s=24x24',
    '-frames:v',
    '1',
    '-f',
    'image2',
    jpgFile
  ]);
  const webpBuf = await fs.readFile(webpFile);
  const jpgBuf = await fs.readFile(jpgFile);

  let server;
  try {
    server = http.createServer(async (req, res) => {
      const origin = `http://${req.headers.host}`;
      if (req.url === '/chiiinsujee/') {
        assert.match(String(req.headers.cookie || ''), /sessionid=test_sess/);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`
          <html>
            <head><link href="${origin}/rsrc.php/v4/app.js" /></head>
            <body><script>{"LSD":[],{"token":"lsd_1"},"profile_id":"999"}</script></body>
          </html>
        `);
        return;
      }
      if (req.url === '/rsrc.php/v4/app.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end(
          `__d("PolarisProfilePostsTabContentQuery_connection_instagramRelayOperation",[],(function(a){a.exports="doc_posts_1"}));`
        );
        return;
      }
      if (req.url === '/graphql/query' && req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        assert.equal(params.get('doc_id'), 'doc_posts_1');
        const vars = JSON.parse(params.get('variables'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (!vars.after) {
          assert.equal(req.headers['x-fb-friendly-name'], 'PolarisProfilePostsTabContentQuery_connection');
          assert.equal(params.get('fb_api_caller_class'), 'RelayModern');
          res.end(
            `for (;;);${JSON.stringify({
              data: {
                xdt_api__v1__feed__user_timeline_graphql_connection: {
                  edges: [
                    {
                      node: {
                        code: 'POST1',
                        taken_at: 1700000000,
                        image_versions2: { candidates: [{ width: 1080, height: 1080, url: `${origin}/media/1.webp` }] }
                      }
                    }
                  ],
                  page_info: { has_next_page: true, end_cursor: 'cursor_2' }
                }
              }
            })}`
          );
        } else {
          assert.equal(vars.after, 'cursor_2');
          res.end(
            JSON.stringify({
              data: {
                xdt_api__v1__feed__user_timeline_graphql_connection: {
                  edges: [
                    {
                      node: {
                        code: 'POST2',
                        taken_at: 1700086400,
                        image_versions2: { candidates: [{ width: 1080, height: 1080, url: `${origin}/media/2.jpg` }] }
                      }
                    }
                  ],
                  page_info: { has_next_page: false, end_cursor: null }
                }
              }
            })
          );
        }
        return;
      }
      if (req.url === '/media/1.webp') {
        res.writeHead(200, { 'Content-Type': 'image/webp' });
        res.end(webpBuf);
        return;
      }
      if (req.url === '/media/2.jpg') {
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
    const imgPaths = new Set();
    const vidPaths = new Set();

    const result = await downloadInstagramBulk(
      { url: 'https://www.instagram.com/chiiinsujee/', platform: 'instagram' },
      {
        outputDir: outDir,
        baseUrl: `http://127.0.0.1:${port}`,
        cookieMode: 'paste',
        cookieText: 'csrftoken=abc; sessionid=test_sess',
        mediaType: 'both',
        maxItems: 0,
        downloadedImagePaths: imgPaths,
        downloadedVideoPaths: vidPaths
      }
    );

    assert.equal(result.downloadedCount, 2);
    assert.equal(imgPaths.size, 2);
    assert.equal(vidPaths.size, 0);
    const savedNames = (await fs.readdir(path.join(outDir, 'instagram', 'chiiinsujee'))).sort();
    assert.deepEqual(savedNames, ['20231114_POST1_01.webp', '20231115_POST2_01.jpg']);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await fs.rm(workDir, { recursive: true, force: true });
  }
});
