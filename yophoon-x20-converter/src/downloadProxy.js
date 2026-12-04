import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
export const DEFAULT_WARP_PROXY = 'http://127.0.0.1:40000';

export function normalizeDownloadProxy(options = {}) {
  if (!options.proxyEnabled) return null;
  let url;
  try { url = new URL(String(options.proxyUrl || DEFAULT_WARP_PROXY).trim()); }
  catch { throw new Error('Địa chỉ proxy không hợp lệ'); }
  if (!['http:', 'https:', 'socks5h:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== '/')) {
    throw new Error('Dùng proxy http://, https:// hoặc socks5h://, không kèm tài khoản, đường dẫn hay tham số');
  }
  return url.href.replace(/\/$/, '');
}

export function downloadProxyEnv(proxyUrl) {
  if (!proxyUrl) return process.env;
  return { ...process.env, HTTP_PROXY: proxyUrl, HTTPS_PROXY: proxyUrl, ALL_PROXY: proxyUrl,
    http_proxy: proxyUrl, https_proxy: proxyUrl, all_proxy: proxyUrl, NO_PROXY: '', no_proxy: '' };
}

// Check only a fixed Cloudflare endpoint through the same proxy; never retry directly.
export async function checkWarpProxy(options = {}, signal) {
  const proxyUrl = normalizeDownloadProxy({ ...options, proxyEnabled: true });
  let stdout;
  try {
    ({ stdout } = await exec(process.env.CURL_PATH || 'curl', [
      '--silent', '--show-error', '--fail', '--max-time', '10', '--connect-timeout', '5',
      '--proxy', proxyUrl, '--noproxy', '', 'https://www.cloudflare.com/cdn-cgi/trace'
    ], { timeout: 12000, maxBuffer: 65536, windowsHide: true, ...(signal ? { signal } : {}) }));
  } catch {
    if (signal?.aborted) throw new Error('Đã hủy kiểm tra WARP');
    throw new Error('Không kết nối được proxy WARP. Hãy cài/bật WARP Local proxy và kiểm tra địa chỉ/cổng. Lượt tải đã dừng, không kết nối trực tiếp.');
  }
  const trace = Object.fromEntries(stdout.trim().split(/\r?\n/).map((line) => {
    const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)];
  }));
  if (!['on', 'plus'].includes(trace.warp)) throw new Error('Proxy phản hồi nhưng chưa xác nhận WARP đang bật. Lượt tải đã dừng, không kết nối trực tiếp.');
  return { ready: true, warp: trace.warp, egressIp: trace.ip || null };
}
