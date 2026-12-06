import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const CURL_BIN = process.env.CURL_PATH || 'curl';
export const DEFAULT_BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function isNetscapeCookiesText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return false;
  if (/^#\s*(Netscape|HTTP)\s+Cookie\s+File/im.test(text)) return true;
  return text.split(/\r?\n/).some((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return false;
    return trimmed.split('\t').length >= 7;
  });
}

export function parseNetscapeCookiesForUrl(rawText, targetUrl) {
  let host = '';
  try {
    host = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
  const pairs = [];
  for (const line of String(rawText || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const cols = trimmed.split('\t');
    if (cols.length < 7) continue;
    const domain = cols[0].trim().toLowerCase().replace(/^\./, '');
    const name = cols[5].trim();
    const value = cols[6].trim();
    if (!name) continue;
    if (!domain || host === domain || host.endsWith(`.${domain}`)) {
      pairs.push(`${name}=${value}`);
    }
  }
  return pairs.join('; ');
}

export function cookieTextToNetscapeContent(rawText, targetUrl, platform = '') {
  const text = String(rawText || '').trim();
  if (!text) return '';
  if (isNetscapeCookiesText(text)) {
    return text;
  }

  let normalized = text.replace(/^cookie:\s*/i, '').replace(/[\r\n]+/g, '; ').trim();
  if (!normalized) return '';

  // Allow pasting a bare X/Twitter auth_token hex value directly
  if (platform === 'x' && !normalized.includes('=') && /^[0-9a-f]{32,64}$/i.test(normalized)) {
    normalized = `auth_token=${normalized}`;
  }

  const pairs = [];
  for (const part of normalized.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (name) pairs.push([name, value]);
  }
  if (pairs.length === 0) return '';

  let domains = [];
  try {
    const host = new URL(targetUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com')) {
      domains = ['.x.com', '.twitter.com'];
    } else if (host) {
      domains = [`.${host}`];
    }
  } catch {
    domains = [];
  }
  if (domains.length === 0) return '';

  const lines = ['# Netscape HTTP Cookie File'];
  for (const domain of domains) {
    for (const [name, value] of pairs) {
      lines.push(`${domain}\tTRUE\t/\tTRUE\t2147483647\t${name}\t${value}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

export async function buildCookieHeaderFromOptions(options, targetUrl) {
  if (!options) return '';
  if (options.cookieMode === 'file' && options.cookieFile) {
    const raw = await fs.readFile(path.resolve(options.cookieFile), 'utf8').catch(() => '');
    return parseNetscapeCookiesForUrl(raw, targetUrl);
  }
  if (options.cookieMode === 'paste' && options.cookieText) {
    const text = String(options.cookieText).trim();
    if (!text) return '';
    if (isNetscapeCookiesText(text)) {
      return parseNetscapeCookiesForUrl(text, targetUrl);
    }
    return text.replace(/^cookie:\s*/i, '').replace(/[\r\n]+/g, '; ').trim();
  }
  return '';
}

export function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

async function curlRequest(
  url,
  { proxyUrl, headers = {}, method = 'GET', body = null, responseType = 'text', signal = null, allowErrorStatus = false } = {}
) {
  const args = [
    '--silent',
    '--show-error',
    '--location',
    '--max-time',
    '45',
    '--connect-timeout',
    '15',
    '--compressed'
  ];

  if (proxyUrl) {
    args.push('--proxy', proxyUrl, '--noproxy', '');
  }

  args.push('-X', method);
  for (const [key, val] of Object.entries(headers)) {
    if (val !== undefined && val !== null && val !== '') {
      args.push('-H', `${key}: ${val}`);
    }
  }

  if (body !== null && body !== undefined) {
    args.push('--data-raw', typeof body === 'string' ? body : JSON.stringify(body));
  }

  const marker = '__YOPHOON_STATUS__';
  args.push('-w', `\n${marker}%{http_code}`, url);

  const { stdout } = await execFileAsync(CURL_BIN, args, {
    encoding: 'buffer',
    maxBuffer: 50 * 1024 * 1024,
    windowsHide: true,
    ...(signal ? { signal } : {})
  });

  const markerBuf = Buffer.from(`\n${marker}`);
  const idx = stdout.lastIndexOf(markerBuf);
  let statusCode = 200;
  let bodyBuf = stdout;
  if (idx !== -1) {
    const statusStr = stdout.subarray(idx + markerBuf.length).toString('utf8').trim();
    statusCode = Number(statusStr) || 200;
    bodyBuf = stdout.subarray(0, idx);
  }

  if (!allowErrorStatus && (statusCode < 200 || statusCode >= 300)) {
    throw new Error(`HTTP ${statusCode} khi tải ${url}`);
  }

  return {
    status: statusCode,
    url,
    setCookies: [],
    buffer: bodyBuf,
    text: responseType === 'text' ? bodyBuf.toString('utf8') : null
  };
}

export async function httpRequest(
  url,
  {
    proxyUrl = null,
    headers = {},
    method = 'GET',
    body = null,
    responseType = 'text',
    signal = null,
    timeoutMs = 45000,
    allowErrorStatus = false
  } = {}
) {
  const mergedHeaders = {
    'User-Agent': DEFAULT_BROWSER_USER_AGENT,
    Accept:
      responseType === 'buffer'
        ? 'image/*,video/*,*/*;q=0.8'
        : 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    ...headers
  };

  if (proxyUrl) {
    return curlRequest(url, { proxyUrl, headers: mergedHeaders, method, body, responseType, signal, allowErrorStatus });
  }

  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(new Error(`Quá thời gian chờ (${timeoutMs}ms)`)), timeoutMs);
  const onParentAbort = () => timeoutController.abort(signal.reason || new Error('Đã hủy bởi người dùng'));
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw signal.reason || new Error('Đã hủy bởi người dùng');
    }
    signal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const res = await fetch(url, {
      method,
      headers: mergedHeaders,
      body:
        body !== null && body !== undefined
          ? typeof body === 'string'
            ? body
            : JSON.stringify(body)
          : undefined,
      signal: timeoutController.signal,
      redirect: 'follow'
    });
    if (!allowErrorStatus && !res.ok) {
      throw new Error(`HTTP ${res.status} khi tải ${url}`);
    }
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    const arrBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrBuf);
    return {
      status: res.status,
      url: res.url || url,
      setCookies,
      buffer,
      text: responseType === 'text' ? buffer.toString('utf8') : null
    };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onParentAbort);
  }
}
