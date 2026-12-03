import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { cleanPathInput } from './config.js';

const execFileAsync = promisify(execFile);
const RCLONE_BIN = process.env.RCLONE_PATH || 'rclone';

export const GDRIVE_SYNC_MODES = {
  COPY: 'copy',
  SYNC: 'sync'
};

/**
 * Check whether rclone is available in PATH.
 */
export async function checkRcloneTooling() {
  try {
    const { stdout } = await execFileAsync(RCLONE_BIN, ['version'], { timeout: 5000 });
    const firstLine = (stdout || '').split(/\r?\n/)[0]?.trim() || 'available';
    return { available: true, version: firstLine, bin: RCLONE_BIN };
  } catch (err) {
    return { available: false, error: err.message, bin: RCLONE_BIN };
  }
}

/**
 * List configured rclone remotes (e.g. ["gdrive", "my_drive"]).
 */
export async function listRcloneRemotes() {
  const tooling = await checkRcloneTooling();
  if (!tooling.available) {
    return { available: false, remotes: [] };
  }

  try {
    const { stdout } = await execFileAsync(RCLONE_BIN, ['listremotes'], { timeout: 5000 });
    const remotes = (stdout || '')
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/:$/, ''))
      .filter(Boolean);
    return { available: true, remotes };
  } catch (err) {
    throw new Error(`Không thể đọc danh sách remote rclone: ${err.message}`);
  }
}

/**
 * Launch rclone interactive OAuth setup in browser to create a Google Drive remote.
 */
export async function connectGoogleDriveRemote(rawRemoteName = 'gdrive') {
  const tooling = await checkRcloneTooling();
  if (!tooling.available) {
    throw new Error('Chưa cài đặt rclone. Vui lòng chạy lại ./start.sh hoặc cài rclone.');
  }

  const remoteName = String(rawRemoteName || 'gdrive')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  if (!remoteName) {
    throw new Error('Tên remote không hợp lệ (chỉ dùng chữ, số, _, -)');
  }

  // rclone config create <name> drive opens browser for OAuth
  await execFileAsync(RCLONE_BIN, ['config', 'create', remoteName, 'drive'], {
    timeout: 180000
  });
  return { ok: true, remoteName };
}

/**
 * Build CLI arguments for rclone copy/sync.
 */
export function buildRcloneSyncArgs(localFolder, remoteName, remoteFolder = '', mode = 'copy') {
  const resolvedLocal = path.resolve(cleanPathInput(localFolder));
  const cleanRemote = String(remoteName || '').trim().replace(/:$/, '');
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanRemote)) {
    throw new Error('Tên remote Google Drive không hợp lệ');
  }

  const cleanSub = String(remoteFolder || '')
    .trim()
    .replace(/^[/\\]+|[/\\]+$/g, '')
    .replace(/\\/g, '/');

  const target = cleanSub ? `${cleanRemote}:${cleanSub}` : `${cleanRemote}:`;
  const subcommand = mode === GDRIVE_SYNC_MODES.SYNC ? 'sync' : 'copy';

  return [
    subcommand,
    resolvedLocal,
    target,
    '--stats',
    '1s',
    '--stats-one-line',
    '--progress',
    '--create-empty-src-dirs'
  ];
}

/**
 * Parse percent and stats from rclone --stats-one-line output.
 */
export function parseRcloneStatsLine(line) {
  const text = String(line || '').trim();
  if (!text) return null;
  const pctMatch = text.match(/(\d{1,3})%/);
  const percent = pctMatch ? Math.min(100, Math.max(0, Number(pctMatch[1]))) : null;
  return {
    percent,
    summaryLine: text.slice(0, 140)
  };
}

/**
 * Execute rclone copy/sync from a local folder to Google Drive.
 */
export async function runRcloneSync(options, onProgress = null, signal = null) {
  const tooling = await checkRcloneTooling();
  if (!tooling.available) {
    throw new Error('Chưa cài đặt rclone. Vui lòng chạy lại ./start.sh hoặc cài rclone.');
  }

  const localFolder = path.resolve(cleanPathInput(options.localFolder || ''));
  let stat;
  try {
    stat = await fs.stat(localFolder);
  } catch {
    throw new Error(`Không tìm thấy thư mục nguồn: ${localFolder}`);
  }
  if (!stat.isDirectory()) {
    throw new Error('Đường dẫn nguồn phải là một thư mục');
  }

  const args = buildRcloneSyncArgs(
    localFolder,
    options.remoteName,
    options.remoteFolder,
    options.mode
  );

  return new Promise((resolve, reject) => {
    const child = spawn(RCLONE_BIN, args, { windowsHide: true });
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

    const handleChunk = (chunk, isErr = false) => {
      const text = chunk.toString('utf8');
      if (isErr) stderrTail = (stderrTail + text).slice(-2000);
      const lines = text.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        const parsed = parseRcloneStatsLine(line);
        if (parsed && onProgress) {
          onProgress(parsed);
        }
      }
    };

    child.stdout.on('data', (c) => handleChunk(c, false));
    child.stderr.on('data', (c) => handleChunk(c, true));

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
      if (code === 0) {
        resolve({ ok: true, localFolder, target: args[2] });
      } else {
        reject(new Error(stderrTail.trim() || `rclone exited with code ${code}`));
      }
    });
  });
}

