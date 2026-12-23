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

export const GDRIVE_SYNC_TYPES = {
  LOCAL_TO_DRIVE: 'local_to_drive',
  DRIVE_TO_DRIVE: 'drive_to_drive'
};

export function suggestNextRemoteName(existingRemotes = []) {
  const existing = new Set((existingRemotes || []).map((r) => String(r).trim().replace(/:$/, '')));
  if (!existing.has('gdrive')) return 'gdrive';
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `gdrive_${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `gdrive_${Date.now()}`;
}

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
export async function connectGoogleDriveRemote(rawRemoteName = '') {
  const tooling = await checkRcloneTooling();
  if (!tooling.available) {
    throw new Error('Chưa cài đặt rclone. Vui lòng chạy lại ./start.sh hoặc cài rclone.');
  }

  let remoteName = String(rawRemoteName || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');

  if (!remoteName) {
    const { remotes } = await listRcloneRemotes();
    remoteName = suggestNextRemoteName(remotes);
  }

  // rclone config create <name> drive opens browser for OAuth
  await execFileAsync(RCLONE_BIN, ['config', 'create', remoteName, 'drive'], {
    timeout: 180000
  });
  return { ok: true, remoteName };
}

function assertValidRcloneRemoteName(remoteName, label = 'Google Drive') {
  const cleanRemote = String(remoteName || '').trim().replace(/:$/, '');
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanRemote)) {
    throw new Error(`Tên tài khoản ${label} (rclone remote) không hợp lệ`);
  }
  return cleanRemote;
}

/**
 * Parse a Drive source folder specification (folder path, Drive folder URL, or folder ID).
 */
export function parseGdriveSourceSpec(rawSource = '', options = {}) {
  const trimmed = String(rawSource || '').trim();
  if (!trimmed) {
    return { kind: 'path', folderPath: '' };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    let url;
    try {
      url = new URL(trimmed);
    } catch {
      throw new Error('Link thư mục Google Drive nguồn không hợp lệ');
    }
    const host = url.hostname.toLowerCase();
    if (host !== 'drive.google.com' && host !== 'docs.google.com') {
      throw new Error('Chỉ hỗ trợ link từ drive.google.com');
    }

    const folderMatch = url.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    const idParam = url.searchParams.get('id');
    const folderId = folderMatch?.[1] || (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam) ? idParam : '');
    if (!folderId) {
      throw new Error('Không tìm thấy Folder ID trong link Google Drive');
    }
    const resourceKeyRaw = url.searchParams.get('resourcekey') || '';
    const resourceKey = /^[a-zA-Z0-9_-]+$/.test(resourceKeyRaw) ? resourceKeyRaw : '';
    return { kind: 'folderId', folderId, resourceKey };
  }

  if (/^id:/i.test(trimmed)) {
    const idPart = trimmed.slice(3).trim();
    if (!/^[a-zA-Z0-9_-]+$/.test(idPart)) {
      throw new Error('Folder ID Google Drive không hợp lệ');
    }
    return { kind: 'folderId', folderId: idPart, resourceKey: '' };
  }

  if (options.isFolderId) {
    if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
      throw new Error('Folder ID Google Drive chỉ được chứa chữ, số, dấu gạch ngang hoặc gạch dưới');
    }
    return { kind: 'folderId', folderId: trimmed, resourceKey: '' };
  }

  const folderPath = trimmed
    .replace(/^[/\\]+|[/\\]+$/g, '')
    .replace(/\\/g, '/');
  return { kind: 'path', folderPath };
}

function buildRcloneRemoteTarget(remoteName, spec = {}) {
  const cleanRemote = assertValidRcloneRemoteName(remoteName);
  const overrides = [];
  if (spec.folderId) {
    if (!/^[a-zA-Z0-9_-]+$/.test(spec.folderId)) {
      throw new Error('Folder ID Google Drive không hợp lệ');
    }
    overrides.push(`root_folder_id=${spec.folderId}`);
  }
  if (spec.resourceKey) {
    if (!/^[a-zA-Z0-9_-]+$/.test(spec.resourceKey)) {
      throw new Error('Resource key Google Drive không hợp lệ');
    }
    overrides.push(`resource_key=${spec.resourceKey}`);
  }
  if (spec.sharedWithMe) {
    overrides.push('shared_with_me=true');
  }
  const prefix = overrides.length > 0 ? `${cleanRemote},${overrides.join(',')}` : cleanRemote;
  return spec.folderPath ? `${prefix}:${spec.folderPath}` : `${prefix}:`;
}

/**
 * List immediate subfolders inside a Google Drive rclone remote path or folder ID.
 */
export async function listRcloneFolders(options = {}) {
  const tooling = await checkRcloneTooling();
  if (!tooling.available) {
    throw new Error('Chưa cài đặt rclone. Vui lòng chạy lại ./start.sh hoặc cài rclone.');
  }

  const cleanRemote = assertValidRcloneRemoteName(options.remoteName);
  const spec = parseGdriveSourceSpec(options.folderPath || '', {
    isFolderId: Boolean(options.isFolderId)
  });
  const target = buildRcloneRemoteTarget(cleanRemote, {
    ...spec,
    sharedWithMe: Boolean(options.sharedWithMe)
  });

  try {
    const { stdout } = await execFileAsync(
      RCLONE_BIN,
      ['lsjson', '--dirs-only', '--no-modtime', '--no-mimetype', target],
      { timeout: 25000 }
    );
    const parsed = JSON.parse(stdout || '[]');
    const folders = Array.isArray(parsed)
      ? parsed.map((entry) => ({
          name: String(entry.Name || ''),
          path: String(entry.Path || entry.Name || ''),
          id: String(entry.ID || '')
        }))
      : [];
    folders.sort((a, b) => a.name.localeCompare(b.name));
    return { ok: true, remoteName: cleanRemote, target, folders };
  } catch (err) {
    throw new Error(`Không thể liệt kê thư mục trên ${cleanRemote}: ${err.message}`);
  }
}

/**
 * Build CLI arguments for rclone copy/sync between two Google Drive accounts.
 */
export function buildRcloneDriveToDriveArgs(options = {}) {
  const sourceRemote = assertValidRcloneRemoteName(options.sourceRemoteName, 'nguồn');
  const destRemote = assertValidRcloneRemoteName(options.destRemoteName || options.remoteName, 'đích');
  const sourceSpec = parseGdriveSourceSpec(options.sourceFolder || '', {
    isFolderId: Boolean(options.sourceIsFolderId)
  });
  const cleanDestSub = String(options.destFolder ?? options.remoteFolder ?? '')
    .trim()
    .replace(/^[/\\]+|[/\\]+$/g, '')
    .replace(/\\/g, '/');

  if (
    sourceRemote === destRemote &&
    sourceSpec.kind === 'path' &&
    !options.sharedWithMe &&
    (sourceSpec.folderPath || '') === cleanDestSub
  ) {
    throw new Error('Thư mục nguồn và đích trên cùng một tài khoản không được trùng nhau');
  }

  const sourceTarget = buildRcloneRemoteTarget(sourceRemote, {
    ...sourceSpec,
    sharedWithMe: Boolean(options.sharedWithMe)
  });
  const destTarget = cleanDestSub ? `${destRemote}:${cleanDestSub}` : `${destRemote}:`;
  const subcommand = options.mode === GDRIVE_SYNC_MODES.SYNC ? 'sync' : 'copy';

  const args = [
    subcommand,
    sourceTarget,
    destTarget,
    '--stats',
    '1s',
    '--stats-one-line',
    '--progress',
    '--create-empty-src-dirs',
    '--transfers',
    '6',
    '--checkers',
    '12'
  ];

  if (options.serverSide) {
    args.push('--drive-server-side-across-configs');
  }
  if (options.skipGoogleDocs) {
    args.push('--drive-skip-gdocs');
  }

  return args;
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
 * Execute rclone copy/sync (local-to-drive or drive-to-drive).
 */
export async function runRcloneSync(options, onProgress = null, signal = null) {
  const tooling = await checkRcloneTooling();
  if (!tooling.available) {
    throw new Error('Chưa cài đặt rclone. Vui lòng chạy lại ./start.sh hoặc cài rclone.');
  }

  let args;
  let sourceLabel;
  if (options.syncType === GDRIVE_SYNC_TYPES.DRIVE_TO_DRIVE) {
    args = buildRcloneDriveToDriveArgs(options);
    sourceLabel = args[1];
  } else {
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

    args = buildRcloneSyncArgs(
      localFolder,
      options.remoteName,
      options.remoteFolder,
      options.mode
    );
    sourceLabel = localFolder;
  }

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
        resolve({ ok: true, localFolder: sourceLabel, source: sourceLabel, target: args[2] });
      } else {
        reject(new Error(stderrTail.trim() || `rclone exited with code ${code}`));
      }
    });
  });
}

