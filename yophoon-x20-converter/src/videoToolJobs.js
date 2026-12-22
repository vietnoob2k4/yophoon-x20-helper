import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { changeMediaSpeed, createSlideshowVideo, mergeAudioInOrder, mergeVideosInOrder, splitAudioIntoParts, splitVideoIntoParts } from './videoTools.js';

class VideoToolJobManager {
  constructor() {
    this.jobs = new Map();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  startSplitJob(params) {
    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const job = {
      id: jobId,
      mode: 'split',
      status: 'running',
      percent: 0,
      completedParts: 0,
      totalParts: Array.isArray(params.customRanges) && params.customRanges.length > 0
        ? params.customRanges.length
        : Number(params.partsCount) || 0,
      outputFolder: null,
      outputPath: null,
      parts: [],
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
      emitter,
      controller
    };

    this.jobs.set(jobId, job);
    this.#runSplit(job, params);
    return this.serializeJob(job);
  }

  startMergeJob(params) {
    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const job = {
      id: jobId,
      mode: 'merge',
      status: 'running',
      percent: 0,
      completedParts: 0,
      totalParts: Array.isArray(params.filePaths) ? params.filePaths.length : 0,
      outputFolder: null,
      outputPath: null,
      parts: [],
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
      emitter,
      controller
    };

    this.jobs.set(jobId, job);
    this.#runMerge(job, params);
    return this.serializeJob(job);
  }

  startAudioSplitJob(params) {
    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const job = {
      id: jobId,
      mode: 'audio_split',
      status: 'running',
      percent: 0,
      completedParts: 0,
      totalParts: Array.isArray(params.customRanges) && params.customRanges.length > 0
        ? params.customRanges.length
        : Number(params.partsCount) || 0,
      outputFolder: null,
      outputPath: null,
      parts: [],
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
      emitter,
      controller
    };

    this.jobs.set(jobId, job);
    this.#runAudioSplit(job, params);
    return this.serializeJob(job);
  }

  startAudioMergeJob(params) {
    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const job = {
      id: jobId,
      mode: 'audio_merge',
      status: 'running',
      percent: 0,
      completedParts: 0,
      totalParts: Array.isArray(params.filePaths) ? params.filePaths.length : 0,
      outputFolder: null,
      outputPath: null,
      parts: [],
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
      emitter,
      controller
    };

    this.jobs.set(jobId, job);
    this.#runAudioMerge(job, params);
    return this.serializeJob(job);
  }

  startSlideshowJob(params) {
    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const job = {
      id: jobId,
      mode: 'slideshow',
      status: 'running',
      percent: 0,
      completedParts: 0,
      totalParts: Array.isArray(params.imagePaths) ? params.imagePaths.length : 0,
      outputFolder: null,
      outputPath: null,
      parts: [],
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
      emitter,
      controller
    };

    this.jobs.set(jobId, job);
    this.#runSlideshow(job, params);
    return this.serializeJob(job);
  }

  startSpeedJob(params) {
    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const job = {
      id: jobId,
      mode: 'speed',
      status: 'running',
      percent: 0,
      completedParts: 0,
      totalParts: 1,
      outputFolder: null,
      outputPath: null,
      parts: [],
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
      emitter,
      controller
    };

    this.jobs.set(jobId, job);
    this.#runSpeed(job, params);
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
    return {
      id: job.id,
      mode: job.mode,
      status: job.status,
      percent: job.percent,
      completedParts: job.completedParts,
      totalParts: job.totalParts,
      outputFolder: job.outputFolder,
      outputPath: job.outputPath,
      parts: job.parts,
      error: job.error,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt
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

  async #runSplit(job, params) {
    this.#emit(job, 'job_update', this.serializeJob(job));
    try {
      const res = await splitVideoIntoParts(
        params.filePath,
        {
          partsCount: params.partsCount,
          customRanges: params.customRanges,
          speed: params.speed,
          outputDir: params.outputDir,
          fastCopy: Boolean(params.fastCopy),
          signal: job.controller.signal
        },
        (prog) => {
          job.completedParts = prog.completedParts;
          job.totalParts = prog.totalParts;
          job.percent = prog.percent;
          this.#emit(job, 'job_update', this.serializeJob(job));
        }
      );
      job.outputFolder = res.outputFolder;
      job.parts = res.parts;
      job.percent = 100;
      job.status = 'completed';
    } catch (err) {
      job.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
      job.error = err.message;
    } finally {
      job.finishedAt = Date.now();
      this.#emit(job, 'job_done', this.serializeJob(job));
    }
  }

  async #runMerge(job, params) {
    this.#emit(job, 'job_update', this.serializeJob(job));
    try {
      const res = await mergeVideosInOrder(
        params.filePaths,
        {
          outputDir: params.outputDir,
          outputName: params.outputName,
          signal: job.controller.signal
        },
        (prog) => {
          job.percent = prog.percent;
          this.#emit(job, 'job_update', this.serializeJob(job));
        }
      );
      job.outputFolder = res.outputFolder;
      job.outputPath = res.outputPath;
      job.percent = 100;
      job.status = 'completed';
    } catch (err) {
      job.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
      job.error = err.message;
    } finally {
      job.finishedAt = Date.now();
      this.#emit(job, 'job_done', this.serializeJob(job));
    }
  }

  async #runAudioSplit(job, params) {
    this.#emit(job, 'job_update', this.serializeJob(job));
    try {
      const res = await splitAudioIntoParts(
        params.filePath,
        {
          partsCount: params.partsCount,
          customRanges: params.customRanges,
          speed: params.speed,
          outputDir: params.outputDir,
          outputFormat: params.outputFormat,
          fastCopy: Boolean(params.fastCopy),
          signal: job.controller.signal
        },
        (prog) => {
          job.completedParts = prog.completedParts;
          job.totalParts = prog.totalParts;
          job.percent = prog.percent;
          this.#emit(job, 'job_update', this.serializeJob(job));
        }
      );
      job.outputFolder = res.outputFolder;
      job.parts = res.parts;
      job.percent = 100;
      job.status = 'completed';
    } catch (err) {
      job.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
      job.error = err.message;
    } finally {
      job.finishedAt = Date.now();
      this.#emit(job, 'job_done', this.serializeJob(job));
    }
  }

  async #runAudioMerge(job, params) {
    this.#emit(job, 'job_update', this.serializeJob(job));
    try {
      const res = await mergeAudioInOrder(
        params.filePaths,
        {
          outputDir: params.outputDir,
          outputName: params.outputName,
          outputFormat: params.outputFormat,
          signal: job.controller.signal
        },
        (prog) => {
          job.percent = prog.percent;
          this.#emit(job, 'job_update', this.serializeJob(job));
        }
      );
      job.outputFolder = res.outputFolder;
      job.outputPath = res.outputPath;
      job.percent = 100;
      job.status = 'completed';
    } catch (err) {
      job.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
      job.error = err.message;
    } finally {
      job.finishedAt = Date.now();
      this.#emit(job, 'job_done', this.serializeJob(job));
    }
  }

  async #runSlideshow(job, params) {
    this.#emit(job, 'job_update', this.serializeJob(job));
    try {
      const res = await createSlideshowVideo(
        params.imagePaths,
        {
          secondsPerImage: params.secondsPerImage,
          transitionSeconds: params.transitionSeconds,
          resolution: params.resolution,
          audioPath: params.audioPath,
          outputDir: params.outputDir,
          outputName: params.outputName,
          signal: job.controller.signal
        },
        (prog) => {
          job.percent = prog.percent;
          this.#emit(job, 'job_update', this.serializeJob(job));
        }
      );
      job.outputFolder = res.outputFolder;
      job.outputPath = res.outputPath;
      job.percent = 100;
      job.status = 'completed';
    } catch (err) {
      job.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
      job.error = err.message;
    } finally {
      job.finishedAt = Date.now();
      this.#emit(job, 'job_done', this.serializeJob(job));
    }
  }

  async #runSpeed(job, params) {
    this.#emit(job, 'job_update', this.serializeJob(job));
    try {
      const res = await changeMediaSpeed(
        params.filePath,
        {
          speed: params.speed,
          outputDir: params.outputDir,
          outputFormat: params.outputFormat,
          signal: job.controller.signal
        },
        (prog) => {
          job.percent = prog.percent;
          this.#emit(job, 'job_update', this.serializeJob(job));
        }
      );
      job.outputFolder = res.outputFolder;
      job.outputPath = res.outputPath;
      job.percent = 100;
      job.status = 'completed';
    } catch (err) {
      job.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
      job.error = err.message;
    } finally {
      job.finishedAt = Date.now();
      this.#emit(job, 'job_done', this.serializeJob(job));
    }
  }
}

export const videoToolJobManager = new VideoToolJobManager();
