import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDirectory, sanitizeFilenameStem } from './config.js';
import { hasHistoryKey, recordDownloadHistory } from './downloadHistory.js';
import { httpRequest } from './httpClient.js';
import { detectImageExtension } from './imageCompatibility.js';

const LEAKGALLERY_USER_AGENT = 'Mozilla/5.0';

const LEAKGALLERY_LANG_SEGMENTS = new Set([
  'en',
  'fr',
  'es',
  'de',
  'it',
  'ru',
  'zh',
  'ja',
  'pt',
  'nl',
  'hi',
  'th',
  'ko',
  'pl',
  'tr',
  'vi',
  'ar'
]);

const LEAKGALLERY_RESERVED = new Set([
  'discover',
  'search',
  'trending',
  'models',
  'login',
  'register',
  'account',
  'tiktok',
  'discussion',
  'tags',
  'tag',
  'most-liked',
  'most-viewed'
]);

export function parseLeakGalleryTarget(rawUrl) {
  const parsed = new URL(String(rawUrl || '').trim());
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length === 0) {
    throw new Error(`Không nhận diện được trang LeakGallery từ URL: ${rawUrl}`);
  }

  let idx = 0;
  if (LEAKGALLERY_LANG_SEGMENTS.has(parts[0].toLowerCase()) && parts.length > 1) {
    idx = 1;
  }

  const username = parts[idx];
  if (!username || LEAKGALLERY_RESERVED.has(username.toLowerCase())) {
    throw new Error(`Chưa hỗ trợ loại đường dẫn LeakGallery này: ${rawUrl}`);
  }

  return { username };
}

export function extractLeakGalleryState(html) {
  const match = String(html || '').match(/<script[^>]*id=["']ng-state["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) {
    throw new Error('Không đọc được dữ liệu ng-state từ trang LeakGallery.');
  }
  const state = JSON.parse(match[1]);
  const appToken = state.APP_TOKEN || '';
  const profileEntry = Object.entries(state).find(([k]) => k.startsWith('httpGet:profile/'))?.[1] || null;
  return {
    appToken,
    profile: profileEntry?.profile || null,
    medias: Array.isArray(profileEntry?.medias) ? profileEntry.medias : [],
    mediaCount: Number(profileEntry?.mediaCount) || 0
  };
}

function formatLeakGalleryDate(addedStr) {
  if (!addedStr) return '00000000';
  const ts = Date.parse(addedStr);
  if (!Number.isFinite(ts)) return '00000000';
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

/**
 * Download photos/videos from a LeakGallery creator profile using ng-state & paginated API.
 */
export async function downloadLeakGalleryItem(item, options = {}) {
  const {
    outputDir,
    proxyUrl = null,
    mediaType = 'both',
    maxItems = 0,
    downloadedImagePaths,
    downloadedVideoPaths,
    skipDuplicates = true,
    historyDir,
    onProgress,
    signal,
    webBaseUrl = 'https://leakgallery.com',
    apiBaseUrl = 'https://api.leakgallery.com',
    cdnBaseUrl = 'https://cdn.leakgallery.com'
  } = options;

  const webOrigin = webBaseUrl.replace(/\/$/, '');
  const apiOrigin = apiBaseUrl.replace(/\/$/, '');
  const cdnOrigin = cdnBaseUrl.replace(/\/$/, '');

  const target = parseLeakGalleryTarget(item.url);
  const targetFolder = path.join(outputDir, 'leakgallery', sanitizeFilenameStem(target.username) || 'leakgallery');
  await ensureDirectory(targetFolder);

  onProgress?.({
    tool: 'leakgallery',
    downloadedCount: 0,
    lastMessage: `Đang kết nối LeakGallery @${target.username}...`
  });

  const profileUrl = `${webOrigin}/${encodeURIComponent(target.username)}`;
  const initialRes = await httpRequest(profileUrl, {
    proxyUrl,
    headers: { 'User-Agent': LEAKGALLERY_USER_AGENT },
    signal
  });
  const initialState = extractLeakGalleryState(initialRes.text);
  let appToken = initialState.appToken;
  if (!appToken) {
    throw new Error('Không lấy được APP_TOKEN từ trang LeakGallery.');
  }

  const apiType = mediaType === 'image' ? 'Photos' : mediaType === 'video' ? 'Videos' : 'All';
  let downloadedCount = 0;
  const seenIds = new Set();

  const processMediaList = async (medias) => {
    for (const media of medias) {
      if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
      if (maxItems > 0 && downloadedCount >= maxItems) return false;
      if (!media || !media.file_path) continue;

      const mediaId = String(media.id || media.file_path);
      if (seenIds.has(mediaId)) continue;
      seenIds.add(mediaId);

      const isVideo = Boolean(media.is_video) || /\.(mp4|webm|mov|m4v|mkv)(?:\?|$)/i.test(media.file_path);
      if (mediaType === 'image' && isVideo) continue;
      if (mediaType === 'video' && !isVideo) continue;

      const historyKey = `leakgallery:${target.username}:${mediaId}`;
      if (skipDuplicates && (await hasHistoryKey(historyKey, historyDir))) {
        continue;
      }

      const filePathRel = String(media.file_path).replace(/^\/+/, '');
      const mediaUrl = filePathRel.startsWith('http') ? filePathRel : `${cdnOrigin}/${filePathRel}`;

      const fileRes = await httpRequest(mediaUrl, {
        proxyUrl,
        headers: { 'User-Agent': LEAKGALLERY_USER_AGENT, Referer: `${webOrigin}/` },
        responseType: 'buffer',
        signal,
        timeoutMs: 60000
      });
      if (!fileRes.buffer || fileRes.buffer.length === 0) continue;

      let ext = path.extname(filePathRel.split('?')[0]).toLowerCase();
      if (!isVideo) {
        ext = detectImageExtension(fileRes.buffer) || ext || '.jpg';
      } else if (!ext) {
        ext = '.mp4';
      }

      const datePrefix = formatLeakGalleryDate(media.added);
      const safeId = sanitizeFilenameStem(mediaId) || String(downloadedCount + 1);
      const outPath = path.join(targetFolder, `${datePrefix}_${safeId}${ext}`);
      await fs.writeFile(outPath, fileRes.buffer);
      downloadedCount += 1;

      if (isVideo) {
        downloadedVideoPaths?.add(outPath);
      } else {
        downloadedImagePaths?.add(outPath);
      }

      if (skipDuplicates) {
        await recordDownloadHistory(
          {
            key: historyKey,
            url: item.url,
            platform: 'leakgallery',
            filePath: outPath
          },
          historyDir
        );
      }

      onProgress?.({
        tool: 'leakgallery',
        downloadedCount,
        lastMessage: `@${target.username}: ${path.basename(outPath)}`.slice(0, 140)
      });
    }
    return true;
  };

  // Use SSR page 1 directly if apiType matches All, otherwise start from API page 1
  let startPage = 1;
  if (apiType === 'All' && initialState.medias.length > 0) {
    await processMediaList(initialState.medias);
    startPage = 2;
  }

  for (let page = startPage; ; page += 1) {
    if (signal?.aborted) throw new Error('Đã hủy bởi người dùng');
    if (maxItems > 0 && downloadedCount >= maxItems) break;

    const apiUrl = `${apiOrigin}/profile/${encodeURIComponent(target.username)}/${page}?type=${apiType}&sort=MostRecent&tag=0`;
    const apiHeaders = {
      'User-Agent': LEAKGALLERY_USER_AGENT,
      Accept: 'application/json, text/plain, */*',
      Origin: webOrigin,
      Referer: `${webOrigin}/`,
      'x-app-token': appToken
    };
    let apiRes = await httpRequest(apiUrl, {
      proxyUrl,
      headers: apiHeaders,
      signal,
      allowErrorStatus: true
    });

    if (apiRes.status === 401 || apiRes.status === 403) {
      const refreshRes = await httpRequest(profileUrl, {
        proxyUrl,
        headers: { 'User-Agent': LEAKGALLERY_USER_AGENT },
        signal
      });
      const refreshed = extractLeakGalleryState(refreshRes.text);
      if (refreshed.appToken) {
        appToken = refreshed.appToken;
        apiRes = await httpRequest(apiUrl, {
          proxyUrl,
          headers: { ...apiHeaders, 'x-app-token': appToken },
          signal,
          allowErrorStatus: true
        });
      }
    }

    if (apiRes.status < 200 || apiRes.status >= 300) {
      if (downloadedCount > 0) break;
      throw new Error(`LeakGallery API lỗi HTTP ${apiRes.status}`);
    }

    let payload;
    try {
      payload = JSON.parse(apiRes.text || '{}');
    } catch {
      if (downloadedCount > 0) break;
      throw new Error('LeakGallery API trả về dữ liệu không hợp lệ.');
    }

    const medias = Array.isArray(payload.medias) ? payload.medias : [];
    if (medias.length === 0) break;

    const prevSeenSize = seenIds.size;
    const shouldContinue = await processMediaList(medias);
    if (!shouldContinue || seenIds.size === prevSeenSize) break;
  }

  if (downloadedCount === 0) {
    throw new Error(`Không tìm thấy ảnh hoặc video phù hợp để tải từ LeakGallery @${target.username}.`);
  }

  return {
    tool: 'leakgallery',
    downloadedCount,
    outputDir: targetFolder
  };
}
