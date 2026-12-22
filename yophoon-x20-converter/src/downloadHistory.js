import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_HISTORY_DIR = path.join(os.homedir(), '.yophoon-x20-converter');
export const HISTORY_FILE_NAME = 'download_history.json';
export const FAILED_HISTORY_FILE_NAME = 'failed_downloads.json';
export const YTDLP_ARCHIVE_NAME = 'yt-dlp-archive.txt';
export const GALLERYDL_ARCHIVE_NAME = 'gallery-dl-archive.sqlite3';

let writeQueue = Promise.resolve();

export function getHistoryPaths(historyDir = DEFAULT_HISTORY_DIR) {
  const dir = path.resolve(historyDir || DEFAULT_HISTORY_DIR);
  return {
    historyDir: dir,
    historyFile: path.join(dir, HISTORY_FILE_NAME),
    failedFile: path.join(dir, FAILED_HISTORY_FILE_NAME),
    ytDlpArchive: path.join(dir, YTDLP_ARCHIVE_NAME),
    galleryDlArchive: path.join(dir, GALLERYDL_ARCHIVE_NAME)
  };
}

export async function readDownloadHistory(historyFile) {
  try {
    const raw = await fs.readFile(historyFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.entries)) {
      return parsed;
    }
  } catch {
    // Missing or invalid file starts fresh
  }
  return { version: 1, entries: [] };
}

export async function hasHistoryKey(key, historyDir = DEFAULT_HISTORY_DIR) {
  if (!key) return false;
  const { historyFile } = getHistoryPaths(historyDir);
  const data = await readDownloadHistory(historyFile);
  return data.entries.some((entry) => entry.key === key);
}

/**
 * Append one or more downloaded item records to download_history.json safely.
 */
export function recordDownloadHistory(newEntries, historyDir = DEFAULT_HISTORY_DIR) {
  const list = Array.isArray(newEntries) ? newEntries.filter(Boolean) : [newEntries].filter(Boolean);
  if (list.length === 0) return Promise.resolve();

  writeQueue = writeQueue.then(async () => {
    const { historyDir: dir, historyFile } = getHistoryPaths(historyDir);
    await fs.mkdir(dir, { recursive: true });
    const data = await readDownloadHistory(historyFile);
    const existingKeys = new Set(data.entries.map((e) => e.key).filter(Boolean));

    let added = 0;
    for (const item of list) {
      const key = item.key || `${item.platform || 'unknown'}:${item.filePath || item.url}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      data.entries.push({
        key,
        url: item.url || '',
        platform: item.platform || '',
        filePath: item.filePath || '',
        fileName: item.fileName || (item.filePath ? path.basename(item.filePath) : ''),
        downloadedAt: item.downloadedAt || new Date().toISOString()
      });
      added += 1;
    }

    if (added > 0) {
      const tmpFile = `${historyFile}.tmp`;
      await fs.writeFile(tmpFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
      await fs.rename(tmpFile, historyFile);
    }
  }).catch(() => {});

  return writeQueue;
}

export async function readFailedDownloads(failedFile) {
  try {
    const raw = await fs.readFile(failedFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.entries)) {
      return parsed;
    }
  } catch {
    // Missing or invalid file starts fresh
  }
  return { version: 1, entries: [] };
}

/**
 * Record a failed download item along with the full configuration needed to reconfigure & retry it.
 */
export function recordFailedDownload(entry, historyDir = DEFAULT_HISTORY_DIR) {
  if (!entry || !entry.url) return Promise.resolve();

  writeQueue = writeQueue.then(async () => {
    const { historyDir: dir, failedFile } = getHistoryPaths(historyDir);
    await fs.mkdir(dir, { recursive: true });
    const data = await readFailedDownloads(failedFile);
    const sourceTab = entry.sourceTab === 'vault' ? 'vault' : 'social';

    // Replace any older failure record for the same URL + tab so list stays tidy
    const filtered = data.entries.filter((e) => !(e.url === entry.url && e.sourceTab === sourceTab));
    const record = {
      id: entry.id || crypto.randomUUID(),
      url: String(entry.url),
      platform: String(entry.platform || ''),
      sourceTab,
      error: String(entry.error || 'Tải thất bại'),
      failedAt: entry.failedAt || new Date().toISOString(),
      config: {
        deviceId: entry.config?.deviceId || 'x20',
        outputDir: entry.config?.outputDir || '',
        mediaType: entry.config?.mediaType || 'both',
        audioFormat: entry.config?.audioFormat || 'mp3',
        maxItems: Number(entry.config?.maxItems) || 0,
        cookieMode: entry.config?.cookieMode || 'none',
        cookieBrowser: entry.config?.cookieBrowser || 'chrome',
        cookieFile: entry.config?.cookieFile || '',
        cookieText: entry.config?.cookieText || '',
        proxyEnabled: Boolean(entry.config?.proxyEnabled),
        proxyUrl: entry.config?.proxyUrl || 'http://127.0.0.1:40000',
        convertForX20: Boolean(entry.config?.convertForX20),
        convertToJpg: Boolean(entry.config?.convertToJpg),
        telegramUseAccount: Boolean(entry.config?.telegramUseAccount),
        skipDuplicates: entry.config?.skipDuplicates !== false
      }
    };

    const nextEntries = [record, ...filtered].slice(0, 200);
    const tmpFile = `${failedFile}.tmp`;
    await fs.writeFile(tmpFile, `${JSON.stringify({ version: 1, entries: nextEntries }, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    await fs.rename(tmpFile, failedFile);
  }).catch(() => {});

  return writeQueue;
}

/**
 * Remove one failed entry (by id or by matching url+sourceTab) or clear all failed entries.
 */
export function deleteFailedDownload({ id = null, url = null, sourceTab = null, all = false } = {}, historyDir = DEFAULT_HISTORY_DIR) {
  writeQueue = writeQueue.then(async () => {
    const { historyDir: dir, failedFile } = getHistoryPaths(historyDir);
    await fs.mkdir(dir, { recursive: true });
    const data = await readFailedDownloads(failedFile);

    let nextEntries;
    if (all) {
      nextEntries = [];
    } else if (id) {
      nextEntries = data.entries.filter((e) => e.id !== id);
    } else if (url) {
      nextEntries = data.entries.filter((e) => !(e.url === url && (!sourceTab || e.sourceTab === sourceTab)));
    } else {
      return;
    }

    const tmpFile = `${failedFile}.tmp`;
    await fs.writeFile(tmpFile, `${JSON.stringify({ version: 1, entries: nextEntries }, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    await fs.rename(tmpFile, failedFile);
  }).catch(() => {});

  return writeQueue;
}
