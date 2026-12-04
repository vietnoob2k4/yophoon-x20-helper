import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import * as mupdf from 'mupdf';
import { IMAGE_EXTENSIONS, ensureX20ImageBuffer } from './imageCompatibility.js';
import { createExtractorFromData } from 'node-unrar-js';
import { cleanPathInput, ensureDirectory, sanitizeFilenameStem } from './config.js';
import { PAD_MODES, computePaddingWidth, padNumbersInName } from './mangaRenamer.js';
import { computePdfPagePadWidth } from './pdfConverter.js';

export const COMIC_OUTPUT_FOLDER = 'comic_images';

export const COMIC_ARCHIVE_EXTS = new Set(['.cbz', '.cbr']);
export const COMIC_IMAGE_EXTS = new Set(IMAGE_EXTENSIONS);

export const COMIC_OUTPUT_MODES = {
  ALONGSIDE: 'alongside',
  SUBFOLDER: 'subfolder',
  CUSTOM: 'custom'
};

export const COMIC_OPTIMIZE_PRESETS = {
  X20_800: { id: 'x20_800', maxWidth: 800, maxHeight: 1200 },
  X20_480: { id: 'x20_480', maxWidth: 480, maxHeight: 800 },
  K8_128: { id: 'k8_128', maxWidth: 128, maxHeight: 160 },
  K8_256: { id: 'k8_256', maxWidth: 256, maxHeight: 320 },
  NONE: { id: 'none', maxWidth: null, maxHeight: null }
};

function isIgnoredArchiveEntry(entryName) {
  const normalized = String(entryName || '').replace(/\\/g, '/');
  if (!normalized || normalized.endsWith('/')) return true;
  const parts = normalized.split('/');
  if (parts.some((p) => p === '__MACOSX' || p.startsWith('._') || p === '.DS_Store' || p === 'Thumbs.db')) {
    return true;
  }
  const ext = path.extname(normalized).toLowerCase();
  return !COMIC_IMAGE_EXTS.has(ext);
}

function isIgnoredDir(name) {
  return (
    name.startsWith('.') ||
    name.startsWith('$') ||
    name === COMIC_OUTPUT_FOLDER ||
    name === 'node_modules' ||
    name === 'System Volume Information'
  );
}

function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

async function collectComicFiles(dirPath, includeSubfolders, list = []) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!includeSubfolders || isIgnoredDir(entry.name)) continue;
      await collectComicFiles(fullPath, true, list);
      continue;
    }
    if (entry.isFile() && COMIC_ARCHIVE_EXTS.has(path.extname(entry.name).toLowerCase())) {
      list.push(fullPath);
    }
  }
  return list;
}

/**
 * Inspect a .cbz or .cbr archive and count valid image entries.
 */
export async function inspectComicArchive(archivePath) {
  const ext = path.extname(archivePath).toLowerCase();
  if (ext === '.cbz') {
    const zip = new AdmZip(archivePath);
    const imageEntries = zip
      .getEntries()
      .filter((e) => !e.isDirectory && !isIgnoredArchiveEntry(e.entryName));
    return { archiveType: 'cbz', imageCount: imageEntries.length };
  }

  if (ext === '.cbr') {
    const fileBuf = await fs.readFile(archivePath);
    const data = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
    const extractor = await createExtractorFromData({ data });
    const list = extractor.getFileList();
    let count = 0;
    for (const fh of list.fileHeaders) {
      if (!fh.flags.directory && !isIgnoredArchiveEntry(fh.name)) {
        count += 1;
      }
    }
    return { archiveType: 'cbr', imageCount: count };
  }

  throw new Error(`Định dạng không hỗ trợ: ${ext}`);
}

/**
 * Scan a .cbz/.cbr file or folder of archives and build an extraction/optimization plan.
 */
export async function scanComicTarget(rawTargetPath, options = {}) {
  const cleaned = cleanPathInput(rawTargetPath);
  if (!cleaned) {
    throw new Error('Vui lòng nhập hoặc chọn file .cbz/.cbr hoặc thư mục chứa truyện');
  }

  const targetPath = path.resolve(cleaned);
  let stat;
  try {
    stat = await fs.stat(targetPath);
  } catch {
    throw new Error(`Không tìm thấy đường dẫn: ${targetPath}`);
  }

  const includeSubfolders = options.includeSubfolders !== false;
  const padMode = Object.values(PAD_MODES).includes(options.padMode)
    ? options.padMode
    : PAD_MODES.AUTO;
  const imageFormat = options.imageFormat === 'png' ? 'png' : 'jpg';
  const optimizeMode = COMIC_OPTIMIZE_PRESETS[String(options.optimizeMode || '').toUpperCase()]
    ? String(options.optimizeMode).toLowerCase()
    : 'x20_800';
  const splitDoublePages = Boolean(options.splitDoublePages);
  const splitDirection = options.splitDirection === 'ltr' ? 'ltr' : 'rtl';
  const jpegQuality = Math.min(95, Math.max(40, Number(options.jpegQuality) || 80));
  const normalizeNames = options.normalizeNames !== false;
  const outputMode = Object.values(COMIC_OUTPUT_MODES).includes(options.outputMode)
    ? options.outputMode
    : COMIC_OUTPUT_MODES.ALONGSIDE;

  let rootDir;
  let comicFiles = [];

  if (stat.isFile()) {
    const ext = path.extname(targetPath).toLowerCase();
    if (!COMIC_ARCHIVE_EXTS.has(ext)) {
      throw new Error('File đã chọn không phải định dạng .cbz hoặc .cbr');
    }
    rootDir = path.dirname(targetPath);
    comicFiles = [targetPath];
  } else if (stat.isDirectory()) {
    rootDir = targetPath;
    comicFiles = await collectComicFiles(targetPath, includeSubfolders);
    comicFiles.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  } else {
    throw new Error('Đường dẫn không hợp lệ');
  }

  const stemsByDir = new Map();
  for (const fp of comicFiles) {
    const dir = path.dirname(fp);
    const stem = path.basename(fp, path.extname(fp));
    if (!stemsByDir.has(dir)) stemsByDir.set(dir, []);
    stemsByDir.get(dir).push(stem);
  }
  const dirPadWidthMap = new Map();
  for (const [dir, stems] of stemsByDir.entries()) {
    dirPadWidthMap.set(dir, computePaddingWidth(stems, PAD_MODES.AUTO));
  }

  let outputRoot;
  if (outputMode === COMIC_OUTPUT_MODES.CUSTOM) {
    const customCleaned = cleanPathInput(options.customOutputDir || '');
    if (!customCleaned) {
      throw new Error('Vui lòng chọn thư mục đích khi dùng chế độ lưu tùy chọn');
    }
    outputRoot = path.resolve(customCleaned);
  } else if (outputMode === COMIC_OUTPUT_MODES.SUBFOLDER) {
    outputRoot = path.join(rootDir, COMIC_OUTPUT_FOLDER);
  } else {
    outputRoot = rootDir;
  }

  const usedOutputFolders = new Set();
  const items = [];

  for (const archivePath of comicFiles) {
    const fileName = path.basename(archivePath);
    const relativePath = path.relative(rootDir, archivePath) || fileName;
    const rawStem = path.basename(archivePath, path.extname(archivePath));
    const parentDir = path.dirname(archivePath);
    const dirPadWidth = dirPadWidthMap.get(parentDir) || 2;

    let folderStem = padNumbersInName(rawStem, dirPadWidth);
    if (normalizeNames) {
      folderStem = sanitizeFilenameStem(folderStem);
    }

    const relDir = path.relative(rootDir, parentDir);
    const baseOutParent =
      relDir && relDir !== '.' ? path.join(outputRoot, relDir) : outputRoot;

    let candidateFolder = path.join(baseOutParent, folderStem);
    let suffixIdx = 2;
    while (usedOutputFolders.has(candidateFolder.toLowerCase())) {
      candidateFolder = path.join(baseOutParent, `${folderStem}_${suffixIdx}`);
      suffixIdx += 1;
    }
    usedOutputFolders.add(candidateFolder.toLowerCase());

    const outputRelativeFolder =
      path.relative(rootDir, candidateFolder) || path.basename(candidateFolder);

    let fileStat;
    try {
      fileStat = await fs.stat(archivePath);
    } catch {
      fileStat = { size: 0 };
    }

    try {
      const info = await inspectComicArchive(archivePath);
      if (info.imageCount === 0) {
        items.push({
          filePath: archivePath,
          fileName,
          relativePath,
          archiveType: info.archiveType,
          sizeBytes: fileStat.size,
          imageCount: 0,
          pagePadWidth: 2,
          outputFolder: candidateFolder,
          outputRelativeFolder,
          sampleRange: '',
          status: 'error',
          error: 'Không tìm thấy ảnh hợp lệ bên trong file nén'
        });
        continue;
      }

      const estimatedMaxPages = splitDoublePages ? info.imageCount * 2 : info.imageCount;
      const pagePadWidth = computePdfPagePadWidth(estimatedMaxPages, padMode);
      const outExt = optimizeMode === 'none' && !splitDoublePages ? 'img' : imageFormat;
      const firstPage = `${String(1).padStart(pagePadWidth, '0')}.${outExt}`;
      const lastPage = `${String(info.imageCount).padStart(pagePadWidth, '0')}.${outExt}`;

      items.push({
        filePath: archivePath,
        fileName,
        relativePath,
        archiveType: info.archiveType,
        sizeBytes: fileStat.size,
        imageCount: info.imageCount,
        pagePadWidth,
        outputFolder: candidateFolder,
        outputRelativeFolder,
        sampleRange: info.imageCount > 1 ? `${firstPage} .. ${lastPage}` : firstPage,
        status: 'ready',
        error: null
      });
    } catch (err) {
      items.push({
        filePath: archivePath,
        fileName,
        relativePath,
        archiveType: path.extname(archivePath).slice(1).toLowerCase(),
        sizeBytes: fileStat.size,
        imageCount: 0,
        pagePadWidth: 2,
        outputFolder: candidateFolder,
        outputRelativeFolder,
        sampleRange: '',
        status: 'error',
        error: err.message || 'Không thể đọc file nén'
      });
    }
  }

  return {
    targetPath,
    isSingleFile: stat.isFile(),
    outputRoot,
    padMode,
    imageFormat,
    optimizeMode,
    splitDoublePages,
    splitDirection,
    jpegQuality,
    items,
    summary: {
      totalArchives: items.length,
      readyArchives: items.filter((i) => i.status === 'ready').length,
      errorArchives: items.filter((i) => i.status === 'error').length,
      totalImages: items.reduce((acc, i) => acc + i.imageCount, 0)
    }
  };
}

function cropPixmapHalf(rgbPm, xStart, cropW) {
  const h = rgbPm.getHeight();
  const n = rgbPm.getNumberOfComponents();
  const cropPm = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, cropW, h], rgbPm.getAlpha());
  const srcPixels = rgbPm.getPixels();
  const dstPixels = cropPm.getPixels();
  const srcStride = rgbPm.getStride();
  const dstStride = cropPm.getStride();
  const byteStart = xStart * n;
  const rowBytes = cropW * n;

  for (let y = 0; y < h; y += 1) {
    const sOff = y * srcStride + byteStart;
    const dOff = y * dstStride;
    dstPixels.set(srcPixels.subarray(sOff, sOff + rowBytes), dOff);
  }
  return cropPm;
}

function encodeResizedPixmap(srcBuf, mimeType, preset, imageFormat, jpegQuality) {
  const doc = mupdf.Document.openDocument(srcBuf, mimeType);
  const page = doc.loadPage(0);
  try {
    const [x0, y0, x1, y1] = page.getBounds();
    const boundsW = Math.max(1, x1 - x0);
    const boundsH = Math.max(1, y1 - y0);

    // Inspect actual pixel dimensions from Image so DPI assumptions don't distort scale
    const imgInfo = new mupdf.Image(srcBuf);
    let pixW;
    let pixH;
    try {
      pixW = imgInfo.getWidth();
      pixH = imgInfo.getHeight();
    } finally {
      imgInfo.destroy();
    }

    let targetW = pixW;
    let targetH = pixH;
    if (preset.maxWidth && preset.maxHeight) {
      const scale = Math.min(1, preset.maxWidth / pixW, preset.maxHeight / pixH);
      targetW = Math.max(1, Math.round(pixW * scale));
      targetH = Math.max(1, Math.round(pixH * scale));
    }

    const outPm = page.toPixmap(
      mupdf.Matrix.scale(targetW / boundsW, targetH / boundsH),
      mupdf.ColorSpace.DeviceRGB,
      false
    );
    try {
      return imageFormat === 'png'
        ? { buffer: outPm.asPNG(), ext: 'png' }
        : { buffer: outPm.asJPEG(jpegQuality), ext: 'jpg' };
    } finally {
      outPm.destroy();
    }
  } finally {
    page.destroy();
    doc.destroy();
  }
}

/**
 * Process one image buffer: optionally split double-page spreads and/or resize+compress for X20.
 * Returns an array of { buffer, ext } (1 item for single page, 2 items if split).
 */
export function processComicImageBuffer(buffer, origExt, options = {}) {
  const cleanExt = String(origExt || '.jpg').replace(/^\./, '').toLowerCase() || 'jpg';
  const presetKey = String(options.optimizeMode || 'x20_800').toUpperCase();
  const preset = COMIC_OPTIMIZE_PRESETS[presetKey] || COMIC_OPTIMIZE_PRESETS.X20_800;
  const splitDoublePages = Boolean(options.splitDoublePages);
  const splitDirection = options.splitDirection === 'ltr' ? 'ltr' : 'rtl';
  const imageFormat = options.imageFormat === 'png' ? 'png' : 'jpg';
  const jpegQuality = Math.min(95, Math.max(40, Number(options.jpegQuality) || 80));

  if (preset.id === 'none' && !splitDoublePages) {
    return [{ buffer, ext: cleanExt }];
  }

  let img;
  try {
    img = new mupdf.Image(buffer);
  } catch {
    // Fallback for formats MuPDF cannot decode (e.g. animated/exotic)
    return [{ buffer, ext: cleanExt }];
  }

  let origW;
  let origH;
  try {
    origW = img.getWidth();
    origH = img.getHeight();
  } catch {
    img.destroy();
    return [{ buffer, ext: cleanExt }];
  }

  const isWideSpread = splitDoublePages && origW > origH * 1.15 && origW >= 4;
  if (!isWideSpread) {
    img.destroy();
    if (preset.id === 'none') {
      return [{ buffer, ext: cleanExt }];
    }
    const mime =
      cleanExt === 'png' ? 'image/png' : cleanExt === 'webp' ? 'image/webp' : 'image/jpeg';
    try {
      return [encodeResizedPixmap(buffer, mime, preset, imageFormat, jpegQuality)];
    } catch {
      return [{ buffer, ext: cleanExt }];
    }
  }

  // Split wide double-page spread into two halves
  const fullPm = img.toPixmap();
  const isRgb =
    fullPm.getColorSpace()?.toString().includes('RGB') && !fullPm.getAlpha();
  const rgbPm = isRgb ? fullPm : fullPm.convertToColorSpace(mupdf.ColorSpace.DeviceRGB);

  try {
    const midX = Math.floor(origW / 2);
    const leftW = midX;
    const rightW = origW - midX;

    const halvesOrder =
      splitDirection === 'rtl'
        ? [
            { xStart: midX, width: rightW },
            { xStart: 0, width: leftW }
          ]
        : [
            { xStart: 0, width: leftW },
            { xStart: midX, width: rightW }
          ];

    const outputs = [];
    for (const half of halvesOrder) {
      const halfPm = cropPixmapHalf(rgbPm, half.xStart, half.width);
      let halfPng;
      try {
        halfPng = halfPm.asPNG();
      } finally {
        halfPm.destroy();
      }
      outputs.push(encodeResizedPixmap(halfPng, 'image/png', preset, imageFormat, jpegQuality));
    }
    return outputs;
  } finally {
    if (rgbPm !== fullPm) rgbPm.destroy();
    fullPm.destroy();
    img.destroy();
  }
}

async function readComicArchiveEntries(archivePath) {
  const ext = path.extname(archivePath).toLowerCase();
  if (ext === '.cbz') {
    const zip = new AdmZip(archivePath);
    const entries = zip
      .getEntries()
      .filter((e) => !e.isDirectory && !isIgnoredArchiveEntry(e.entryName))
      .sort((a, b) => naturalCompare(a.entryName, b.entryName));
    return entries.map((e) => ({
      name: e.entryName,
      ext: path.extname(e.entryName).toLowerCase(),
      getBuffer: () => e.getData()
    }));
  }

  if (ext === '.cbr') {
    const fileBuf = await fs.readFile(archivePath);
    const data = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
    const extractor = await createExtractorFromData({ data });
    const extracted = extractor.extract();
    const files = [];
    for (const file of extracted.files) {
      if (!file.fileHeader.flags.directory && !isIgnoredArchiveEntry(file.fileHeader.name) && file.extraction) {
        files.push({
          name: file.fileHeader.name,
          ext: path.extname(file.fileHeader.name).toLowerCase(),
          getBuffer: () => Buffer.from(file.extraction)
        });
      }
    }
    files.sort((a, b) => naturalCompare(a.name, b.name));
    return files;
  }

  throw new Error(`Định dạng không hỗ trợ: ${ext}`);
}

/**
 * Extract, optionally split & optimize all images in a .cbz/.cbr archive to ordered files.
 */
export async function extractAndOptimizeComic(item, options = {}, onProgress = null, signal = null) {
  await ensureDirectory(item.outputFolder);
  const entries = await readComicArchiveEntries(item.filePath);
  const totalImages = entries.length;
  let totalBytesWritten = 0;
  let outputPageNum = 0;

  for (let idx = 0; idx < totalImages; idx += 1) {
    if (signal?.aborted) {
      const err = new Error('Đã hủy bởi người dùng');
      err.code = 'JOB_CANCELLED';
      throw err;
    }

    const entry = entries[idx];
    const rawBuf = entry.getBuffer();
    const normalized = options.deviceId === 'k8'
      ? { buffer: rawBuf, ext: entry.ext.replace(/^\./, '') }
      : await ensureX20ImageBuffer(rawBuf, entry.ext, { signal });
    const outputs = processComicImageBuffer(normalized.buffer, `.${normalized.ext}`, options);

    for (const out of outputs) {
      outputPageNum += 1;
      const outName = `${String(outputPageNum).padStart(item.pagePadWidth, '0')}.${out.ext}`;
      const outPath = path.join(item.outputFolder, outName);
      await fs.writeFile(outPath, out.buffer);
      totalBytesWritten += out.buffer.length;
    }

    if (onProgress) {
      onProgress({
        currentImage: idx + 1,
        totalImages,
        outputPages: outputPageNum,
        percent: Math.round(((idx + 1) / Math.max(1, totalImages)) * 100)
      });
    }
  }

  return {
    outputFolder: item.outputFolder,
    sourceImages: totalImages,
    outputPages: outputPageNum,
    totalBytesWritten
  };
}

