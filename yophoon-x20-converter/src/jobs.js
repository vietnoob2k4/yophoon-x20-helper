import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import path from 'node:path';
import { OUTPUT_MODES, getOutputSpec, getSplitParts, cleanPathInput } from './config.js';
import { analyzeCompatibility, convertVideo, convertVideoParts, probeFile } from './ffmpeg.js';
import { resolveOutputPath } from './scanner.js';

class ConversionJobManager {
  constructor() {
    this.jobs = new Map();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  /**
   * Create and immediately start a sequential batch conversion job.
   */
  startJob({ folderPath, filePaths, profileId, outputMode, normalizeNames, splitParts }) {
    const cleanedFolder = cleanPathInput(folderPath);
    if (!cleanedFolder || !Array.isArray(filePaths) || filePaths.length === 0) {
      throw new Error('Danh sách file cần chuyển đổi không hợp lệ');
    }

    splitParts = getSplitParts(profileId, splitParts);
    if (splitParts) outputMode = OUTPUT_MODES.SUBFOLDER;
    const resolvedFolder = path.resolve(cleanedFolder);
    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();
    const usedPaths = new Set();

    const items = filePaths.map((filePath) => {
      const resolvedInput = path.resolve(cleanPathInput(filePath));
      const outputPath = resolveOutputPath(
        resolvedInput,
        resolvedFolder,
        { outputMode, normalizeNames, profileId, splitParts },
        usedPaths
      );
      return {
        filePath: resolvedInput,
        fileName: path.basename(resolvedInput),
        relativePath: path.relative(resolvedFolder, resolvedInput),
        outputPath,
        outputRelativePath: path.relative(resolvedFolder, outputPath),
        status: 'pending',
        percent: 0,
        speed: null,
        error: null,
        outputSize: null
      };
    });

    const job = {
      id: jobId,
      folderPath: resolvedFolder,
      profileId,
      splitParts,
      outputMode: outputMode || OUTPUT_MODES.SUBFOLDER,
      normalizeNames: normalizeNames !== false,
      status: 'running',
      createdAt: Date.now(),
      finishedAt: null,
      items,
      emitter,
      controller
    };

    this.jobs.set(jobId, job);

    // Run queue asynchronously in background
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
      folderPath: job.folderPath,
      outputFolder:
        job.outputMode === OUTPUT_MODES.SUBFOLDER
          ? path.join(job.folderPath, getOutputSpec(job.profileId).subfolder)
          : job.folderPath,
      profileId: job.profileId,
      splitParts: job.splitParts,
      outputMode: job.outputMode,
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
    const replaceOriginal = job.outputMode === OUTPUT_MODES.REPLACE;

    for (const item of job.items) {
      if (job.controller.signal.aborted) {
        item.status = 'cancelled';
        continue;
      }

      item.status = 'converting';
      item.percent = 0;
      this.#emit(job, 'job_update', this.serializeJob(job));

      try {
        const probeData = await probeFile(item.filePath);
        const analysis = analyzeCompatibility(item.filePath, probeData, {
          profileId: job.profileId
        });

        let lastEmittedPct = -1;
        const convert = job.splitParts ? convertVideoParts : convertVideo;
        const result = await convert(
          item.filePath,
          item.outputPath,
          analysis,
          {
            profileId: job.profileId,
            splitParts: job.splitParts,
            replaceOriginal,
            signal: job.controller.signal
          },
          (progress) => {
            item.percent = progress.percent;
            item.speed = progress.speed;
            if (progress.percent !== lastEmittedPct) {
              lastEmittedPct = progress.percent;
              this.#emit(job, 'file_progress', {
                jobId: job.id,
                filePath: item.filePath,
                percent: item.percent,
                speed: item.speed
              });
            }
          }
        );

        item.outputPath = result.outputPath;
        item.outputRelativePath = path.relative(job.folderPath, result.outputPath);
        item.parts = result.parts || null;
        item.status = 'done';
        item.percent = 100;
        item.outputSize = result.outputSize;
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

export const jobManager = new ConversionJobManager();
