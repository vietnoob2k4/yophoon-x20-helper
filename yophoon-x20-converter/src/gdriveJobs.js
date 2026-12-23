import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { cleanPathInput } from './config.js';
import {
  GDRIVE_SYNC_MODES,
  GDRIVE_SYNC_TYPES,
  buildRcloneDriveToDriveArgs,
  runRcloneSync
} from './gdriveSync.js';

class GdriveJobManager {
  constructor() {
    this.jobs = new Map();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  async startJob(params) {
    const syncType =
      params.syncType === GDRIVE_SYNC_TYPES.DRIVE_TO_DRIVE
        ? GDRIVE_SYNC_TYPES.DRIVE_TO_DRIVE
        : GDRIVE_SYNC_TYPES.LOCAL_TO_DRIVE;
    const mode = params.mode === GDRIVE_SYNC_MODES.SYNC ? GDRIVE_SYNC_MODES.SYNC : GDRIVE_SYNC_MODES.COPY;
    const remoteName = String(params.remoteName || '').trim().replace(/:$/, '');
    const remoteFolder = String(params.remoteFolder || '').trim();

    let localFolder = '';
    let sourceRemoteName = '';
    let sourceFolder = '';
    let sourceIsFolderId = false;
    let sharedWithMe = false;
    let serverSide = false;
    let skipGoogleDocs = false;

    if (syncType === GDRIVE_SYNC_TYPES.DRIVE_TO_DRIVE) {
      sourceRemoteName = String(params.sourceRemoteName || '').trim().replace(/:$/, '');
      if (!sourceRemoteName) {
        throw new Error('Vui lòng chọn tài khoản Google Drive nguồn (Drive A)');
      }
      if (!remoteName) {
        throw new Error('Vui lòng chọn tài khoản Google Drive đích (Drive B)');
      }
      sourceFolder = String(params.sourceFolder || '').trim();
      sourceIsFolderId = Boolean(params.sourceIsFolderId);
      sharedWithMe = Boolean(params.sharedWithMe);
      serverSide = Boolean(params.serverSide);
      skipGoogleDocs = Boolean(params.skipGoogleDocs);

      // Validate source/dest specs and prevent identical-folder self-sync upfront
      buildRcloneDriveToDriveArgs({
        sourceRemoteName,
        destRemoteName: remoteName,
        sourceFolder,
        sourceIsFolderId,
        sharedWithMe,
        destFolder: remoteFolder,
        mode,
        serverSide,
        skipGoogleDocs
      });
    } else {
      const cleanedLocal = cleanPathInput(params.localFolder || '');
      if (!cleanedLocal) {
        throw new Error('Vui lòng chọn thư mục cần đồng bộ lên Google Drive');
      }
      localFolder = path.resolve(cleanedLocal);
      if (!remoteName) {
        throw new Error('Vui lòng chọn hoặc kết nối tài khoản Google Drive (rclone remote)');
      }
    }

    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const job = {
      id: jobId,
      syncType,
      localFolder,
      sourceRemoteName,
      sourceFolder,
      sourceIsFolderId,
      sharedWithMe,
      remoteName,
      remoteFolder,
      mode,
      serverSide,
      skipGoogleDocs,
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
      syncType: job.syncType,
      localFolder: job.localFolder,
      sourceRemoteName: job.sourceRemoteName,
      sourceFolder: job.sourceFolder,
      sourceIsFolderId: job.sourceIsFolderId,
      sharedWithMe: job.sharedWithMe,
      remoteName: job.remoteName,
      remoteFolder: job.remoteFolder,
      mode: job.mode,
      serverSide: job.serverSide,
      skipGoogleDocs: job.skipGoogleDocs,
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
          syncType: job.syncType,
          localFolder: job.localFolder,
          sourceRemoteName: job.sourceRemoteName,
          sourceFolder: job.sourceFolder,
          sourceIsFolderId: job.sourceIsFolderId,
          sharedWithMe: job.sharedWithMe,
          remoteName: job.remoteName,
          destRemoteName: job.remoteName,
          remoteFolder: job.remoteFolder,
          destFolder: job.remoteFolder,
          mode: job.mode,
          serverSide: job.serverSide,
          skipGoogleDocs: job.skipGoogleDocs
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

