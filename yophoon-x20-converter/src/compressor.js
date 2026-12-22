import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { VIDEO_EXTENSIONS, cleanPathInput, ensureDirectory, sanitizeFilenameStem } from './config.js';
import { probeFile } from './ffmpeg.js';
import { IMAGE_EXTENSIONS } from './imageCompatibility.js';

const execFileAsync = promisify(execFile);
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';

export const COMPRESS_OUTPUT_FOLDER = 'compressed_media';

export const COMPRESS_VIDEO_MODES = {
  LIGHT: 'light',
  BALANCED: 'balanced',
  STRONG: 'strong',
  TARGET_MB: 'target_mb'
};

export const COMPRESS_IMAGE_FORMATS = {
  JPG: 'jpg',
  WEBP: 'webp',
  KEEP: 'keep'
};

export const COMPRESS_OUTPUT_MODES = {
  SUBFOLDER: 'subfolder',
  ALONGSIDE: 'alongside',
  CUSTOM: 'custom'
};

function isIgnoredDir(name) {
  return (
    name.startsWith('.') ||
    name.startsWith('$') ||
    name === COMPRESS_OUTPUT_FOLDER ||
    name === 'node_modules' ||
    name === 'System Volume Information'
  );
}

function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

export function computeTargetVideoBitrateKbps(durationSec, targetSizeMb, audioBitrateKbps = 96) {
  const dur = Math.max(0.5, Number(durationSec) || 1);
  const mb = Math.max(0.5, Number(targetSizeMb) || 10);
  // 1 MiB = 8192 kilobits; leave ~6% container overhead headroom
  const totalKbps = (mb * 8192 * 0.94) / dur;
  return Math.max(120, Math.round(totalKbps - audioBitrateKbps));
}

async function collectCompressibleFiles(dirPath, includeSubfolders, list = []) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  entries.sort((a, b) => naturalCompare(a.name, b.name));
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!includeSubfolders || isIgnoredDir(entry.name)) continue;
      await collectCompressibleFiles(fullPath, true, list);
      continue;
    }
    if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (VIDEO_EXTENSIONS.has(ext) || IMAGE_EXTENSIONS.has(ext)) {
        list.push(fullPath);
      }
    }
  }
  return list;
}

async function resolveUniqueTarget(dirPath, stem, ext, usedSet) {
  let candidate = path.join(dirPath, `${stem}${ext}`);
  let idx = 2;
  while (usedSet.has(candidate.toLowerCase())) {
    candidate = path.join(dirPath, `${stem}_${idx}${ext}`);
    idx += 1;
  }
  for (;;) {
    try {
      await fs.access(candidate);
      candidate = path.join(dirPath, `${stem}_${idx}${ext}`);
      idx += 1;
    } catch {
      break;
    }
  }
  usedSet.add(candidate.toLowerCase());
  return candidate;
}

export async function scanCompressTarget(rawTargetPath, options = {}) {
  const cleaned = cleanPathInput(rawTargetPath);
  if (!cleaned) {
    throw new Error('Vui lòng nhập hoặc chọn 1 file hoặc 1 thư mục chứa video/ảnh');
  }

  const targetPath = path.resolve(cleaned);
  const stat = await fs.stat(targetPath).catch(() => null);
  if (!stat) {
    throw new Error(`Không tìm thấy đường dẫn: ${targetPath}`);
  }

  const includeSubfolders = Boolean(options.includeSubfolders);
  const mediaFilter = ['all', 'video', 'image'].includes(options.mediaFilter) ? options.mediaFilter : 'all';
  const outputMode = Object.values(COMPRESS_OUTPUT_MODES).includes(options.outputMode)
    ? options.outputMode
    : COMPRESS_OUTPUT_MODES.SUBFOLDER;

  const isSingleFile = stat.isFile();
  if (!isSingleFile && !stat.isDirectory()) {
    throw new Error('Đường dẫn phải là file hoặc thư mục');
  }

  let files = [];
  if (isSingleFile) {
    const ext = path.extname(targetPath).toLowerCase();
    if (!VIDEO_EXTENSIONS.has(ext) && !IMAGE_EXTENSIONS.has(ext)) {
      throw new Error(`Định dạng không hỗ trợ nén: ${ext || '(không có đuôi)'}`);
    }
    files = [targetPath];
  } else {
    files = await collectCompressibleFiles(targetPath, includeSubfolders);
  }

  const rootDir = isSingleFile ? path.dirname(targetPath) : targetPath;
  let outputRoot = path.join(rootDir, COMPRESS_OUTPUT_FOLDER);
  if (outputMode === COMPRESS_OUTPUT_MODES.ALONGSIDE) {
    outputRoot = rootDir;
  } else if (outputMode === COMPRESS_OUTPUT_MODES.CUSTOM && cleanPathInput(options.customOutputDir)) {
    outputRoot = path.resolve(cleanPathInput(options.customOutputDir));
  }

  const items = [];
  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    const kind = VIDEO_EXTENSIONS.has(ext) ? 'video' : 'image';
    if (mediaFilter !== 'all' && kind !== mediaFilter) continue;

    const fileStat = await fs.stat(filePath).catch(() => ({ size: 0 }));
    let duration = 0;
    let width = 0;
    let height = 0;
    let hasAudio = false;

    if (kind === 'video') {
      try {
        const probe = await probeFile(filePath);
        const streams = Array.isArray(probe?.streams) ? probe.streams : [];
        const vStream = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
        const aStream = streams.find((s) => s.codec_type === 'audio');
        duration = Number(probe?.format?.duration) || Number(vStream?.duration) || 0;
        width = Number(vStream?.width) || 0;
        height = Number(vStream?.height) || 0;
        hasAudio = Boolean(aStream);
      } catch {
        // Proceed with defaults
      }
    }

    items.push({
      filePath,
      fileName: path.basename(filePath),
      relativePath: isSingleFile ? path.basename(filePath) : path.relative(rootDir, filePath),
      kind,
      sizeBytes: fileStat.size,
      duration,
      width,
      height,
      hasAudio
    });
  }

  return {
    targetPath,
    inputType: isSingleFile ? 'file' : 'folder',
    rootDir,
    outputRoot,
    outputMode,
    totalFiles: items.length,
    videoCount: items.filter((i) => i.kind === 'video').length,
    imageCount: items.filter((i) => i.kind === 'image').length,
    totalBytes: items.reduce((acc, i) => acc + i.sizeBytes, 0),
    items
  };
}

function runFfmpegProgress(args, durationSec, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, args, { windowsHide: true });
    let stderrTail = '';
    let buf = '';

    const onAbort = () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        const err = new Error('Đã hủy');
        err.code = 'JOB_CANCELLED';
        reject(err);
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderrTail = (stderrTail + text).slice(-2000);
      buf += text;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const m = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (m && durationSec > 0 && onProgress) {
          const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
          onProgress(Math.min(98, Math.max(5, Math.round((sec / durationSec) * 100))));
        }
      }
    });

    child.on('error', (err) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(err);
    });

    child.on('close', (code) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        const err = new Error('Đã hủy');
        err.code = 'JOB_CANCELLED';
        reject(err);
        return;
      }
      if (code === 0) resolve();
      else reject(new Error(stderrTail.trim() || `FFmpeg exited with code ${code}`));
    });
  });
}

export async function compressVideoFile(item, outputPath, options = {}, onProgress = () => {}) {
  const mode = Object.values(COMPRESS_VIDEO_MODES).includes(options.videoMode)
    ? options.videoMode
    : COMPRESS_VIDEO_MODES.BALANCED;
  const maxHeight = Number(options.videoMaxHeight) || 0;

  const vfParts = [];
  if (maxHeight > 0) {
    vfParts.push(`scale=-2:'min(${maxHeight},ih)'`);
  } else {
    vfParts.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  const args = [
    '-y',
    '-i',
    item.filePath,
    '-vf',
    vfParts.join(','),
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-pix_fmt',
    'yuv420p'
  ];

  const audioKbps = mode === COMPRESS_VIDEO_MODES.STRONG || mode === COMPRESS_VIDEO_MODES.TARGET_MB ? 96 : 128;
  if (mode === COMPRESS_VIDEO_MODES.TARGET_MB) {
    const dur = item.duration > 0 ? item.duration : 10;
    const vKbps = computeTargetVideoBitrateKbps(dur, options.targetSizeMb, item.hasAudio ? audioKbps : 0);
    args.push('-b:v', `${vKbps}k`, '-maxrate', `${Math.round(vKbps * 1.25)}k`, '-bufsize', `${Math.round(vKbps * 2)}k`);
  } else {
    const crf = mode === COMPRESS_VIDEO_MODES.LIGHT ? 22 : mode === COMPRESS_VIDEO_MODES.STRONG ? 30 : 26;
    args.push('-crf', String(crf));
  }

  if (item.hasAudio) {
    args.push('-c:a', 'aac', '-b:a', `${audioKbps}k`);
  }
  args.push('-movflags', '+faststart', outputPath);

  await ensureDirectory(path.dirname(outputPath));
  try {
    await runFfmpegProgress(args, item.duration || 0, onProgress, options.signal);
  } catch (err) {
    await fs.unlink(outputPath).catch(() => {});
    throw err;
  }

  const outStat = await fs.stat(outputPath);
  return { outputPath, afterBytes: outStat.size };
}

export async function compressImageFile(item, outputPath, options = {}) {
  const quality = Math.min(95, Math.max(30, Number(options.imageQuality) || 80));
  const maxSide = Number(options.imageMaxSide) || 0;
  const outExt = path.extname(outputPath).toLowerCase();

  const vf = maxSide > 0
    ? `scale='if(gt(iw,ih),min(${maxSide},iw),-2)':'if(gt(iw,ih),-2,min(${maxSide},ih))'`
    : null;

  const args = ['-y', '-i', item.filePath];
  if (vf) {
    args.push('-vf', vf);
  }
  args.push('-frames:v', '1');

  if (outExt === '.webp') {
    args.push('-c:v', 'libwebp', '-quality', String(quality));
  } else if (outExt === '.png') {
    args.push('-compression_level', '9');
  } else {
    // Map quality 30..95 -> FFmpeg mjpeg qscale 14..2
    const qscale = Math.max(2, Math.min(18, Math.round(2 + ((100 - quality) / 70) * 14)));
    args.push('-q:v', String(qscale));
  }
  args.push(outputPath);

  await ensureDirectory(path.dirname(outputPath));
  try {
    await execFileAsync(FFMPEG_BIN, args, {
      timeout: 30000,
      windowsHide: true,
      ...(options.signal ? { signal: options.signal } : {})
    });
  } catch (err) {
    await fs.unlink(outputPath).catch(() => {});
    throw err;
  }

  const outStat = await fs.stat(outputPath);
  return { outputPath, afterBytes: outStat.size };
}

export function resolveCompressedItemOutputPath(item, scan, options, usedSet) {
  const relDir = path.dirname(item.relativePath);
  const outDir = relDir && relDir !== '.' ? path.join(scan.outputRoot, relDir) : scan.outputRoot;
  const parsed = path.parse(item.fileName);
  const safeStem = options.normalizeNames !== false ? (sanitizeFilenameStem(parsed.name) || 'file') : parsed.name;
  const suffix = scan.outputMode === COMPRESS_OUTPUT_MODES.ALONGSIDE ? '_compressed' : '';

  let ext = '.mp4';
  if (item.kind === 'image') {
    const fmt = options.imageFormat || COMPRESS_IMAGE_FORMATS.JPG;
    if (fmt === COMPRESS_IMAGE_FORMATS.WEBP) ext = '.webp';
    else if (fmt === COMPRESS_IMAGE_FORMATS.KEEP) {
      const origExt = parsed.ext.toLowerCase();
      ext = ['.jpg', '.jpeg', '.png', '.webp'].includes(origExt) ? (origExt === '.jpeg' ? '.jpg' : origExt) : '.jpg';
    } else {
      ext = '.jpg';
    }
  }

  return resolveUniqueTarget(outDir, `${safeStem}${suffix}`, ext, usedSet);
}
