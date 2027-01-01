import { normalizeDownloadProxy, downloadProxyEnv, checkWarpProxy } from './downloadProxy.js';
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { IMAGE_EXTENSIONS, convertImageFileToJpg, ensureX20ImageFile, imageFileNeedsX20Conversion } from './imageCompatibility.js';
export { convertImageFileToJpg } from './imageCompatibility.js';
import { checkTooling } from './ffmpeg.js';
import { getHistoryPaths, recordDownloadHistory } from './downloadHistory.js';
import { convertDownloadedVideoToX20 } from './downloadCompatibility.js';
import { VIDEO_EXTENSIONS, cleanPathInput, ensureDirectory } from './config.js';
import { cookieTextToNetscapeContent, isNetscapeCookiesText } from './httpClient.js';
export { isNetscapeCookiesText } from './httpClient.js';
import { downloadInstagramBulk } from './instagramDownloader.js';
import { downloadLeakGalleryItem } from './leakgalleryDownloader.js';
import { detectMangaSitePlatform, downloadMangaSiteItem } from './mangaSiteDownloader.js';
import { downloadTelegramAccountItem } from './telegramMtproto.js';
import { detectTelegramPlatform, downloadTelegramItem } from './telegramDownloader.js';

const execFileAsync = promisify(execFile);

const YTDLP_BIN = process.env.YTDLP_PATH || 'yt-dlp';
const GALLERYDL_BIN = process.env.GALLERYDL_PATH || 'gallery-dl';

// Applied before writing Facebook paths, including the Vietnamese letter đ/Đ.
const FACEBOOK_NAME_REPLACEMENTS = {
  'àáạảãâầấậẩẫăằắặẳẵ': 'a',
  'èéẹẻẽêềếệểễ': 'e',
  'ìíịỉĩ': 'i',
  'òóọỏõôồốộổỗơờớợởỡ': 'o',
  'ùúụủũưừứựửữ': 'u',
  'ỳýỵỷỹ': 'y',
  'đ': 'd'
};
for (const [letters, replacement] of Object.entries(FACEBOOK_NAME_REPLACEMENTS)) {
  FACEBOOK_NAME_REPLACEMENTS[letters.toUpperCase()] = replacement.toUpperCase();
}
// Also remove combining accents in decomposed Vietnamese names.
FACEBOOK_NAME_REPLACEMENTS['\u0300-\u036f'] = '';


const ALLOWED_COOKIES_BROWSERS = new Set([
  'chrome',
  'firefox',
  'edge',
  'brave',
  'safari',
  'chromium',
  'opera',
  'vivaldi'
]);

/**
 * Extract cookies from an installed browser into a temporary Netscape cookies.txt file via yt-dlp.
 */
export async function extractBrowserCookiesToFile(browserName, options = {}) {
  const browser = String(browserName || '').trim().toLowerCase();
  if (!ALLOWED_COOKIES_BROWSERS.has(browser)) {
    throw new Error(`Trình duyệt không được hỗ trợ lấy cookies: ${browserName || '(trống)'}`);
  }

  const tempCookieFile = path.join(os.tmpdir(), `yophoon-browser-cookies-${crypto.randomUUID()}.txt`);
  const args = [
    '--cookies-from-browser',
    browser,
    '--cookies',
    tempCookieFile,
    '--skip-download',
    '--no-warnings',
    'http://127.0.0.1:1'
  ];

  let stderr = '';
  try {
    await execFileAsync(YTDLP_BIN, args, {
      timeout: 15000,
      windowsHide: true,
      ...(options.signal ? { signal: options.signal } : {})
    });
  } catch (err) {
    if (options.signal?.aborted) {
      await fs.unlink(tempCookieFile).catch(() => {});
      throw new Error('Đã hủy bởi người dùng');
    }
    stderr = `${err.stderr || ''}\n${err.message || ''}`;
  }

  let content = '';
  try {
    content = await fs.readFile(tempCookieFile, 'utf8');
  } catch {
    content = '';
  }

  const cookieLines = content
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.startsWith('#'));

  const undecryptedMatch = stderr.match(/\((\d+)\s+could not be decrypted\)/i);
  const undecryptedCount = undecryptedMatch ? Number(undecryptedMatch[1]) : 0;

  if (cookieLines.length === 0) {
    await fs.unlink(tempCookieFile).catch(() => {});
    if (/could not find .* cookies database/i.test(stderr)) {
      throw new Error(
        `Không tìm thấy dữ liệu cookies của trình duyệt "${browser}". Hãy kiểm tra xem bạn đã cài và đăng nhập trên "${browser}" chưa.`
      );
    }
    if (/PermissionError|Could not copy|locked|DPAPI|App-Bound|decrypt/i.test(stderr)) {
      throw new Error(
        `Không thể đọc/giải mã cookies từ "${browser}" (trình duyệt đang khóa file hoặc dùng mã hóa App-Bound/Keyring). Hãy đóng hoàn toàn "${browser}" rồi thử lại, hoặc dùng Firefox, hoặc xuất file cookies.txt rồi chọn "Dùng file cookies.txt".`
      );
    }
    throw new Error(
      `Không lấy được cookies từ trình duyệt "${browser}". Hãy thử đóng trình duyệt rồi thử lại, hoặc dùng Firefox / file cookies.txt.`
    );
  }

  let warning = '';
  if (undecryptedCount > 0) {
    warning = `Đọc được ${cookieLines.length} cookies từ ${browser} (${undecryptedCount} cookies bị khóa giải mã; nếu thiếu phiên đăng nhập, hãy thử đóng trình duyệt, dùng Firefox hoặc file cookies.txt).`;
  }

  return {
    tempCookieFile,
    cookieCount: cookieLines.length,
    undecryptedCount,
    warning
  };
}

export const SOCIAL_MEDIA_TYPES = {
  BOTH: 'both',
  IMAGE: 'image',
  VIDEO: 'video',
  AUDIO: 'audio'
};

const ALLOWED_AUDIO_FORMATS = new Set(['mp3', 'm4a', 'wav', 'flac', 'opus', 'aac']);

/**
 * Detect supported social platform from a URL.
 * Supports Instagram, Facebook, X (Twitter), TikTok, YouTube, Telegram, and NhatTruyenQQ.
 */
export function detectSocialPlatform(rawUrl) {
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
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    return 'instagram';
  }
  if (
    host === 'facebook.com' ||
    host.endsWith('.facebook.com') ||
    host === 'fb.watch' ||
    host === 'fb.com'
  ) {
    return 'facebook';
  }
  if (
    host === 'x.com' ||
    host.endsWith('.x.com') ||
    host === 'twitter.com' ||
    host.endsWith('.twitter.com')
  ) {
    return 'x';
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    return 'tiktok';
  }
  if (
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com')
  ) {
    return 'youtube';
  }
  if (detectMangaSitePlatform(rawUrl) === 'nhattruyenqq') {
    return 'nhattruyenqq';
  }
  if (detectTelegramPlatform(rawUrl)) {
    return 'telegram';
  }
  return null;
}

/**
 * Detect supported archive/booru/manga platform from a URL.
 */
export function detectArchivePlatform(rawUrl) {
  const mangaPlatform = detectMangaSitePlatform(rawUrl);
  if (mangaPlatform) {
    return mangaPlatform;
  }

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
  if (
    host === 'rule34.xxx' ||
    host.endsWith('.rule34.xxx') ||
    host === 'rule34.paheal.net' ||
    host === 'rule34.us' ||
    host === 'rule34video.com'
  ) {
    return 'r34';
  }
  if (
    host === 'pawchive.pw' ||
    host.endsWith('.pawchive.pw') ||
    host === 'pawchive.st' ||
    host.endsWith('.pawchive.st') ||
    host === 'pawchive.net' ||
    host === 'pawchive.com'
  ) {
    return 'pawchive';
  }
  if (
    host === 'imhentai.xxx' ||
    host.endsWith('.imhentai.xxx') ||
    host === 'imhentai.com' ||
    host.endsWith('.imhentai.com')
  ) {
    return 'imhentai';
  }
  if (host === 'leakgallery.com' || host.endsWith('.leakgallery.com')) {
    return 'leakgallery';
  }
  return null;
}

/**
 * Parse and validate newline/space-separated social URLs.
 */
export function parseSocialUrls(rawText, options = {}) {
  const allowArchive = Boolean(options.allowArchive);
  const lines = String(rawText || '')
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .map((line) => /^#?-\d+$/.test(line) ? `https://web.telegram.org/a/#${line.replace(/^#/, '')}` : line)
    .filter(Boolean);

  const unique = [];
  const seen = new Set();
  for (const line of lines) {
    if (seen.has(line)) continue;
    seen.add(line);
    const platform =
      detectSocialPlatform(line) || (allowArchive ? detectArchivePlatform(line) : null);
    if (!platform) {
      throw new Error(
        allowArchive
          ? `URL không được hỗ trợ: ${line}`
          : `URL không được hỗ trợ (chỉ hỗ trợ Instagram, Facebook, X/Twitter, TikTok, YouTube, Telegram, NhatTruyenQQ): ${line}`
      );
    }
    unique.push({ url: line, platform });
  }

  if (unique.length === 0) {
    throw new Error('Vui lòng nhập ít nhất 1 đường dẫn hợp lệ');
  }
  return unique;
}

/**
 * Check availability of yt-dlp and gallery-dl in PATH.
 */
export async function checkSocialTooling() {
  const checkOne = async (bin) => {
    try {
      const { stdout } = await execFileAsync(bin, ['--version'], { timeout: 5000 });
      const ver = (stdout || '').split(/\r?\n/)[0]?.trim() || 'available';
      return { available: true, version: ver, bin };
    } catch (err) {
      return { available: false, error: err.message, bin };
    }
  };

  const [ytDlp, galleryDl] = await Promise.all([checkOne(YTDLP_BIN), checkOne(GALLERYDL_BIN)]);
  return {
    ready: ytDlp.available || galleryDl.available,
    ytDlp,
    galleryDl
  };
}

function appendStaticCookieArgs(args, options, toolName) {
  if (options.cookieMode === 'browser' && ALLOWED_COOKIES_BROWSERS.has(options.cookieBrowser)) {
    args.push('--cookies-from-browser', options.cookieBrowser);
  } else if (options.cookieMode === 'file' && options.cookieFile) {
    args.push('--cookies', path.resolve(cleanPathInput(options.cookieFile)));
  } else if (options.cookieMode === 'paste' && options.cookieText) {
    const text = String(options.cookieText).trim();
    if (!isNetscapeCookiesText(text)) {
      const cleaned = text.replace(/^cookie:\s*/i, '').replace(/[\r\n]+/g, '; ').trim();
      if (cleaned) {
        if (toolName === 'yt-dlp') {
          args.push('--add-header', `Cookie:${cleaned}`);
        } else {
          args.push('-o', `headers.Cookie=${cleaned}`);
        }
      }
    }
  }
}

/**
 * Build CLI arguments for yt-dlp.
 */
export function buildYtDlpArgs(url, options = {}) {
  const outputDir = path.resolve(cleanPathInput(options.outputDir || '.'));
  const maxItems = Math.max(0, Number(options.maxItems) || 0);
  const mediaType = options.mediaType || SOCIAL_MEDIA_TYPES.BOTH;
  const isAudioOnly = mediaType === SOCIAL_MEDIA_TYPES.AUDIO;
  const audioFormat = ALLOWED_AUDIO_FORMATS.has(String(options.audioFormat || '').toLowerCase())
    ? String(options.audioFormat).toLowerCase()
    : 'mp3';

  const args = [
    '--no-warnings',
    '--newline',
    '--ignore-errors',
    '--concurrent-fragments',
    '4',
    '-f',
    isAudioOnly
      ? 'bestaudio/best'
      : 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
    '-o',
    path.join(outputDir, '%(uploader|unknown)s', '%(upload_date|00000000)s_%(id)s.%(ext)s')
  ];

  if (isAudioOnly) {
    args.push('-x', '--audio-format', audioFormat, '--audio-quality', '0');
  }

  if (detectSocialPlatform(url) === 'facebook') {
    for (const [letters, replacement] of Object.entries(FACEBOOK_NAME_REPLACEMENTS)) {
      args.push('--replace-in-metadata', 'uploader', `[${letters}]`, replacement);
    }
  }

  if (options.convertForX20) args.push('--no-simulate', '--print', 'after_move:__X20_FILE__%(filepath)s');

  if (maxItems > 0) {
    args.push('--max-downloads', String(maxItems));
  }

  const proxy = normalizeDownloadProxy(options);
  if (proxy) {
    args.splice(args.indexOf('--ignore-errors'), 1);
    args.push('--ignore-config', '--proxy', proxy);
  }
  if (options.downloadArchiveFile) {
    args.push('--download-archive', path.resolve(cleanPathInput(options.downloadArchiveFile)));
  }
  appendStaticCookieArgs(args, options, 'yt-dlp');

  args.push(url);
  return args;
}

/**
 * Build CLI arguments for gallery-dl.
 */
export function buildGalleryDlArgs(url, options = {}) {
  const outputDir = path.resolve(cleanPathInput(options.outputDir || '.'));
  const maxItems = Math.max(0, Number(options.maxItems) || 0);
  const mediaType = options.mediaType || SOCIAL_MEDIA_TYPES.BOTH;
  const args = ['-d', outputDir];

  if (detectSocialPlatform(url) === 'facebook') {
    // A replacement map keeps the other path characters while making names accent-free.
    // Preserve Windows' forbidden-character handling when overriding path-restrict.
    const replacements = { ...FACEBOOK_NAME_REPLACEMENTS, '\\\\/:*?"<>|': '_' };
    args.push('-o', `extractor.facebook.path-restrict=${JSON.stringify(replacements)}`);
  }

  if (maxItems > 0) {
    args.push('--range', `1-${maxItems}`);
  }

  if (mediaType === SOCIAL_MEDIA_TYPES.IMAGE) {
    args.push('--filter', "extension not in ('mp4', 'webm', 'mov', 'm4v')");
  }

  const proxy = normalizeDownloadProxy(options);
  if (proxy) args.push('--config-ignore', '--proxy', proxy);
  if (options.downloadArchiveFile) {
    args.push('--download-archive', path.resolve(cleanPathInput(options.downloadArchiveFile)));
  }
  appendStaticCookieArgs(args, options, 'gallery-dl');

  args.push(url);
  return args;
}

function runProcess(bin, args, onLine, signal, proxyUrl) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      windowsHide: true,
      env: { ...downloadProxyEnv(proxyUrl), PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
    });
    // Buffer incomplete UTF-8 characters across pipe chunks (Vietnamese/emoji paths).
    // Match the Python downloaders' pipe encoding on Windows as well.
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let stderrTail = '';

    const onAbort = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore kill error
      }
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        const err = new Error('Đã hủy bởi người dùng');
        err.code = 'JOB_CANCELLED';
        reject(err);
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    let stdoutBuf = '';
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk;
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        if (line.trim() && onLine) onLine(line.trim(), 'stdout');
      }
    });

    let stderrBuf = '';
    child.stderr.on('data', (chunk) => {
      const text = chunk;
      stderrTail = (stderrTail + text).slice(-2000);
      stderrBuf += text;
      const lines = stderrBuf.split(/\r?\n/);
      stderrBuf = lines.pop() || '';
      for (const line of lines) {
        if (line.trim() && onLine) onLine(line.trim(), 'stderr');
      }
    });

    child.on('error', (err) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(err);
    });

    child.on('close', (code) => {
      if (stdoutBuf.trim() && onLine) onLine(stdoutBuf.trim(), 'stdout');
      if (stderrBuf.trim() && onLine) onLine(stderrBuf.trim(), 'stderr');
      if (signal) signal.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        const err = new Error('Đã hủy bởi người dùng');
        err.code = 'JOB_CANCELLED';
        reject(err);
        return;
      }
      // yt-dlp returns code 101 when --max-downloads limit is reached; treat as success
      if (code === 0 || code === 101) {
        resolve({ code, stderrTail });
      } else {
        reject(new Error(stderrTail.trim() || `${bin} exited with code ${code}`));
      }
    });
  });
}

/**
 * Download media from one social URL using gallery-dl and/or yt-dlp.
 */
export async function downloadSocialItem(item, options, onProgress = null, signal = null) {
  const proxyUrl = normalizeDownloadProxy(options);
  if (proxyUrl && !options.skipProxyCheck) {
    onProgress?.({ tool: 'WARP', downloadedCount: 0, lastMessage: 'Đang kiểm tra đường tải qua WARP…' });
    await checkWarpProxy(options, signal);
  }
  const outputDir = await ensureDirectory(cleanPathInput(options.outputDir));

  if (item.platform === 'vihentai' || item.platform === 'nhattruyenqq' || item.platform === 'hentaivnreal') {
    return downloadMangaSiteItem(item, { ...options, outputDir, proxyUrl }, onProgress, signal);
  }

  if (options.convertForX20 && !(await checkTooling()).ready) {
    throw new Error('Chuyển đổi cho X20 cần FFmpeg và FFprobe. Hãy cài lại công cụ hoặc bỏ chọn chuyển đổi.');
  }
  const mediaType = options.mediaType || SOCIAL_MEDIA_TYPES.BOTH;
  const isTelegram = item.platform === 'telegram';
  const isLeakGallery = item.platform === 'leakgallery';

  const skipDuplicates = options.skipDuplicates !== false;
  const historyPaths = getHistoryPaths(options.historyDir);
  await fs.mkdir(historyPaths.historyDir, { recursive: true }).catch(() => {});

  // Convert any pasted cookies (Netscape, Cookie header string, or bare X auth_token) into a temp Netscape file
  // so gallery-dl extractors (e.g. X/Twitter) read them into extractor.cookies properly.
  let tempCookieFile = null;
  let effectiveOptions = { ...options };
  if (!isTelegram && !isLeakGallery && options.cookieMode === 'browser' && options.cookieBrowser) {
    onProgress?.({
      tool: 'cookies',
      downloadedCount: 0,
      lastMessage: `Đang lấy cookies từ trình duyệt ${options.cookieBrowser}...`
    });
    const extracted = await extractBrowserCookiesToFile(options.cookieBrowser, { signal });
    tempCookieFile = extracted.tempCookieFile;
    effectiveOptions = {
      ...options,
      cookieMode: 'file',
      cookieFile: tempCookieFile
    };
    if (extracted.warning) {
      onProgress?.({ tool: 'cookies', downloadedCount: 0, lastMessage: extracted.warning.slice(0, 140) });
    }
  } else if (!isTelegram && !isLeakGallery && options.cookieMode === 'paste' && options.cookieText) {
    const netscapeContent = cookieTextToNetscapeContent(options.cookieText, item.url, item.platform);
    if (netscapeContent) {
      tempCookieFile = path.join(os.tmpdir(), `yophoon-cookies-${crypto.randomUUID()}.txt`);
      await fs.writeFile(tempCookieFile, netscapeContent, { encoding: 'utf8', mode: 0o600 });
      effectiveOptions = {
        ...options,
        cookieMode: 'file',
        cookieFile: tempCookieFile
      };
    }
  }

  let bin = null;
  let args = null;
  let toolName = isTelegram ? 'telegram-web' : isLeakGallery ? 'leakgallery' : '';

  if (!isTelegram && !isLeakGallery) {
    const tooling = await checkSocialTooling();
    if (
      item.platform === 'youtube' ||
      mediaType === SOCIAL_MEDIA_TYPES.VIDEO ||
      mediaType === SOCIAL_MEDIA_TYPES.AUDIO
    ) {
      if (!tooling.ytDlp.available) {
        if (tempCookieFile) await fs.unlink(tempCookieFile).catch(() => {});
        throw new Error('Chưa cài đặt yt-dlp. Vui lòng cài yt-dlp (hoặc chạy lại ./start.sh).');
      }
      toolName = 'yt-dlp';
      bin = YTDLP_BIN;
      args = buildYtDlpArgs(item.url, {
        ...effectiveOptions,
        ...(skipDuplicates ? { downloadArchiveFile: historyPaths.ytDlpArchive } : {})
      });
    } else if (mediaType === SOCIAL_MEDIA_TYPES.IMAGE) {
      if (!tooling.galleryDl.available) {
        if (tempCookieFile) await fs.unlink(tempCookieFile).catch(() => {});
        throw new Error('Chưa cài đặt gallery-dl. Vui lòng cài gallery-dl (hoặc chạy lại ./start.sh).');
      }
      toolName = 'gallery-dl';
      bin = GALLERYDL_BIN;
      args = buildGalleryDlArgs(item.url, {
        ...effectiveOptions,
        ...(skipDuplicates ? { downloadArchiveFile: historyPaths.galleryDlArchive } : {})
      });
    } else {
      // BOTH: for TikTok prefer yt-dlp (profiles/videos); for IG/FB/X prefer gallery-dl (images + videos)
      const preferYtDlp = item.platform === 'tiktok';
      if (preferYtDlp && tooling.ytDlp.available) {
        toolName = 'yt-dlp';
        bin = YTDLP_BIN;
        args = buildYtDlpArgs(item.url, {
          ...effectiveOptions,
          ...(skipDuplicates ? { downloadArchiveFile: historyPaths.ytDlpArchive } : {})
        });
      } else if (tooling.galleryDl.available) {
        toolName = 'gallery-dl';
        bin = GALLERYDL_BIN;
        args = buildGalleryDlArgs(item.url, {
          ...effectiveOptions,
          ...(skipDuplicates ? { downloadArchiveFile: historyPaths.galleryDlArchive } : {})
        });
      } else if (tooling.ytDlp.available) {
        toolName = 'yt-dlp';
        bin = YTDLP_BIN;
        args = buildYtDlpArgs(item.url, {
          ...effectiveOptions,
          ...(skipDuplicates ? { downloadArchiveFile: historyPaths.ytDlpArchive } : {})
        });
      } else {
        if (tempCookieFile) await fs.unlink(tempCookieFile).catch(() => {});
        throw new Error(
          'Chưa cài đặt gallery-dl hoặc yt-dlp. Vui lòng cài đặt (hoặc chạy lại ./start.sh).'
        );
      }
    }
  }

  let downloadedCount = 0;
  let lastMessage = '';
  const autoX20 = options.convertForX20 || options.deviceId !== 'k8';
  const shouldConvertToJpg = Boolean(options.convertForX20) || Boolean(options.convertToJpg) || item.platform === 'imhentai';
  const downloadedImagePaths = new Set();
  const downloadedVideoPaths = new Set();
  const downloadedHistoryEntries = [];
  const trackHistoryFile = (rawPath) => {
    const trimmed = String(rawPath || '').trim();
    if (!trimmed) return;
    const resolved = path.isAbsolute(trimmed) ? trimmed : path.resolve(outputDir, trimmed);
    downloadedHistoryEntries.push({
      key: `${item.platform}:${resolved}`,
      url: item.url,
      platform: item.platform,
      filePath: resolved
    });
  };
  const collectVideo = (rawPath) => {
    const file = path.resolve(outputDir, rawPath);
    const relative = path.relative(outputDir, file);
    if (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative) && VIDEO_EXTENSIONS.has(path.extname(file).toLowerCase())) {
      downloadedVideoPaths.add(file);
    }
  };

  let downloadError = null;
  try {
    if (isTelegram) {
      const telegramDownload = options.telegramUseAccount ? downloadTelegramAccountItem : downloadTelegramItem;
      const tgResult = await telegramDownload(item, {
        proxyEnabled: options.proxyEnabled,
        outputDir,
        proxyUrl,
        mediaType,
        maxItems: Number(options.maxItems) || 0,
        downloadedImagePaths,
        downloadedVideoPaths,
        onProgress,
        signal
      });
      toolName = tgResult.tool;
      downloadedCount = tgResult.downloadedCount;
    } else if (isLeakGallery) {
      const lgResult = await downloadLeakGalleryItem(item, {
        outputDir,
        proxyUrl,
        mediaType,
        maxItems: Number(options.maxItems) || 0,
        downloadedImagePaths,
        downloadedVideoPaths,
        skipDuplicates,
        historyDir: options.historyDir,
        onProgress,
        signal
      });
      toolName = lgResult.tool;
      downloadedCount = lgResult.downloadedCount;
    } else {
      await runProcess(
        bin,
        args,
        (line, stream) => {
          lastMessage = line;
          if (toolName === 'gallery-dl') {
            // gallery-dl prints each saved file path on stdout (prefixed with "# " if skipped)
            if (stream === 'stdout' && !line.startsWith('[')) {
              downloadedCount += 1;
              const rawPath = line.startsWith('# ') ? line.slice(2).trim() : line;
              if (rawPath && !line.startsWith('# ')) trackHistoryFile(rawPath);
              if (options.convertForX20) collectVideo(rawPath);
              if (shouldConvertToJpg || autoX20) {
                if (rawPath) {
                  const resolvedPath = path.isAbsolute(rawPath)
                    ? rawPath
                    : path.resolve(outputDir, rawPath);
                  const ext = path.extname(resolvedPath).toLowerCase();
                  const relative = path.relative(outputDir, resolvedPath);
                  if (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative) && IMAGE_EXTENSIONS.has(ext)) {
                    downloadedImagePaths.add(resolvedPath);
                  }
                }
              }
            }
          } else if (toolName === 'yt-dlp') {
            if (options.convertForX20 && stream === 'stdout' && line.startsWith('__X20_FILE__')) {
              const p = line.slice('__X20_FILE__'.length);
              collectVideo(p);
              trackHistoryFile(p);
              downloadedCount += 1;
            }
            if (!options.convertForX20) {
              if (mediaType === SOCIAL_MEDIA_TYPES.AUDIO) {
                const audioDestMatch = line.match(/\[ExtractAudio\]\s+Destination:\s*(.+)$/);
                if (audioDestMatch) {
                  trackHistoryFile(audioDestMatch[1]);
                  downloadedCount += 1;
                } else if (
                  line.includes('[ExtractAudio] Not converting audio') ||
                  line.includes('has already been downloaded')
                ) {
                  downloadedCount += 1;
                }
              } else if (line.includes('[download] Destination:') || line.includes('has already been downloaded')) {
                const destMatch = line.match(/\[download\] Destination:\s*(.+)$/);
                if (destMatch) trackHistoryFile(destMatch[1]);
                downloadedCount += 1;
              }
            }
          }
          if (onProgress) {
            onProgress({
              tool: toolName,
              downloadedCount,
              lastMessage: lastMessage.slice(0, 140)
            });
          }
        },
        signal,
        proxyUrl
      ).catch((error) => { downloadError = error; });
    }

    if (
      downloadError &&
      item.platform === 'instagram' &&
      downloadedCount === 0 &&
      !signal?.aborted
    ) {
      const fbResult = await downloadInstagramBulk(item, {
        ...effectiveOptions,
        outputDir,
        proxyUrl,
        mediaType,
        maxItems: Number(options.maxItems) || 0,
        downloadedImagePaths,
        downloadedVideoPaths,
        onProgress,
        signal
      });
      downloadError = null;
      toolName = fbResult.tool;
      downloadedCount = fbResult.downloadedCount;
    }

    if ((shouldConvertToJpg || autoX20) && downloadedImagePaths.size > 0) {
      const usedTargets = new Set();
      const imageList = Array.from(downloadedImagePaths);
      let convertedCount = 0;
      const conversionErrors = [];
      for (const filePath of imageList) {
        if (signal?.aborted) break;
        const ext = path.extname(filePath).toLowerCase();
        if (ext === '.jpg' && !autoX20) {
          usedTargets.add(filePath);
          continue;
        }
        try {
          const result = await (shouldConvertToJpg ? convertImageFileToJpg(filePath, { signal, usedTargets, force: autoX20 && await imageFileNeedsX20Conversion(filePath) }) : ensureX20ImageFile(filePath, { signal, usedTargets }));
          if (result.converted) {
            convertedCount += 1;
            if (onProgress) {
              onProgress({
                tool: toolName,
                downloadedCount,
                lastMessage: `Chuyển JPG (${convertedCount}): ${path.basename(result.outputPath)}`.slice(0, 140)
              });
            }
          }
        } catch (convErr) {
          if (signal?.aborted) throw convErr;
          conversionErrors.push(`${path.basename(filePath)}: ${convErr.message}`);
          if (onProgress) {
            onProgress({
              tool: toolName,
              downloadedCount,
              lastMessage: `Cảnh báo chuyển JPG ${path.basename(filePath)}: ${convErr.message}`.slice(0, 140)
            });
          }
        }
      }
      if (conversionErrors.length) throw new Error(`Không chuyển được ảnh sang JPG: ${conversionErrors.join('; ')}`);
    }
    if (options.convertForX20) {
      const errors = [];
      for (const filePath of downloadedVideoPaths) {
        signal?.throwIfAborted();
        try {
          const outputPath = await convertDownloadedVideoToX20(filePath, outputDir, {
            signal,
            onProgress: ({ percent }) => onProgress?.({ tool: 'FFmpeg', downloadedCount,
              lastMessage: `Chuyển video X20 ${percent}%: ${path.basename(filePath)}`.slice(0, 140) })
          });
          onProgress?.({ tool: 'FFmpeg', downloadedCount,
            lastMessage: `Đã chuyển X20: ${path.basename(outputPath)}`.slice(0, 140) });
        } catch (error) {
          if (signal?.aborted) throw error;
          errors.push(`${path.basename(filePath)}: ${error.message}`);
        }
      }
      if (errors.length) throw new Error(`Không chuyển được video cho X20: ${errors.join('; ')}`);
    }
    signal?.throwIfAborted();
    if (downloadError) throw downloadError;
  } finally {
    if (downloadedHistoryEntries.length > 0) {
      await recordDownloadHistory(downloadedHistoryEntries, options.historyDir);
    } else if (downloadedCount > 0 || downloadedImagePaths.size > 0 || downloadedVideoPaths.size > 0) {
      const fallbackEntries = [
        ...Array.from(downloadedImagePaths).map((p) => ({ key: `${item.platform}:${p}`, url: item.url, platform: item.platform, filePath: p })),
        ...Array.from(downloadedVideoPaths).map((p) => ({ key: `${item.platform}:${p}`, url: item.url, platform: item.platform, filePath: p }))
      ];
      if (fallbackEntries.length > 0) {
        await recordDownloadHistory(fallbackEntries, options.historyDir);
      }
    }
    if (tempCookieFile) {
      await fs.unlink(tempCookieFile).catch(() => {});
    }
  }

  return {
    tool: toolName,
    downloadedCount,
    outputDir
  };
}

