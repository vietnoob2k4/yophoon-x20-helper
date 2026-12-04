import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { detectImageExtension, ensureX20ImageFile } from '../src/imageCompatibility.js';
import { scanMangaFolder, executeMangaRename } from '../src/mangaRenamer.js';
import { scanComicTarget, extractAndOptimizeComic } from '../src/comicConverter.js';

const exec = promisify(execFile);
async function fixture(dir, filename = 'source.webp') {
  const file = path.join(dir, filename);
  await exec('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=32x32', '-frames:v', '1', file]);
  return file;
}

test('X20 normalization converts WebP and disguised JPG without overwriting existing JPG, while keeping PNG', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-images-'));
  try {
    const webp = await fixture(dir, '01.webp');
    const existing = await fixture(dir, '01.jpg');
    const before = await fs.readFile(existing);
    const result = await ensureX20ImageFile(webp);
    assert.equal(result.outputPath, path.join(dir, '01_1.jpg'));
    assert.deepEqual(await fs.readFile(existing), before);
    assert.equal(detectImageExtension(await fs.readFile(result.outputPath)), '.jpg');
    const rawWebp = await fs.readFile(await fixture(dir));
    const disguised = path.join(dir, 'wrong.jpg');
    await fs.writeFile(disguised, rawWebp);
    const normalized = await ensureX20ImageFile(disguised);
    assert.equal(detectImageExtension(await fs.readFile(normalized.outputPath)), '.jpg');
    await assert.rejects(fs.access(disguised));
    const png = await fixture(dir, 'keep.png');
    const pngBefore = await fs.readFile(png);
    assert.equal((await ensureX20ImageFile(png)).converted, false);
    assert.deepEqual(await fs.readFile(png), pngBefore);
    const corrupt = path.join(dir, 'broken.avif');
    await fs.writeFile(corrupt, 'invalid image');
    await assert.rejects(ensureX20ImageFile(corrupt));
    assert.equal(await fs.readFile(corrupt, 'utf8'), 'invalid image');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('Manga scan previews format changes even for already padded pages; executes conversion and preserves collisions', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-manga-image-'));
  try {
    await fixture(dir, '01.webp');
    const plan = await scanMangaFolder(dir, { renameFolders: false });
    assert.equal(plan.summary.filesToRename, 1);
    assert.equal(plan.groups[0].renameItems[0].newName, '01.jpg');
    assert.equal(plan.groups[0].renameItems[0].needsConversion, true);
    const result = await executeMangaRename(dir, { renameFolders: false });
    assert.deepEqual(result.errors, []);
    assert.equal(result.renamedFiles, 1);
    assert.equal(detectImageExtension(await fs.readFile(path.join(dir, '01.jpg'))), '.jpg');
    await fixture(dir, '01.webp');
    const collision = await scanMangaFolder(dir, { renameFolders: false });
    assert.equal(collision.summary.conflicts, 1);
    const skip = await executeMangaRename(dir, { renameFolders: false });
    assert.equal(skip.renamedFiles, 0);
    await fs.access(path.join(dir, '01.webp'));
    const k8 = await scanMangaFolder(dir, { deviceId: 'k8', renameFolders: false });
    assert.equal(k8.summary.filesToRename, 0);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('CBZ preserve-original mode still normalizes unsupported X20 pages; K8 keeps its existing policy', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-comic-image-'));
  try {
    const webp = await fixture(dir);
    const archive = path.join(dir, 'comic.cbz');
    const zip = new AdmZip();
    zip.addFile('01.webp', await fs.readFile(webp));
    zip.addFile('02.jpg', await fs.readFile(webp));
    zip.writeZip(archive);
    const scan = await scanComicTarget(archive, { optimizeMode: 'none' });
    const item = scan.items[0];
    await extractAndOptimizeComic(item, { optimizeMode: 'none' });
    assert.deepEqual(await fs.readdir(item.outputFolder), ['01.jpg', '02.jpg']);
    for (const name of ['01.jpg', '02.jpg']) assert.equal(detectImageExtension(await fs.readFile(path.join(item.outputFolder, name))), '.jpg');
    const k8Item = { ...item, outputFolder: path.join(dir, 'k8') };
    await extractAndOptimizeComic(k8Item, { optimizeMode: 'none', deviceId: 'k8' });
    assert.ok((await fs.readdir(k8Item.outputFolder)).includes('01.webp'));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('all download modes normalize X20 images automatically without a JPG option, and report decode failures', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-download-image-'));
  try {
    const webp = await fixture(dir);
    const png = await fixture(dir, 'source.png');
    const mock = path.join(dir, 'gallery-dl');
    await fs.writeFile(mock, `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
if (process.argv.includes('--version')) { console.log('test downloader'); process.exit(0); }
const output = process.argv[process.argv.indexOf('-d') + 1];
fs.mkdirSync(output, {recursive:true});
for (const [name, source] of [['01.webp', process.env.IMAGE_WEBP], ['02.png', process.env.IMAGE_PNG], ['03.jpg', process.env.IMAGE_WEBP]]) {
  const file = path.join(output, name); fs.copyFileSync(source, file); console.log(file);
}
if (process.env.BAD_IMAGE) { const file = path.join(output, 'bad.avif'); fs.writeFileSync(file, 'bad'); console.log(file); }
`, { mode: 0o755 });
    const moduleUrl = new URL('../src/socialDownloader.js', import.meta.url).href;
    const run = async (platform, deviceId, outputDir, bad = false) => exec(process.execPath, ['--input-type=module', '-e', `
      import {downloadSocialItem} from ${JSON.stringify(moduleUrl)};
      await downloadSocialItem({platform:${JSON.stringify(platform)},url:'https://example.test/'}, {outputDir:${JSON.stringify(outputDir)}, deviceId:${JSON.stringify(deviceId)}, mediaType:'image', convertToJpg:false});
    `], { env: { ...process.env, GALLERYDL_PATH: mock, IMAGE_WEBP: webp, IMAGE_PNG: png, ...(bad ? { BAD_IMAGE: '1' } : {}) } });
    for (const platform of ['instagram', 'r34', 'pawchive', 'imhentai']) {
      const output = path.join(dir, platform);
      await run(platform, 'x20', output);
      const files = await fs.readdir(output);
      assert.ok(files.includes('01.jpg'), files.join(','));
      assert.ok(!files.includes('01.webp'));
      const images = await Promise.all(files.map((name) => fs.readFile(path.join(output, name))));
      assert.ok(images.every((buffer) => ['.jpg', '.png'].includes(detectImageExtension(buffer))));
    }
    const k8Output = path.join(dir, 'k8');
    await run('instagram', 'k8', k8Output);
    await fs.access(path.join(k8Output, '01.webp'));
    const broken = path.join(dir, 'failure');
    await assert.rejects(run('instagram', 'x20', broken, true));
    await fs.access(path.join(broken, 'bad.avif'));
    await fs.access(path.join(broken, '01.jpg'));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
