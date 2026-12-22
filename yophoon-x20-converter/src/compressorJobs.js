import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { cleanPathInput } from './config.js';
import {
  compressImageFile,
  compressVideoFile,
  resolveCompressedItemOutputPath,
  scanCompressTarget
} from './compressor.js';

class CompressorJobManager {
  constructor() {
    this.jobs = new Map();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  async startJob(params) {
    const scan = await scanCompressTarget(params.targetPath, {
      includeSubfolders: Boolean(params.includeSubfolders),
      mediaFilter: params.mediaFilter || 'all',
      outputMode: params.outputMode,
      customOutputDir: params.customOutputDir
    });

    const selectedSet = Array.isArray(params.filePaths)
      ? new Set(params.filePaths.map((p) => path.resolve(cleanPathInput(p))))
      : null;

    const chosenItems = scan.items.filter(
      (item) => !selectedSet || selectedSet.has(path.resolve(item.filePath))
    );

    if (chosenItems.length === 0) {
      throw new Error('Không có file video hoặc ảnh nào được chọn để nén');
    }

    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const items = chosenItems.map((item) => ({
      ...item,
      status: 'pending',
      percent: 0,
      beforeBytes: item.sizeBytes,
      afterBytes: 0,
      outputPath: null,
      error: null
    }));

    const job = {
      id: jobId,
      targetPath: scan.targetPath,
      outputRoot: scan.outputRoot,
      options: {
        videoMode: params.videoMode,
        targetSizeMb: params.targetSizeMb,
        videoMaxHeight: params.videoMaxHeight,
        imageQuality: params.imageQuality,
        imageFormat: params.imageFormat,
        imageMaxSide: params.imageMaxSide,
        normalizeNames: params.normalizeNames !== false
      },
      scan,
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
    const total = job.items.length;
    const overallPercent =
      total === 0
        ? 100
        : Math.round(
            job.items.reduce((acc, item) => {
              if (item.status === 'done' || item.status === 'failed' || item.status === 'cancelled') {
                return acc + 100;
              }
              return acc + (item.percent || 0);
            }, 0) / total
          );
    const totalBeforeBytes = job.items.reduce((acc, i) => (i.status === 'done' ? acc + i.beforeBytes : acc), 0);
    const totalAfterBytes = job.items.reduce((acc, i) => (i.status === 'done' ? acc + i.afterBytes : acc), 0);

    return {
      id: job.id,
      targetPath: job.targetPath,
      outputRoot: job.outputRoot,
      status: job.status,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt,
      totalFiles: total,
      completedCount,
      failedCount,
      overallPercent,
      totalBeforeBytes,
      totalAfterBytes,
      items: job.items.map((item) => ({
        filePath: item.filePath,
        fileName: item.fileName,
        relativePath: item.relativePath,
        kind: item.kind,
        status: item.status,
        percent: item.percent,
        beforeBytes: item.beforeBytes,
        afterBytes: item.afterBytes,
        outputPath: item.outputPath,
        error: item.error
      }))
    };
  }

  subscribe(jobId, listener) {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.emitter.on('event', listener);
    return () => job.emitter.off('event', listener);
  }

  #emit(job, type, payload) {
    job.emitter.emit('event', { type, payload });
  }

  async #processJob(job) {
    this.#emit(job, 'job_update', this.serializeJob(job));
    const usedSet = new Set();

    for (const item of job.items) {
      if (job.controller.signal.aborted) {
        item.status = 'cancelled';
        continue;
      }

      item.status = 'running';
      item.percent = 5;
      this.#emit(job, 'item_update', {
        jobId: job.id,
        item,
        overallPercent: this.serializeJob(job).overallPercent
      });

      try {
        const outPath = await resolveCompressedItemOutputPath(item, job.scan, job.options, usedSet);
        const result =
          item.kind === 'video'
            ? await compressVideoFile(
                item,
                outPath,
                { ...job.options, signal: job.controller.signal },
                (pct) => {
                  item.percent = pct;
                  this.#emit(job, 'item_update', {
                    jobId: job.id,
                    item,
                    overallPercent: this.serializeJob(job).overallPercent
                  });
                }
              )
            : await compressImageFile(item, outPath, {
                ...job.options,
                signal: job.controller.signal
              });

        item.status = 'done';
        item.percent = 100;
        item.afterBytes = result.afterBytes;
        item.outputPath = result.outputPath;
      } catch (err) {
        if (job.controller.signal.aborted) {
          item.status = 'cancelled';
        } else {
          item.status = 'failed';
          item.error = err.message;
        }
      }

      this.#emit(job, 'item_update', {
        jobId: job.id,
        item,
        overallPercent: this.serializeJob(job).overallPercent
      });
    }

    if (job.controller.signal.aborted) {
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

export const compressorJobManager = new CompressorJobManager();
