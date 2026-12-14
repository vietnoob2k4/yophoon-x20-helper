import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Api } from 'teleproto';
import { TelegramAccount, telegramError, telegramProxyTransport, telegramAccount } from '../src/telegramAccount.js';
import { downloadTelegramAccountItem, parseTelegramAccountTarget } from '../src/telegramMtproto.js';
import { parseSocialUrls } from '../src/socialDownloader.js';
import { createAppServer } from '../src/server.js';

const credentials = { apiId: 1234, apiHash: 'a'.repeat(32), phone: '+84901234567' };
function fakeClient({ password = true, failCode = false, onDownload, messages = [] } = {}) {
  const channel = new Api.Channel({ id: 12345, title: 'Nhóm thử nghiệm', photo: new Api.ChatPhotoEmpty(), date: 0 });
  const client = {
    channel, revoked: false, disconnected: false,
    async start(callbacks) {
      assert.equal(await callbacks.phoneNumber(), credentials.phone);
      const code = await callbacks.phoneCode(true, { type: 'app' });
      if (failCode) throw new Error('PHONE_CODE_INVALID secret-that-must-not-leak');
      assert.equal(code, '12345');
      if (password) assert.equal(await callbacks.password(), 'test password');
    },
    async getMe() { return { firstName: 'Test', lastName: 'User', username: 'tester' }; },
    async disconnect() { client.disconnected = true; },
    async logOut() { client.revoked = true; },
    async *iterDialogs() { yield { isChannel: true, title: channel.title, entity: channel }; },
    async getEntity() { return channel; },
    async *iterMessages() { for (const message of messages) yield message; },
    async getMessages(entity, { ids }) { return messages.filter(message => ids.includes(message.id)); },
    async downloadMedia(message, options) {
      if (onDownload) return onDownload(message, options);
      await fs.writeFile(options.outputFile, message.photo ? Buffer.from([255, 216, 255, 224]) : 'video data');
    }
  };
  return client;
}
async function signedIn(client, settings = {}) {
  const account = new TelegramAccount({ clientFactory: () => client, waitMs: 1000, ...settings });
  assert.equal((await account.begin({ ...credentials, ...settings.proxy })).phase, 'code');
  let state = await account.submit({ phase: 'code', value: '12345' });
  if (state.phase === 'password') state = await account.submit({ phase: 'password', value: 'test password' });
  assert.equal(state.phase, 'ready');
  return account;
}

test('Telegram login advances through code/2FA, keeps secrets out of status and revokes logout', async () => {
  const client = fakeClient();
  const account = new TelegramAccount({ clientFactory: () => client, waitMs: 1000 });
  assert.equal((await account.begin(credentials)).phase, 'code');
  await assert.rejects(account.submit({ phase: 'password', value: 'wrong-step' }), /thay đổi/);
  assert.equal((await account.submit({ phase: 'code', value: '12345' })).phase, 'password');
  const state = await account.submit({ phase: 'password', value: 'test password' });
  assert.equal(state.phase, 'ready');
  const serialized = JSON.stringify(state);
  for (const secret of [credentials.phone, credentials.apiHash, '12345', 'test password', 'authKey', 'session']) assert.ok(!serialized.includes(secret));
  assert.equal((await account.dialogs({})).chats[0].id, '-10012345');
  await account.logout();
  assert.equal(client.revoked, true);
  assert.equal(client.disconnected, true);
  assert.equal(account.status().phase, 'disconnected');
  await assert.rejects(account.withClient({}, () => {}), /đăng nhập/);
});

test('Telegram handles wrong code, cancel, login expiry and proxy failure without leaking secrets', async () => {
  const client = fakeClient({ failCode: true });
  const account = new TelegramAccount({ clientFactory: () => client, waitMs: 1000 });
  await account.begin(credentials);
  const failed = await account.submit({ phase: 'code', value: 'wrong' });
  assert.equal(failed.phase, 'error');
  assert.match(failed.error, /Mã xác nhận/);
  assert.ok(!JSON.stringify(failed).includes('secret-that-must-not-leak'));
  await account.logout();
  await account.begin(credentials);
  await account.logout();
  assert.equal(account.status().phase, 'disconnected');
  assert.equal(await account.authTask, undefined);
  const expiring = new TelegramAccount({ clientFactory: () => fakeClient(), waitMs: 1000, loginTtlMs: 30 });
  await expiring.begin(credentials);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(expiring.status().phase, 'disconnected');
  let created = false;
  const blocked = new TelegramAccount({ clientFactory: () => { created = true; }, checkProxy: async () => { throw new Error('proxy unavailable'); } });
  await assert.rejects(blocked.begin({ ...credentials, proxyEnabled: true }), /proxy unavailable/);
  assert.equal(created, false);
  assert.ok(!telegramError(new Error('unknown API hash secret')).includes('secret'));
});

test('Telegram proxy stays bound to the signed-in account and active downloads prevent logout', async () => {
  const proxy = { proxyEnabled: true, proxyUrl: 'socks5h://127.0.0.1:40000' };
  let checks = 0;
  const account = await signedIn(fakeClient({ password: false }), { proxy, checkProxy: async () => { checks++; } });
  await assert.rejects(account.withClient({}, () => {}), /proxy/);
  await account.withClient(proxy, async () => { await assert.rejects(account.logout(), /đang xử lý/); });
  assert.equal(checks, 2);
  assert.equal(account.active, 0);
  assert.equal(telegramProxyTransport(proxy.proxyUrl).options.version, 5);
  assert.equal(telegramProxyTransport('http://127.0.0.1:40000').options.port, 40000);
  assert.equal(telegramProxyTransport('https://127.0.0.1').options.tls, true);
  await account.logout();
});

test('Telegram accepts private ID and post links without joining invitation links', () => {
  assert.deepEqual(parseTelegramAccountTarget('https://web.telegram.org/a/#-10012345'), { peer: '-10012345' });
  assert.deepEqual(parseTelegramAccountTarget('#-10012345'), { peer: '-10012345' });
  assert.deepEqual(parseTelegramAccountTarget('https://t.me/c/12345/99'), { peer: '-10012345', postId: 99 });
  assert.deepEqual(parseTelegramAccountTarget('https://t.me/c/12345/12/99'), { peer: '-10012345', postId: 99 });
  assert.deepEqual(parseTelegramAccountTarget('https://t.me/demo/9'), { peer: 'demo', postId: 9 });
  assert.equal(parseSocialUrls('#-10012345')[0].platform, 'telegram');
  assert.throws(() => parseTelegramAccountTarget('https://t.me/+invite'), /không tự tham gia/);
  assert.throws(() => parseTelegramAccountTarget('https://evil.test/demo'), /không hợp lệ/);
});

test('MTProto download filters and limits media, preserves cached output, uses correct GIF/video extensions, and selects one post', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'telegram-account-'));
  const messages = [
    { id: 3, date: 1797292800, document: { mimeType: 'video/mp4' } },
    { id: 2, date: 1797292800, photo: {} },
    { id: 1, date: 1797292800, document: { mimeType: 'image/gif' } },
    { id: 0, date: 1797292800, document: { mimeType: 'application/x-tgsticker' } }
  ];
  let calls = 0;
  const client = fakeClient({ password: false, messages, onDownload: async (_, { outputFile }) => { calls++; await fs.writeFile(outputFile, 'media data'); } });
  const account = await signedIn(client);
  try {
    const images = new Set(), videos = new Set();
    const options = { outputDir: root, mediaType: 'both', maxItems: 2, downloadedImagePaths: images, downloadedVideoPaths: videos };
    const result = await downloadTelegramAccountItem({ url: '#-10012345' }, options, account);
    assert.equal(result.downloadedCount, 2);
    assert.equal(images.size, 1); assert.equal(videos.size, 1);
    await downloadTelegramAccountItem({ url: '#-10012345' }, options, account);
    assert.equal(calls, 2, 'Completed cached files were overwritten');
    const single = await downloadTelegramAccountItem({ url: 'https://t.me/c/12345/1' }, { ...options, mediaType: 'image' }, account);
    assert.equal(single.downloadedCount, 1);
    assert.equal(calls, 3);
    assert.ok([...images].some(file => file.endsWith('.gif')));
    await assert.rejects(downloadTelegramAccountItem({ url: '#-100999999' }, options, account), /Không thấy nhóm/);
    client.channel.noforwards = true;
    await assert.rejects(downloadTelegramAccountItem({ url: '#-10012345' }, options, account), /bảo vệ/);
    assert.equal(account.active, 0);
  } finally { await account.logout(); await fs.rm(root, { recursive: true, force: true }); }
});

test('MTProto cancellation removes only temporary files and leaves no completed partial media', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'telegram-cancel-'));
  const controller = new AbortController();
  const client = fakeClient({ password: false, messages: [{ id: 1, date: 0, photo: {} }], onDownload: async (_, { outputFile }) => {
    await fs.writeFile(outputFile, 'partial'); controller.abort();
  } });
  const account = await signedIn(client);
  try {
    await assert.rejects(downloadTelegramAccountItem({ url: '#-10012345' }, { outputDir: root, signal: controller.signal }, account));
    assert.deepEqual(await fs.readdir(path.join(root, 'telegram', '10012345')), []);
    assert.equal(account.active, 0);
  } finally { await account.logout(); await fs.rm(root, { recursive: true, force: true }); }
});

test('Telegram HTTP endpoints enforce local origin/JSON, return sanitized status, and are not static files', async () => {
  const server = createAppServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const status = await fetch(`${base}/api/telegram/status`);
    assert.equal(status.status, 200);
    assert.equal(status.headers.get('cache-control'), 'no-store');
    assert.equal((await status.json()).phase, 'disconnected');
    const cross = await fetch(`${base}/api/telegram/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.test' }, body: JSON.stringify(credentials) });
    assert.equal(cross.status, 400);
    const form = await fetch(`${base}/api/telegram/login`, { method: 'POST', body: 'apiId=123' });
    assert.equal(form.status, 400);
    const noLogin = await fetch(`${base}/api/telegram/dialogs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(noLogin.status, 400);
    assert.equal(telegramAccount.client, null);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('HTTP login, private Telegram job and X20 conversion work together without public scraper tools', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { probeFile } = await import('../src/ffmpeg.js');
  const exec = promisify(execFile);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'telegram-job-'));
  const source = path.join(root, 'source.webm');
  await exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=48x32:r=48', '-t', '0.3', '-c:v', 'libvpx-vp9', '-an', source]);
  const originalFactory = telegramAccount.clientFactory;
  const client = fakeClient({ password: false, messages: [{ id: 1, date: 0, document: { mimeType: 'video/webm' } }],
    onDownload: async (_, { outputFile }) => fs.copyFile(source, outputFile) });
  telegramAccount.clientFactory = () => client;
  const server = createAppServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (route, body) => {
    const response = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.ok(response.ok, await response.clone().text());
    return response.json();
  };
  try {
    assert.equal((await post('/api/telegram/login', credentials)).phase, 'code');
    assert.equal((await post('/api/telegram/verify', { phase: 'code', value: '12345' })).phase, 'ready');
    assert.equal((await post('/api/telegram/dialogs', {})).chats[0].id, '-10012345');
    const out = path.join(root, 'out');
    let job = await post('/api/social/download', { urlsText: '#-10012345', outputDir: out, telegramUseAccount: true, convertForX20: true, mediaType: 'video', maxItems: 1 });
    const deadline = Date.now() + 10000;
    while (job.status === 'running' && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
      job = await (await fetch(`${base}/api/social/jobs/${job.id}`)).json();
    }
    assert.equal(job.status, 'completed', JSON.stringify(job));
    assert.equal(job.items[0].tool, 'telegram-account');
    assert.equal(job.items[0].downloadedCount, 1);
    await fs.access(path.join(out, 'telegram/10012345/19700101_msg1.webm'));
    const video = await probeFile(path.join(out, 'converted_x20/telegram/10012345/19700101_msg1.mp4'));
    assert.equal(video.streams[0].codec_name, 'h264');
    assert.equal((await post('/api/telegram/logout', {})).phase, 'disconnected');
  } finally {
    await telegramAccount.clear();
    telegramAccount.clientFactory = originalFactory;
    await new Promise(resolve => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Telegram login supports email challenges without creating a new account or accepting signup terms', async () => {
  const client = fakeClient();
  client.start = async callbacks => {
    assert.equal(await callbacks.acceptTermsOfService({}), false);
    await assert.rejects(callbacks.firstAndLastNames(), /SIGNUP_UNSUPPORTED/);
    assert.equal(await callbacks.emailAddress(), 'test@example.test');
    assert.equal(await callbacks.emailVerification(), '111111');
  };
  const account = new TelegramAccount({ clientFactory: () => client, waitMs: 1000 });
  assert.equal((await account.begin(credentials)).phase, 'email');
  assert.equal((await account.submit({ phase: 'email', value: 'test@example.test' })).phase, 'emailCode');
  assert.equal((await account.submit({ phase: 'emailCode', value: '111111' })).phase, 'ready');
  await account.logout();
});
