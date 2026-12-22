import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { cleanPathInput } from './config.js';
import { executePrintExport, scanPrintTarget } from './printerConverter.js';

class PrinterJobManager {
  constructor() {
    this.jobs = new Map();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  async startJob(params) {
    const scan = await scanPrintTarget(params.targetPath, {
      includeSubfolders: Boolean(params.includeSubfolders),
      paperSize: params.paperSize,
      customWidthMm: params.customWidthMm,
      customHeightMm: params.customHeightMm,
      orientation: params.orientation,
      fitMode: params.fitMode,
      marginMm: params.marginMm,
      dpi: params.dpi,
      outputFormat: params.outputFormat,
      outputMode: params.outputMode,
      customOutputDir: params.customOutputDir,
      normalizeNames: params.normalizeNames !== false
    });

    const selectedSet = Array.isArray(params.filePaths)
      ? new Set(params.filePaths.map((p) => path.resolve(cleanPathInput(p))))
      : null;

    const chosenItems = scan.items.filter(
      (item) => item.status === 'ready' && (!selectedSet || selectedSet.has(path.resolve(item.filePath)))
    );

    if (chosenItems.length === 0) {
      throw new Error('Không có ảnh hợp lệ nào được chọn để in/xuất');
    }

    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const items = chosenItems.map((item) => ({
      filePath: item.filePath,
      fileName: item.fileName,
      relativePath: item.relativePath,
      paperId: item.paperId,
      paperWidthMm: item.paperWidthMm,
      paperHeightMm: item.paperHeightMm,
      targetWidthPx: item.targetWidthPx,
      targetHeightPx: item.targetHeightPx,
      status: 'pending',
      percent: 0,
      outputPath: null,
      bytesWritten: 0,
      error: null
    }));

    const job = {
      id: jobId,
      targetPath: scan.targetPath,
      inputType: scan.inputType,
      outputRoot: scan.outputRoot,
      outputFormat: scan.outputFormat,
      paperSize: scan.paperSize,
      customWidthMm: params.customWidthMm,
      customHeightMm: params.customHeightMm,
      status: 'running',
      createdAt: Date.now(),
      finishedAt: null,
      outputFiles: [],
      totalBytesWritten: 0,
      items,
      scan,
      chosenItems,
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

    return {
      id: job.id,
      targetPath: job.targetPath,
      inputType: job.inputType,
      outputRoot: job.outputRoot,
      outputFormat: job.outputFormat,
      paperSize: job.paperSize,
      status: job.status,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt,
      totalFiles: total,
      completedCount,
      failedCount,
      overallPercent,
      outputFiles: job.outputFiles,
      totalBytesWritten: job.totalBytesWritten,
      items: job.items.map((item) => ({
        filePath: item.filePath,
        fileName: item.fileName,
        relativePath: item.relativePath,
        paperId: item.paperId,
        paperWidthMm: item.paperWidthMm,
        paperHeightMm: item.paperHeightMm,
        targetWidthPx: item.targetWidthPx,
        targetHeightPx: item.targetHeightPx,
        status: item.status,
        percent: item.percent,
        outputPath: item.outputPath,
        bytesWritten: item.bytesWritten,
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

    try {
      const result = await executePrintExport(job.scan, job.chosenItems, {
        customWidthMm: job.customWidthMm,
        customHeightMm: job.customHeightMm,
        signal: job.controller.signal,
        onItemStart: (_item, idx) => {
          const stateItem = job.items[idx];
          if (stateItem) {
            stateItem.status = 'running';
            stateItem.percent = 10;
            this.#emit(job, 'item_update', {
              jobId: job.id,
              item: stateItem,
              overallPercent: this.serializeJob(job).overallPercent
            });
          }
        },
        onItemDone: (_item, outPath, bytes) => {
          const idx = job.items.findIndex((i) => i.filePath === _item.filePath);
          const stateItem = job.items[idx];
          if (stateItem) {
            stateItem.status = 'done';
            stateItem.percent = 100;
            stateItem.outputPath = outPath;
            stateItem.bytesWritten = bytes;
            this.#emit(job, 'item_update', {
              jobId: job.id,
              item: stateItem,
              overallPercent: this.serializeJob(job).overallPercent
            });
          }
        },
        onItemError: (_item, err) => {
          const idx = job.items.findIndex((i) => i.filePath === _item.filePath);
          const stateItem = job.items[idx];
          if (stateItem) {
            stateItem.status = 'failed';
            stateItem.error = err.message;
            this.#emit(job, 'item_update', {
              jobId: job.id,
              item: stateItem,
              overallPercent: this.serializeJob(job).overallPercent
            });
          }
        }
      });

      job.outputFiles = result.outputFiles;
      job.totalBytesWritten = result.totalBytesWritten;
      job.status = job.controller.signal.aborted ? 'cancelled' : 'completed';
    } catch (err) {
      if (job.controller.signal.aborted) {
        for (const item of job.items) {
          if (item.status === 'pending' || item.status === 'running') {
            item.status = 'cancelled';
          }
        }
        job.status = 'cancelled';
      } else {
        for (const item of job.items) {
          if (item.status === 'pending' || item.status === 'running') {
            item.status = 'failed';
            item.error = err.message;
          }
        }
        job.status = 'failed';
      }
    } finally {
      job.finishedAt = Date.now();
      this.#emit(job, 'job_done', this.serializeJob(job));
    }
  }
}

export const printerJobManager = new PrinterJobManager();
