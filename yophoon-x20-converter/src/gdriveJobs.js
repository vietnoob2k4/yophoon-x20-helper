import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { cleanPathInput } from './config.js';
import { GDRIVE_SYNC_MODES, runRcloneSync } from './gdriveSync.js';

class GdriveJobManager {
  constructor() {
    this.jobs = new Map();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  async startJob(params) {
    const cleanedLocal = cleanPathInput(params.localFolder || '');
    if (!cleanedLocal) {
      throw new Error('Vui lòng chọn thư mục cần đồng bộ lên Google Drive');
    }
    const localFolder = path.resolve(cleanedLocal);
    const remoteName = String(params.remoteName || '').trim().replace(/:$/, '');
    if (!remoteName) {
      throw new Error('Vui lòng chọn hoặc kết nối tài khoản Google Drive (rclone remote)');
    }

    const mode = params.mode === GDRIVE_SYNC_MODES.SYNC ? GDRIVE_SYNC_MODES.SYNC : GDRIVE_SYNC_MODES.COPY;
    const remoteFolder = String(params.remoteFolder || '').trim();

    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const job = {
      id: jobId,
      localFolder,
      remoteName,
      remoteFolder,
      mode,
      status: 'running',
      percent: 0,
      summaryLine: '',
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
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
    return {
      id: job.id,
      localFolder: job.localFolder,
      remoteName: job.remoteName,
      remoteFolder: job.remoteFolder,
      mode: job.mode,
      status: job.status,
      percent: job.percent,
      summaryLine: job.summaryLine,
      error: job.error,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt
    };
  }

  #emit(job, event, payload) {
    job.emitter.emit('message', { event, data: payload });
  }

  async #processJob(job) {
    try {
      await runRcloneSync(
        {
          localFolder: job.localFolder,
          remoteName: job.remoteName,
          remoteFolder: job.remoteFolder,
          mode: job.mode
        },
        (prog) => {
          if (prog.percent !== null) job.percent = prog.percent;
          if (prog.summaryLine) job.summaryLine = prog.summaryLine;
          this.#emit(job, 'file_progress', {
            jobId: job.id,
            percent: job.percent,
            summaryLine: job.summaryLine
          });
        },
        job.controller.signal
      );

      job.status = 'completed';
      job.percent = 100;
    } catch (err) {
      if (job.controller.signal.aborted) {
        job.status = 'cancelled';
        job.error = 'Đã hủy';
      } else {
        job.status = 'failed';
        job.error = err.message;
      }
    }

    job.finishedAt = Date.now();
    this.#emit(job, 'job_done', this.serializeJob(job));
  }
}

export const gdriveJobManager = new GdriveJobManager();

