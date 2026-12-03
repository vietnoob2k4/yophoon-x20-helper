import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { getProfile, hasUnsafeFilename } from './config.js';

const execFileAsync = promisify(execFile);

const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE_BIN = process.env.FFPROBE_PATH || 'ffprobe';

const ALLOWED_VIDEO_PIX_FMTS = new Set(['yuv420p', 'yuvj420p']);
const ALLOWED_AUDIO_CODECS = new Set(['aac', 'mp3']);

/**
 * Check whether ffmpeg and ffprobe executables are reachable.
 */
export async function checkTooling() {
  const checkOne = async (bin) => {
    try {
      const { stdout } = await execFileAsync(bin, ['-version'], { timeout: 5000 });
      const firstLine = (stdout || '').split(/\r?\n/)[0]?.trim() || 'available';
      return { available: true, version: firstLine, bin };
    } catch (err) {
      return { available: false, error: err.message, bin };
    }
  };

  const [ffmpeg, ffprobe] = await Promise.all([
    checkOne(FFMPEG_BIN),
    checkOne(FFPROBE_BIN)
  ]);

  return {
    ready: ffmpeg.available && ffprobe.available,
    ffmpeg,
    ffprobe
  };
}

/**
 * Parse FFmpeg rational frame rate string (e.g. "30000/1001", "60/1") into a number.
 */
export function parseFrameRate(rateStr) {
  if (!rateStr || typeof rateStr !== 'string') return null;
  if (rateStr.includes('/')) {
    const [numStr, denStr] = rateStr.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0 || num <= 0) {
      return null;
    }
    return Number((num / den).toFixed(2));
  }
  const parsed = Number(rateStr);
  return Number.isFinite(parsed) && parsed > 0 ? Number(parsed.toFixed(2)) : null;
}

/**
 * Extract container and stream metadata from a media file using ffprobe.
 */
export async function probeFile(filePath) {
  const { stdout } = await execFileAsync(
    FFPROBE_BIN,
    [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath
    ],
    { timeout: 15000, maxBuffer: 10 * 1024 * 1024 }
  );

  return JSON.parse(stdout || '{}');
}

/**
 * Evaluate whether a video file is compatible with the selected Yophoon X20 profile.
 */
export function analyzeCompatibility(filePath, probeData, options = {}) {
  const profile = getProfile(options.profileId);
  const ext = path.extname(filePath).toLowerCase();
  const fileName = path.basename(filePath);
  const streams = Array.isArray(probeData?.streams) ? probeData.streams : [];
  const format = probeData?.format || {};

  const videoStream = streams.find(
    (s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1
  );
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  const formatNames = String(format.format_name || '')
    .toLowerCase()
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

  const videoCodec = videoStream?.codec_name?.toLowerCase() || null;
  const videoProfile = videoStream?.profile || null;
  const pixFmt = videoStream?.pix_fmt?.toLowerCase() || null;
  const width = Number(videoStream?.width) || 0;
  const height = Number(videoStream?.height) || 0;

  const avgFps = parseFrameRate(videoStream?.avg_frame_rate);
  const rFps = parseFrameRate(videoStream?.r_frame_rate);
  const fps = avgFps || rFps || null;

  const durationSec = Number(format.duration) || Number(videoStream?.duration) || 0;
  const rawBitrate = Number(videoStream?.bit_rate) || Number(format.bit_rate) || 0;
  const bitrateKbps = rawBitrate > 0 ? Math.round(rawBitrate / 1000) : null;

  const audioCodec = audioStream?.codec_name?.toLowerCase() || null;
  const audioChannels = audioStream ? Number(audioStream.channels) || null : null;

  const reasons = [];

  if (!videoStream) {
    reasons.push('Không tìm thấy luồng video hợp lệ trong file');
  }

  const isAmv = profile.videoCodec === 'amv';
  const extension = profile.extension || '.mp4';
  if (ext !== extension) {
    reasons.push(`Định dạng tệp là ${ext || 'không rõ'} (cần ${extension})`);
  } else if (formatNames.length > 0 && !formatNames.some((n) => isAmv ? n === 'amv' || n === 'avi' : n === 'mp4' || n === 'mov')) {
    reasons.push(`Container thực tế là ${formatNames.join(', ')} (không chuẩn ${isAmv ? 'AMV' : 'MP4'})`);
  }

  if (videoStream) {
    if (videoCodec !== (profile.videoCodec || 'h264')) {
      reasons.push(`Video codec là ${videoCodec ? videoCodec.toUpperCase() : 'không rõ'} (cần ${isAmv ? 'AMV' : 'H.264/AVC'})`);
    }
    if (pixFmt && !ALLOWED_VIDEO_PIX_FMTS.has(pixFmt)) {
      reasons.push(`Hệ màu ${pixFmt} không hỗ trợ (cần yuv420p 8-bit)`);
    }
    if (!isAmv && videoProfile && /10/i.test(videoProfile)) {
      reasons.push(`Profile ${videoProfile} là 10-bit (X20 chỉ đọc tốt 8-bit)`);
    }
    if (width <= 0 || height <= 0) {
      reasons.push('Không xác định được độ phân giải video');
    } else if (width > profile.maxWidth || height > profile.maxHeight) {
      reasons.push(`Độ phân giải ${width}×${height} vượt mức ${profile.maxWidth}×${profile.maxHeight}`);
    }
    if (isAmv && (width !== profile.maxWidth || height !== profile.maxHeight)) {
      reasons.push(`AMV cần khung hình đúng ${profile.maxWidth}×${profile.maxHeight}`);
    }
    if (fps && fps > profile.maxFps + profile.fpsTolerance) {
      reasons.push(`Khung hình ${fps} fps vượt quá ${profile.maxFps} fps`);
    }
    if (bitrateKbps && bitrateKbps > profile.maxBitrateKbps) {
      reasons.push(`Bitrate ${bitrateKbps} kbps quá cao (tối đa ${profile.maxBitrateKbps} kbps)`);
    }
  }

  if (audioStream) {
    if (isAmv ? audioCodec !== profile.audioCodec : !ALLOWED_AUDIO_CODECS.has(audioCodec)) {
      reasons.push(`Âm thanh ${audioCodec ? audioCodec.toUpperCase() : 'không rõ'} không tương thích (cần ${isAmv ? 'ADPCM IMA AMV' : 'AAC hoặc MP3'})`);
    }
    if (audioChannels && audioChannels > 2) {
      reasons.push(`Âm thanh ${audioChannels} kênh (cần Stereo tối đa 2 kênh)`);
    }
  }

  if (isAmv && (!audioStream || audioChannels !== 1 || Number(audioStream.sample_rate) !== 22050)) {
    reasons.push('AMV cần âm thanh mono 22050 Hz');
  }

  if (options.strictAsciiNames && hasUnsafeFilename(fileName)) {
    reasons.push('Tên file chứa dấu tiếng Việt hoặc ký tự đặc biệt');
  }

  const compatible = reasons.length === 0;

  return {
    compatible,
    status: compatible ? 'compatible' : 'incompatible',
    reasons,
    metadata: {
      container: formatNames.join(',') || ext.replace('.', ''),
      videoCodec,
      videoProfile,
      pixFmt,
      width,
      height,
      fps,
      bitrateKbps,
      durationSec,
      hasAudio: Boolean(audioStream),
      audioCodec,
      audioChannels
    }
  };
}

/**
 * Construct ffmpeg CLI arguments tailored for Yophoon X20 playback.
 */
export function buildFfmpegArgs(inputPath, outputPath, analysis, profileId) {
  const profile = getProfile(profileId);
  const meta = analysis?.metadata || {};

  if (profile.videoCodec === 'amv') {
    const args = ['-hide_banner', '-y', '-i', inputPath];
    // AMV requires both streams, including for a silent source.
    if (meta.hasAudio === false) args.push('-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono');
    args.push('-map', '0:v:0', '-map', meta.hasAudio === false ? '1:a:0' : '0:a:0',
      '-vf', `scale=${profile.maxWidth}:${profile.maxHeight}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${profile.maxWidth}:${profile.maxHeight}:(ow-iw)/2:(oh-ih)/2,setsar=1`,
      '-c:v', 'amv', '-pix_fmt', 'yuvj420p', '-r', String(profile.maxFps), '-q:v', '5',
      '-c:a', 'adpcm_ima_amv', '-ac', '1', '-ar', '22050', '-block_size', '1470',
      '-shortest', '-f', 'amv', '-progress', 'pipe:1', '-nostats', outputPath);
    return args;
  }

  const scaleFilter = [
    `scale='min(${profile.maxWidth},iw)':'min(${profile.maxHeight},ih)':force_original_aspect_ratio=decrease`,
    'scale=trunc(iw/2)*2:trunc(ih/2)*2'
  ].join(',');

  const args = [
    '-hide_banner',
    '-y',
    '-i', inputPath,
    '-map', '0:v:0'
  ];

  if (meta.hasAudio !== false) {
    args.push('-map', '0:a:0?');
  }

  args.push(
    '-vf', scaleFilter,
    '-c:v', 'libx264',
    '-profile:v', 'main',
    '-level:v', '3.1',
    '-pix_fmt', 'yuv420p',
    '-preset', 'medium',
    '-crf', '23',
    '-maxrate', profile.targetMaxRate,
    '-bufsize', profile.targetBufSize
  );

  if (meta.fps && meta.fps > profile.maxFps + profile.fpsTolerance) {
    args.push('-r', String(profile.maxFps));
  }

  if (meta.hasAudio === false) {
    args.push('-an');
  } else {
    args.push(
      '-c:a', 'aac',
      '-b:a', profile.audioBitrate,
      '-ac', '2',
      '-ar', '44100'
    );
  }

  args.push(
    '-movflags', '+faststart',
    '-progress', 'pipe:1',
    '-nostats',
    outputPath
  );

  return args;
}

function parseOutTimeSeconds(progressMap) {
  if (progressMap.out_time_us) {
    const us = Number(progressMap.out_time_us);
    if (Number.isFinite(us) && us >= 0) return us / 1_000_000;
  }
  if (progressMap.out_time_ms) {
    const us = Number(progressMap.out_time_ms);
    if (Number.isFinite(us) && us >= 0) return us / 1_000_000;
  }
  return 0;
}

/**
 * Convert a single video file safely via a temporary file, reporting live progress.
 */
export async function convertVideo(inputPath, outputPath, analysis, options = {}, onProgress = () => {}) {
  const targetDir = path.dirname(outputPath);
  await fs.mkdir(targetDir, { recursive: true });

  const extension = getProfile(options.profileId).extension || '.mp4';
  const tempName = `.tmp_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${extension}`;
  const tempOutputPath = path.join(targetDir, tempName);
  const args = buildFfmpegArgs(inputPath, tempOutputPath, analysis, options.profileId);
  const durationSec = analysis?.metadata?.durationSec || 0;

  let stderrTail = '';
  const signal = options.signal;

  const cleanupTemp = async () => {
    try {
      await fs.rm(tempOutputPath, { force: true });
    } catch {
      // Ignore cleanup errors
    }
  };

  try {
    await new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Tiến trình đã bị hủy'));
        return;
      }

      const child = spawn(FFMPEG_BIN, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });

      let stdoutBuffer = '';
      let progressChunk = {};
      let aborted = false;

      const onAbort = () => {
        aborted = true;
        try {
          child.kill('SIGTERM');
          setTimeout(() => {
            if (!child.killed) {
              child.kill('SIGKILL');
            }
          }, 2000).unref();
        } catch {
          // Ignore kill errors
        }
      };

      signal?.addEventListener('abort', onAbort, { once: true });

      child.stdout.on('data', (chunk) => {
        stdoutBuffer += chunk.toString('utf8');
        const lines = stdoutBuffer.split(/\r?\n/);
        stdoutBuffer = lines.pop() ?? '';

        for (const line of lines) {
          const eqIdx = line.indexOf('=');
          if (eqIdx === -1) continue;
          const key = line.slice(0, eqIdx).trim();
          const val = line.slice(eqIdx + 1).trim();
          progressChunk[key] = val;

          if (key === 'progress') {
            const outSec = parseOutTimeSeconds(progressChunk);
            let percent = 0;
            if (val === 'end') {
              percent = 99;
            } else if (durationSec > 0) {
              percent = Math.min(99, Math.max(0, Math.round((outSec / durationSec) * 100)));
            }
            onProgress({
              percent,
              outTimeSec: outSec,
              speed: progressChunk.speed || null
            });
            progressChunk = {};
          }
        }
      });

      child.stderr.on('data', (chunk) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000);
      });

      child.on('error', (err) => {
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      });

      child.on('close', (code) => {
        signal?.removeEventListener('abort', onAbort);
        if (aborted) {
          reject(new Error('Tiến trình đã bị hủy'));
          return;
        }
        if (code !== 0) {
          const lastLines = stderrTail
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(-3)
            .join(' | ');
          reject(new Error(`FFmpeg lỗi (mã ${code}): ${lastLines || 'Không rõ chi tiết'}`));
          return;
        }
        resolve();
      });
    });

    // Validate the newly generated file before moving it into place
    const verifyProbe = await probeFile(tempOutputPath);
    const verifyAnalysis = analyzeCompatibility(outputPath, verifyProbe, {
      ...options,
      strictAsciiNames: false
    });
    if (!verifyAnalysis.compatible) {
      throw new Error(`File sau chuyển đổi chưa đạt chuẩn: ${verifyAnalysis.reasons.join('; ')}`);
    }

    if (options.replaceOriginal) {
      const sameTarget = path.resolve(inputPath).toLowerCase() === path.resolve(outputPath).toLowerCase();
      if (sameTarget) {
        await fs.rm(inputPath, { force: true });
        await fs.rename(tempOutputPath, outputPath);
      } else {
        await fs.rm(outputPath, { force: true });
        await fs.rename(tempOutputPath, outputPath);
        await fs.rm(inputPath, { force: true });
      }
    } else {
      await fs.rm(outputPath, { force: true });
      await fs.rename(tempOutputPath, outputPath);
    }

    const stat = await fs.stat(outputPath);
    onProgress({ percent: 100, outTimeSec: durationSec, speed: null });
    return {
      outputPath,
      outputSize: stat.size,
      metadata: verifyAnalysis.metadata
    };
  } catch (err) {
    await cleanupTemp();
    throw err;
  }
}
