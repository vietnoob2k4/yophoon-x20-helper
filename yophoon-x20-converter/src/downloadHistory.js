import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_HISTORY_DIR = path.join(os.homedir(), '.yophoon-x20-converter');
export const HISTORY_FILE_NAME = 'download_history.json';
export const YTDLP_ARCHIVE_NAME = 'yt-dlp-archive.txt';
export const GALLERYDL_ARCHIVE_NAME = 'gallery-dl-archive.sqlite3';

let writeQueue = Promise.resolve();

export function getHistoryPaths(historyDir = DEFAULT_HISTORY_DIR) {
  const dir = path.resolve(historyDir || DEFAULT_HISTORY_DIR);
  return {
    historyDir: dir,
    historyFile: path.join(dir, HISTORY_FILE_NAME),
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
