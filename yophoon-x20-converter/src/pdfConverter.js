import fs from 'node:fs/promises';
import path from 'node:path';
import * as mupdf from 'mupdf';
import { cleanPathInput, ensureDirectory, sanitizeFilenameStem } from './config.js';
import { PAD_MODES, computePaddingWidth, padNumbersInName } from './mangaRenamer.js';

export const PDF_OUTPUT_FOLDER = 'pdf_images';

export const PDF_OUTPUT_MODES = {
  ALONGSIDE: 'alongside',
  SUBFOLDER: 'subfolder',
  CUSTOM: 'custom'
};

export function computePdfPagePadWidth(pageCount, padMode = PAD_MODES.AUTO) {
  if (padMode === PAD_MODES.FIXED_2) return 2;
  if (padMode === PAD_MODES.FIXED_3) return 3;
  if (padMode === PAD_MODES.FIXED_4) return 4;
  if (padMode === PAD_MODES.FIXED_5) return 5;
  return Math.max(2, String(Math.max(1, pageCount)).length);
}

export function formatPdfPageFileName(pageNumber, padWidth, imageFormat = 'jpg') {
  const ext = imageFormat === 'png' ? 'png' : 'jpg';
  return `${String(pageNumber).padStart(padWidth, '0')}.${ext}`;
}

function isIgnoredDir(name) {
  return (
    name.startsWith('.') ||
    name.startsWith('$') ||
    name === PDF_OUTPUT_FOLDER ||
    name === 'node_modules' ||
    name === 'System Volume Information'
  );
}

async function collectPdfFiles(dirPath, includeSubfolders, list = []) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!includeSubfolders || isIgnoredDir(entry.name)) continue;
      await collectPdfFiles(fullPath, true, list);
      continue;
    }
    if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.pdf') {
      list.push(fullPath);
    }
  }
  return list;
}

/**
 * Open a PDF file briefly via MuPDF to read page count and password status.
 */
export async function inspectPdfFile(pdfPath) {
  const buffer = await fs.readFile(pdfPath);
  const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
  try {
    const needsPassword = doc.needsPassword();
    if (needsPassword) {
      return { pageCount: 0, needsPassword: true };
    }
    return {
      pageCount: doc.countPages(),
      needsPassword: false
    };
  } finally {
    doc.destroy();
  }
}

/**
 * Scan a PDF file or a folder containing PDF files and build ordered image export plan.
 */
export async function scanPdfTarget(rawTargetPath, options = {}) {
  const cleaned = cleanPathInput(rawTargetPath);
  if (!cleaned) {
    throw new Error('Vui lòng nhập hoặc chọn file PDF hoặc thư mục chứa file PDF');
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
  const normalizeNames = options.normalizeNames !== false;
  const outputMode = Object.values(PDF_OUTPUT_MODES).includes(options.outputMode)
    ? options.outputMode
    : PDF_OUTPUT_MODES.ALONGSIDE;

  let rootDir;
  let pdfFiles = [];

  if (stat.isFile()) {
    if (path.extname(targetPath).toLowerCase() !== '.pdf') {
      throw new Error('File đã chọn không phải định dạng .pdf');
    }
    rootDir = path.dirname(targetPath);
    pdfFiles = [targetPath];
  } else if (stat.isDirectory()) {
    rootDir = targetPath;
    pdfFiles = await collectPdfFiles(targetPath, includeSubfolders);
    pdfFiles.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  } else {
    throw new Error('Đường dẫn không hợp lệ');
  }

  // Group sibling PDFs by parent directory to pad folder names consistently (e.g. Tap 1..10 -> Tap 01..10)
  const stemsByDir = new Map();
  for (const fp of pdfFiles) {
    const dir = path.dirname(fp);
    if (!stemsByDir.has(dir)) stemsByDir.set(dir, []);
    stemsByDir.get(dir).push(path.parse(fp).name);
  }

  const folderPadByDir = new Map();
  for (const [dir, stems] of stemsByDir.entries()) {
    folderPadByDir.set(dir, computePaddingWidth(stems, PAD_MODES.AUTO));
  }

  const customDir = cleanPathInput(options.customOutputDir);
  if (outputMode === PDF_OUTPUT_MODES.CUSTOM && !customDir) {
    throw new Error('Vui lòng chọn thư mục đích để lưu ảnh khi chọn chế độ thư mục tùy chọn');
  }

  const resolvedCustomDir = customDir ? path.resolve(customDir) : null;
  const usedOutputDirs = new Set();
  const items = [];

  for (const filePath of pdfFiles) {
    const fileStat = await fs.stat(filePath);
    const parsed = path.parse(filePath);
    const relPath = path.relative(rootDir, filePath);
    const folderPadWidth = folderPadByDir.get(parsed.dir) || 2;

    let cleanFolderStem = normalizeNames ? sanitizeFilenameStem(parsed.name) : parsed.name;
    cleanFolderStem = padNumbersInName(cleanFolderStem, folderPadWidth, false);

    let baseParent;
    if (outputMode === PDF_OUTPUT_MODES.CUSTOM) {
      const relDir = path.relative(rootDir, parsed.dir);
      baseParent = path.join(resolvedCustomDir, relDir);
    } else if (outputMode === PDF_OUTPUT_MODES.SUBFOLDER) {
      const relDir = path.relative(rootDir, parsed.dir);
      baseParent = path.join(rootDir, PDF_OUTPUT_FOLDER, relDir);
    } else {
      baseParent = parsed.dir;
    }

    let outputFolder = path.join(baseParent, cleanFolderStem);
    let suffix = 1;
    while (usedOutputDirs.has(outputFolder.toLowerCase())) {
      outputFolder = path.join(baseParent, `${cleanFolderStem}_${suffix}`);
      suffix += 1;
    }
    usedOutputDirs.add(outputFolder.toLowerCase());

    let pageCount = 0;
    let error = null;
    try {
      const info = await inspectPdfFile(filePath);
      if (info.needsPassword) {
        error = 'File PDF có mật khẩu bảo vệ';
      } else if (info.pageCount <= 0) {
        error = 'File PDF không có trang nào';
      } else {
        pageCount = info.pageCount;
      }
    } catch (err) {
      error = `Không đọc được file PDF (${err.message})`;
    }

    const pagePadWidth = computePdfPagePadWidth(pageCount, padMode);
    const firstFile = pageCount > 0 ? formatPdfPageFileName(1, pagePadWidth, imageFormat) : null;
    const lastFile = pageCount > 0 ? formatPdfPageFileName(pageCount, pagePadWidth, imageFormat) : null;

    items.push({
      filePath,
      fileName: parsed.base,
      relativePath: relPath,
      sizeBytes: fileStat.size,
      pageCount,
      pagePadWidth,
      outputFolder,
      outputRelativeFolder: path.relative(
        outputMode === PDF_OUTPUT_MODES.CUSTOM ? resolvedCustomDir : rootDir,
        outputFolder
      ) || path.basename(outputFolder),
      sampleRange: firstFile && lastFile ? `${firstFile} … ${lastFile}` : null,
      status: error ? 'error' : 'ready',
      error
    });
  }

  const readyItems = items.filter((i) => i.status === 'ready');
  const totalPages = readyItems.reduce((sum, i) => sum + i.pageCount, 0);

  return {
    targetPath,
    rootDir,
    isSingleFile: stat.isFile(),
    outputRoot:
      outputMode === PDF_OUTPUT_MODES.CUSTOM
        ? resolvedCustomDir
        : outputMode === PDF_OUTPUT_MODES.SUBFOLDER
          ? path.join(rootDir, PDF_OUTPUT_FOLDER)
          : rootDir,
    padMode,
    imageFormat,
    outputMode,
    summary: {
      totalPdfs: items.length,
      readyPdfs: readyItems.length,
      errorPdfs: items.length - readyItems.length,
      totalPages
    },
    items
  };
}

/**
 * Render all pages of a PDF file into sequentially padded image files inside outputFolder.
 */
export async function convertPdfToImages(pdfItem, options = {}, onProgress = () => {}) {
  const dpi = Math.min(400, Math.max(72, Number(options.dpi) || 150));
  const jpegQuality = Math.min(100, Math.max(40, Number(options.jpegQuality) || 88));
  const imageFormat = options.imageFormat === 'png' ? 'png' : 'jpg';
  const scale = dpi / 72;
  const matrix = mupdf.Matrix.scale(scale, scale);

  const buffer = await fs.readFile(pdfItem.filePath);
  const doc = mupdf.Document.openDocument(buffer, 'application/pdf');

  try {
    if (doc.needsPassword()) {
      throw new Error('File PDF có mật khẩu bảo vệ');
    }

    const totalPages = doc.countPages();
    if (totalPages <= 0) {
      throw new Error('File PDF không có trang nào');
    }

    const padWidth = computePdfPagePadWidth(totalPages, options.padMode);
    await ensureDirectory(pdfItem.outputFolder);

    let totalBytesWritten = 0;

    for (let i = 0; i < totalPages; i += 1) {
      if (options.signal?.aborted) {
        throw new Error('Tiến trình đã bị hủy');
      }

      const page = doc.loadPage(i);
      let pix = null;
      let encoded;
      try {
        pix = page.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false, true);
        encoded = imageFormat === 'png' ? pix.asPNG() : pix.asJPEG(jpegQuality, false);
      } finally {
        pix?.destroy();
        page.destroy();
      }

      const fileName = formatPdfPageFileName(i + 1, padWidth, imageFormat);
      const outPath = path.join(pdfItem.outputFolder, fileName);
      await fs.writeFile(outPath, encoded);
      totalBytesWritten += encoded.byteLength;

      const percent = Math.round(((i + 1) / totalPages) * 100);
      onProgress({
        currentPage: i + 1,
        totalPages,
        percent,
        lastFileName: fileName
      });

      // Yield briefly to keep HTTP server & SSE stream responsive on multi-hundred page PDFs
      await new Promise((resolve) => setImmediate(resolve));
    }

    return {
      outputFolder: pdfItem.outputFolder,
      totalPages,
      padWidth,
      totalBytesWritten
    };
  } finally {
    doc.destroy();
  }
}
