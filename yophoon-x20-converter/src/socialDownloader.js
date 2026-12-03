import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { cleanPathInput } from './config.js';

const execFileAsync = promisify(execFile);

const YTDLP_BIN = process.env.YTDLP_PATH || 'yt-dlp';
const GALLERYDL_BIN = process.env.GALLERYDL_PATH || 'gallery-dl';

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
          : `URL không được hỗ trợ (chỉ hỗ trợ Instagram, Facebook, X/Twitter): ${line}`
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

  if (options.cookieMode === 'browser' && ALLOWED_COOKIES_BROWSERS.has(options.cookieBrowser)) {
    args.push('--cookies-from-browser', options.cookieBrowser);
  } else if (options.cookieMode === 'file' && options.cookieFile) {
    args.push('--cookies', path.resolve(cleanPathInput(options.cookieFile)));
  }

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

  if (options.cookieMode === 'browser' && ALLOWED_COOKIES_BROWSERS.has(options.cookieBrowser)) {
    args.push('--cookies-from-browser', options.cookieBrowser);
  } else if (options.cookieMode === 'file' && options.cookieFile) {
    args.push('--cookies', path.resolve(cleanPathInput(options.cookieFile)));
  }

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
  const outputDir = path.resolve(cleanPathInput(options.outputDir));
  await fs.mkdir(outputDir, { recursive: true });

  const tooling = await checkSocialTooling();
  const mediaType = options.mediaType || SOCIAL_MEDIA_TYPES.BOTH;

  let bin;
  let args;
  let toolName;

  if (mediaType === SOCIAL_MEDIA_TYPES.VIDEO) {
    if (!tooling.ytDlp.available) {
      throw new Error('Chưa cài đặt yt-dlp. Vui lòng cài yt-dlp (hoặc chạy lại ./start.sh).');
    }
    toolName = 'yt-dlp';
    bin = YTDLP_BIN;
    args = buildYtDlpArgs(item.url, options);
  } else if (mediaType === SOCIAL_MEDIA_TYPES.IMAGE) {
    if (!tooling.galleryDl.available) {
      throw new Error('Chưa cài đặt gallery-dl. Vui lòng cài gallery-dl (hoặc chạy lại ./start.sh).');
    }
    toolName = 'gallery-dl';
    bin = GALLERYDL_BIN;
    args = buildGalleryDlArgs(item.url, options);
  } else {
    // BOTH: prefer gallery-dl (handles images + videos), fallback to yt-dlp
    if (tooling.galleryDl.available) {
      toolName = 'gallery-dl';
      bin = GALLERYDL_BIN;
      args = buildGalleryDlArgs(item.url, options);
    } else if (tooling.ytDlp.available) {
      toolName = 'yt-dlp';
      bin = YTDLP_BIN;
      args = buildYtDlpArgs(item.url, options);
    } else {
      throw new Error(
        'Chưa cài đặt gallery-dl hoặc yt-dlp. Vui lòng cài đặt (hoặc chạy lại ./start.sh).'
      );
    }
  }

  let downloadedCount = 0;
  let lastMessage = '';

  await runProcess(
    bin,
    args,
    (line, stream) => {
      lastMessage = line;
      if (toolName === 'gallery-dl') {
        // gallery-dl prints each saved file path on stdout
        if (stream === 'stdout' && !line.startsWith('[')) {
          downloadedCount += 1;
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

  return {
    tool: toolName,
    downloadedCount,
    outputDir
  };
}

