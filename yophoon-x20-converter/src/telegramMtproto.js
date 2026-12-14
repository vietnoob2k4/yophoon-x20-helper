import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { utils } from 'teleproto';
import { ensureDirectory, sanitizeFilenameStem } from './config.js';
import { telegramAccount, telegramError } from './telegramAccount.js';

export function parseTelegramAccountTarget(rawUrl) {
  const raw = String(rawUrl || '').trim();
  if (/^#?-\d+$/.test(raw)) return { peer: raw.replace(/^#/, '') };
  let url;
  try { url = new URL(raw); } catch { throw new Error('Link Telegram không hợp lệ.'); }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (!['https:', 'http:'].includes(url.protocol) || !['web.telegram.org', 't.me', 'telegram.me', 'telegram.dog'].includes(host)) throw new Error('Link Telegram không hợp lệ.');
  if (host === 'web.telegram.org') {
    const hash = decodeURIComponent(url.hash.slice(1));
    const match = hash.match(/^(-\d+|@[a-zA-Z][\w]{3,31})(?:\/(\d+))?$/);
    if (!match) throw new Error('Dùng link Telegram Web dạng #-100… hoặc #@ten_kenh.');
    return { peer: match[1].replace(/^@/, ''), ...(match[2] ? { postId: Number(match[2]) } : {}) };
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'c' && /^\d+$/.test(parts[1] || '')) {
    const post = parts.length > 2 ? parts.at(-1) : null;
    return { peer: `-100${parts[1]}`, ...(post && /^\d+$/.test(post) ? { postId: Number(post) } : {}) };
  }
  if (parts[0] === 's') parts.shift();
  if (!parts[0] || parts[0].startsWith('+') || ['joinchat', 'addstickers', 'share', 'proxy', 'socks', 'iv', 'addtheme', 'setlanguage'].includes(parts[0])) {
    throw new Error('Tham gia nhóm/kênh bằng Telegram trước, sau đó chọn từ danh sách trong app. App không tự tham gia bằng link mời.');
  }
  if (!/^[a-zA-Z][\w]{3,31}$/.test(parts[0])) throw new Error('Tên nhóm/kênh Telegram không hợp lệ.');
  return { peer: parts[0], ...(parts[1] && /^\d+$/.test(parts[1]) ? { postId: Number(parts[1]) } : {}) };
}

function mediaInfo(message) {
  if (message.photo) return { kind: 'image', ext: '.jpg' };
  const doc = message.document;
  if (!doc) return null;
  const mime = String(doc.mimeType || '').toLowerCase();
  const extensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/bmp': '.bmp',
    'image/avif': '.avif', 'image/heic': '.heic', 'image/tiff': '.tiff', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/x-matroska': '.mkv' };
  if (!extensions[mime]) return null; // TGS/Lottie, executables, audio and other documents are not image/video downloads.
  return { kind: mime.startsWith('image/') ? 'image' : 'video', ext: extensions[mime] };
}

export async function downloadTelegramAccountItem(item, options, account = telegramAccount) {
  const target = parseTelegramAccountTarget(item.url);
  return account.withClient(options, async client => {
    const signal = options.signal;
    signal?.throwIfAborted();
    let entity;
    try {
      if (/^-\d+$/.test(target.peer)) {
        // Bare channel IDs have no access hash. Resolve only from this account's dialogs.
        for await (const dialog of client.iterDialogs({})) {
          signal?.throwIfAborted();
          if ((dialog.isGroup || dialog.isChannel) && utils.getPeerId(dialog.entity).toString() === target.peer) { entity = dialog.entity; break; }
        }
        if (!entity) throw new Error('CHAT_NOT_FOUND');
      } else entity = await client.getEntity(target.peer);
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error.message === 'CHAT_NOT_FOUND') throw new Error('Không thấy nhóm/kênh trong tài khoản này. Mở nhóm/kênh trên Telegram, kiểm tra quyền truy cập rồi tải lại danh sách.');
      throw new Error(telegramError(error));
    }
    if (!['Channel', 'Chat'].includes(entity.className)) throw new Error('Chỉ tải nhóm hoặc kênh Telegram, không tải tin nhắn cá nhân.');
    if (entity.noforwards) throw new Error('Nhóm/kênh bật bảo vệ nội dung. App không tải nội dung được bảo vệ.');
    const peerId = utils.getPeerId(entity).toString();
    const directory = await ensureDirectory(path.join(options.outputDir, 'telegram', sanitizeFilenameStem(peerId)));
    const messages = target.postId ? await client.getMessages(entity, { ids: [target.postId] }) : client.iterMessages(entity, {});
    let downloadedCount = 0;
    for await (const message of messages) {
      signal?.throwIfAborted();
      if (!message) continue;
      if (message.noforwards) throw new Error('Bài viết bật bảo vệ nội dung; không tải được.');
      const media = mediaInfo(message);
      if (!media || (options.mediaType === 'image' && media.kind !== 'image') || (options.mediaType === 'video' && media.kind !== 'video')) continue;
      const date = new Date(Number(message.date) * 1000);
      const day = Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10).replace(/-/g, '') : '00000000';
      const file = path.join(directory, `${day}_msg${Number(message.id)}${media.ext}`);
      try {
        // Reuse a completed download so image conversion can still run on a repeat request.
        const stat = await fs.stat(file);
        if (!stat.isFile() || stat.size === 0) throw new Error('File đích không hợp lệ hoặc rỗng; hãy di chuyển file đó rồi thử lại.');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        const temp = path.join(directory, `.tmp_telegram_${crypto.randomUUID()}${media.ext}`);
        try {
          await client.downloadMedia(message, { outputFile: temp, signal, requestTimeout: 30000,
            progressCallback: (current, total) => {
              signal?.throwIfAborted();
              const percent = Number(total) > 0 ? Math.floor(Number(current) / Number(total) * 100) : 0;
              options.onProgress?.({ tool: 'telegram-account', downloadedCount, lastMessage: `Telegram: tải bài ${message.id} (${percent}%)` });
            }
          });
          signal?.throwIfAborted();
          if (!(await fs.stat(temp)).size) throw new Error('EMPTY_DOWNLOAD');
          // Exclusive copy never overwrites an existing completed result.
          try { await fs.copyFile(temp, file, fs.constants.COPYFILE_EXCL); }
          catch (copyError) { if (copyError.code !== 'EEXIST') throw copyError; }
        } catch (downloadError) {
          if (signal?.aborted) throw downloadError;
          throw new Error(`Không tải được bài ${message.id}. ${telegramError(downloadError)}`);
        } finally { await fs.rm(temp, { force: true }); }
      }
      downloadedCount++;
      if (media.kind === 'image') options.downloadedImagePaths?.add(file);
      else options.downloadedVideoPaths?.add(file);
      options.onProgress?.({ tool: 'telegram-account', downloadedCount, lastMessage: `Đã tải Telegram: ${path.basename(file)}` });
      if (options.maxItems > 0 && downloadedCount >= options.maxItems) break;
    }
    if (!downloadedCount) throw new Error('Không có ảnh/video phù hợp trong nhóm/kênh hoặc bài viết này.');
    return { tool: 'telegram-account', downloadedCount, outputDir: directory };
  });
}
