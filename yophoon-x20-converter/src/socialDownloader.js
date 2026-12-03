import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import * as mupdf from 'mupdf';
import { cleanPathInput, ensureDirectory } from './config.js';

const execFileAsync = promisify(execFile);

const YTDLP_BIN = process.env.YTDLP_PATH || 'yt-dlp';
const GALLERYDL_BIN = process.env.GALLERYDL_PATH || 'gallery-dl';
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';

const CONVERTIBLE_IMAGE_EXTS = new Set([
  '.webp',
  '.png',
  '.bmp',
  '.gif',
  '.avif',
  '.tif',
  '.tiff'
]);

const MUPDF_FALLBACK_MIMES = {
  '.png': 'image/png',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff'
};

const ALLOWED_COOKIES_BROWSERS = new Set(['chrome', 'firefox', 'edge', 'brave', 'safari', 'chromium']);

export const SOCIAL_MEDIA_TYPES = {
  BOTH: 'both',
  IMAGE: 'image',
  VIDEO: 'video'
};

/**
 * Detect supported social platform from a URL.
 * Supports Instagram, Facebook, and X (Twitter).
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
  return null;
}

/**
 * Detect supported archive/booru platform (r34, pawchive) from a URL.
 */
export function detectArchivePlatform(rawUrl) {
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
          : `URL không được hỗ trợ (chỉ hỗ trợ Instagram, Facebook, X/Twitter, TikTok): ${line}`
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

export function isNetscapeCookiesText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return false;
  if (/^#\s*(Netscape|HTTP)\s+Cookie\s+File/im.test(text)) return true;
  // Check for Netscape 7-column tab-separated line
  return text.split(/\r?\n/).some((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return false;
    return trimmed.split('\t').length >= 7;
  });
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
  const args = [
    '--no-warnings',
    '--newline',
    '--ignore-errors',
    '-f',
    'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
    '-o',
    path.join(outputDir, '%(uploader|unknown)s', '%(upload_date|00000000)s_%(id)s.%(ext)s')
  ];

  if (maxItems > 0) {
    args.push('--max-downloads', String(maxItems));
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

  if (maxItems > 0) {
    args.push('--range', `1-${maxItems}`);
  }

  if (mediaType === SOCIAL_MEDIA_TYPES.IMAGE) {
    args.push('--filter', "extension not in ('mp4', 'webm', 'mov', 'm4v')");
  }

  appendStaticCookieArgs(args, options, 'gallery-dl');

  args.push(url);
  return args;
}

function runProcess(bin, args, onLine, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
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
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        if (line.trim() && onLine) onLine(line.trim(), 'stdout');
      }
    });

    let stderrBuf = '';
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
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

async function convertWithFfmpeg(srcPath, tmpPath, signal) {
  await execFileAsync(
    FFMPEG_BIN,
    [
      '-y',
      '-i',
      srcPath,
      '-vf',
      'split[a][b];[a]drawbox=c=white:t=fill[bg];[bg][b]overlay=shortest=1',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      tmpPath
    ],
    { timeout: 30000, windowsHide: true, ...(signal ? { signal } : {}) }
  );
}

async function convertWithMupdf(srcPath, ext, tmpPath) {
  const mime = MUPDF_FALLBACK_MIMES[ext];
  if (!mime) {
    throw new Error(`Không hỗ trợ chuyển ${ext} sang JPG`);
  }
  const srcBuf = await fs.readFile(srcPath);
  const doc = mupdf.Document.openDocument(srcBuf, mime);
  const page = doc.loadPage(0);
  try {
    const pm = page.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false);
    try {
      await fs.writeFile(tmpPath, pm.asJPEG(90));
    } finally {
      pm.destroy();
    }
  } finally {
    page.destroy();
    doc.destroy();
  }
}

/**
 * Convert a downloaded image (.webp, .png, .bmp, .gif, .avif, .tiff, or .jpeg) to .jpg and remove the source.
 */
export async function convertImageFileToJpg(srcPath, options = {}) {
  const signal = options.signal || null;
  const usedTargets = options.usedTargets || null;
  const stat = await fs.stat(srcPath).catch(() => null);
  if (!stat || !stat.isFile()) {
    return { converted: false, outputPath: srcPath };
  }

  const parsed = path.parse(srcPath);
  const ext = parsed.ext.toLowerCase();
  if (ext === '.jpg') {
    if (usedTargets) usedTargets.add(srcPath);
    return { converted: false, outputPath: srcPath };
  }

  const resolveUniqueTarget = async () => {
    let candidate = path.join(parsed.dir, `${parsed.name}.jpg`);
    if (!usedTargets || !usedTargets.has(candidate)) {
      return candidate;
    }
    for (let idx = 1; ; idx += 1) {
      candidate = path.join(parsed.dir, `${parsed.name}_${idx}.jpg`);
      if (!usedTargets.has(candidate)) {
        const exists = await fs.stat(candidate).catch(() => null);
        if (!exists) return candidate;
      }
    }
  };

  if (ext === '.jpeg') {
    const targetPath = await resolveUniqueTarget();
    await fs.rename(srcPath, targetPath);
    if (usedTargets) usedTargets.add(targetPath);
    return { converted: true, outputPath: targetPath };
  }

  if (!CONVERTIBLE_IMAGE_EXTS.has(ext)) {
    return { converted: false, outputPath: srcPath };
  }

  const targetPath = await resolveUniqueTarget();
  const tmpName = `.tmp_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
  const tmpPath = path.join(parsed.dir, tmpName);

  try {
    try {
      await convertWithFfmpeg(srcPath, tmpPath, signal);
    } catch (ffmpegErr) {
      if (signal?.aborted) throw ffmpegErr;
      await convertWithMupdf(srcPath, ext, tmpPath);
    }

    const outStat = await fs.stat(tmpPath).catch(() => null);
    if (!outStat || outStat.size === 0) {
      throw new Error('File JPG đầu ra rỗng');
    }

    await fs.rename(tmpPath, targetPath);
    await fs.unlink(srcPath).catch(() => {});
    if (usedTargets) usedTargets.add(targetPath);
    return { converted: true, outputPath: targetPath };
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

/**
 * Download media from one social URL using gallery-dl and/or yt-dlp.
 */
export async function downloadSocialItem(item, options, onProgress = null, signal = null) {
  const outputDir = await ensureDirectory(cleanPathInput(options.outputDir));

  const tooling = await checkSocialTooling();
  const mediaType = options.mediaType || SOCIAL_MEDIA_TYPES.BOTH;

  // If user pasted Netscape cookies.txt content, write to a secure temp file and clean up afterwards
  let tempCookieFile = null;
  let effectiveOptions = options;
  if (options.cookieMode === 'paste' && options.cookieText && isNetscapeCookiesText(options.cookieText)) {
    tempCookieFile = path.join(os.tmpdir(), `yophoon-cookies-${crypto.randomUUID()}.txt`);
    await fs.writeFile(tempCookieFile, String(options.cookieText), { encoding: 'utf8', mode: 0o600 });
    effectiveOptions = {
      ...options,
      cookieMode: 'file',
      cookieFile: tempCookieFile
    };
  }

  let bin;
  let args;
  let toolName;

  if (mediaType === SOCIAL_MEDIA_TYPES.VIDEO) {
    if (!tooling.ytDlp.available) {
      if (tempCookieFile) await fs.unlink(tempCookieFile).catch(() => {});
      throw new Error('Chưa cài đặt yt-dlp. Vui lòng cài yt-dlp (hoặc chạy lại ./start.sh).');
    }
    toolName = 'yt-dlp';
    bin = YTDLP_BIN;
    args = buildYtDlpArgs(item.url, effectiveOptions);
  } else if (mediaType === SOCIAL_MEDIA_TYPES.IMAGE) {
    if (!tooling.galleryDl.available) {
      if (tempCookieFile) await fs.unlink(tempCookieFile).catch(() => {});
      throw new Error('Chưa cài đặt gallery-dl. Vui lòng cài gallery-dl (hoặc chạy lại ./start.sh).');
    }
    toolName = 'gallery-dl';
    bin = GALLERYDL_BIN;
    args = buildGalleryDlArgs(item.url, effectiveOptions);
  } else {
    // BOTH: for TikTok prefer yt-dlp (profiles/videos); for IG/FB/X prefer gallery-dl (images + videos)
    const preferYtDlp = item.platform === 'tiktok';
    if (preferYtDlp && tooling.ytDlp.available) {
      toolName = 'yt-dlp';
      bin = YTDLP_BIN;
      args = buildYtDlpArgs(item.url, effectiveOptions);
    } else if (tooling.galleryDl.available) {
      toolName = 'gallery-dl';
      bin = GALLERYDL_BIN;
      args = buildGalleryDlArgs(item.url, effectiveOptions);
    } else if (tooling.ytDlp.available) {
      toolName = 'yt-dlp';
      bin = YTDLP_BIN;
      args = buildYtDlpArgs(item.url, effectiveOptions);
    } else {
      if (tempCookieFile) await fs.unlink(tempCookieFile).catch(() => {});
      throw new Error(
        'Chưa cài đặt gallery-dl hoặc yt-dlp. Vui lòng cài đặt (hoặc chạy lại ./start.sh).'
      );
    }
  }

  let downloadedCount = 0;
  let lastMessage = '';
  const shouldConvertToJpg = Boolean(options.convertToJpg) || item.platform === 'imhentai';
  const downloadedImagePaths = new Set();

  try {
    await runProcess(
      bin,
      args,
      (line, stream) => {
        lastMessage = line;
        if (toolName === 'gallery-dl') {
          // gallery-dl prints each saved file path on stdout (prefixed with "# " if skipped)
          if (stream === 'stdout' && !line.startsWith('[')) {
            downloadedCount += 1;
            if (shouldConvertToJpg) {
              const rawPath = line.startsWith('# ') ? line.slice(2).trim() : line;
              if (rawPath) {
                const resolvedPath = path.isAbsolute(rawPath)
                  ? rawPath
                  : path.resolve(outputDir, rawPath);
                const ext = path.extname(resolvedPath).toLowerCase();
                if (ext === '.jpg' || ext === '.jpeg' || CONVERTIBLE_IMAGE_EXTS.has(ext)) {
                  downloadedImagePaths.add(resolvedPath);
                }
              }
            }
          }
        } else if (toolName === 'yt-dlp') {
          if (line.includes('[download] Destination:') || line.includes('has already been downloaded')) {
            downloadedCount += 1;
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
      signal
    );

    if (shouldConvertToJpg && downloadedImagePaths.size > 0) {
      const usedTargets = new Set();
      const imageList = Array.from(downloadedImagePaths);
      let convertedCount = 0;
      for (const filePath of imageList) {
        if (signal?.aborted) break;
        const ext = path.extname(filePath).toLowerCase();
        if (ext === '.jpg') {
          usedTargets.add(filePath);
          continue;
        }
        try {
          const result = await convertImageFileToJpg(filePath, { signal, usedTargets });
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
          if (onProgress) {
            onProgress({
              tool: toolName,
              downloadedCount,
              lastMessage: `Cảnh báo chuyển JPG ${path.basename(filePath)}: ${convErr.message}`.slice(0, 140)
            });
          }
        }
      }
    }
  } finally {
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

