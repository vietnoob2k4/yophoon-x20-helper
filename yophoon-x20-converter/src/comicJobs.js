import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { cleanPathInput } from './config.js';
import { extractAndOptimizeComic, scanComicTarget } from './comicConverter.js';

class ComicJobManager {
  constructor() {
    this.jobs = new Map();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  async startJob(params) {
    const scan = await scanComicTarget(params.targetPath, {
      includeSubfolders: params.includeSubfolders !== false,
      padMode: params.padMode,
      imageFormat: params.imageFormat,
      optimizeMode: params.optimizeMode,
      splitDoublePages: Boolean(params.splitDoublePages),
      splitDirection: params.splitDirection,
      jpegQuality: params.jpegQuality,
      normalizeNames: params.normalizeNames !== false,
      outputMode: params.outputMode,
      customOutputDir: params.customOutputDir
    });

    const selectedSet = Array.isArray(params.filePaths)
      ? new Set(params.filePaths.map((p) => path.resolve(cleanPathInput(p))))
      : null;

    const chosenItems = scan.items.filter(
      (item) => item.status === 'ready' && (!selectedSet || selectedSet.has(path.resolve(item.filePath)))
    );

    if (chosenItems.length === 0) {
      throw new Error('Không có file .cbz / .cbr hợp lệ nào được chọn');
    }

    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const items = chosenItems.map((item) => ({
      filePath: item.filePath,
      fileName: item.fileName,
      relativePath: item.relativePath,
      outputFolder: item.outputFolder,
      outputRelativeFolder: item.outputRelativeFolder,
      pagePadWidth: item.pagePadWidth,
      imageCount: item.imageCount,
      currentImage: 0,
      outputPages: 0,
      status: 'pending',
      percent: 0,
      totalBytesWritten: 0,
      error: null
    }));

    const job = {
      id: jobId,
      targetPath: scan.targetPath,
      outputRoot: scan.outputRoot,
      padMode: scan.padMode,
      deviceId: params.deviceId === 'k8' ? 'k8' : 'x20',
      imageFormat: scan.imageFormat,
      optimizeMode: scan.optimizeMode,
      splitDoublePages: scan.splitDoublePages,
      splitDirection: scan.splitDirection,
      jpegQuality: scan.jpegQuality,
      status: 'running',
      createdAt: Date.now(),
      finishedAt: null,
      items,
      emitter,
      controller
    };

    this.jobs.set(jobId, job);
    this.#processJob(job);
    return this.serializeJob(job);
  }

  cancelJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    if (job.status === 'running') {
      job.status = 'cancelling';
      job.controller.abort();
      this.#emit(job, 'job_update', this.serializeJob(job));
    }
    return this.serializeJob(job);
  }

  serializeJob(job) {
    const completedCount = job.items.filter((i) => i.status === 'done').length;
    const failedCount = job.items.filter((i) => i.status === 'failed').length;
    const cancelledCount = job.items.filter((i) => i.status === 'cancelled').length;

    return {
      id: job.id,
      targetPath: job.targetPath,
      outputFolder: job.outputRoot,
      imageFormat: job.imageFormat,
      optimizeMode: job.optimizeMode,
      splitDoublePages: job.splitDoublePages,
      status: job.status,
      total: job.items.length,
      completedCount,
      failedCount,
      cancelledCount,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt,
      items: job.items.map((item) => ({ ...item }))
    };
  }

  #emit(job, event, payload) {
    job.emitter.emit('message', { event, data: payload });
  }

  async #processJob(job) {
    for (const item of job.items) {
      if (job.controller.signal.aborted) {
        item.status = 'cancelled';
        continue;
      }

      item.status = 'converting';
      item.percent = 0;
      item.currentImage = 0;
      this.#emit(job, 'job_update', this.serializeJob(job));

      try {
        let lastEmittedPct = -1;
        const result = await extractAndOptimizeComic(
          item,
          {
            imageFormat: job.imageFormat,
            deviceId: job.deviceId,
            optimizeMode: job.optimizeMode,
            splitDoublePages: job.splitDoublePages,
            splitDirection: job.splitDirection,
            jpegQuality: job.jpegQuality
          },
          (prog) => {
            item.currentImage = prog.currentImage;
            item.outputPages = prog.outputPages;
            item.percent = prog.percent;
            if (prog.percent !== lastEmittedPct) {
              lastEmittedPct = prog.percent;
              this.#emit(job, 'file_progress', {
                jobId: job.id,
                filePath: item.filePath,
                currentImage: prog.currentImage,
                totalImages: prog.totalImages,
                outputPages: prog.outputPages,
                percent: prog.percent
              });
            }
          },
          job.controller.signal
        );

        item.status = 'done';
        item.percent = 100;
        item.currentImage = result.sourceImages;
        item.outputPages = result.outputPages;
        item.totalBytesWritten = result.totalBytesWritten;
      } catch (err) {
        if (job.controller.signal.aborted) {
          item.status = 'cancelled';
          item.error = 'Đã hủy';
        } else {
          item.status = 'failed';
          item.error = err.message;
        }
      }

      this.#emit(job, 'job_update', this.serializeJob(job));
    }

    if (job.controller.signal.aborted) {
      for (const item of job.items) {
        if (item.status === 'pending') item.status = 'cancelled';
      }
      job.status = 'cancelled';
    } else {
      const anyFailed = job.items.some((i) => i.status === 'failed');
      const allFailed = job.items.every((i) => i.status === 'failed');
      job.status = allFailed ? 'failed' : anyFailed ? 'completed_with_errors' : 'completed';
    }

    job.finishedAt = Date.now();
    this.#emit(job, 'job_done', this.serializeJob(job));
  }
}

export const comicJobManager = new ComicJobManager();

