import { normalizeDownloadProxy } from './downloadProxy.js';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { cleanPathInput } from './config.js';
import { downloadSocialItem, parseSocialUrls } from './socialDownloader.js';
import { deleteFailedDownload, recordFailedDownload } from './downloadHistory.js';

class SocialJobManager {
  constructor() {
    this.jobs = new Map();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  async startJob(params) {
    const proxyUrl = normalizeDownloadProxy(params);
    const parsedUrls = parseSocialUrls(params.urlsText || params.urls, {
      allowArchive: Boolean(params.allowArchive)
    });
    const cleanedOut = cleanPathInput(params.outputDir || '');
    if (!cleanedOut) {
      throw new Error('Vui lòng chọn thư mục lưu file tải về');
    }
    const outputDir = path.resolve(cleanedOut);

    const jobId = crypto.randomUUID();
    const emitter = new EventEmitter();
    const controller = new AbortController();

    const items = parsedUrls.map((entry) => ({
      url: entry.url,
      platform: entry.platform,
      status: 'pending',
      downloadedCount: 0,
      tool: null,
      lastMessage: '',
      error: null
    }));

    const job = {
      id: jobId,
      deviceId: params.deviceId === 'k8' ? 'k8' : 'x20',
      allowArchive: Boolean(params.allowArchive),
      historyDir: params.historyDir || undefined,
      outputFolder: outputDir,
      convertForX20: params.convertForX20 === true,
      telegramUseAccount: params.telegramUseAccount === true,
      proxyEnabled: Boolean(proxyUrl),
      proxyUrl,
      mediaType: params.mediaType || 'both',
      audioFormat: params.audioFormat || 'mp3',
      maxItems: Math.max(0, Number(params.maxItems) || 0),
      cookieMode: params.cookieMode || 'none',
      cookieBrowser: params.cookieBrowser || 'chrome',
      cookieFile: params.cookieFile || '',
      cookieText: params.cookieText || '',
      skipDuplicates: params.skipDuplicates !== false,
      convertToJpg:
        params.convertToJpg !== undefined
          ? Boolean(params.convertToJpg)
          : Boolean(params.allowArchive),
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
      outputFolder: job.outputFolder,
      convertForX20: job.convertForX20,
      mediaType: job.mediaType,
      audioFormat: job.audioFormat,
      maxItems: job.maxItems,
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

      item.status = 'downloading';
      this.#emit(job, 'job_update', this.serializeJob(job));

      try {
        const result = await downloadSocialItem(
          item,
          {
            outputDir: job.outputFolder,
            proxyEnabled: job.proxyEnabled,
            proxyUrl: job.proxyUrl,
            deviceId: job.deviceId,
            telegramUseAccount: job.telegramUseAccount,
            mediaType: job.mediaType,
            audioFormat: job.audioFormat,
            maxItems: job.maxItems,
            cookieMode: job.cookieMode,
            cookieBrowser: job.cookieBrowser,
            cookieFile: job.cookieFile,
            cookieText: job.cookieText,
            skipDuplicates: job.skipDuplicates,
            convertForX20: job.convertForX20,
            convertToJpg: job.convertToJpg,
            historyDir: job.historyDir
          },
          (prog) => {
            item.tool = prog.tool;
            item.downloadedCount = prog.downloadedCount;
            item.lastMessage = prog.lastMessage;
            this.#emit(job, 'file_progress', {
              jobId: job.id,
              url: item.url,
              tool: prog.tool,
              downloadedCount: prog.downloadedCount,
              lastMessage: prog.lastMessage
            });
          },
          job.controller.signal
        );

        item.status = 'done';
        item.tool = result.tool;
        item.downloadedCount = result.downloadedCount;
        await deleteFailedDownload(
          { url: item.url, sourceTab: job.allowArchive ? 'vault' : 'social' },
          job.historyDir
        );
      } catch (err) {
        if (job.controller.signal.aborted) {
          item.status = 'cancelled';
          item.error = 'Đã hủy';
        } else {
          item.status = 'failed';
          item.error = err.message;
          await recordFailedDownload(
            {
              url: item.url,
              platform: item.platform,
              sourceTab: job.allowArchive ? 'vault' : 'social',
              error: err.message,
              config: {
                deviceId: job.deviceId,
                outputDir: job.outputFolder,
                mediaType: job.mediaType,
                audioFormat: job.audioFormat,
                maxItems: job.maxItems,
                cookieMode: job.cookieMode,
                cookieBrowser: job.cookieBrowser,
                cookieFile: job.cookieFile,
                cookieText: job.cookieText,
                proxyEnabled: job.proxyEnabled,
                proxyUrl: job.proxyUrl,
                convertForX20: job.convertForX20,
                convertToJpg: job.convertToJpg,
                telegramUseAccount: job.telegramUseAccount,
                skipDuplicates: job.skipDuplicates
              }
            },
            job.historyDir
          );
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

export const socialJobManager = new SocialJobManager();

