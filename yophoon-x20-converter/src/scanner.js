import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  OUTPUT_MODES,
  OUTPUT_SUBFOLDER,
  VIDEO_EXTENSIONS,
  cleanPathInput,
  getProfile,
  getSplitParts,
  getOutputSpec,
  sanitizeFilenameStem
} from './config.js';
import { analyzeCompatibility, probeFile } from './ffmpeg.js';

/**
 * Resolve the target output path for an incompatible file based on user output options.
 */
export function resolveOutputPath(filePath, rootFolder, options = {}, usedPaths = new Set()) {
  const output = getOutputSpec(options.profileId);
  const splitParts = getSplitParts(options.profileId, options.splitParts);
  const mode = splitParts ? OUTPUT_MODES.SUBFOLDER : options.outputMode || OUTPUT_MODES.SUBFOLDER;
  const normalizeNames = options.normalizeNames !== false;
  const parsed = path.parse(filePath);
  const stem = normalizeNames ? sanitizeFilenameStem(parsed.name) : parsed.name;

  let targetDir;
  let baseName;

  if (mode === OUTPUT_MODES.REPLACE) {
    targetDir = parsed.dir;
    baseName = stem;
  } else if (mode === OUTPUT_MODES.ALONGSIDE) {
    targetDir = parsed.dir;
    baseName = `${stem}_${output.suffix}`;
  } else {
    const relDir = path.relative(rootFolder, parsed.dir);
    targetDir = path.join(rootFolder, output.subfolder, relDir);
    baseName = stem;
  }

  const extension = splitParts ? '_parts' : output.extension;
  let candidate = path.join(targetDir, `${baseName}${extension}`);
  let counter = 1;
  while (
    usedPaths.has(candidate.toLowerCase()) ||
    (mode === OUTPUT_MODES.ALONGSIDE && candidate.toLowerCase() === filePath.toLowerCase())
  ) {
    candidate = path.join(targetDir, `${baseName}_${counter}${extension}`);
    counter += 1;
  }

  usedPaths.add(candidate.toLowerCase());
  return candidate;
}

async function collectVideoFiles(dirPath, rootFolder, includeSubfolders, list = []) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!includeSubfolders) continue;
      if ([OUTPUT_SUBFOLDER, 'converted_k8'].includes(entry.name) || entry.name.startsWith('.')) continue;
      await collectVideoFiles(fullPath, rootFolder, includeSubfolders, list);
      continue;
    }

    if (!entry.isFile()) continue;
    if (entry.name.startsWith('.tmp_')) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (VIDEO_EXTENSIONS.has(ext)) {
      list.push(fullPath);
    }
  }
  return list;
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  const runWorker = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  };

  const count = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: count }, () => runWorker()));
  return results;
}

/**
 * Scan a directory for video files and inspect each file's Yophoon X20 compatibility.
 */
export async function scanFolder(rawFolderPath, options = {}) {
  const cleaned = cleanPathInput(rawFolderPath);
  if (!cleaned) {
    throw new Error('Vui lòng nhập hoặc chọn đường dẫn thư mục hợp lệ');
  }

  const folderPath = path.resolve(cleaned);
  let stat;
  try {
    stat = await fs.stat(folderPath);
  } catch {
    throw new Error(`Không tìm thấy thư mục: ${folderPath}`);
  }

  if (!stat.isDirectory()) {
    throw new Error(`Đường dẫn này không phải thư mục: ${folderPath}`);
  }

  const profile = getProfile(options.profileId);
  const splitParts = getSplitParts(profile.id, options.splitParts);
  if (splitParts) options = { ...options, splitParts, outputMode: OUTPUT_MODES.SUBFOLDER };
  const includeSubfolders = Boolean(options.includeSubfolders);
  const videoFiles = await collectVideoFiles(folderPath, folderPath, includeSubfolders);
  videoFiles.sort((a, b) => a.localeCompare(b, 'vi'));

  const inspected = await mapWithConcurrency(videoFiles, 4, async (filePath) => {
    const fileStat = await fs.stat(filePath);
    const relativePath = path.relative(folderPath, filePath);
    const base = {
      id: relativePath,
      filePath,
      relativePath,
      fileName: path.basename(filePath),
      extension: path.extname(filePath).toLowerCase(),
      sizeBytes: fileStat.size
    };

    try {
      const probeData = await probeFile(filePath);
      const analysis = analyzeCompatibility(filePath, probeData, options);
      if (splitParts && analysis.metadata?.durationSec > 0) {
        analysis.compatible = false;
        analysis.status = 'incompatible';
        analysis.reasons.push(`Chia thành ${splitParts} phần bằng nhau`);
      }
      return {
        ...base,
        ...analysis,
        outputPath: null
      };
    } catch (err) {
      return {
        ...base,
        compatible: false,
        status: 'error',
        reasons: [`Không đọc được thông tin media (${err.message})`],
        metadata: null,
        outputPath: null
      };
    }
  });

  const usedOutputPaths = new Set();
  for (const item of inspected) {
    if (item.status === 'incompatible') {
      item.outputPath = resolveOutputPath(item.filePath, folderPath, options, usedOutputPaths);
      item.outputRelativePath = path.relative(folderPath, item.outputPath);
    }
  }

  const summary = {
    total: inspected.length,
    compatible: inspected.filter((f) => f.status === 'compatible').length,
    incompatible: inspected.filter((f) => f.status === 'incompatible').length,
    errors: inspected.filter((f) => f.status === 'error').length
  };

  return {
    folderPath,
    profile,
    splitParts,
    outputFolder:
      (options.outputMode || OUTPUT_MODES.SUBFOLDER) === OUTPUT_MODES.SUBFOLDER
        ? path.join(folderPath, getOutputSpec(profile.id).subfolder)
        : folderPath,
    summary,
    files: inspected
  };
}

/**
 * List available drives (on Windows) or quick folders and subdirectories for the UI folder browser.
 */
export async function browseDirectory(rawPath, options = {}) {
  const allowedExtensions = Array.isArray(options.extensions)
    ? new Set(options.extensions.map((e) => e.toLowerCase()))
    : null;
  const homeDir = os.homedir();
  const quickLocations = [
    { name: 'Videos', path: path.join(homeDir, 'Videos') },
    { name: 'Downloads', path: path.join(homeDir, 'Downloads') },
    { name: 'Desktop', path: path.join(homeDir, 'Desktop') },
    { name: 'Music', path: path.join(homeDir, 'Music') },
    { name: 'Home', path: homeDir }
  ];

  const validQuickLocations = [];
  for (const loc of quickLocations) {
    try {
      const s = await fs.stat(loc.path);
      if (s.isDirectory()) validQuickLocations.push(loc);
    } catch {
      // Skip missing standard directory
    }
  }

  const cleaned = cleanPathInput(rawPath);
  if (!cleaned) {
    const roots = [];
    if (process.platform === 'win32') {
      const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
      await Promise.all(
        letters.map(async (letter) => {
          const drivePath = `${letter}:\\`;
          try {
            await fs.access(drivePath);
            roots.push({ name: `Ổ đĩa (${letter}:)`, path: drivePath });
          } catch {
            // Drive not present
          }
        })
      );
      roots.sort((a, b) => a.path.localeCompare(b.path));
    } else {
      roots.push({ name: 'Root (/)', path: '/' });
    }

    return {
      currentPath: '',
      parentPath: null,
      quickLocations: validQuickLocations,
      directories: roots,
      files: []
    };
  }

  const currentPath = path.resolve(cleaned);
  let stat = await fs.stat(currentPath);
  let dirToList = currentPath;
  if (stat.isFile()) {
    dirToList = path.dirname(currentPath);
    stat = await fs.stat(dirToList);
  } else if (!stat.isDirectory()) {
    throw new Error('Đường dẫn không phải thư mục');
  }

  const parsed = path.parse(dirToList);
  const parentPath = parsed.root === dirToList ? '' : path.dirname(dirToList);

  const entries = await fs.readdir(dirToList, { withFileTypes: true });
  const directories = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('$'))
    .map((entry) => ({
      name: entry.name,
      path: path.join(dirToList, entry.name)
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));

  const files = allowedExtensions
    ? entries
        .filter(
          (entry) =>
            entry.isFile() && allowedExtensions.has(path.extname(entry.name).toLowerCase())
        )
        .map((entry) => ({
          name: entry.name,
          path: path.join(dirToList, entry.name)
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }))
    : [];

  return {
    currentPath: dirToList,
    parentPath,
    quickLocations: validQuickLocations,
    directories,
    files
  };
}
