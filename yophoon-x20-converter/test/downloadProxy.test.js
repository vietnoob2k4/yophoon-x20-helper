import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { normalizeDownloadProxy, downloadProxyEnv } from '../src/downloadProxy.js';
import { buildGalleryDlArgs, buildYtDlpArgs } from '../src/socialDownloader.js';
import { createAppServer } from '../src/server.js';
const exec = promisify(execFile);

test('proxy settings reject malformed addresses and local DNS SOCKS5; off remains off', () => {
  assert.equal(normalizeDownloadProxy({ proxyEnabled: false, proxyUrl: 'invalid' }), null);
  assert.equal(normalizeDownloadProxy({ proxyEnabled: true }), 'http://127.0.0.1:40000');
  for (const proxyUrl of ['file:///tmp/x', 'socks5://127.0.0.1:40000', 'http://user:secret@localhost:80', 'http://localhost/path', 'http://localhost/?a=1']) {
    assert.throws(() => normalizeDownloadProxy({ proxyEnabled: true, proxyUrl }));
  }
  const proxy = 'socks5h://127.0.0.1:40000';
  const env = downloadProxyEnv(proxy);
  assert.equal(env.NO_PROXY, '');
  assert.equal(env.no_proxy, '');
  assert.equal(env.HTTPS_PROXY, proxy);
  assert.equal(env.http_proxy, proxy);
});

test('both downloaders explicitly use proxy and ignore conflicting local configurations', () => {
  const options = { outputDir: '/tmp/proxy-test', proxyEnabled: true, proxyUrl: 'http://127.0.0.1:40000' };
  const yt = buildYtDlpArgs('https://x.com/a/status/1', options);
  const gallery = buildGalleryDlArgs('https://www.instagram.com/a/', options);
  for (const args of [yt, gallery]) assert.equal(args[args.indexOf('--proxy') + 1], options.proxyUrl);
  assert.ok(yt.includes('--ignore-config'));
  assert.ok(!yt.includes('--ignore-errors'));
  assert.ok(gallery.includes('--config-ignore'));
  assert.ok(!buildGalleryDlArgs('https://x.com/a/', {}).includes('--proxy'));
});

test('HTTP proxy check rejects invalid input before any network command', async () => {
  const server = createAppServer();
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/proxy/check`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ proxyUrl: 'file:///etc/passwd' })
    });
    assert.equal(response.status, 400);
  } finally { if (server.listening) await new Promise((resolve) => server.close(resolve)); }
});

test('WARP check gates every downloader; missing or unverified proxy never invokes a website download', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'download-proxy-'));
  try {
    const marker = path.join(dir, 'download-log.json');
    const curlLog = path.join(dir, 'curl-log.json');
    const curl = path.join(dir, 'curl-mock');
    const downloader = path.join(dir, 'downloader-mock');
    await fs.writeFile(curl, `#!/usr/bin/env node
const fs=require('node:fs');
fs.writeFileSync(process.env.CURL_LOG, JSON.stringify(process.argv.slice(2)));
if(process.env.PROXY_TEST_MODE==='unavailable') process.exit(7);
console.log('warp='+(process.env.PROXY_TEST_MODE==='off'?'off':'on')+'\\nip=203.0.113.1');
`, { mode: 0o755 });
    await fs.writeFile(downloader, `#!/usr/bin/env node
const fs=require('node:fs');
if(process.argv.includes('--version')){console.log('test');process.exit(0);}
fs.writeFileSync(process.env.DOWNLOAD_LOG,JSON.stringify({args:process.argv.slice(2),proxy:process.env.HTTPS_PROXY,noProxy:process.env.NO_PROXY}));
`, { mode: 0o755 });
    const moduleUrl = new URL('../src/socialDownloader.js', import.meta.url).href;
    const run = (mode, mediaType = 'image') => exec(process.execPath, ['--input-type=module', '-e', `
      import {downloadSocialItem} from ${JSON.stringify(moduleUrl)};
      await downloadSocialItem({url:'https://x.com/a/status/1',platform:'x'},{outputDir:${JSON.stringify(dir)},mediaType:${JSON.stringify(mediaType)},proxyEnabled:true,proxyUrl:'http://127.0.0.1:40000'});
    `], { env: { ...process.env, CURL_PATH: curl, GALLERYDL_PATH: downloader, YTDLP_PATH: downloader,
      CURL_LOG: curlLog, DOWNLOAD_LOG: marker, PROXY_TEST_MODE: mode, NO_PROXY: '*' } });
    for (const mode of ['unavailable', 'off']) {
      await assert.rejects(run(mode));
      await assert.rejects(fs.access(marker));
    }
    for (const mediaType of ['image', 'video', 'both']) {
      await run('on', mediaType);
      const record = JSON.parse(await fs.readFile(marker, 'utf8'));
      assert.equal(record.args[record.args.indexOf('--proxy') + 1], 'http://127.0.0.1:40000');
      assert.equal(record.proxy, 'http://127.0.0.1:40000');
      assert.equal(record.noProxy, '');
      const checkArgs = JSON.parse(await fs.readFile(curlLog, 'utf8'));
      assert.equal(checkArgs[checkArgs.indexOf('--proxy') + 1], record.proxy);
      assert.equal(checkArgs[checkArgs.indexOf('--noproxy') + 1], '');
      assert.equal(checkArgs.at(-1), 'https://www.cloudflare.com/cdn-cgi/trace');
    }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
