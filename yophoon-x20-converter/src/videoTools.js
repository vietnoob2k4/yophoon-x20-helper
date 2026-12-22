import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { VIDEO_EXTENSIONS, cleanPathInput, ensureDirectory, sanitizeFilenameStem } from './config.js';
import { probeFile } from './ffmpeg.js';
import { IMAGE_EXTENSIONS } from './imageCompatibility.js';

const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';

export const AUDIO_EXTENSIONS = new Set([
  '.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus', '.wma', '.aiff', '.webm'
]);

const AUDIO_FORMAT_CODECS = {
  mp3: { ext: '.mp3', args: ['-c:a', 'libmp3lame', '-b:a', '192k'] },
  m4a: { ext: '.m4a', args: ['-c:a', 'aac', '-b:a', '192k'] },
  wav: { ext: '.wav', args: ['-c:a', 'pcm_s16le'] },
  flac: { ext: '.flac', args: ['-c:a', 'flac'] },
  ogg: { ext: '.ogg', args: ['-c:a', 'libvorbis', '-q:a', '5'] }
};

function runFfmpeg(args, { signal = null, onStderrLine = null } = {}) {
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
        const err = new Error('Đã hủy bởi người dùng');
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
      if (onStderrLine) {
        for (const line of lines) {
          if (line.trim()) onStderrLine(line.trim());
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
        const err = new Error('Đã hủy bởi người dùng');
        err.code = 'JOB_CANCELLED';
        reject(err);
        return;
      }
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(stderrTail.trim() || `FFmpeg exited with code ${code}`));
      }
    });
  });
}

async function resolveUniqueFolder(parentDir, baseName) {
  let candidate = path.join(parentDir, baseName);
  let idx = 1;
  for (;;) {
    try {
      await fs.access(candidate);
      candidate = path.join(parentDir, `${baseName}_${idx}`);
      idx += 1;
    } catch {
      return candidate;
    }
  }
}

async function resolveUniqueFile(dirPath, stem, ext) {
  let candidate = path.join(dirPath, `${stem}${ext}`);
  let idx = 1;
  for (;;) {
    try {
      await fs.access(candidate);
      candidate = path.join(dirPath, `${stem}_${idx}${ext}`);
      idx += 1;
    } catch {
      return candidate;
    }
  }
}

export function formatSplitPartName(index, totalParts, stem, ext = '.mp4') {
  const padWidth = Math.max(2, String(Math.max(1, totalParts)).length);
  const num = String(index).padStart(padWidth, '0');
  return stem ? `${num}_${stem}${ext}` : `${num}${ext}`;
}

export async function inspectVideoSummary(rawFilePath) {
  const cleaned = cleanPathInput(rawFilePath);
  if (!cleaned) throw new Error('Đường dẫn video không hợp lệ');
  const filePath = path.resolve(cleaned);
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new Error(`Không phải file video: ${filePath}`);
  const ext = path.extname(filePath).toLowerCase();
  if (!VIDEO_EXTENSIONS.has(ext)) {
    throw new Error(`Định dạng không hỗ trợ: ${ext || '(không có đuôi)'}`);
  }
  const probe = await probeFile(filePath);
  const streams = Array.isArray(probe?.streams) ? probe.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  const aStream = streams.find((s) => s.codec_type === 'audio');
  if (!vStream) throw new Error(`File không có luồng video: ${path.basename(filePath)}`);
  const duration = Number(probe?.format?.duration) || Number(vStream.duration) || 0;
  return {
    filePath,
    fileName: path.basename(filePath),
    sizeBytes: stat.size,
    duration,
    width: Number(vStream.width) || 0,
    height: Number(vStream.height) || 0,
    hasAudio: Boolean(aStream)
  };
}

export async function scanMergeFolder(rawFolderPath, includeSubfolders = false) {
  const cleaned = cleanPathInput(rawFolderPath);
  if (!cleaned) throw new Error('Vui lòng nhập hoặc chọn thư mục chứa video');
  const rootDir = path.resolve(cleaned);
  const stat = await fs.stat(rootDir).catch(() => null);
  if (!stat) throw new Error(`Không tìm thấy đường dẫn: ${rootDir}`);

  const files = [];
  if (stat.isFile()) {
    files.push(rootDir);
  } else if (stat.isDirectory()) {
    const collect = async (dir) => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (includeSubfolders && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
            await collect(full);
          }
        } else if (entry.isFile() && VIDEO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
          files.push(full);
        }
      }
    };
    await collect(rootDir);
  }

  const items = [];
  for (const f of files) {
    try {
      items.push(await inspectVideoSummary(f));
    } catch {
      // skip unreadable files
    }
  }
  return { rootDir: stat.isFile() ? path.dirname(rootDir) : rootDir, items };
}

export function normalizePlaybackSpeed(rawSpeed) {
  if (rawSpeed === undefined || rawSpeed === null || rawSpeed === '') return 1;
  const speed = Number(rawSpeed);
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) {
    throw new Error('Tốc độ phải nằm trong khoảng 0.25x đến 4.0x');
  }
  return Math.round(speed * 100) / 100;
}

/**
 * Chain FFmpeg atempo filters (each stage supports 0.5..2.0) to reach any speed in [0.25, 4.0].
 */
export function buildAtempoFilter(speed) {
  let remaining = normalizePlaybackSpeed(speed);
  if (remaining === 1) return '';
  const stages = [];
  while (remaining > 2.0) {
    stages.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    stages.push('atempo=0.5');
    remaining /= 0.5;
  }
  stages.push(`atempo=${remaining.toFixed(4).replace(/\.?0+$/, '')}`);
  return stages.join(',');
}

function normalizeSplitSegments(duration, options = {}) {
  const customRanges = Array.isArray(options.customRanges) && options.customRanges.length > 0
    ? options.customRanges
    : null;

  if (customRanges) {
    const segments = [];
    for (let i = 0; i < customRanges.length; i += 1) {
      const r = customRanges[i];
      const startSec = Math.max(0, Number(r?.startSec) || 0);
      const rawEnd = Number(r?.endSec);
      const endSec = Number.isFinite(rawEnd) ? Math.min(duration, rawEnd) : duration;
      if (!(endSec > startSec + 0.04)) {
        throw new Error(`Đoạn #${i + 1} không hợp lệ (thời gian kết thúc phải lớn hơn bắt đầu)`);
      }
      segments.push({ startSec, segDur: endSec - startSec });
    }
    return segments;
  }

  const partsCount = Number(options.partsCount);
  if (!Number.isInteger(partsCount) || partsCount < 2 || partsCount > 1000) {
    throw new Error('Số phần tách phải là số nguyên từ 2 đến 1000');
  }

  const partDuration = duration / partsCount;
  const segments = [];
  for (let i = 0; i < partsCount; i += 1) {
    const startSec = i * partDuration;
    const isLast = i === partsCount - 1;
    const segDur = isLast ? Math.max(0.05, duration - startSec) : partDuration;
    segments.push({ startSec, segDur });
  }
  return segments;
}

/**
 * Split a long video into equal parts or custom time ranges.
 */
export async function splitVideoIntoParts(rawFilePath, options = {}, onProgress = () => {}) {
  const info = await inspectVideoSummary(rawFilePath);
  if (!(info.duration > 0)) {
    throw new Error('Không xác định được thời lượng video để tách');
  }

  const segments = normalizeSplitSegments(info.duration, options);
  const totalParts = segments.length;

  const parsed = path.parse(info.filePath);
  const safeStem = sanitizeFilenameStem(parsed.name) || 'video';
  const parentOut = cleanPathInput(options.outputDir)
    ? path.resolve(cleanPathInput(options.outputDir))
    : parsed.dir;
  const targetFolder = await resolveUniqueFolder(parentOut, `split_${safeStem}`);
  await ensureDirectory(targetFolder);

  const speed = normalizePlaybackSpeed(options.speed);
  const fastCopy = Boolean(options.fastCopy) && speed === 1;
  const parts = [];

  try {
    for (let i = 0; i < totalParts; i += 1) {
      if (options.signal?.aborted) throw new Error('Đã hủy bởi người dùng');
      const { startSec, segDur } = segments[i];
      const outName = formatSplitPartName(i + 1, totalParts, safeStem, '.mp4');
      const outPath = path.join(targetFolder, outName);

      const args = [
        '-y',
        '-ss',
        startSec.toFixed(3),
        '-i',
        info.filePath,
        '-t',
        segDur.toFixed(3)
      ];

      if (fastCopy) {
        args.push('-map', '0:v:0', ...(info.hasAudio ? ['-map', '0:a:0'] : []), '-c', 'copy', '-avoid_negative_ts', 'make_zero');
      } else {
        if (speed !== 1) {
          args.push('-vf', `setpts=PTS/${speed}`);
          if (info.hasAudio) args.push('-af', buildAtempoFilter(speed));
        } else {
          args.push('-map', '0:v:0', ...(info.hasAudio ? ['-map', '0:a:0'] : []));
        }
        args.push(
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '20',
          '-pix_fmt', 'yuv420p',
          ...(info.hasAudio ? ['-c:a', 'aac', '-b:a', '128k'] : []),
          '-movflags', '+faststart'
        );
      }
      args.push(outPath);

      await runFfmpeg(args, { signal: options.signal });
      const outStat = await fs.stat(outPath);
      parts.push({
        index: i + 1,
        fileName: outName,
        outputPath: outPath,
        sizeBytes: outStat.size
      });
      onProgress({
        completedParts: i + 1,
        totalParts,
        percent: Math.round(((i + 1) / totalParts) * 100),
        lastFile: outName
      });
    }
  } catch (err) {
    if (options.signal?.aborted) {
      await fs.rm(targetFolder, { recursive: true, force: true }).catch(() => {});
    }
    throw err;
  }

  return {
    sourcePath: info.filePath,
    outputFolder: targetFolder,
    partsCount: totalParts,
    parts
  };
}

/**
 * Merge multiple videos in exact user-specified order into a single MP4 file.
 */
export async function mergeVideosInOrder(rawFilePaths, options = {}, onProgress = () => {}) {
  const list = Array.isArray(rawFilePaths) ? rawFilePaths.map((p) => cleanPathInput(p)).filter(Boolean) : [];
  if (list.length < 2) {
    throw new Error('Vui lòng chọn ít nhất 2 video để ghép');
  }

  const infos = [];
  for (const p of list) {
    infos.push(await inspectVideoSummary(p));
  }

  const first = infos[0];
  const targetW = first.width > 0 ? first.width - (first.width % 2) : 1280;
  const targetH = first.height > 0 ? first.height - (first.height % 2) : 720;
  const anyAudio = infos.some((i) => i.hasAudio);
  const totalDuration = infos.reduce((acc, i) => acc + (i.duration || 0), 0);

  const outDir = cleanPathInput(options.outputDir)
    ? path.resolve(cleanPathInput(options.outputDir))
    : path.dirname(first.filePath);
  await ensureDirectory(outDir);

  const rawName = cleanPathInput(options.outputName) || `merged_${sanitizeFilenameStem(path.parse(first.fileName).name) || 'video'}`;
  const safeStem = sanitizeFilenameStem(path.parse(rawName).name) || 'merged_video';
  const outPath = await resolveUniqueFile(outDir, safeStem, '.mp4');

  const inputArgs = [];
  const filterParts = [];
  const concatInputs = [];

  for (let i = 0; i < infos.length; i += 1) {
    const item = infos[i];
    inputArgs.push('-i', item.filePath);
    filterParts.push(
      `[${i}:v:0]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p[v${i}]`
    );
    if (anyAudio) {
      if (item.hasAudio) {
        filterParts.push(`[${i}:a:0]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
      } else {
        const dur = Math.max(0.1, item.duration || 1);
        filterParts.push(`anullsrc=channel_layout=stereo:sample_rate=44100:d=${dur.toFixed(3)}[a${i}]`);
      }
      concatInputs.push(`[v${i}][a${i}]`);
    } else {
      concatInputs.push(`[v${i}]`);
    }
  }

  const concatFilter = anyAudio
    ? `${concatInputs.join('')}concat=n=${infos.length}:v=1:a=1[vout][aout]`
    : `${concatInputs.join('')}concat=n=${infos.length}:v=1:a=0[vout]`;
  filterParts.push(concatFilter);

  const args = [
    '-y',
    ...inputArgs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[vout]',
    ...(anyAudio ? ['-map', '[aout]'] : []),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    ...(anyAudio ? ['-c:a', 'aac', '-b:a', '128k'] : []),
    '-movflags',
    '+faststart',
    outPath
  ];

  onProgress({ percent: 5 });
  try {
    await runFfmpeg(args, {
      signal: options.signal,
      onStderrLine: (line) => {
        const m = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (m && totalDuration > 0) {
          const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
          const pct = Math.min(98, Math.max(5, Math.round((sec / totalDuration) * 100)));
          onProgress({ percent: pct });
        }
      }
    });
  } catch (err) {
    await fs.unlink(outPath).catch(() => {});
    throw err;
  }

  const outStat = await fs.stat(outPath);
  onProgress({ percent: 100 });
  return {
    outputPath: outPath,
    outputFolder: outDir,
    fileName: path.basename(outPath),
    sizeBytes: outStat.size,
    inputCount: infos.length
  };
}

export async function inspectAudioSummary(rawFilePath) {
  const cleaned = cleanPathInput(rawFilePath);
  if (!cleaned) throw new Error('Đường dẫn âm thanh không hợp lệ');
  const filePath = path.resolve(cleaned);
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new Error(`Không phải file âm thanh: ${filePath}`);
  const ext = path.extname(filePath).toLowerCase();
  if (!AUDIO_EXTENSIONS.has(ext)) {
    throw new Error(`Định dạng âm thanh không hỗ trợ: ${ext || '(không có đuôi)'}`);
  }
  const probe = await probeFile(filePath);
  const streams = Array.isArray(probe?.streams) ? probe.streams : [];
  const aStream = streams.find((s) => s.codec_type === 'audio');
  if (!aStream) throw new Error(`File không có luồng âm thanh: ${path.basename(filePath)}`);
  const duration = Number(probe?.format?.duration) || Number(aStream.duration) || 0;
  return {
    filePath,
    fileName: path.basename(filePath),
    sizeBytes: stat.size,
    duration,
    codec: aStream.codec_name || '',
    sampleRate: Number(aStream.sample_rate) || 0
  };
}

export async function scanMergeAudioFolder(rawFolderPath, includeSubfolders = false) {
  const cleaned = cleanPathInput(rawFolderPath);
  if (!cleaned) throw new Error('Vui lòng nhập hoặc chọn thư mục chứa file âm thanh');
  const rootDir = path.resolve(cleaned);
  const stat = await fs.stat(rootDir).catch(() => null);
  if (!stat) throw new Error(`Không tìm thấy đường dẫn: ${rootDir}`);

  const files = [];
  if (stat.isFile()) {
    files.push(rootDir);
  } else if (stat.isDirectory()) {
    const collect = async (dir) => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (includeSubfolders && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
            await collect(full);
          }
        } else if (entry.isFile() && AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
          files.push(full);
        }
      }
    };
    await collect(rootDir);
  }

  const items = [];
  for (const f of files) {
    try {
      items.push(await inspectAudioSummary(f));
    } catch {
      // skip unreadable files
    }
  }
  return { rootDir: stat.isFile() ? path.dirname(rootDir) : rootDir, items };
}

/**
 * Split a long audio file into `partsCount` numbered parts.
 */
export async function splitAudioIntoParts(rawFilePath, options = {}, onProgress = () => {}) {
  const info = await inspectAudioSummary(rawFilePath);
  if (!(info.duration > 0)) {
    throw new Error('Không xác định được thời lượng âm thanh để tách');
  }

  const segments = normalizeSplitSegments(info.duration, options);
  const totalParts = segments.length;

  const parsed = path.parse(info.filePath);
  const safeStem = sanitizeFilenameStem(parsed.name) || 'audio';
  const parentOut = cleanPathInput(options.outputDir)
    ? path.resolve(cleanPathInput(options.outputDir))
    : parsed.dir;
  const targetFolder = await resolveUniqueFolder(parentOut, `split_audio_${safeStem}`);
  await ensureDirectory(targetFolder);

  const speed = normalizePlaybackSpeed(options.speed);
  const fastCopy = Boolean(options.fastCopy) && speed === 1;
  const fmtKey = String(options.outputFormat || 'mp3').toLowerCase();
  const fmtSpec = AUDIO_FORMAT_CODECS[fmtKey] || AUDIO_FORMAT_CODECS.mp3;
  const outExt = fastCopy ? parsed.ext.toLowerCase() || '.mp3' : fmtSpec.ext;
  const parts = [];

  try {
    for (let i = 0; i < totalParts; i += 1) {
      if (options.signal?.aborted) throw new Error('Đã hủy bởi người dùng');
      const { startSec, segDur } = segments[i];
      const outName = formatSplitPartName(i + 1, totalParts, safeStem, outExt);
      const outPath = path.join(targetFolder, outName);

      const args = [
        '-y',
        '-ss',
        startSec.toFixed(3),
        '-i',
        info.filePath,
        '-t',
        segDur.toFixed(3),
        '-vn',
        ...(speed !== 1 ? ['-af', buildAtempoFilter(speed)] : []),
        ...(fastCopy ? ['-c:a', 'copy'] : fmtSpec.args),
        outPath
      ];

      await runFfmpeg(args, { signal: options.signal });
      const outStat = await fs.stat(outPath);
      parts.push({
        index: i + 1,
        fileName: outName,
        outputPath: outPath,
        sizeBytes: outStat.size
      });
      onProgress({
        completedParts: i + 1,
        totalParts,
        percent: Math.round(((i + 1) / totalParts) * 100),
        lastFile: outName
      });
    }
  } catch (err) {
    if (options.signal?.aborted) {
      await fs.rm(targetFolder, { recursive: true, force: true }).catch(() => {});
    }
    throw err;
  }

  return {
    sourcePath: info.filePath,
    outputFolder: targetFolder,
    partsCount: totalParts,
    parts
  };
}

/**
 * Merge multiple audio files in exact user-specified order into a single audio file.
 */
export async function mergeAudioInOrder(rawFilePaths, options = {}, onProgress = () => {}) {
  const list = Array.isArray(rawFilePaths) ? rawFilePaths.map((p) => cleanPathInput(p)).filter(Boolean) : [];
  if (list.length < 2) {
    throw new Error('Vui lòng chọn ít nhất 2 file âm thanh để ghép');
  }

  const infos = [];
  for (const p of list) {
    infos.push(await inspectAudioSummary(p));
  }

  const first = infos[0];
  const totalDuration = infos.reduce((acc, i) => acc + (i.duration || 0), 0);
  const fmtKey = String(options.outputFormat || 'mp3').toLowerCase();
  const fmtSpec = AUDIO_FORMAT_CODECS[fmtKey] || AUDIO_FORMAT_CODECS.mp3;

  const outDir = cleanPathInput(options.outputDir)
    ? path.resolve(cleanPathInput(options.outputDir))
    : path.dirname(first.filePath);
  await ensureDirectory(outDir);

  const rawName = cleanPathInput(options.outputName) || `merged_${sanitizeFilenameStem(path.parse(first.fileName).name) || 'audio'}`;
  const safeStem = sanitizeFilenameStem(path.parse(rawName).name) || 'merged_audio';
  const outPath = await resolveUniqueFile(outDir, safeStem, fmtSpec.ext);

  const inputArgs = [];
  const filterParts = [];
  const concatInputs = [];

  for (let i = 0; i < infos.length; i += 1) {
    inputArgs.push('-i', infos[i].filePath);
    filterParts.push(`[${i}:a:0]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
    concatInputs.push(`[a${i}]`);
  }
  filterParts.push(`${concatInputs.join('')}concat=n=${infos.length}:v=0:a=1[aout]`);

  const args = [
    '-y',
    ...inputArgs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[aout]',
    ...fmtSpec.args,
    outPath
  ];

  onProgress({ percent: 5 });
  try {
    await runFfmpeg(args, {
      signal: options.signal,
      onStderrLine: (line) => {
        const m = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (m && totalDuration > 0) {
          const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
          const pct = Math.min(98, Math.max(5, Math.round((sec / totalDuration) * 100)));
          onProgress({ percent: pct });
        }
      }
    });
  } catch (err) {
    await fs.unlink(outPath).catch(() => {});
    throw err;
  }

  const outStat = await fs.stat(outPath);
  onProgress({ percent: 100 });
  return {
    outputPath: outPath,
    outputFolder: outDir,
    fileName: path.basename(outPath),
    sizeBytes: outStat.size,
    inputCount: infos.length
  };
}

export async function inspectImageSummary(rawFilePath) {
  const cleaned = cleanPathInput(rawFilePath);
  if (!cleaned) throw new Error('Đường dẫn ảnh không hợp lệ');
  const filePath = path.resolve(cleaned);
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new Error(`Không phải file ảnh: ${filePath}`);
  const ext = path.extname(filePath).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext)) {
    throw new Error(`Định dạng ảnh không hỗ trợ: ${ext || '(không có đuôi)'}`);
  }
  return {
    filePath,
    fileName: path.basename(filePath),
    sizeBytes: stat.size
  };
}

export async function scanSlideshowFolder(rawFolderPath, includeSubfolders = false) {
  const cleaned = cleanPathInput(rawFolderPath);
  if (!cleaned) throw new Error('Vui lòng nhập hoặc chọn thư mục chứa ảnh');
  const rootDir = path.resolve(cleaned);
  const stat = await fs.stat(rootDir).catch(() => null);
  if (!stat) throw new Error(`Không tìm thấy đường dẫn: ${rootDir}`);

  const files = [];
  if (stat.isFile()) {
    files.push(rootDir);
  } else if (stat.isDirectory()) {
    const collect = async (dir) => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (includeSubfolders && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
            await collect(full);
          }
        } else if (entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
          files.push(full);
        }
      }
    };
    await collect(rootDir);
  }

  const items = [];
  for (const f of files) {
    try {
      items.push(await inspectImageSummary(f));
    } catch {
      // skip
    }
  }
  return { rootDir: stat.isFile() ? path.dirname(rootDir) : rootDir, items };
}

/**
 * Create an MP4 slideshow video from ordered images with configurable duration and transition interval.
 */
export async function createSlideshowVideo(rawImagePaths, options = {}, onProgress = () => {}) {
  const list = Array.isArray(rawImagePaths) ? rawImagePaths.map((p) => cleanPathInput(p)).filter(Boolean) : [];
  if (list.length < 1) {
    throw new Error('Vui lòng chọn ít nhất 1 ảnh để tạo slideshow');
  }

  const infos = [];
  for (const p of list) {
    infos.push(await inspectImageSummary(p));
  }

  const secondsPerImage = Math.min(120, Math.max(0.3, Number(options.secondsPerImage) || 3));
  let transitionSeconds = Math.min(5, Math.max(0, Number(options.transitionSeconds) || 0));
  if (infos.length < 2 || transitionSeconds >= secondsPerImage * 0.9) {
    transitionSeconds = infos.length < 2 ? 0 : Math.max(0, Number((secondsPerImage * 0.4).toFixed(2)));
  }

  const resMatch = String(options.resolution || '1280x720').match(/^(\d+)x(\d+)$/);
  const targetW = resMatch ? Math.max(64, Number(resMatch[1]) - (Number(resMatch[1]) % 2)) : 1280;
  const targetH = resMatch ? Math.max(64, Number(resMatch[2]) - (Number(resMatch[2]) % 2)) : 720;
  const fps = 25;

  const audioPath = cleanPathInput(options.audioPath) ? path.resolve(cleanPathInput(options.audioPath)) : '';
  if (audioPath) {
    await inspectAudioSummary(audioPath);
  }

  const first = infos[0];
  const outDir = cleanPathInput(options.outputDir)
    ? path.resolve(cleanPathInput(options.outputDir))
    : path.dirname(first.filePath);
  await ensureDirectory(outDir);

  const rawName = cleanPathInput(options.outputName) || 'slideshow';
  const safeStem = sanitizeFilenameStem(path.parse(rawName).name) || 'slideshow';
  const outPath = await resolveUniqueFile(outDir, safeStem, '.mp4');

  const totalDuration =
    infos.length * secondsPerImage - Math.max(0, infos.length - 1) * transitionSeconds;

  const inputArgs = [];
  const filterParts = [];

  for (let i = 0; i < infos.length; i += 1) {
    // Each image is looped for secondsPerImage seconds
    inputArgs.push('-loop', '1', '-t', secondsPerImage.toFixed(3), '-i', infos[i].filePath);
    filterParts.push(
      `[${i}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${fps},format=yuv420p[v${i}]`
    );
  }

  if (audioPath) {
    inputArgs.push('-stream_loop', '-1', '-i', audioPath);
  }

  let videoMapLabel = '[v0]';
  if (infos.length > 1) {
    if (transitionSeconds > 0) {
      let prevLabel = '[v0]';
      for (let i = 1; i < infos.length; i += 1) {
        const offset = Math.max(0.05, i * (secondsPerImage - transitionSeconds));
        const nextLabel = i === infos.length - 1 ? '[vout]' : `[xf${i}]`;
        filterParts.push(
          `${prevLabel}[v${i}]xfade=transition=fade:duration=${transitionSeconds.toFixed(3)}:offset=${offset.toFixed(3)}${nextLabel}`
        );
        prevLabel = nextLabel;
      }
      videoMapLabel = '[vout]';
    } else {
      const concatInputs = infos.map((_, i) => `[v${i}]`).join('');
      filterParts.push(`${concatInputs}concat=n=${infos.length}:v=1:a=0[vout]`);
      videoMapLabel = '[vout]';
    }
  } else {
    filterParts[0] = filterParts[0].replace('[v0]', '[vout]');
    videoMapLabel = '[vout]';
  }

  const audioIdx = infos.length;
  const args = [
    '-y',
    ...inputArgs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    videoMapLabel,
    ...(audioPath ? ['-map', `${audioIdx}:a:0`, '-t', totalDuration.toFixed(3), '-c:a', 'aac', '-b:a', '128k', '-shortest'] : []),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '21',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    outPath
  ];

  onProgress({ percent: 5 });
  try {
    await runFfmpeg(args, {
      signal: options.signal,
      onStderrLine: (line) => {
        const m = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (m && totalDuration > 0) {
          const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
          const pct = Math.min(98, Math.max(5, Math.round((sec / totalDuration) * 100)));
          onProgress({ percent: pct });
        }
      }
    });
  } catch (err) {
    await fs.unlink(outPath).catch(() => {});
    throw err;
  }

  const outStat = await fs.stat(outPath);
  onProgress({ percent: 100 });
  return {
    outputPath: outPath,
    outputFolder: outDir,
    fileName: path.basename(outPath),
    sizeBytes: outStat.size,
    imageCount: infos.length,
    totalDuration
  };
}

/**
 * Change playback speed of a full video or audio file cleanly.
 */
export async function changeMediaSpeed(rawFilePath, options = {}, onProgress = () => {}) {
  const speed = normalizePlaybackSpeed(options.speed);
  const cleaned = cleanPathInput(rawFilePath);
  if (!cleaned) throw new Error('Vui lòng chọn file video hoặc âm thanh');
  const filePath = path.resolve(cleaned);
  const ext = path.extname(filePath).toLowerCase();
  const isVideo = VIDEO_EXTENSIONS.has(ext);
  const isAudio = !isVideo && AUDIO_EXTENSIONS.has(ext);
  if (!isVideo && !isAudio) {
    throw new Error(`Định dạng không hỗ trợ: ${ext || '(không có đuôi)'}`);
  }

  const info = isVideo ? await inspectVideoSummary(filePath) : await inspectAudioSummary(filePath);
  const parsed = path.parse(info.filePath);
  const safeStem = sanitizeFilenameStem(parsed.name) || (isVideo ? 'video' : 'audio');
  const speedTag = `${String(speed).replace('.', '_')}x`;

  const outDir = cleanPathInput(options.outputDir)
    ? path.resolve(cleanPathInput(options.outputDir))
    : parsed.dir;
  await ensureDirectory(outDir);

  const fmtKey = String(options.outputFormat || 'mp3').toLowerCase();
  const fmtSpec = AUDIO_FORMAT_CODECS[fmtKey] || AUDIO_FORMAT_CODECS.mp3;
  const outExt = isVideo ? '.mp4' : fmtSpec.ext;
  const outPath = await resolveUniqueFile(outDir, `${safeStem}_${speedTag}`, outExt);

  const expectedDur = info.duration > 0 ? info.duration / speed : 0;
  const args = ['-y', '-i', info.filePath];

  if (isVideo) {
    if (speed !== 1) {
      args.push('-vf', `setpts=PTS/${speed}`);
      if (info.hasAudio) args.push('-af', buildAtempoFilter(speed));
    }
    args.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      ...(info.hasAudio ? ['-c:a', 'aac', '-b:a', '128k'] : []),
      '-movflags', '+faststart',
      outPath
    );
  } else {
    args.push('-vn', ...(speed !== 1 ? ['-af', buildAtempoFilter(speed)] : []), ...fmtSpec.args, outPath);
  }

  onProgress({ percent: 5 });
  try {
    await runFfmpeg(args, {
      signal: options.signal,
      onStderrLine: (line) => {
        const m = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (m && expectedDur > 0) {
          const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
          const pct = Math.min(98, Math.max(5, Math.round((sec / expectedDur) * 100)));
          onProgress({ percent: pct });
        }
      }
    });
  } catch (err) {
    await fs.unlink(outPath).catch(() => {});
    throw err;
  }

  const outStat = await fs.stat(outPath);
  onProgress({ percent: 100 });
  return {
    outputPath: outPath,
    outputFolder: outDir,
    fileName: path.basename(outPath),
    sizeBytes: outStat.size,
    speed
  };
}
