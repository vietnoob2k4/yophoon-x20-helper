import fs from 'node:fs/promises';
import path from 'node:path';
import { sanitizeFilenameStem } from './config.js';
import { analyzeCompatibility, convertVideo, probeFile } from './ffmpeg.js';

function inside(root, file) {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

// Only process a file reported by this download; keep originals and existing outputs.
export async function convertDownloadedVideoToX20(filePath, outputDir, { signal, onProgress } = {}) {
  signal?.throwIfAborted();
  const root = await fs.realpath(outputDir);
  const input = await fs.realpath(filePath);
  if (!inside(root, input)) throw new Error('Video nằm ngoài thư mục tải về');
  const probe = await probeFile(input);
  signal?.throwIfAborted();
  const analysis = analyzeCompatibility(input, probe, { profileId: 'x20_native' });
  const directory = path.join(root, 'converted_x20', path.relative(root, path.dirname(input)));
  await fs.mkdir(directory, { recursive: true });
  if (!inside(root, await fs.realpath(directory))) throw new Error('Thư mục kết quả nằm ngoài thư mục tải về');
  const stem = sanitizeFilenameStem(path.parse(input).name);
  let target;
  for (let n = 0; ; n++) {
    target = path.join(directory, `${stem}${n ? `_${n}` : ''}.mp4`);
    try {
      const reservation = await fs.open(target, 'wx');
      await reservation.close();
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  try {
    await convertVideo(input, target, analysis, { profileId: 'x20_native', signal }, onProgress);
    return target;
  } catch (error) {
    await fs.rm(target, { force: true });
    throw error;
  }
}
