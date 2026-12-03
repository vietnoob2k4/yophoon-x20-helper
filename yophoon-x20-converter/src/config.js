import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_PORT = Number(process.env.PORT) || 3456;
export const OUTPUT_SUBFOLDER = 'converted_x20';

export const VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.amv',
  '.mkv',
  '.avi',
  '.mov',
  '.wmv',
  '.flv',
  '.webm',
  '.m4v',
  '.3gp',
  '.ts',
  '.mts',
  '.m2ts',
  '.vob',
  '.mpg',
  '.mpeg',
  '.rm',
  '.rmvb',
  '.asf',
  '.ogv'
]);

export const PROFILES = {
  x20_native: {
    id: 'x20_native',
    deviceId: 'x20',
    name: 'Chuẩn màn hình Yophoon X20 (800×480)',
    description: 'Khuyên dùng: khớp độ phân giải màn hình 4.0" của X20, chạy mượt và tiết kiệm dung lượng.',
    maxWidth: 800,
    maxHeight: 480,
    maxFps: 30,
    fpsTolerance: 0.5,
    maxBitrateKbps: 2500,
    targetMaxRate: '2000k',
    targetBufSize: '4000k',
    audioBitrate: '128k'
  },
  x20_720p: {
    id: 'x20_720p',
    deviceId: 'x20',
    name: 'HD 720p (1280×720)',
    description: 'Giữ độ nét cao hơn (tối đa 720p, 30fps, H.264 8-bit) cho video cần chi tiết rõ.',
    maxWidth: 1280,
    maxHeight: 720,
    maxFps: 30,
    fpsTolerance: 0.5,
    maxBitrateKbps: 5000,
    targetMaxRate: '4500k',
    targetBufSize: '9000k',
    audioBitrate: '128k'
  }
};

// K8 AMV presets are provisional until tested on the user's firmware.
PROFILES.k8_native = {
  id: 'k8_native', deviceId: 'k8', name: 'Benjie K8 AMV (160×128)',
  description: 'AMV 160×128, 15fps — cần thử trên firmware của máy.',
  extension: '.amv', videoCodec: 'amv', audioCodec: 'adpcm_ima_amv',
  maxWidth: 160, maxHeight: 128, maxFps: 15, fpsTolerance: 0.1,
  maxBitrateKbps: 4000
};
PROFILES.k8_portrait = {
  ...PROFILES.k8_native, id: 'k8_portrait',
  name: 'Benjie K8 AMV (128×160)', maxWidth: 128, maxHeight: 160
};

PROFILES.k8_avi = {
  ...PROFILES.k8_native, id: 'k8_avi', name: 'Benjie K8 AVI (160×128)',
  description: 'AVI MJPEG / PCM, 160×128, 15fps — cần thử trên firmware của máy.',
  extension: '.avi', videoCodec: 'mjpeg', audioCodec: 'pcm_s16le'
};
PROFILES.k8_avi_portrait = {
  ...PROFILES.k8_avi, id: 'k8_avi_portrait',
  name: 'Benjie K8 AVI (128×160)', maxWidth: 128, maxHeight: 160
};

export function getOutputSpec(profileId) {
  const profile = getProfile(profileId);
  return {
    extension: profile.extension || '.mp4',
    suffix: profile.deviceId === 'k8' ? 'k8' : 'x20',
    subfolder: profile.deviceId === 'k8' ? 'converted_k8' : OUTPUT_SUBFOLDER
  };
}

export const OUTPUT_MODES = {
  SUBFOLDER: 'subfolder',
  ALONGSIDE: 'alongside',
  REPLACE: 'replace'
};

export function getProfile(profileId) {
  return PROFILES[profileId] || PROFILES.x20_native;
}

/**
 * Normalize a filename stem into a safe ASCII string compatible with basic MP4 player firmware.
 */
export function sanitizeFilenameStem(stem) {
  const normalized = String(stem || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '');

  return normalized || 'video';
}

export function hasUnsafeFilename(filename) {
  return /[^a-zA-Z0-9._ -]/.test(filename);
}

/**
 * Trim whitespace and optional surrounding quotes (e.g. from Windows "Copy as path").
 */
export function cleanPathInput(rawPath) {
  if (typeof rawPath !== 'string') return '';
  const trimmed = rawPath.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Ensure a directory exists; avoids Node.js EPERM on existing Windows drive roots like I:\.
 */
export async function ensureDirectory(dirPath) {
  const target = path.resolve(dirPath);
  try {
    const stat = await fs.stat(target);
    if (stat.isDirectory()) {
      return target;
    }
    throw new Error(`Đường dẫn đích không phải thư mục: ${target}`);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw err;
    }
  }
  await fs.mkdir(target, { recursive: true });
  return target;
}

export function getSplitParts(profileId, value) {
  if (value === undefined || value === null || value === 0) return 0;
  const count = Number(value);
  if (getProfile(profileId).deviceId !== 'k8') throw new Error('Chia video chỉ dành cho Benjie K8');
  if (!Number.isInteger(count) || count < 2 || count > 1000) {
    throw new Error('Số phần phải là số nguyên từ 2 đến 1000');
  }
  return count;
}
