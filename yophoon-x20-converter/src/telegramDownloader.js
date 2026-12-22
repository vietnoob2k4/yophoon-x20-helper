import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDirectory, sanitizeFilenameStem } from './config.js';
import { decodeHtmlEntities, httpRequest } from './httpClient.js';
import { detectImageExtension } from './imageCompatibility.js';

const RESERVED_TG_NAMES = new Set(['s', 'addstickers', 'addtheme', 'joinchat', 'iv', 'share', 'proxy', 'socks', 'setlanguage']);
const TELEGRAM_MEDIA_CONCURRENCY = 4;

export function detectTelegramPlatform(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 't.me' || host === 'telegram.me' || host === 'telegram.dog' || host === 'web.telegram.org') {
    return 'telegram';
  }
  return null;
}

export function parseTelegramTarget(rawUrl) {
  const parsed = new URL(String(rawUrl || '').trim());
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  if (host === 'web.telegram.org') {
    const hashVal = decodeURIComponent(parsed.hash || '').replace(/^#/, '').trim();
    if (hashVal.startsWith('@') && hashVal.length > 1) {
      return { kind: 'channel', channel: hashVal.slice(1).split(/[/?]/)[0] };
    }
    throw new Error(
      'Link Telegram Web dạng ID cần phiên MTProto: đăng nhập trong mục Telegram của app rồi bật Dùng tài khoản Telegram cho lượt tải này. Với kênh công khai, có thể dùng https://t.me/<ten_kenh> mà không đăng nhập. Dán cookies không đăng nhập được Telegram.'
    );
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length === 0) {
    throw new Error(`Không nhận diện được kênh hoặc bài viết Telegram từ URL: ${rawUrl}`);
  }

  if (parts[0].startsWith('+') || parts[0].toLowerCase() === 'joinchat' || parts[0].toLowerCase() === 'c') {
    throw new Error(
      'Link này không có xem trước công khai. Để tải nhóm/kênh riêng tư, hãy đăng nhập Telegram trong app, bật Dùng tài khoản Telegram rồi chọn nhóm/kênh từ danh sách. App không tự tham gia qua link mời.'
    );
  }

  let channel;
  let postPart;
  if (parts[0].toLowerCase() === 's') {
    channel = parts[1];
    postPart = parts[2];
  } else {
    channel = parts[0];
    postPart = parts[1];
  }

  if (!channel || RESERVED_TG_NAMES.has(channel.toLowerCase())) {
    throw new Error(`Chưa hỗ trợ loại đường dẫn Telegram này: ${rawUrl}`);
  }

  if (postPart && /^\d+$/.test(postPart)) {
    return { kind: 'post', channel, postId: postPart };
  }
  return { kind: 'channel', channel };
}

function formatTelegramDate(datetimeStr) {
  if (!datetimeStr) return '00000000';
  const ts = Date.parse(datetimeStr);
  if (!Number.isFinite(ts)) return '00000000';
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function parseTelegramMessagesHtml(html) {
  const src = String(html || '');
  const postMatches = [...src.matchAll(/data-post=["']([^/"']+)\/(\d+)["']/gi)];
  const messages = [];
  const seenPosts = new Set();

  for (let i = 0; i < postMatches.length; i += 1) {
    const match = postMatches[i];
    const channel = match[1];
    const postId = match[2];
    const postKey = `${channel}/${postId}`;
    if (seenPosts.has(postKey)) continue;
    seenPosts.add(postKey);

    const startIdx = match.index;
    const endIdx = i + 1 < postMatches.length ? postMatches[i + 1].index : src.length;
    const block = src.slice(startIdx, endIdx);

    const timeMatch = block.match(/<time[^>]+datetime=["']([^"']+)["']/i);
    const datePrefix = formatTelegramDate(timeMatch?.[1]);

    const media = [];
    const seenUrls = new Set();

    for (const pm of block.matchAll(
      /class=["'][^"']*tgme_widget_message_photo_wrap[^"']*["'][^>]*style=["'][^"']*background-image:\s*url\(['"]?([^'")]+)['"]?\)/gi
    )) {
      const imgUrl = decodeHtmlEntities(pm[1]).trim();
      if (imgUrl && !seenUrls.has(imgUrl)) {
        seenUrls.add(imgUrl);
        media.push({ kind: 'image', url: imgUrl });
      }
    }

    for (const vm of block.matchAll(/<video[^>]+src=["']([^"']+)["']/gi)) {
      const vidUrl = decodeHtmlEntities(vm[1]).trim();
      if (vidUrl && !seenUrls.has(vidUrl)) {
        seenUrls.add(vidUrl);
        media.push({ kind: 'video', url: vidUrl });
      }
    }

    messages.push({ channel, postId, datePrefix, media });
  }

  const beforeMatch =
    src.match(/<a[^>]*class=["'][^"']*tme_messages_more[^"']*["'][^>]*data-before=["'](\d+)["']/i) ||
    src.match(/data-before=["'](\d+)["'][^>]*class=["'][^"']*tme_messages_more[^"']*["']/i) ||
    src.match(/href=["'][^"']*\?before=(\d+)["'][^>]*class=["'][^"']*tme_messages_more/i);

  return {
    messages,
    nextBefore: beforeMatch ? beforeMatch[1] : null
  };
}

/**
 * Download media (images & videos) from a public Telegram channel (bulk) or single post.
 */
export async function downloadTelegramItem(item, options = {}) {
  const {
    outputDir,
    proxyUrl = null,
    mediaType = 'both',
    maxItems = 0,
    downloadedImagePaths,
    downloadedVideoPaths,
    onProgress,
    signal,
    baseUrl = 'https://t.me'
  } = options;

  const tgOrigin = baseUrl.replace(/\/$/, '');
  const target = parseTelegramTarget(item.url);
  const targetFolder = path.join(outputDir, 'telegram', sanitizeFilenameStem(target.channel) || 'telegram');
  await ensureDirectory(targetFolder);

  onProgress?.({
    tool: 'telegram-web',
    downloadedCount: 0,
    lastMessage: `Đang kết nối Telegram @${target.channel}...`
  });

  let downloadedCount = 0;
  const processedPosts = new Set();

  const collectMessageTasks = (msg) => {
    const filtered = msg.media.filter((m) => {
      if (mediaType === 'image') return m.kind === 'image';
      if (mediaType === 'video') return m.kind === 'video';
      return true;
    });
    if (filtered.length === 0) return [];
    const pad = Math.max(2, String(filtered.length).length);
    return filtered.map((mediaItem, idx) => ({ msg, mediaItem, idx, pad }));
  };

  const downloadMediaBatch = async (tasks) => {
    if (tasks.length === 0) return;
    let nextTaskIdx = 0;
    let inFlight = 0;
    const workerCount = Math.min(TELEGRAM_MEDIA_CONCURRENCY, tasks.length);

    const worker = async () => {
      while (true) {
        if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
        if (maxItems > 0 && downloadedCount + inFlight >= maxItems) return;
        const tIdx = nextTaskIdx;
        nextTaskIdx += 1;
        if (tIdx >= tasks.length) return;

        const { msg, mediaItem, idx, pad } = tasks[tIdx];
        inFlight += 1;
        try {
          const res = await httpRequest(mediaItem.url, {
            proxyUrl,
            headers: { Referer: `${tgOrigin}/` },
            responseType: 'buffer',
            signal,
            timeoutMs: 60000
          });
          if (!res.buffer || res.buffer.length === 0) continue;

          const ext = mediaItem.kind === 'image' ? detectImageExtension(res.buffer) || '.jpg' : '.mp4';
          const baseName = `${msg.datePrefix}_msg${msg.postId}_${String(idx + 1).padStart(pad, '0')}`;
          const outPath = path.join(targetFolder, `${baseName}${ext}`);
          await fs.writeFile(outPath, res.buffer);
          downloadedCount += 1;

          if (mediaItem.kind === 'image') {
            downloadedImagePaths?.add(outPath);
          } else {
            downloadedVideoPaths?.add(outPath);
          }

          onProgress?.({
            tool: 'telegram-web',
            downloadedCount,
            lastMessage: `@${target.channel}: ${path.basename(outPath)}`.slice(0, 140)
          });
        } finally {
          inFlight -= 1;
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  };

  if (target.kind === 'post') {
    const embedUrl = `${tgOrigin}/${encodeURIComponent(target.channel)}/${target.postId}?embed=1&mode=tme`;
    const res = await httpRequest(embedUrl, { proxyUrl, signal });
    let parsed = parseTelegramMessagesHtml(res.text);
    if (parsed.messages.length === 0) {
      const fallbackUrl = `${tgOrigin}/s/${encodeURIComponent(target.channel)}/${target.postId}`;
      const fbRes = await httpRequest(fallbackUrl, { proxyUrl, signal });
      const fbParsed = parseTelegramMessagesHtml(fbRes.text);
      parsed = {
        messages: fbParsed.messages.filter((m) => m.postId === target.postId),
        nextBefore: null
      };
    }

    if (parsed.messages.length === 0) {
      throw new Error(
        `Không đọc được bài viết Telegram @${target.channel}/${target.postId} (có thể bài viết không tồn tại hoặc kênh ở chế độ riêng tư).`
      );
    }

    const postTasks = parsed.messages.flatMap((msg) => collectMessageTasks(msg));
    await downloadMediaBatch(postTasks);
  } else {
    let nextUrl = `${tgOrigin}/s/${encodeURIComponent(target.channel)}`;
    let pageNum = 0;

    while (nextUrl) {
      if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
      if (maxItems > 0 && downloadedCount >= maxItems) break;

      const res = await httpRequest(nextUrl, { proxyUrl, signal });
      if (pageNum === 0 && (res.url?.startsWith('https://telegram.org') || !res.text?.includes('tgme_widget_message'))) {
        throw new Error(
          `Không thể đọc nội dung công khai của kênh Telegram @${target.channel} (có thể là kênh riêng tư, không tồn tại, hoặc đã tắt xem trước trên web).`
        );
      }

      const { messages, nextBefore } = parseTelegramMessagesHtml(res.text);
      if (messages.length === 0) break;

      // Download newest-to-oldest within each page so maxItems captures the latest posts first
      let newOnPage = 0;
      const pageTasks = [];
      for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');

        const msg = messages[i];
        if (processedPosts.has(msg.postId)) continue;
        processedPosts.add(msg.postId);
        newOnPage += 1;
        pageTasks.push(...collectMessageTasks(msg));
      }

      await downloadMediaBatch(pageTasks);

      if (!nextBefore || newOnPage === 0) break;
      pageNum += 1;
      nextUrl = `${tgOrigin}/s/${encodeURIComponent(target.channel)}?before=${encodeURIComponent(nextBefore)}`;
    }
  }

  if (downloadedCount === 0) {
    throw new Error(`Không tìm thấy ảnh hoặc video phù hợp để tải từ Telegram @${target.channel}.`);
  }

  return {
    tool: 'telegram-web',
    downloadedCount,
    outputDir: targetFolder
  };
}
