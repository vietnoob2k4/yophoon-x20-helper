import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import * as mupdf from 'mupdf';
import { cleanPathInput, ensureDirectory, sanitizeFilenameStem } from './config.js';
import { IMAGE_EXTENSIONS, detectImageExtension } from './imageCompatibility.js';

const execFileAsync = promisify(execFile);
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';
const MM_TO_PT = 72 / 25.4;
const MM_TO_INCH = 1 / 25.4;
const MAX_RENDER_SIDE_PX = 4800;

export const PRINTER_OUTPUT_FOLDER = 'print_ready';

export const PAPER_SIZES = {
  A4: { id: 'A4', name: 'A4', series: 'A', widthMm: 210, heightMm: 297 },
  A5: { id: 'A5', name: 'A5', series: 'A', widthMm: 148, heightMm: 210 },
  A6: { id: 'A6', name: 'A6', series: 'A', widthMm: 105, heightMm: 148 },
  A7: { id: 'A7', name: 'A7', series: 'A', widthMm: 74, heightMm: 105 },
  B0: { id: 'B0', name: 'B0', series: 'B', widthMm: 1000, heightMm: 1414 },
  B1: { id: 'B1', name: 'B1', series: 'B', widthMm: 707, heightMm: 1000 },
  B2: { id: 'B2', name: 'B2', series: 'B', widthMm: 500, heightMm: 707 },
  B3: { id: 'B3', name: 'B3', series: 'B', widthMm: 353, heightMm: 500 },
  B4: { id: 'B4', name: 'B4', series: 'B', widthMm: 250, heightMm: 353 },
  B5: { id: 'B5', name: 'B5', series: 'B', widthMm: 176, heightMm: 250 },
  B6: { id: 'B6', name: 'B6', series: 'B', widthMm: 125, heightMm: 176 },
  B7: { id: 'B7', name: 'B7', series: 'B', widthMm: 88, heightMm: 125 },
  B8: { id: 'B8', name: 'B8', series: 'B', widthMm: 62, heightMm: 88 },
  B9: { id: 'B9', name: 'B9', series: 'B', widthMm: 44, heightMm: 62 },
  B10: { id: 'B10', name: 'B10', series: 'B', widthMm: 31, heightMm: 44 }
};

export const ORIENTATIONS = {
  AUTO: 'auto',
  PORTRAIT: 'portrait',
  LANDSCAPE: 'landscape'
};

export const FIT_MODES = {
  CONTAIN: 'contain',
  COVER: 'cover',
  STRETCH: 'stretch'
};

export const PRINTER_OUTPUT_FORMATS = {
  PDF_COMBINED: 'pdf_combined',
  PDF_SINGLE: 'pdf_single',
  IMAGE_JPG: 'image_jpg',
  IMAGE_PNG: 'image_png'
};

export const PRINTER_OUTPUT_MODES = {
  SUBFOLDER: 'subfolder',
  ALONGSIDE: 'alongside',
  CUSTOM: 'custom'
};

const MUPDF_MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jpe': 'image/jpeg',
  '.png': 'image/png',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.webp': 'image/webp',
  '.jp2': 'image/jp2',
  '.jpf': 'image/jp2',
  '.jpx': 'image/jp2',
  '.j2k': 'image/jp2',
  '.svg': 'image/svg+xml'
};

function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

function isIgnoredDir(name) {
  return (
    name.startsWith('.') ||
    name.startsWith('$') ||
    name === PRINTER_OUTPUT_FOLDER ||
    name === 'node_modules' ||
    name === 'System Volume Information'
  );
}

/**
 * Resolve paper dimensions (mm and pt) for standard A/B sizes or custom dimensions.
 */
export function resolvePaperDimensions({
  paperSize = 'A4',
  customWidthMm = 210,
  customHeightMm = 297,
  orientation = ORIENTATIONS.AUTO,
  imageWidth = 0,
  imageHeight = 0
} = {}) {
  let baseW;
  let baseH;
  let sizeId = String(paperSize || 'A4').toUpperCase();

  if (sizeId === 'CUSTOM') {
    const w = Number(customWidthMm);
    const h = Number(customHeightMm);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 10 || h < 10 || w > 2500 || h > 2500) {
      throw new Error('Kích thước giấy tùy chỉnh phải từ 10 mm đến 2500 mm');
    }
    baseW = Math.round(w * 100) / 100;
    baseH = Math.round(h * 100) / 100;
    sizeId = 'custom';
  } else {
    const preset = PAPER_SIZES[sizeId];
    if (!preset) {
      throw new Error(`Không hỗ trợ khổ giấy: ${paperSize}`);
    }
    baseW = preset.widthMm;
    baseH = preset.heightMm;
  }

  let widthMm = baseW;
  let heightMm = baseH;
  const orient = Object.values(ORIENTATIONS).includes(orientation) ? orientation : ORIENTATIONS.AUTO;

  if (orient === ORIENTATIONS.PORTRAIT) {
    widthMm = Math.min(baseW, baseH);
    heightMm = Math.max(baseW, baseH);
  } else if (orient === ORIENTATIONS.LANDSCAPE) {
    widthMm = Math.max(baseW, baseH);
    heightMm = Math.min(baseW, baseH);
  } else if (sizeId !== 'custom' && imageWidth > 0 && imageHeight > 0) {
    const imageIsLandscape = imageWidth > imageHeight;
    if (imageIsLandscape) {
      widthMm = Math.max(baseW, baseH);
      heightMm = Math.min(baseW, baseH);
    } else {
      widthMm = Math.min(baseW, baseH);
      heightMm = Math.max(baseW, baseH);
    }
  }

  return {
    id: sizeId,
    widthMm,
    heightMm,
    widthPt: widthMm * MM_TO_PT,
    heightPt: heightMm * MM_TO_PT,
    orientationUsed: widthMm > heightMm ? ORIENTATIONS.LANDSCAPE : ORIENTATIONS.PORTRAIT
  };
}

/**
 * Compute pixel dimensions for a paper size at a given DPI, capped safely for huge sheets.
 */
export function computeTargetPaperPixels(widthMm, heightMm, dpi = 300) {
  const safeDpi = Math.min(600, Math.max(72, Number(dpi) || 300));
  let pxW = Math.max(1, Math.round(widthMm * MM_TO_INCH * safeDpi));
  let pxH = Math.max(1, Math.round(heightMm * MM_TO_INCH * safeDpi));
  const longest = Math.max(pxW, pxH);
  if (longest > MAX_RENDER_SIDE_PX) {
    const ratio = MAX_RENDER_SIDE_PX / longest;
    pxW = Math.max(1, Math.round(pxW * ratio));
    pxH = Math.max(1, Math.round(pxH * ratio));
  }
  return { widthPx: pxW, heightPx: pxH, dpi: safeDpi };
}

/**
 * Compute image placement rectangle inside a target canvas/page of size (pageW, pageH).
 */
export function computeImagePlacement({
  pageWidth,
  pageHeight,
  imageWidth,
  imageHeight,
  margin = 0,
  fitMode = FIT_MODES.CONTAIN
}) {
  const maxMargin = Math.max(0, Math.min(margin, Math.min(pageWidth, pageHeight) * 0.4));
  const areaX = maxMargin;
  const areaY = maxMargin;
  const areaW = Math.max(1, pageWidth - maxMargin * 2);
  const areaH = Math.max(1, pageHeight - maxMargin * 2);

  if (!imageWidth || !imageHeight) {
    return { x: areaX, y: areaY, width: areaW, height: areaH, areaX, areaY, areaW, areaH };
  }

  if (fitMode === FIT_MODES.STRETCH) {
    return { x: areaX, y: areaY, width: areaW, height: areaH, areaX, areaY, areaW, areaH };
  }

  const scale =
    fitMode === FIT_MODES.COVER
      ? Math.max(areaW / imageWidth, areaH / imageHeight)
      : Math.min(areaW / imageWidth, areaH / imageHeight);

  const drawW = imageWidth * scale;
  const drawH = imageHeight * scale;
  const x = areaX + (areaW - drawW) / 2;
  const y = areaY + (areaH - drawH) / 2;

  return { x, y, width: drawW, height: drawH, areaX, areaY, areaW, areaH };
}

async function decodeImageBufferWithFfmpeg(filePath, signal) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'print-decode-'));
  const tmpPng = path.join(tmpDir, 'decoded.png');
  try {
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-i',
        filePath,
        '-vf',
        'split[a][b];[a]drawbox=c=white:t=fill[bg];[bg][b]overlay=shortest=1',
        '-frames:v',
        '1',
        tmpPng
      ],
      { timeout: 30000, windowsHide: true, ...(signal ? { signal } : {}) }
    );
    return await fs.readFile(tmpPng);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function openImageDocument(filePath, signal) {
  const ext = path.extname(filePath).toLowerCase();
  const rawBuf = await fs.readFile(filePath);
  const detectedExt = detectImageExtension(rawBuf) || ext;
  const mime = MUPDF_MIME_BY_EXT[detectedExt];

  if (mime) {
    try {
      const doc = mupdf.Document.openDocument(rawBuf, mime);
      return { doc, cleanup: () => doc.destroy() };
    } catch {
      // Fallback to FFmpeg if MuPDF cannot decode this variant
    }
  }

  const pngBuf = await decodeImageBufferWithFfmpeg(filePath, signal);
  const doc = mupdf.Document.openDocument(pngBuf, 'image/png');
  return { doc, cleanup: () => doc.destroy() };
}

export async function inspectImageFile(filePath) {
  const { doc, cleanup } = await openImageDocument(filePath);
  try {
    const page = doc.loadPage(0);
    try {
      const pm = page.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false);
      try {
        return { width: pm.getWidth(), height: pm.getHeight() };
      } finally {
        pm.destroy();
      }
    } finally {
      page.destroy();
    }
  } finally {
    cleanup();
  }
}

/**
 * Render an image resized and fitted onto a paper-sized RGB buffer (JPEG or PNG).
 */
export async function renderImageFittedToPaper(filePath, options = {}) {
  const {
    paperSize = 'A4',
    customWidthMm = 210,
    customHeightMm = 297,
    orientation = ORIENTATIONS.AUTO,
    fitMode = FIT_MODES.CONTAIN,
    marginMm = 0,
    dpi = 300,
    outputImageFormat = 'jpg',
    jpegQuality = 92,
    signal = null
  } = options;

  if (signal?.aborted) throw new Error('Đã hủy in');

  const { doc, cleanup } = await openImageDocument(filePath, signal);
  try {
    const page = doc.loadPage(0);
    try {
      const bounds = page.getBounds();
      const boundsW = Math.max(1, bounds[2] - bounds[0]);
      const boundsH = Math.max(1, bounds[3] - bounds[1]);

      const nativePm = page.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false);
      const srcW = nativePm.getWidth();
      const srcH = nativePm.getHeight();
      nativePm.destroy();

      const paper = resolvePaperDimensions({
        paperSize,
        customWidthMm,
        customHeightMm,
        orientation,
        imageWidth: srcW,
        imageHeight: srcH
      });

      const { widthPx, heightPx } = computeTargetPaperPixels(paper.widthMm, paper.heightMm, dpi);
      const marginPx = Math.round((Number(marginMm) || 0) * (widthPx / paper.widthMm));
      const placement = computeImagePlacement({
        pageWidth: widthPx,
        pageHeight: heightPx,
        imageWidth: srcW,
        imageHeight: srcH,
        margin: marginPx,
        fitMode
      });

      const drawW = Math.max(1, Math.round(placement.width));
      const drawH = Math.max(1, Math.round(placement.height));
      const scaleX = drawW / boundsW;
      const scaleY = drawH / boundsH;

      const scaledPm = page.toPixmap(mupdf.Matrix.scale(scaleX, scaleY), mupdf.ColorSpace.DeviceRGB, false);
      try {
        const canvasPm = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, widthPx, heightPx], false);
        try {
          canvasPm.clear(255);

          const srcSamples = scaledPm.getPixels();
          const dstSamples = canvasPm.getPixels();
          const scaledW = scaledPm.getWidth();
          const scaledH = scaledPm.getHeight();
          const offsetX = Math.round(placement.x);
          const offsetY = Math.round(placement.y);

          const clipLeft = Math.round(placement.areaX);
          const clipTop = Math.round(placement.areaY);
          const clipRight = Math.min(widthPx, Math.round(placement.areaX + placement.areaW));
          const clipBottom = Math.min(heightPx, Math.round(placement.areaY + placement.areaH));

          for (let sy = 0; sy < scaledH; sy += 1) {
            const dy = offsetY + sy;
            if (dy < clipTop || dy >= clipBottom) continue;
            for (let sx = 0; sx < scaledW; sx += 1) {
              const dx = offsetX + sx;
              if (dx < clipLeft || dx >= clipRight) continue;
              const srcIdx = (sy * scaledW + sx) * 3;
              const dstIdx = (dy * widthPx + dx) * 3;
              dstSamples[dstIdx] = srcSamples[srcIdx];
              dstSamples[dstIdx + 1] = srcSamples[srcIdx + 1];
              dstSamples[dstIdx + 2] = srcSamples[srcIdx + 2];
            }
          }

          const buffer =
            outputImageFormat === 'png'
              ? Buffer.from(canvasPm.asPNG())
              : Buffer.from(canvasPm.asJPEG(Math.min(100, Math.max(50, Number(jpegQuality) || 92))));

          return {
            buffer,
            paper,
            widthPx,
            heightPx,
            sourceWidth: srcW,
            sourceHeight: srcH
          };
        } finally {
          canvasPm.destroy();
        }
      } finally {
        scaledPm.destroy();
      }
    } finally {
      page.destroy();
    }
  } finally {
    cleanup();
  }
}

async function collectImageFiles(dirPath, includeSubfolders, list = []) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  entries.sort((a, b) => naturalCompare(a.name, b.name));
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!includeSubfolders || isIgnoredDir(entry.name)) continue;
      await collectImageFiles(fullPath, true, list);
      continue;
    }
    if (entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      list.push(fullPath);
    }
  }
  return list;
}

async function resolveUniqueFilePath(dirPath, stem, ext, usedSet) {
  let candidate = path.join(dirPath, `${stem}${ext}`);
  let idx = 2;
  while (usedSet.has(candidate.toLowerCase())) {
    candidate = path.join(dirPath, `${stem}_${idx}${ext}`);
    idx += 1;
  }
  // Also avoid clobbering existing files on disk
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

/**
 * Scan either a single image file or a folder of images for printing.
 */
export async function scanPrintTarget(rawTargetPath, options = {}) {
  const cleaned = cleanPathInput(rawTargetPath);
  if (!cleaned) {
    throw new Error('Vui lòng nhập hoặc chọn 1 file ảnh hoặc 1 thư mục chứa ảnh');
  }

  const targetPath = path.resolve(cleaned);
  let stat;
  try {
    stat = await fs.stat(targetPath);
  } catch {
    throw new Error(`Không tìm thấy đường dẫn: ${targetPath}`);
  }

  const includeSubfolders = Boolean(options.includeSubfolders);
  const paperSize = options.paperSize || 'A4';
  const customWidthMm = options.customWidthMm;
  const customHeightMm = options.customHeightMm;
  const orientation = options.orientation || ORIENTATIONS.AUTO;
  const fitMode = Object.values(FIT_MODES).includes(options.fitMode) ? options.fitMode : FIT_MODES.CONTAIN;
  const marginMm = Math.max(0, Math.min(50, Number(options.marginMm) || 0));
  const dpi = Math.min(600, Math.max(72, Number(options.dpi) || 300));
  const outputFormat = Object.values(PRINTER_OUTPUT_FORMATS).includes(options.outputFormat)
    ? options.outputFormat
    : PRINTER_OUTPUT_FORMATS.PDF_COMBINED;
  const outputMode = Object.values(PRINTER_OUTPUT_MODES).includes(options.outputMode)
    ? options.outputMode
    : PRINTER_OUTPUT_MODES.SUBFOLDER;
  const normalizeNames = options.normalizeNames !== false;

  // Validate paper size upfront
  const basePaper = resolvePaperDimensions({
    paperSize,
    customWidthMm,
    customHeightMm,
    orientation
  });

  const isSingleFile = stat.isFile();
  if (!isSingleFile && !stat.isDirectory()) {
    throw new Error('Đường dẫn phải là file ảnh hoặc thư mục');
  }

  let imageFiles = [];
  if (isSingleFile) {
    const ext = path.extname(targetPath).toLowerCase();
    if (!IMAGE_EXTENSIONS.has(ext)) {
      throw new Error(`Định dạng file không hỗ trợ để in: ${ext || '(không có đuôi)'}`);
    }
    imageFiles = [targetPath];
  } else {
    imageFiles = await collectImageFiles(targetPath, includeSubfolders);
  }

  const rootDir = isSingleFile ? path.dirname(targetPath) : targetPath;
  let outputRoot = path.join(rootDir, PRINTER_OUTPUT_FOLDER);
  if (outputMode === PRINTER_OUTPUT_MODES.ALONGSIDE) {
    outputRoot = rootDir;
  } else if (outputMode === PRINTER_OUTPUT_MODES.CUSTOM && cleanPathInput(options.customOutputDir)) {
    outputRoot = path.resolve(cleanPathInput(options.customOutputDir));
  }

  const items = [];
  for (const filePath of imageFiles) {
    const fileName = path.basename(filePath);
    const relativePath = isSingleFile ? fileName : path.relative(rootDir, filePath);
    let fileStat = { size: 0 };
    try {
      fileStat = await fs.stat(filePath);
    } catch {
      // ignore
    }

    try {
      const dims = await inspectImageFile(filePath);
      const paper = resolvePaperDimensions({
        paperSize,
        customWidthMm,
        customHeightMm,
        orientation,
        imageWidth: dims.width,
        imageHeight: dims.height
      });
      const targetPx = computeTargetPaperPixels(paper.widthMm, paper.heightMm, dpi);

      items.push({
        filePath,
        fileName,
        relativePath,
        sizeBytes: fileStat.size,
        sourceWidth: dims.width,
        sourceHeight: dims.height,
        paperId: paper.id,
        paperWidthMm: paper.widthMm,
        paperHeightMm: paper.heightMm,
        targetWidthPx: targetPx.widthPx,
        targetHeightPx: targetPx.heightPx,
        orientationUsed: paper.orientationUsed,
        status: 'ready',
        error: null
      });
    } catch (err) {
      items.push({
        filePath,
        fileName,
        relativePath,
        sizeBytes: fileStat.size,
        sourceWidth: 0,
        sourceHeight: 0,
        paperId: basePaper.id,
        paperWidthMm: basePaper.widthMm,
        paperHeightMm: basePaper.heightMm,
        targetWidthPx: 0,
        targetHeightPx: 0,
        orientationUsed: basePaper.orientationUsed,
        status: 'error',
        error: err.message
      });
    }
  }

  return {
    targetPath,
    inputType: isSingleFile ? 'file' : 'folder',
    rootDir,
    outputRoot,
    outputMode,
    outputFormat,
    paperSize: basePaper.id,
    basePaperWidthMm: basePaper.widthMm,
    basePaperHeightMm: basePaper.heightMm,
    orientation,
    fitMode,
    marginMm,
    dpi,
    normalizeNames,
    totalFiles: items.length,
    readyFiles: items.filter((i) => i.status === 'ready').length,
    errorFiles: items.filter((i) => i.status === 'error').length,
    items
  };
}

function addRenderedImagePageToPdf(pdfDoc, rendered, pageIndex) {
  const img = pdfDoc.addImage(new mupdf.Image(rendered.buffer));
  const resources = pdfDoc.newDictionary();
  const xobj = pdfDoc.newDictionary();
  const imgName = `Im${pageIndex}`;
  xobj.put(imgName, img);
  resources.put('XObject', xobj);

  const wPt = rendered.paper.widthPt;
  const hPt = rendered.paper.heightPt;
  const content = `q ${wPt.toFixed(3)} 0 0 ${hPt.toFixed(3)} 0 0 cm /${imgName} Do Q`;
  const pageObj = pdfDoc.addPage([0, 0, wPt, hPt], 0, resources, content);
  pdfDoc.insertPage(-1, pageObj);
}

/**
 * Execute a print export job (combined PDF, single PDFs, or resized JPG/PNG images).
 */
export async function executePrintExport(scan, chosenItems, options = {}) {
  const {
    onItemStart = null,
    onItemDone = null,
    onItemError = null,
    signal = null
  } = options;

  await ensureDirectory(scan.outputRoot);
  const usedTargets = new Set();
  const paperTag = scan.paperSize === 'custom'
    ? `${scan.basePaperWidthMm}x${scan.basePaperHeightMm}mm`
    : scan.paperSize;

  if (scan.outputFormat === PRINTER_OUTPUT_FORMATS.PDF_COMBINED) {
    const pdfDoc = new mupdf.PDFDocument();
    let writtenCount = 0;
    try {
      for (let idx = 0; idx < chosenItems.length; idx += 1) {
        const item = chosenItems[idx];
        if (signal?.aborted) throw new Error('Đã hủy');
        if (onItemStart) onItemStart(item, idx);
        try {
          const rendered = await renderImageFittedToPaper(item.filePath, {
            paperSize: scan.paperSize,
            customWidthMm: options.customWidthMm ?? scan.basePaperWidthMm,
            customHeightMm: options.customHeightMm ?? scan.basePaperHeightMm,
            orientation: scan.orientation,
            fitMode: scan.fitMode,
            marginMm: scan.marginMm,
            dpi: scan.dpi,
            outputImageFormat: 'jpg',
            signal
          });
          addRenderedImagePageToPdf(pdfDoc, rendered, idx);
          writtenCount += 1;
          if (onItemDone) onItemDone(item, null, 0);
        } catch (err) {
          if (signal?.aborted) throw err;
          if (onItemError) onItemError(item, err);
        }
      }

      if (writtenCount === 0) {
        throw new Error('Không có ảnh nào được xuất thành công');
      }

      const baseName =
        scan.inputType === 'file'
          ? path.parse(chosenItems[0].fileName).name
          : path.basename(scan.rootDir) || 'print_bundle';
      const safeStem = scan.normalizeNames ? sanitizeFilenameStem(baseName) : baseName;
      const outPath = await resolveUniqueFilePath(
        scan.outputRoot,
        `${safeStem}_${paperTag}`,
        '.pdf',
        usedTargets
      );
      const pdfBytes = Buffer.from(pdfDoc.saveToBuffer('compress').asUint8Array());
      await fs.writeFile(outPath, pdfBytes);
      return { outputFiles: [outPath], totalBytesWritten: pdfBytes.length };
    } finally {
      pdfDoc.destroy();
    }
  }

  const outputFiles = [];
  let totalBytesWritten = 0;
  for (let idx = 0; idx < chosenItems.length; idx += 1) {
    const item = chosenItems[idx];
    if (signal?.aborted) throw new Error('Đã hủy');
    if (onItemStart) onItemStart(item, idx);

    try {
      const isPng = scan.outputFormat === PRINTER_OUTPUT_FORMATS.IMAGE_PNG;
      const rendered = await renderImageFittedToPaper(item.filePath, {
        paperSize: scan.paperSize,
        customWidthMm: options.customWidthMm ?? scan.basePaperWidthMm,
        customHeightMm: options.customHeightMm ?? scan.basePaperHeightMm,
        orientation: scan.orientation,
        fitMode: scan.fitMode,
        marginMm: scan.marginMm,
        dpi: scan.dpi,
        outputImageFormat: isPng ? 'png' : 'jpg',
        signal
      });

      const relDir = path.dirname(item.relativePath);
      const outDir =
        relDir && relDir !== '.' ? path.join(scan.outputRoot, relDir) : scan.outputRoot;
      await ensureDirectory(outDir);

      const rawStem = path.parse(item.fileName).name;
      const safeStem = scan.normalizeNames ? sanitizeFilenameStem(rawStem) : rawStem;

      let outPath;
      let bytes;
      if (scan.outputFormat === PRINTER_OUTPUT_FORMATS.PDF_SINGLE) {
        outPath = await resolveUniqueFilePath(outDir, `${safeStem}_${paperTag}`, '.pdf', usedTargets);
        const pdfDoc = new mupdf.PDFDocument();
        try {
          addRenderedImagePageToPdf(pdfDoc, rendered, 0);
          bytes = Buffer.from(pdfDoc.saveToBuffer('compress').asUint8Array());
          await fs.writeFile(outPath, bytes);
        } finally {
          pdfDoc.destroy();
        }
      } else {
        const ext = isPng ? '.png' : '.jpg';
        outPath = await resolveUniqueFilePath(outDir, `${safeStem}_${paperTag}`, ext, usedTargets);
        bytes = rendered.buffer;
        await fs.writeFile(outPath, bytes);
      }

      outputFiles.push(outPath);
      totalBytesWritten += bytes.length;
      if (onItemDone) onItemDone(item, outPath, bytes.length);
    } catch (err) {
      if (signal?.aborted) throw err;
      if (onItemError) onItemError(item, err);
    }
  }

  return { outputFiles, totalBytesWritten };
}

/**
 * Parse `lpstat -p -d` (or `lpstat -l -p -d`) output into a structured printer list.
 */
export function parseCupsPrintersOutput(stdout, acceptingStdout = '', devicesStdout = '') {
  const printers = [];
  const seen = new Set();
  let defaultPrinter = null;
  let currentPrinter = null;

  const acceptingMap = new Map();
  for (const rawLine of String(acceptingStdout || '').split(/\r?\n/)) {
    const m = rawLine.trim().match(/^(\S+)\s+(not\s+)?accepting requests/i);
    if (m) acceptingMap.set(m[1], !m[2]);
  }

  const uriMap = new Map();
  for (const rawLine of String(devicesStdout || '').split(/\r?\n/)) {
    const m = rawLine.trim().match(/^device for\s+(\S+):\s*(.+)$/i);
    if (m) uriMap.set(m[1], m[2].trim());
  }

  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const defMatch = trimmed.match(/^system default destination:\s*(.+)$/i);
    if (defMatch) {
      defaultPrinter = defMatch[1].trim();
      currentPrinter = null;
      continue;
    }

    if (!/^\s/.test(rawLine)) {
      const printerMatch = trimmed.match(/^printer\s+(\S+)\s+(.*)$/i);
      if (printerMatch) {
        const name = printerMatch[1];
        const rest = printerMatch[2] || '';
        const status = /disabled/i.test(rest)
          ? 'disabled'
          : /printing/i.test(rest)
            ? 'printing'
            : 'idle';
        if (!seen.has(name)) {
          seen.add(name);
          currentPrinter = {
            name,
            isDefault: false,
            status,
            accepting: acceptingMap.has(name) ? acceptingMap.get(name) : status !== 'disabled',
            deviceUri: uriMap.get(name) || '',
            alerts: '',
            connected: status !== 'disabled'
          };
          printers.push(currentPrinter);
        }
        continue;
      }
    }

    if (currentPrinter) {
      const alertsMatch = trimmed.match(/^Alerts:\s*(.+)$/i);
      if (alertsMatch) {
        currentPrinter.alerts = alertsMatch[1].trim();
      }
      const connMatch = trimmed.match(/^Connection:\s*(.+)$/i);
      if (connMatch && /none|offline/i.test(connMatch[1])) {
        currentPrinter.connected = false;
      }
    }
  }

  for (const p of printers) {
    const offlineAlert = /offline|unreachable|disconnected|not[- ]connected|paused/i.test(p.alerts);
    p.connected = p.status !== 'disabled' && p.accepting !== false && !offlineAlert;
  }

  if (defaultPrinter) {
    for (const p of printers) {
      if (p.name === defaultPrinter) p.isDefault = true;
    }
  } else if (printers.length > 0) {
    const preferred = printers.find((p) => p.connected) || printers[0];
    preferred.isDefault = true;
    defaultPrinter = preferred.name;
  }

  return { printers, defaultPrinter };
}

/**
 * List printers installed on the current OS (CUPS on Linux/macOS, PowerShell on Windows).
 */
export async function listSystemPrinters() {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          'Get-Printer | Select-Object Name,Default,PrinterStatus,WorkOffline,PortName | ConvertTo-Json -Compress'
        ],
        { timeout: 10000, windowsHide: true }
      );
      const parsed = JSON.parse(stdout.trim() || '[]');
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      const printers = rows
        .filter((r) => r && r.Name)
        .map((r) => {
          const status = String(r.PrinterStatus || 'Normal').toLowerCase();
          const workOffline = Boolean(r.WorkOffline);
          const connected = !workOffline && !/offline|error|notavailable|paused|stopped/i.test(status);
          return {
            name: String(r.Name),
            isDefault: Boolean(r.Default),
            status,
            connected,
            deviceUri: String(r.PortName || '')
          };
        });
      const def =
        printers.find((p) => p.isDefault && p.connected)?.name ||
        printers.find((p) => p.connected)?.name ||
        printers.find((p) => p.isDefault)?.name ||
        printers[0]?.name ||
        null;
      return { supported: true, printers, defaultPrinter: def };
    } catch (err) {
      return { supported: false, printers: [], defaultPrinter: null, error: err.message };
    }
  }

  try {
    const [lpRes, acceptRes, devRes] = await Promise.all([
      execFileAsync('lpstat', ['-l', '-p', '-d'], { timeout: 5000 }),
      execFileAsync('lpstat', ['-a'], { timeout: 5000 }).catch(() => ({ stdout: '' })),
      execFileAsync('lpstat', ['-v'], { timeout: 5000 }).catch(() => ({ stdout: '' }))
    ]);
    const parsed = parseCupsPrintersOutput(lpRes.stdout, acceptRes.stdout, devRes.stdout);
    return { supported: true, ...parsed };
  } catch (err) {
    return { supported: false, printers: [], defaultPrinter: null, error: err.message };
  }
}

export function formatCupsMediaOption(paperSize, widthMm, heightMm) {
  const id = String(paperSize || '').toUpperCase();
  if (/^(A[4-7]|B[0-9]|B10)$/.test(id)) {
    return id;
  }
  return `Custom.${widthMm}x${heightMm}mm`;
}

/**
 * Render selected images to a print-ready PDF and send directly to the chosen OS printer.
 */
export async function printDirectToOsPrinter(scan, chosenItems, options = {}) {
  const printerName = String(options.printerName || '').trim();
  if (!printerName) {
    throw new Error('Vui lòng chọn máy in trước khi in');
  }
  if (!chosenItems || chosenItems.length === 0) {
    throw new Error('Không có ảnh hợp lệ nào được chọn để in');
  }

  const copies = Math.min(99, Math.max(1, Math.round(Number(options.copies) || 1)));
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-print-spool-'));

  try {
    const tempScan = {
      ...scan,
      outputRoot: tmpDir,
      outputFormat: PRINTER_OUTPUT_FORMATS.PDF_COMBINED
    };
    const { outputFiles } = await executePrintExport(tempScan, chosenItems, {
      customWidthMm: options.customWidthMm ?? scan.basePaperWidthMm,
      customHeightMm: options.customHeightMm ?? scan.basePaperHeightMm,
      signal: options.signal
    });

    const pdfPath = outputFiles[0];
    if (!pdfPath) {
      throw new Error('Không tạo được file PDF để gửi tới máy in');
    }

    if (process.platform === 'win32') {
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `Start-Process -FilePath '${pdfPath.replace(/'/g, "''")}' -Verb PrintTo -ArgumentList '${printerName.replace(/'/g, "''")}' -Wait`
        ],
        { timeout: 30000, windowsHide: true }
      );
      return { printerName, copies, pageCount: chosenItems.length, spoolMessage: 'Đã gửi lệnh in tới Windows Print Spooler' };
    }

    const mediaOpt = formatCupsMediaOption(
      scan.paperSize,
      scan.basePaperWidthMm,
      scan.basePaperHeightMm
    );
    const { stdout } = await execFileAsync(
      'lp',
      ['-d', printerName, '-n', String(copies), '-o', `media=${mediaOpt}`, pdfPath],
      { timeout: 30000 }
    );
    return {
      printerName,
      copies,
      pageCount: chosenItems.length,
      spoolMessage: (stdout || '').trim() || `Đã gửi ${chosenItems.length} trang tới ${printerName}`
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
