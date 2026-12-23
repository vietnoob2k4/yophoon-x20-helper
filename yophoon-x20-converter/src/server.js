import { telegramAccount } from './telegramAccount.js';
import { checkWarpProxy } from './downloadProxy.js';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { comicJobManager } from './comicJobs.js';
import { scanCompressTarget } from './compressor.js';
import { compressorJobManager } from './compressorJobs.js';
import { scanComicTarget } from './comicConverter.js';
import { DEFAULT_PORT, PROFILES, cleanPathInput } from './config.js';
import {
  classifyMediaExt,
  deleteDuplicateFiles,
  scanDuplicates
} from './duplicateFinder.js';
import { checkTooling } from './ffmpeg.js';
import { gdriveJobManager } from './gdriveJobs.js';
import {
  checkRcloneTooling,
  connectGoogleDriveRemote,
  listRcloneFolders,
  listRcloneRemotes
} from './gdriveSync.js';
import { jobManager } from './jobs.js';
import { AUDIO_EXTENSIONS, inspectAudioSummary, inspectImageSummary, inspectVideoSummary, scanMergeAudioFolder, scanMergeFolder, scanSlideshowFolder } from './videoTools.js';
import { VIDEO_EXTENSIONS } from './config.js';
import { videoToolJobManager } from './videoToolJobs.js';
import { executeMangaRename, scanMangaFolder } from './mangaRenamer.js';
import { scanPdfTarget } from './pdfConverter.js';
import { pdfJobManager } from './pdfJobs.js';
import {
  listSystemPrinters,
  printDirectToOsPrinter,
  renderImageFittedToPaper,
  scanPrintTarget
} from './printerConverter.js';
import { printerJobManager } from './printerJobs.js';
import { IMAGE_EXTENSIONS } from './imageCompatibility.js';
import { browseDirectory, scanFolder } from './scanner.js';
import { checkSocialTooling, extractBrowserCookiesToFile } from './socialDownloader.js';
import { deleteFailedDownload, getHistoryPaths, readFailedDownloads } from './downloadHistory.js';
import { socialJobManager } from './socialJobs.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

async function readJsonBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Dữ liệu gửi lên quá lớn'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON không hợp lệ'));
      }
    });
    req.on('error', reject);
  });
}

function openUrlInBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function openFolderInExplorer(targetPath) {
  const resolved = path.resolve(cleanPathInput(targetPath));
  const stat = await fs.stat(resolved);
  if (!stat.isDirectory()) {
    throw new Error('Thư mục không tồn tại');
  }

  if (process.platform === 'win32') {
    spawn('explorer.exe', [resolved], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [resolved], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [resolved], { detached: true, stdio: 'ignore' }).unref();
  }
}

function handleJobLifecycle(req, res, manager, jobId, action) {
  const job = manager.getJob(jobId);
  if (!job) {
    return sendJson(res, 404, { error: 'Không tìm thấy tiến trình chuyển đổi' });
  }

  if (req.method === 'GET' && !action) {
    return sendJson(res, 200, manager.serializeJob(job));
  }

  if (req.method === 'POST' && action === 'cancel') {
    return sendJson(res, 200, manager.cancelJob(jobId));
  }

  if (req.method === 'GET' && action === 'events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });

    const sendEvent = (event, data) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('job_update', manager.serializeJob(job));

    if (job.status !== 'running' && job.status !== 'cancelling') {
      sendEvent('job_done', manager.serializeJob(job));
      res.end();
      return;
    }

    const listener = ({ event, data }) => {
      sendEvent(event, data);
      if (event === 'job_done') {
        cleanup();
        res.end();
      }
    };

    const heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    const cleanup = () => {
      clearInterval(heartbeat);
      job.emitter.off('message', listener);
    };

    job.emitter.on('message', listener);
    req.on('close', cleanup);
    return;
  }

  return sendJson(res, 405, { error: 'Phương thức không được hỗ trợ' });
}

// Account actions are served only to this local app, never a third-party origin.
function assertTelegramLocalRequest(req) {
  const host = req.headers.host || '';
  const allowedHosts = new Set([`127.0.0.1:${req.socket.localPort}`, `localhost:${req.socket.localPort}`, `[::1]:${req.socket.localPort}`]);
  if (!allowedHosts.has(host) || (req.headers.origin && req.headers.origin !== `http://${host}`) || req.headers['sec-fetch-site'] === 'cross-site') {
    throw new Error('Yêu cầu tài khoản Telegram phải đến từ trang ứng dụng cục bộ.');
  }
  if (req.method === 'POST' && !String(req.headers['content-type'] || '').startsWith('application/json')) throw new Error('Yêu cầu Telegram cần JSON.');
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  if (pathname.startsWith('/api/telegram/')) {
    assertTelegramLocalRequest(req);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET' && pathname === '/api/telegram/status') return sendJson(res, 200, telegramAccount.status());
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      if (pathname === '/api/telegram/login') return sendJson(res, 200, await telegramAccount.begin(body));
      if (pathname === '/api/telegram/verify') return sendJson(res, 200, await telegramAccount.submit(body));
      if (pathname === '/api/telegram/logout') return sendJson(res, 200, await telegramAccount.logout());
      if (pathname === '/api/telegram/dialogs') {
        try { return sendJson(res, 200, await telegramAccount.dialogs(body)); }
        catch { throw new Error('Không đọc được danh sách nhóm/kênh. Kiểm tra đăng nhập và thiết lập proxy.'); }
      }
    }
    return sendJson(res, 404, { error: 'Không có chức năng Telegram này.' });
  }

  if (req.method === 'GET' && pathname === '/api/health') {
    const [tooling, socialTooling, gdriveTooling] = await Promise.all([
      checkTooling(),
      checkSocialTooling(),
      checkRcloneTooling()
    ]);
    return sendJson(res, 200, {
      ok: true,
      tooling,
      socialTooling,
      gdriveTooling,
      downloadHistoryFile: getHistoryPaths().historyFile,
      profiles: Object.values(PROFILES)
    });
  }

  if (req.method === 'GET' && pathname === '/api/browse') {
    const target = urlObj.searchParams.get('path') || '';
    const extParam = urlObj.searchParams.get('ext') || '';
    const extensions = extParam
      ? extParam.split(',').map((s) => s.trim()).filter(Boolean)
      : null;
    const result = await browseDirectory(target, { extensions });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/scan') {
    const body = await readJsonBody(req);
    const tooling = await checkTooling();
    if (!tooling.ready) {
      return sendJson(res, 500, {
        error: 'Chưa tìm thấy FFmpeg / FFprobe trên máy. Vui lòng cài FFmpeg và thêm vào PATH.'
      });
    }

    const result = await scanFolder(body.folderPath, {
      profileId: body.profileId,
      splitParts: body.splitParts,
      outputMode: body.outputMode,
      includeSubfolders: Boolean(body.includeSubfolders),
      normalizeNames: body.normalizeNames !== false,
      strictAsciiNames: Boolean(body.strictAsciiNames)
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/convert') {
    const body = await readJsonBody(req);
    const job = jobManager.startJob({
      folderPath: body.folderPath,
      filePaths: body.filePaths,
      profileId: body.profileId,
      splitParts: body.splitParts,
      outputMode: body.outputMode,
      normalizeNames: body.normalizeNames !== false
    });
    return sendJson(res, 202, job);
  }

  const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (jobMatch) {
    return handleJobLifecycle(
      req,
      res,
      jobManager,
      decodeURIComponent(jobMatch[1]),
      jobMatch[2]
    );
  }

  if (req.method === 'GET' && pathname === '/api/video-tools/media') {
    const rawPath = urlObj.searchParams.get('path') || '';
    const resolved = path.resolve(cleanPathInput(rawPath));
    const ext = path.extname(resolved).toLowerCase();
    if (!VIDEO_EXTENSIONS.has(ext) && !AUDIO_EXTENSIONS.has(ext)) {
      return sendJson(res, 403, { error: 'Chỉ hỗ trợ xem trước file video hoặc âm thanh' });
    }
    const stat = await fs.stat(resolved).catch(() => null);
    if (!stat || !stat.isFile()) {
      return sendJson(res, 404, { error: 'Không tìm thấy file' });
    }
    const mediaMime = {
      '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime',
      '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
      '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
      '.wav': 'audio/wav', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/opus'
    };
    const contentType = mediaMime[ext] || 'application/octet-stream';
    const total = stat.size;
    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const m = rangeHeader.match(/bytes=(\d*)-(\d*)/);
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
        if (start >= total || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': contentType
        });
        createReadStream(resolved, { start, end }).pipe(res);
        return;
      }
    }
    res.writeHead(200, {
      'Content-Length': total,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType
    });
    createReadStream(resolved).pipe(res);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/inspect') {
    const body = await readJsonBody(req);
    const info = await inspectVideoSummary(body.filePath);
    return sendJson(res, 200, info);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/scan-merge') {
    const body = await readJsonBody(req);
    const result = await scanMergeFolder(body.folderPath, Boolean(body.includeSubfolders));
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/split') {
    const body = await readJsonBody(req);
    const tooling = await checkTooling();
    if (!tooling.ready) {
      return sendJson(res, 500, {
        error: 'Chưa tìm thấy FFmpeg / FFprobe trên máy. Vui lòng cài FFmpeg và thêm vào PATH.'
      });
    }
    const job = videoToolJobManager.startSplitJob({
      filePath: body.filePath,
      partsCount: body.partsCount,
      customRanges: body.customRanges,
      speed: body.speed,
      outputDir: body.outputDir,
      fastCopy: Boolean(body.fastCopy)
    });
    return sendJson(res, 202, job);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/merge') {
    const body = await readJsonBody(req);
    const tooling = await checkTooling();
    if (!tooling.ready) {
      return sendJson(res, 500, {
        error: 'Chưa tìm thấy FFmpeg / FFprobe trên máy. Vui lòng cài FFmpeg và thêm vào PATH.'
      });
    }
    const job = videoToolJobManager.startMergeJob({
      filePaths: body.filePaths,
      outputDir: body.outputDir,
      outputName: body.outputName
    });
    return sendJson(res, 202, job);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/inspect-audio') {
    const body = await readJsonBody(req);
    const info = await inspectAudioSummary(body.filePath);
    return sendJson(res, 200, info);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/scan-merge-audio') {
    const body = await readJsonBody(req);
    const result = await scanMergeAudioFolder(body.folderPath, Boolean(body.includeSubfolders));
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/split-audio') {
    const body = await readJsonBody(req);
    const tooling = await checkTooling();
    if (!tooling.ready) {
      return sendJson(res, 500, {
        error: 'Chưa tìm thấy FFmpeg / FFprobe trên máy. Vui lòng cài FFmpeg và thêm vào PATH.'
      });
    }
    const job = videoToolJobManager.startAudioSplitJob({
      filePath: body.filePath,
      partsCount: body.partsCount,
      customRanges: body.customRanges,
      speed: body.speed,
      outputDir: body.outputDir,
      outputFormat: body.outputFormat,
      fastCopy: Boolean(body.fastCopy)
    });
    return sendJson(res, 202, job);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/merge-audio') {
    const body = await readJsonBody(req);
    const tooling = await checkTooling();
    if (!tooling.ready) {
      return sendJson(res, 500, {
        error: 'Chưa tìm thấy FFmpeg / FFprobe trên máy. Vui lòng cài FFmpeg và thêm vào PATH.'
      });
    }
    const job = videoToolJobManager.startAudioMergeJob({
      filePaths: body.filePaths,
      outputDir: body.outputDir,
      outputName: body.outputName,
      outputFormat: body.outputFormat
    });
    return sendJson(res, 202, job);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/inspect-image') {
    const body = await readJsonBody(req);
    const info = await inspectImageSummary(body.filePath);
    return sendJson(res, 200, info);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/scan-slideshow') {
    const body = await readJsonBody(req);
    const result = await scanSlideshowFolder(body.folderPath, Boolean(body.includeSubfolders));
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/slideshow') {
    const body = await readJsonBody(req);
    const tooling = await checkTooling();
    if (!tooling.ready) {
      return sendJson(res, 500, {
        error: 'Chưa tìm thấy FFmpeg / FFprobe trên máy. Vui lòng cài FFmpeg và thêm vào PATH.'
      });
    }
    const job = videoToolJobManager.startSlideshowJob({
      imagePaths: body.imagePaths,
      secondsPerImage: body.secondsPerImage,
      transitionSeconds: body.transitionSeconds,
      resolution: body.resolution,
      audioPath: body.audioPath,
      outputDir: body.outputDir,
      outputName: body.outputName
    });
    return sendJson(res, 202, job);
  }

  if (req.method === 'POST' && pathname === '/api/video-tools/speed') {
    const body = await readJsonBody(req);
    const tooling = await checkTooling();
    if (!tooling.ready) {
      return sendJson(res, 500, {
        error: 'Chưa tìm thấy FFmpeg / FFprobe trên máy. Vui lòng cài FFmpeg và thêm vào PATH.'
      });
    }
    const job = videoToolJobManager.startSpeedJob({
      filePath: body.filePath,
      speed: body.speed,
      outputDir: body.outputDir,
      outputFormat: body.outputFormat
    });
    return sendJson(res, 202, job);
  }

  const videoToolMatch = pathname.match(/^\/api\/video-tools\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (videoToolMatch) {
    return handleJobLifecycle(
      req,
      res,
      videoToolJobManager,
      decodeURIComponent(videoToolMatch[1]),
      videoToolMatch[2]
    );
  }

  if (req.method === 'POST' && pathname === '/api/compress/scan') {
    const body = await readJsonBody(req);
    const result = await scanCompressTarget(body.targetPath, {
      includeSubfolders: Boolean(body.includeSubfolders),
      mediaFilter: body.mediaFilter || 'all',
      outputMode: body.outputMode,
      customOutputDir: body.customOutputDir
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/compress/start') {
    const body = await readJsonBody(req);
    const tooling = await checkTooling();
    if (!tooling.ready) {
      return sendJson(res, 500, {
        error: 'Chưa tìm thấy FFmpeg / FFprobe trên máy. Vui lòng cài FFmpeg và thêm vào PATH.'
      });
    }
    const job = await compressorJobManager.startJob({
      targetPath: body.targetPath,
      filePaths: body.filePaths,
      includeSubfolders: Boolean(body.includeSubfolders),
      mediaFilter: body.mediaFilter || 'all',
      outputMode: body.outputMode,
      customOutputDir: body.customOutputDir,
      videoMode: body.videoMode,
      targetSizeMb: body.targetSizeMb,
      videoMaxHeight: body.videoMaxHeight,
      imageQuality: body.imageQuality,
      imageFormat: body.imageFormat,
      imageMaxSide: body.imageMaxSide,
      normalizeNames: body.normalizeNames !== false
    });
    return sendJson(res, 202, job);
  }

  const compressJobMatch = pathname.match(/^\/api\/compress\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (compressJobMatch) {
    return handleJobLifecycle(
      req,
      res,
      compressorJobManager,
      decodeURIComponent(compressJobMatch[1]),
      compressJobMatch[2]
    );
  }

  if (req.method === 'POST' && pathname === '/api/pdf/scan') {
    const body = await readJsonBody(req);
    const result = await scanPdfTarget(body.targetPath, {
      includeSubfolders: body.includeSubfolders !== false,
      padMode: body.padMode,
      deviceId: body.deviceId,
      imageFormat: body.imageFormat,
      normalizeNames: body.normalizeNames !== false,
      outputMode: body.outputMode,
      customOutputDir: body.customOutputDir
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/pdf/convert') {
    const body = await readJsonBody(req);
    const job = await pdfJobManager.startJob({
      targetPath: body.targetPath,
      filePaths: body.filePaths,
      includeSubfolders: body.includeSubfolders !== false,
      padMode: body.padMode,
      deviceId: body.deviceId,
      imageFormat: body.imageFormat,
      dpi: body.dpi,
      jpegQuality: body.jpegQuality,
      normalizeNames: body.normalizeNames !== false,
      outputMode: body.outputMode,
      customOutputDir: body.customOutputDir
    });
    return sendJson(res, 202, job);
  }

  const pdfJobMatch = pathname.match(/^\/api\/pdf\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (pdfJobMatch) {
    return handleJobLifecycle(
      req,
      res,
      pdfJobManager,
      decodeURIComponent(pdfJobMatch[1]),
      pdfJobMatch[2]
    );
  }

  if (req.method === 'GET' && pathname === '/api/printer/printers') {
    const result = await listSystemPrinters();
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/printer/print') {
    const body = await readJsonBody(req);
    const scan = await scanPrintTarget(body.targetPath, {
      includeSubfolders: Boolean(body.includeSubfolders),
      paperSize: body.paperSize,
      customWidthMm: body.customWidthMm,
      customHeightMm: body.customHeightMm,
      orientation: body.orientation,
      fitMode: body.fitMode,
      marginMm: body.marginMm,
      dpi: body.dpi,
      normalizeNames: body.normalizeNames !== false
    });
    const selectedSet = Array.isArray(body.filePaths)
      ? new Set(body.filePaths.map((p) => path.resolve(cleanPathInput(p))))
      : null;
    const chosenItems = scan.items.filter(
      (item) => item.status === 'ready' && (!selectedSet || selectedSet.has(path.resolve(item.filePath)))
    );
    const result = await printDirectToOsPrinter(scan, chosenItems, {
      printerName: body.printerName,
      copies: body.copies,
      customWidthMm: body.customWidthMm,
      customHeightMm: body.customHeightMm
    });
    return sendJson(res, 200, { ok: true, ...result });
  }

  if (req.method === 'POST' && pathname === '/api/printer/scan') {
    const body = await readJsonBody(req);
    const result = await scanPrintTarget(body.targetPath, {
      includeSubfolders: Boolean(body.includeSubfolders),
      paperSize: body.paperSize,
      customWidthMm: body.customWidthMm,
      customHeightMm: body.customHeightMm,
      orientation: body.orientation,
      fitMode: body.fitMode,
      marginMm: body.marginMm,
      dpi: body.dpi,
      outputFormat: body.outputFormat,
      outputMode: body.outputMode,
      customOutputDir: body.customOutputDir,
      normalizeNames: body.normalizeNames !== false
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/printer/convert') {
    const body = await readJsonBody(req);
    const job = await printerJobManager.startJob({
      targetPath: body.targetPath,
      filePaths: body.filePaths,
      includeSubfolders: Boolean(body.includeSubfolders),
      paperSize: body.paperSize,
      customWidthMm: body.customWidthMm,
      customHeightMm: body.customHeightMm,
      orientation: body.orientation,
      fitMode: body.fitMode,
      marginMm: body.marginMm,
      dpi: body.dpi,
      outputFormat: body.outputFormat,
      outputMode: body.outputMode,
      customOutputDir: body.customOutputDir,
      normalizeNames: body.normalizeNames !== false
    });
    return sendJson(res, 202, job);
  }

  const printerJobMatch = pathname.match(/^\/api\/printer\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (printerJobMatch) {
    return handleJobLifecycle(
      req,
      res,
      printerJobManager,
      decodeURIComponent(printerJobMatch[1]),
      printerJobMatch[2]
    );
  }

  if (req.method === 'GET' && pathname === '/api/printer/preview') {
    const rawPath = urlObj.searchParams.get('path') || '';
    const resolved = path.resolve(cleanPathInput(rawPath));
    const ext = path.extname(resolved).toLowerCase();
    if (!IMAGE_EXTENSIONS.has(ext)) {
      return sendJson(res, 403, { error: 'Chỉ hỗ trợ xem trước file ảnh' });
    }
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      return sendJson(res, 404, { error: 'Không tìm thấy file' });
    }
    const rendered = await renderImageFittedToPaper(resolved, {
      paperSize: urlObj.searchParams.get('paperSize') || 'A4',
      customWidthMm: urlObj.searchParams.get('customWidthMm'),
      customHeightMm: urlObj.searchParams.get('customHeightMm'),
      orientation: urlObj.searchParams.get('orientation') || 'auto',
      fitMode: urlObj.searchParams.get('fitMode') || 'contain',
      marginMm: urlObj.searchParams.get('marginMm') || 0,
      dpi: Number(urlObj.searchParams.get('dpi')) || 150,
      outputImageFormat: 'jpg',
      jpegQuality: 90
    });
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'no-store'
    });
    res.end(rendered.buffer);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/comic/scan') {
    const body = await readJsonBody(req);
    const result = await scanComicTarget(body.targetPath, {
      includeSubfolders: body.includeSubfolders !== false,
      padMode: body.padMode,
      deviceId: body.deviceId,
      imageFormat: body.imageFormat,
      optimizeMode: body.optimizeMode,
      splitDoublePages: Boolean(body.splitDoublePages),
      splitDirection: body.splitDirection,
      jpegQuality: body.jpegQuality,
      normalizeNames: body.normalizeNames !== false,
      outputMode: body.outputMode,
      customOutputDir: body.customOutputDir
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/comic/convert') {
    const body = await readJsonBody(req);
    const job = await comicJobManager.startJob({
      targetPath: body.targetPath,
      filePaths: body.filePaths,
      includeSubfolders: body.includeSubfolders !== false,
      padMode: body.padMode,
      deviceId: body.deviceId,
      imageFormat: body.imageFormat,
      optimizeMode: body.optimizeMode,
      splitDoublePages: Boolean(body.splitDoublePages),
      splitDirection: body.splitDirection,
      jpegQuality: body.jpegQuality,
      normalizeNames: body.normalizeNames !== false,
      outputMode: body.outputMode,
      customOutputDir: body.customOutputDir
    });
    return sendJson(res, 202, job);
  }

  const comicJobMatch = pathname.match(/^\/api\/comic\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (comicJobMatch) {
    return handleJobLifecycle(
      req,
      res,
      comicJobManager,
      decodeURIComponent(comicJobMatch[1]),
      comicJobMatch[2]
    );
  }

  if (req.method === 'POST' && pathname === '/api/proxy/check') {
    const body = await readJsonBody(req);
    return sendJson(res, 200, await checkWarpProxy(body));
  }

  if (req.method === 'POST' && pathname === '/api/social/check-browser-cookies') {
    assertTelegramLocalRequest(req);
    const body = await readJsonBody(req);
    const result = await extractBrowserCookiesToFile(body.cookieBrowser);
    await fs.unlink(result.tempCookieFile).catch(() => {});
    return sendJson(res, 200, {
      ok: true,
      cookieCount: result.cookieCount,
      undecryptedCount: result.undecryptedCount,
      warning: result.warning
    });
  }

  if (req.method === 'GET' && pathname === '/api/social/failed') {
    assertTelegramLocalRequest(req);
    const { failedFile } = getHistoryPaths();
    const data = await readFailedDownloads(failedFile);
    return sendJson(res, 200, {
      ok: true,
      failedFile,
      entries: data.entries
    });
  }

  if (req.method === 'POST' && pathname === '/api/social/failed/delete') {
    assertTelegramLocalRequest(req);
    const body = await readJsonBody(req);
    await deleteFailedDownload({
      id: body.id || null,
      all: Boolean(body.all)
    });
    const { failedFile } = getHistoryPaths();
    const data = await readFailedDownloads(failedFile);
    return sendJson(res, 200, {
      ok: true,
      entries: data.entries
    });
  }

  if (req.method === 'POST' && pathname === '/api/social/download') {
    assertTelegramLocalRequest(req);
    const body = await readJsonBody(req);
    const job = await socialJobManager.startJob({
      urlsText: body.urlsText,
      proxyEnabled: body.proxyEnabled === true,
      proxyUrl: body.proxyUrl,
      deviceId: body.deviceId,
      outputDir: body.outputDir,
      mediaType: body.mediaType,
      audioFormat: body.audioFormat,
      maxItems: body.maxItems,
      concurrency: body.concurrency,
      cookieMode: body.cookieMode,
      cookieBrowser: body.cookieBrowser,
      cookieFile: body.cookieFile,
      cookieText: body.cookieText,
      allowArchive: false,
      convertForX20: body.convertForX20 === true,
      telegramUseAccount: body.telegramUseAccount === true,
      skipDuplicates: body.skipDuplicates !== false,
      convertToJpg: Boolean(body.convertToJpg)
    });
    return sendJson(res, 202, job);
  }

  if (req.method === 'POST' && pathname === '/api/vault/download') {
    const body = await readJsonBody(req);
    const job = await socialJobManager.startJob({
      urlsText: body.urlsText,
      proxyEnabled: body.proxyEnabled === true,
      proxyUrl: body.proxyUrl,
      deviceId: body.deviceId,
      outputDir: body.outputDir,
      mediaType: body.mediaType,
      audioFormat: body.audioFormat,
      maxItems: body.maxItems,
      concurrency: body.concurrency,
      cookieMode: body.cookieMode,
      cookieBrowser: body.cookieBrowser,
      cookieFile: body.cookieFile,
      cookieText: body.cookieText,
      allowArchive: true,
      skipDuplicates: body.skipDuplicates !== false,
      convertToJpg: body.convertToJpg !== false
    });
    return sendJson(res, 202, job);
  }

  const vaultJobMatch = pathname.match(/^\/api\/vault\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (vaultJobMatch) {
    return handleJobLifecycle(
      req,
      res,
      socialJobManager,
      decodeURIComponent(vaultJobMatch[1]),
      vaultJobMatch[2]
    );
  }

  const socialJobMatch = pathname.match(/^\/api\/social\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (socialJobMatch) {
    return handleJobLifecycle(
      req,
      res,
      socialJobManager,
      decodeURIComponent(socialJobMatch[1]),
      socialJobMatch[2]
    );
  }

  if (req.method === 'POST' && pathname === '/api/duplicates/scan') {
    const body = await readJsonBody(req);
    const result = await scanDuplicates(body.rootPath, {
      includeSubfolders: body.includeSubfolders !== false,
      mediaFilter: body.mediaFilter
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/duplicates/delete') {
    const body = await readJsonBody(req);
    const result = await deleteDuplicateFiles(body.rootPath, body.filePaths);
    return sendJson(res, 200, result);
  }

  if (req.method === 'GET' && pathname === '/api/duplicates/preview') {
    const rawPath = urlObj.searchParams.get('path') || '';
    const resolved = path.resolve(cleanPathInput(rawPath));
    const ext = path.extname(resolved).toLowerCase();
    const kind = classifyMediaExt(ext);
    if (!kind) {
      return sendJson(res, 403, { error: 'Chỉ hỗ trợ xem trước ảnh hoặc video' });
    }
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      return sendJson(res, 404, { error: 'Không tìm thấy file' });
    }
    const previewMime = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.bmp': 'image/bmp',
      '.avif': 'image/avif',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime'
    };
    const data = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': previewMime[ext] || 'application/octet-stream',
      'Cache-Control': 'private, max-age=60'
    });
    res.end(data);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/manga/scan') {
    const body = await readJsonBody(req);
    const result = await scanMangaFolder(body.rootPath, {
      padMode: body.padMode,
      deviceId: body.deviceId,
      includeSubfolders: body.includeSubfolders !== false,
      renameFolders: body.renameFolders !== false,
      normalizeNames: Boolean(body.normalizeNames)
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/manga/rename') {
    const body = await readJsonBody(req);
    const result = await executeMangaRename(body.rootPath, {
      padMode: body.padMode,
      deviceId: body.deviceId,
      includeSubfolders: body.includeSubfolders !== false,
      renameFolders: body.renameFolders !== false,
      normalizeNames: Boolean(body.normalizeNames),
      selectedFolderPaths: body.selectedFolderPaths,
      selectedSubfolderPaths: body.selectedSubfolderPaths,
      applyFolderRenames: body.applyFolderRenames !== false
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'GET' && pathname === '/api/gdrive/remotes') {
    const result = await listRcloneRemotes();
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/gdrive/connect') {
    const body = await readJsonBody(req);
    const result = await connectGoogleDriveRemote(body.remoteName);
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/gdrive/folders') {
    const body = await readJsonBody(req);
    const result = await listRcloneFolders({
      remoteName: body.remoteName,
      folderPath: body.folderPath,
      isFolderId: body.isFolderId === true,
      sharedWithMe: body.sharedWithMe === true
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/gdrive/sync') {
    const body = await readJsonBody(req);
    const job = await gdriveJobManager.startJob({
      syncType: body.syncType,
      localFolder: body.localFolder,
      sourceRemoteName: body.sourceRemoteName,
      sourceFolder: body.sourceFolder,
      sourceIsFolderId: body.sourceIsFolderId === true,
      sharedWithMe: body.sharedWithMe === true,
      remoteName: body.remoteName,
      remoteFolder: body.remoteFolder,
      mode: body.mode,
      serverSide: body.serverSide === true,
      skipGoogleDocs: body.skipGoogleDocs === true
    });
    return sendJson(res, 202, job);
  }

  const gdriveJobMatch = pathname.match(/^\/api\/gdrive\/jobs\/([^/]+?)(?:\/(events|cancel))?$/);
  if (gdriveJobMatch) {
    return handleJobLifecycle(
      req,
      res,
      gdriveJobManager,
      decodeURIComponent(gdriveJobMatch[1]),
      gdriveJobMatch[2]
    );
  }

  if (req.method === 'POST' && pathname === '/api/open-folder') {
    const body = await readJsonBody(req);
    if (!body.folderPath) {
      return sendJson(res, 400, { error: 'Thiếu đường dẫn thư mục' });
    }
    await openFolderInExplorer(body.folderPath);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: 'API không tồn tại' });
}

async function serveStatic(req, res, pathname) {
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, relPath);

  if (!fullPath.startsWith(PUBLIC_DIR + path.sep) && fullPath !== path.join(PUBLIC_DIR, 'index.html')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const content = await fs.readFile(fullPath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      if (urlObj.pathname.startsWith('/api/')) {
        await handleApi(req, res, urlObj);
      } else {
        await serveStatic(req, res, urlObj.pathname);
      }
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 400, { error: err.message || 'Lỗi xử lý yêu cầu' });
      }
    }
  });
}

function listenWithFallback(server, preferredPort, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    let port = preferredPort;
    const tryListen = () => {
      const onError = (err) => {
        if (err.code === 'EADDRINUSE' && preferredPort !== 0 && port < preferredPort + 20) {
          port += 1;
          server.once('error', onError);
          server.listen(port, host);
          return;
        }
        reject(err);
      };

      server.once('error', onError);
      server.listen(port, host, () => {
        server.off('error', onError);
        const addr = server.address();
        resolve(typeof addr === 'object' && addr ? addr.port : port);
      });
    };

    tryListen();
  });
}

export async function startServer({ port = DEFAULT_PORT, openBrowser = true } = {}) {
  const server = createAppServer();
  const actualPort = await listenWithFallback(server, port);
  const url = `http://127.0.0.1:${actualPort}`;

  console.log(`\n[Yophoon X20 Converter] Đang chạy tại: ${url}`);
  console.log('Nhấn Ctrl+C để dừng chương trình.\n');

  if (openBrowser) {
    openUrlInBrowser(url);
  }

  return { server, port: actualPort, url };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const noOpen = process.argv.includes('--no-open') || process.env.NO_OPEN === '1';
  startServer({ openBrowser: !noOpen }).catch((err) => {
    console.error('Không thể khởi động server:', err);
    process.exit(1);
  });
}
