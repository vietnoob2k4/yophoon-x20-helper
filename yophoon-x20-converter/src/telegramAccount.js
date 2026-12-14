import { EventEmitter } from 'node:events';
import { TelegramClient, Logger, sessions, SocksTransport, HttpProxyTransport, utils } from 'teleproto';
import { checkWarpProxy, normalizeDownloadProxy } from './downloadProxy.js';

export function telegramProxyTransport(proxyUrl) {
  if (!proxyUrl) return undefined;
  const url = new URL(proxyUrl);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol === 'socks5h:') return new SocksTransport({ host, port: Number(url.port || 1080), version: 5 });
  return new HttpProxyTransport({ host, port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)), tls: url.protocol === 'https:' });
}

export function telegramError(error) {
  const code = String(error?.errorMessage || error?.message || '');
  const map = {
    PHONE_CODE_INVALID: 'Mã xác nhận không đúng. Gửi mã và đăng nhập lại.',
    PHONE_CODE_EXPIRED: 'Mã xác nhận đã hết hạn. Gửi mã và đăng nhập lại.',
    PASSWORD_HASH_INVALID: 'Mật khẩu 2FA không đúng. Đăng nhập lại.',
    PHONE_NUMBER_INVALID: 'Số điện thoại không hợp lệ; dùng dạng +84…',
    API_ID_INVALID: 'API ID hoặc API hash không đúng.',
    AUTH_KEY_UNREGISTERED: 'Phiên Telegram hết hiệu lực. Hãy đăng nhập lại.',
    SESSION_REVOKED: 'Phiên Telegram đã bị thu hồi. Hãy đăng nhập lại.',
    CHANNEL_PRIVATE: 'Tài khoản không có quyền đọc nhóm/kênh này.',
    CHAT_ADMIN_REQUIRED: 'Telegram không cho tài khoản đọc lịch sử nhóm/kênh này.',
    SIGNUP_UNSUPPORTED: 'Chỉ đăng nhập tài khoản đã có; không tạo tài khoản Telegram mới trong app.',
    AUTH_CANCELLED: 'Đã hủy đăng nhập Telegram.'
  };
  for (const [key, message] of Object.entries(map)) if (code.includes(key)) return message;
  const wait = Number(error?.seconds);
  if (/FLOOD|FloodWait/i.test(code) || wait > 0) return `Telegram giới hạn lượt yêu cầu${wait > 0 ? `; thử lại sau ${wait} giây` : '; hãy thử lại sau'}.`;
  // RPC/transport errors may contain secrets. Never return their raw text to the UI.
  return 'Không hoàn tất được kết nối Telegram. Kiểm tra mạng/proxy, API ID và API hash rồi đăng nhập lại.';
}

export class TelegramAccount {
  constructor({ clientFactory, checkProxy = checkWarpProxy, waitMs = 10000, loginTtlMs = 600000 } = {}) {
    this.clientFactory = clientFactory || ((apiId, apiHash, proxyUrl) => new TelegramClient(new sessions.StringSession(''), apiId, apiHash, {
      baseLogger: new Logger('none'), transport: telegramProxyTransport(proxyUrl),
      connectionRetries: 2, requestRetries: 2, floodSleepThreshold: 0, autoReconnect: true,
      deviceModel: 'Player Toolkit', appVersion: '1.0.0', systemVersion: process.platform
    }));
    this.checkProxy = checkProxy;
    this.waitMs = waitMs;
    this.loginTtlMs = loginTtlMs;
    this.events = new EventEmitter();
    this.phase = 'disconnected';
    this.version = 0;
    this.active = 0;
    this.busy = false;
    this.proxyUrl = null;
    this.client = null;
  }
  status() {
    return { phase: this.phase, user: this.user || null, error: this.error || null, activeDownloads: this.active,
      proxyEnabled: Boolean(this.proxyUrl), delivery: this.delivery || null };
  }
  update(phase) { this.phase = phase; this.version++; this.events.emit('change'); }
  async changed(version) {
    if (version !== this.version) return this.status();
    await new Promise(resolve => {
      const finish = () => { clearTimeout(timer); this.events.off('change', finish); resolve(); };
      const timer = setTimeout(finish, this.waitMs);
      this.events.once('change', finish);
    });
    return this.status();
  }
  async control(fn) {
    if (this.busy || this.active) throw new Error('Telegram đang xử lý yêu cầu/tải file. Hãy đợi hoặc hủy lượt tải trước.');
    this.busy = true;
    try { return await fn(); } finally { this.busy = false; }
  }
  async clear({ revoke = false } = {}) {
    const client = this.client;
    this.client = null;
    clearTimeout(this.expiry);
    this.pending?.reject(new Error('AUTH_CANCELLED'));
    this.pending = null;
    this.user = null;
    this.error = null;
    this.delivery = null;
    this.proxyUrl = null;
    this.update('disconnected');
    if (client) {
      try { if (revoke) await client.logOut(); }
      finally { await client.disconnect().catch(() => {}); }
    }
  }
  prompt(client, phase, delivery = null) {
    if (this.client !== client) return Promise.reject(new Error('AUTH_CANCELLED'));
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.delivery = delivery;
      this.update(phase);
    });
  }
  async begin(params) {
    return this.control(async () => {
      const apiId = Number(params.apiId);
      const apiHash = String(params.apiHash || '').trim();
      const phone = String(params.phone || '').replace(/[\s()-]/g, '');
      if (!Number.isSafeInteger(apiId) || apiId < 1 || apiId > 2147483647 || !/^[a-f0-9]{32}$/i.test(apiHash)) throw new Error('Nhập API ID và API hash hợp lệ từ my.telegram.org.');
      if (!/^\+[1-9]\d{6,14}$/.test(phone)) throw new Error('Nhập số điện thoại có mã quốc gia, ví dụ +84901234567.');
      if (this.phase === 'ready') throw new Error('Đã đăng nhập Telegram. Hãy đăng xuất trước khi đổi tài khoản.');
      const proxyUrl = normalizeDownloadProxy(params);
      if (proxyUrl) await this.checkProxy(params);
      await this.clear();
      const client = this.clientFactory(apiId, apiHash, proxyUrl);
      this.client = client;
      this.proxyUrl = proxyUrl;
      this.update('connecting');
      const version = this.version;
      this.expiry = setTimeout(() => { if (this.client === client && this.phase !== 'ready') void this.clear(); }, this.loginTtlMs);
      this.expiry.unref?.();
      // Credentials are given directly to the library, never put in argv, files or logs.
      this.authTask = Promise.resolve().then(() => client.start({
        phoneNumber: async () => phone,
        phoneCode: async (viaApp, info) => this.prompt(client, 'code', info?.type || (viaApp ? 'app' : 'sms')),
        password: async () => this.prompt(client, 'password'),
        emailAddress: async () => this.prompt(client, 'email'),
        emailVerification: async () => this.prompt(client, 'emailCode'),
        firstAndLastNames: async () => { throw new Error('SIGNUP_UNSUPPORTED'); },
        acceptTermsOfService: async () => false,
        onError: async error => { throw error; }
      })).then(async () => {
        if (this.client !== client) return;
        const me = await client.getMe();
        if (this.client !== client) return;
        this.user = { name: [me.firstName, me.lastName].filter(Boolean).join(' ') || me.username || 'Telegram', username: me.username || null };
        clearTimeout(this.expiry);
        this.pending = null;
        this.update('ready');
      }).catch(async error => {
        if (this.client !== client) return;
        clearTimeout(this.expiry);
        this.pending = null;
        this.error = telegramError(error);
        this.update('error');
        await client.disconnect().catch(() => {});
      });
      return this.changed(version);
    });
  }
  async submit({ phase, value }) {
    return this.control(async () => {
      if (!this.pending || phase !== this.phase) throw new Error('Bước đăng nhập đã thay đổi. Cập nhật trạng thái rồi thử lại.');
      if (typeof value !== 'string' || !value.trim() || value.length > 1024) throw new Error('Nhập thông tin xác nhận hợp lệ.');
      const pending = this.pending;
      this.pending = null;
      this.update('connecting');
      const version = this.version;
      pending.resolve(phase === 'password' ? value : value.trim());
      return this.changed(version);
    });
  }
  async logout() {
    return this.control(async () => {
      try { await this.clear({ revoke: this.phase === 'ready' }); }
      catch { throw new Error('Đã xóa phiên trong app; chưa xác nhận thu hồi trên Telegram. Có thể thu hồi tại Telegram → Thiết bị.'); }
      return this.status();
    });
  }
  async withClient(options, fn) {
    if (this.busy || this.phase !== 'ready' || !this.client) throw new Error('Hãy đăng nhập Telegram trong app trước khi tải bằng tài khoản.');
    if (normalizeDownloadProxy(options) !== this.proxyUrl) throw new Error('Thiết lập proxy đã đổi. Đăng xuất rồi đăng nhập lại Telegram với proxy hiện tại.');
    const client = this.client;
    this.active++;
    try {
      if (this.proxyUrl) await this.checkProxy(options, options.signal);
      return await fn(client);
    } finally { this.active--; }
  }
  async dialogs(options) {
    return this.withClient(options, async client => {
      const chats = [];
      for await (const dialog of client.iterDialogs({})) {
        if (!dialog.isGroup && !dialog.isChannel) continue;
        chats.push({ id: utils.getPeerId(dialog.entity).toString(), title: dialog.title || dialog.name || 'Telegram', username: dialog.entity?.username || null });
      }
      return { chats };
    });
  }
}

export const telegramAccount = new TelegramAccount();
