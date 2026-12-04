import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import * as mupdf from 'mupdf';

const execFileAsync = promisify(execFile);
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';
export const X20_SUPPORTED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.bmp', '.gif']);
const CONVERTIBLE_IMAGE_EXTS = new Set([
  '.webp',
  '.png',
  '.bmp',
  '.gif',
  '.avif',
  '.tif',
  '.tiff', '.heic', '.heif', '.jxl', '.jp2', '.jpf', '.jpx', '.j2k', '.svg', '.ico', '.pnm', '.ppm', '.pgm', '.pbm'
]);

const MUPDF_FALLBACK_MIMES = {
  '.png': 'image/png',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff'
};


export const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.jpe', ...CONVERTIBLE_IMAGE_EXTS]);

export function detectImageExtension(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return '.png';
  if (/^GIF8[79]a/.test(buffer.toString('ascii', 0, 6))) return '.gif';
  if (buffer.toString('ascii', 0, 2) === 'BM') return '.bmp';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  if (buffer.subarray(0, 4).equals(Buffer.from([73,73,42,0])) || buffer.subarray(0, 4).equals(Buffer.from([77,77,0,42]))) return '.tiff';
  if (buffer.toString('ascii', 4, 8) === 'ftyp') return /avif|avis/.test(buffer.toString('ascii', 8, 40)) ? '.avif' : '.heic';
  return null;
}

export function needsX20ImageConversion(buffer, extension) {
  const ext = String(extension).toLowerCase();
  const actual = detectImageExtension(buffer);
  const normalizedExt = ext === '.jpeg' ? '.jpg' : ext;
  return !X20_SUPPORTED_IMAGE_EXTENSIONS.has(ext) || (actual !== null && (actual !== normalizedExt || !X20_SUPPORTED_IMAGE_EXTENSIONS.has(actual)));
}

export async function imageFileNeedsX20Conversion(filePath) {
  const handle = await fs.open(filePath, 'r');
  try {
    const header = Buffer.alloc(64);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    return needsX20ImageConversion(header.subarray(0, bytesRead), path.extname(filePath));
  } finally { await handle.close(); }
}

async function convertWithFfmpeg(srcPath, tmpPath, signal) {
  await execFileAsync(
    FFMPEG_BIN,
    [
      '-y',
      '-i',
      srcPath,
      '-vf',
      'split[a][b];[a]drawbox=c=white:t=fill[bg];[bg][b]overlay=shortest=1',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      tmpPath
    ],
    { timeout: 30000, windowsHide: true, ...(signal ? { signal } : {}) }
  );
}

async function convertWithMupdf(srcPath, ext, tmpPath) {
  const srcBuf = await fs.readFile(srcPath);
  const detected = detectImageExtension(srcBuf) || ext;
  const mime = MUPDF_FALLBACK_MIMES[detected] || ({ '.jpg': 'image/jpeg', '.webp': 'image/webp', '.jp2': 'image/jp2', '.svg': 'image/svg+xml' })[detected];
  if (!mime) {
    throw new Error(`Không hỗ trợ chuyển ${ext} sang JPG`);
  }
  const doc = mupdf.Document.openDocument(srcBuf, mime);
  const page = doc.loadPage(0);
  try {
    const pm = page.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false);
    try {
      await fs.writeFile(tmpPath, pm.asJPEG(90));
    } finally {
      pm.destroy();
    }
  } finally {
    page.destroy();
    doc.destroy();
  }
}

/**
 * Write a verified JPEG to an unused filename, then remove the source only after success.
 */
export async function convertImageFileToJpg(srcPath, options = {}) {
  const signal = options.signal || null;
  if (signal?.aborted) throw new Error('Đã hủy chuyển ảnh');
  const usedTargets = options.usedTargets || null;
  const stat = await fs.stat(srcPath).catch(() => null);
  if (!stat || !stat.isFile()) {
    return { converted: false, outputPath: srcPath };
  }

  const parsed = path.parse(srcPath);
  const ext = parsed.ext.toLowerCase();
  if (ext === '.jpg' && !options.force) {
    if (usedTargets) usedTargets.add(srcPath);
    return { converted: false, outputPath: srcPath };
  }

  const resolveUniqueTarget = async () => {
    const existing = new Set((await fs.readdir(parsed.dir)).map((name) => name.toLowerCase()));
    for (let index = 0; ; index += 1) {
      const candidate = path.join(parsed.dir, `${parsed.name}${index ? `_${index}` : ''}.jpg`);
      if (!existing.has(path.basename(candidate).toLowerCase()) && !usedTargets?.has(candidate)) return candidate;
    }
  };

  if (ext === '.jpeg' && !options.force) {
    const targetPath = await resolveUniqueTarget();
    await fs.copyFile(srcPath, targetPath, fs.constants.COPYFILE_EXCL);
    await fs.unlink(srcPath);
    if (usedTargets) usedTargets.add(targetPath);
    return { converted: true, outputPath: targetPath };
  }

  if (!CONVERTIBLE_IMAGE_EXTS.has(ext) && !options.force) {
    return { converted: false, outputPath: srcPath };
  }

  const targetPath = await resolveUniqueTarget();
  const tmpName = `.tmp_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
  const tmpPath = path.join(parsed.dir, tmpName);

  try {
    try {
      await convertWithFfmpeg(srcPath, tmpPath, signal);
    } catch (ffmpegErr) {
      if (signal?.aborted) throw ffmpegErr;
      await convertWithMupdf(srcPath, ext, tmpPath);
    }

    const outStat = await fs.stat(tmpPath).catch(() => null);
    if (!outStat || outStat.size === 0) {
      throw new Error('File JPG đầu ra rỗng');
    }

    if (signal?.aborted) throw new Error('Đã hủy chuyển ảnh');
    const header = await fs.readFile(tmpPath);
    if (detectImageExtension(header) !== '.jpg') throw new Error('Đầu ra không phải JPG hợp lệ');
    await fs.copyFile(tmpPath, targetPath, fs.constants.COPYFILE_EXCL);
    await fs.unlink(tmpPath);
    await fs.unlink(srcPath).catch(() => {});
    if (usedTargets) usedTargets.add(targetPath);
    return { converted: true, outputPath: targetPath };
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
}


export async function ensureX20ImageFile(filePath, options = {}) {
  if (!await imageFileNeedsX20Conversion(filePath)) return { converted: false, outputPath: filePath };
  return convertImageFileToJpg(filePath, { ...options, force: true });
}

export async function ensureX20ImageBuffer(buffer, extension, options = {}) {
  if (!needsX20ImageConversion(buffer, extension)) return { buffer, ext: extension.replace(/^\./, '').toLowerCase() };
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-image-'));
  try {
    const input = path.join(tempDir, `image${extension.startsWith('.') ? extension : `.${extension}`}`);
    await fs.writeFile(input, buffer);
    const result = await convertImageFileToJpg(input, { ...options, force: true });
    return { buffer: await fs.readFile(result.outputPath), ext: 'jpg' };
  } finally { await fs.rm(tempDir, { recursive: true, force: true }); }
}
