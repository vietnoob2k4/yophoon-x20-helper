import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanPathInput } from './config.js';

export const DUP_IMAGE_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.bmp',
  '.gif',
  '.heic',
  '.avif'
]);

export const DUP_VIDEO_EXTS = new Set([
  '.mp4',
  '.mkv',
  '.avi',
  '.mov',
  '.wmv',
  '.flv',
  '.webm',
  '.m4v',
  '.ts',
  '.3gp',
  '.amv'
]);

const IGNORED_DIRS = new Set(['node_modules', '$RECYCLE.BIN', 'System Volume Information']);
const PARTIAL_CHUNK_BYTES = 65536; // 64 KB

function isIgnoredDir(name) {
  return name.startsWith('.') || name.startsWith('$') || IGNORED_DIRS.has(name);
}

export function classifyMediaExt(ext) {
  const lower = String(ext || '').toLowerCase();
  if (DUP_IMAGE_EXTS.has(lower)) return 'image';
  if (DUP_VIDEO_EXTS.has(lower)) return 'video';
  return null;
}

async function collectMediaFiles(dirPath, includeSubfolders, mediaFilter, list = []) {
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return list;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!includeSubfolders || isIgnoredDir(entry.name)) continue;
      await collectMediaFiles(fullPath, true, mediaFilter, list);
      continue;
    }
    if (!entry.isFile()) continue;

    const kind = classifyMediaExt(path.extname(entry.name));
    if (!kind) continue;
    if (mediaFilter === 'image' && kind !== 'image') continue;
    if (mediaFilter === 'video' && kind !== 'video') continue;

    try {
      const st = await fs.stat(fullPath);
      if (st.size > 0) {
        list.push({
          filePath: fullPath,
          fileName: entry.name,
          kind,
          sizeBytes: st.size,
          mtimeMs: st.mtimeMs
        });
      }
    } catch {
      // Skip unreadable files
    }
  }
  return list;
}

async function computePartialHash(filePath, sizeBytes) {
  const fh = await fs.open(filePath, 'r');
  try {
    const hash = crypto.createHash('sha256');
    const headLen = Math.min(PARTIAL_CHUNK_BYTES, sizeBytes);
    const headBuf = Buffer.allocUnsafe(headLen);
    const headRes = await fh.read(headBuf, 0, headLen, 0);
    hash.update(headBuf.subarray(0, headRes.bytesRead));

    if (sizeBytes > PARTIAL_CHUNK_BYTES) {
      const tailLen = Math.min(PARTIAL_CHUNK_BYTES, sizeBytes - headLen);
      const tailPos = sizeBytes - tailLen;
      const tailBuf = Buffer.allocUnsafe(tailLen);
      const tailRes = await fh.read(tailBuf, 0, tailLen, tailPos);
      hash.update(tailBuf.subarray(0, tailRes.bytesRead));
    }
    return hash.digest('hex');
  } finally {
    await fh.close();
  }
}

function computeFullSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fsSync.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function groupByKey(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return Array.from(map.values()).filter((arr) => arr.length > 1);
}

/**
 * Scan a folder for exact duplicate images and/or videos using size -> partial hash -> full SHA-256.
 */
export async function scanDuplicates(rawRootPath, options = {}) {
  const cleaned = cleanPathInput(rawRootPath);
  if (!cleaned) {
    throw new Error('Vui lòng nhập hoặc chọn thư mục cần quét trùng lặp');
  }

  const rootDir = path.resolve(cleaned);
  let stat;
  try {
    stat = await fs.stat(rootDir);
  } catch {
    throw new Error(`Không tìm thấy thư mục: ${rootDir}`);
  }
  if (!stat.isDirectory()) {
    throw new Error('Đường dẫn đã chọn không phải là thư mục');
  }

  const includeSubfolders = options.includeSubfolders !== false;
  const mediaFilter = ['image', 'video'].includes(options.mediaFilter)
    ? options.mediaFilter
    : 'all';

  const allFiles = await collectMediaFiles(rootDir, includeSubfolders, mediaFilter);

  // Phase 1: group by exact file size
  const sizeGroups = groupByKey(allFiles, (f) => String(f.sizeBytes));

  // Phase 2: partial hash (head + tail 64KB)
  const partialCandidates = [];
  for (const group of sizeGroups) {
    for (const file of group) {
      try {
        file.partialHash = await computePartialHash(file.filePath, file.sizeBytes);
        partialCandidates.push(file);
      } catch {
        // Skip unreadable
      }
    }
  }
  const partialGroups = groupByKey(partialCandidates, (f) => `${f.sizeBytes}:${f.partialHash}`);

  // Phase 3: full SHA-256
  const fullCandidates = [];
  for (const group of partialGroups) {
    for (const file of group) {
      try {
        file.sha256 = await computeFullSha256(file.filePath);
        fullCandidates.push(file);
      } catch {
        // Skip unreadable
      }
    }
  }
  const exactGroupsRaw = groupByKey(fullCandidates, (f) => `${f.sizeBytes}:${f.sha256}`);

  const groups = exactGroupsRaw
    .map((files) => {
      // Sort deterministically: shortest relative path first, then oldest mtime, then alphabetical
      files.sort((a, b) => {
        const relA = path.relative(rootDir, a.filePath);
        const relB = path.relative(rootDir, b.filePath);
        if (relA.length !== relB.length) return relA.length - relB.length;
        if (a.mtimeMs !== b.mtimeMs) return a.mtimeMs - b.mtimeMs;
        return relA.localeCompare(relB);
      });

      const sizeBytes = files[0].sizeBytes;
      const wasteBytes = sizeBytes * (files.length - 1);

      return {
        hash: files[0].sha256,
        shortHash: files[0].sha256.slice(0, 12),
        kind: files[0].kind,
        sizeBytes,
        wasteBytes,
        files: files.map((f, idx) => ({
          filePath: f.filePath,
          dirPath: path.dirname(f.filePath),
          fileName: f.fileName,
          relativePath: path.relative(rootDir, f.filePath) || f.fileName,
          kind: f.kind,
          sizeBytes: f.sizeBytes,
          mtimeMs: f.mtimeMs,
          suggestedKeep: idx === 0
        }))
      };
    })
    .sort((a, b) => b.wasteBytes - a.wasteBytes);

  const duplicateFileCount = groups.reduce((acc, g) => acc + (g.files.length - 1), 0);
  const reclaimableBytes = groups.reduce((acc, g) => acc + g.wasteBytes, 0);

  return {
    rootDir,
    includeSubfolders,
    mediaFilter,
    groups,
    summary: {
      totalScannedFiles: allFiles.length,
      duplicateGroups: groups.length,
      duplicateFiles: duplicateFileCount,
      reclaimableBytes
    }
  };
}

/**
 * Safely delete selected duplicate files within rootDir.
 */
export async function deleteDuplicateFiles(rawRootPath, filePaths = []) {
  const cleanedRoot = cleanPathInput(rawRootPath);
  if (!cleanedRoot) {
    throw new Error('Thiếu đường dẫn thư mục gốc');
  }
  const rootDir = path.resolve(cleanedRoot);
  const rootPrefix = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;

  if (!Array.isArray(filePaths) || filePaths.length === 0) {
    throw new Error('Chưa chọn file nào để xóa');
  }

  let deletedCount = 0;
  let freedBytes = 0;
  const deletedPaths = [];
  const errors = [];

  for (const rawTarget of filePaths) {
    const resolved = path.resolve(cleanPathInput(rawTarget));
    if (!resolved.startsWith(rootPrefix)) {
      errors.push({ filePath: resolved, error: 'Đường dẫn nằm ngoài thư mục đã quét' });
      continue;
    }

    const kind = classifyMediaExt(path.extname(resolved));
    if (!kind) {
      errors.push({ filePath: resolved, error: 'Chỉ cho phép xóa file ảnh hoặc video' });
      continue;
    }

    try {
      const st = await fs.stat(resolved);
      if (!st.isFile()) {
        errors.push({ filePath: resolved, error: 'Không phải file hợp lệ' });
        continue;
      }
      await fs.unlink(resolved);
      deletedCount += 1;
      freedBytes += st.size;
      deletedPaths.push(resolved);
    } catch (err) {
      errors.push({ filePath: resolved, error: err.message });
    }
  }

  return {
    deletedCount,
    freedBytes,
    deletedPaths,
    errors
  };
}

