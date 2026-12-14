import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
const exec = promisify(execFile);

test('Facebook downloads preserve Unicode paths when stdout/stderr split a character after 12 files', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'facebook-paths-'));
  try {
    const source = path.join(root, 'source.png');
    await exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=16x16', '-frames:v', '1', source]);
    const mock = path.join(root, 'gallery-dl.cjs');
    await fs.writeFile(mock, String.raw`#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
if (process.argv.includes('--version')) { console.log('mock gallery-dl'); process.exit(0); }
if (process.env.PYTHONIOENCODING !== 'utf-8' || process.env.PYTHONUTF8 !== '1') {
  throw new Error('Downloader pipes must use UTF-8 on Windows');
}
const root = process.argv[process.argv.indexOf('-d') + 1];
fs.mkdirSync(root, {recursive: true});
const delay = () => new Promise(resolve => setTimeout(resolve, 25));
(async () => {
  for (let i = 1; i <= 20; i++) {
    const file = path.join(root, String(i).padStart(2, '0') + '_ảnh_😀.png');
    fs.copyFileSync(process.env.PNG_FIXTURE, file);
    const buffer = Buffer.from(file + '\n');
    if (i === 13) {
      const split = buffer.indexOf(Buffer.from('ảnh')) + 1;
      process.stdout.write(buffer.subarray(0, split));
      await delay();
      process.stdout.write(buffer.subarray(split));
      const warning = Buffer.from('[facebook][warning] Đường dẫn tải về hợp lệ\n');
      const cut = warning.indexOf(Buffer.from('Đường')) + 1;
      process.stderr.write(warning.subarray(0, cut));
      await delay();
      process.stderr.write(warning.subarray(cut));
    } else { process.stdout.write(buffer); }
  }
})();
`, {mode: 0o755});
    const moduleUrl = new URL('../src/socialDownloader.js', import.meta.url).href;
    const outputDir = path.join(root, 'output');
    const { stdout } = await exec(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import { downloadSocialItem } from ${JSON.stringify(moduleUrl)};
      const progress = [];
      const result = await downloadSocialItem({ platform: 'facebook', url: 'https://www.facebook.com/test/photos' }, {
        outputDir: ${JSON.stringify(outputDir)}, deviceId: 'x20', mediaType: 'image', convertToJpg: true
      }, event => progress.push(event.lastMessage));
      assert.equal(result.downloadedCount, 20);
      assert.ok(progress.every(line => !line.includes('\uFFFD')), JSON.stringify(progress));
      assert.ok(progress.some(line => line.includes('Đường dẫn tải về hợp lệ')));
      console.log('PASS 20 Facebook files');
    `], { env: { ...process.env, GALLERYDL_PATH: mock, PNG_FIXTURE: source } });
    assert.match(stdout, /PASS 20/);
    const files = await fs.readdir(outputDir);
    assert.equal(files.length, 20);
    assert.ok(files.every(name => name.endsWith('.jpg') && name.includes('_ảnh_😀')));
  } finally { await fs.rm(root, {recursive: true, force: true}); }
});

test('Facebook name normalization is scoped to Facebook for both download tools', async () => {
  const { buildGalleryDlArgs, buildYtDlpArgs } = await import('../src/socialDownloader.js');
  const gallery = buildGalleryDlArgs('https://www.facebook.com/test/photos');
  const setting = gallery.find(arg => arg.startsWith('extractor.facebook.path-restrict='));
  assert.ok(setting);
  const replacements = JSON.parse(setting.slice(setting.indexOf('=') + 1));
  assert.equal(replacements['đ'], 'd');
  assert.equal(replacements['Đ'], 'D');
  const video = buildYtDlpArgs('https://fb.watch/abc/');
  assert.ok(video.includes('--replace-in-metadata'));
  assert.ok(video.includes('[đ]'));
  assert.ok(video.includes('[Đ]'));
  for (const url of ['https://www.instagram.com/test/', 'https://x.com/test/status/1', 'https://www.tiktok.com/@test/video/123']) {
    assert.ok(!buildGalleryDlArgs(url).some(arg => arg.startsWith('extractor.facebook.path-restrict=')));
    assert.ok(!buildYtDlpArgs(url).includes('--replace-in-metadata'));
  }
});

test('installed Facebook downloaders format Vietnamese usernames without accents before saving', {
  skip: !process.env.GALLERYDL_PYTHON || !process.env.YTDLP_PYTHON
}, async () => {
  const { buildGalleryDlArgs, buildYtDlpArgs } = await import('../src/socialDownloader.js');
  const names = ['Nguyễn Văn An', 'Đặng Thị Ánh', 'ĐẶNG THỊ ÁNH', 'Trần Đỗ Thủy Nguyễn', 'Nguyen Van An', 'Đặng Thị Ánh'.normalize('NFD')];
  const expected = ['Nguyen Van An', 'Dang Thi Anh', 'DANG THI ANH', 'Tran Do Thuy Nguyen', 'Nguyen Van An', 'Dang Thi Anh'];
  const payload = JSON.stringify({ names, gallery: buildGalleryDlArgs('https://www.facebook.com/test/photos'), yt: buildYtDlpArgs('https://fb.watch/test') });
  const { stdout: galleryOut } = await exec(process.env.GALLERYDL_PYTHON, ['-c', `
import json,sys
from gallery_dl import config,extractor
from gallery_dl.path import PathFormat
payload=json.loads(sys.argv[1])
setting=next(value.split('=',1)[1] for value in payload['gallery'] if value.startswith('extractor.facebook.path-restrict='))
config.set(('extractor','facebook'),'path-restrict',json.loads(setting))
formatter=PathFormat(extractor.find('https://www.facebook.com/test/photos'))
paths=[formatter.build_directory({'category':'facebook','username':name,'title':'','set_id':''}) for name in payload['names']]
assert all(parts[0]=='facebook' for parts in paths)
print(json.dumps([parts[1] for parts in paths]))
`, payload]);
  assert.deepEqual(JSON.parse(galleryOut), expected);
  const { stdout: videoOut } = await exec(process.env.YTDLP_PYTHON, ['-c', `
import json,sys,os
import yt_dlp
from yt_dlp.postprocessor.metadataparser import MetadataParserPP
payload=json.loads(sys.argv[1])
options=yt_dlp.parse_options(payload['yt']).ydl_opts
options['quiet']=True
paths=[]
with yt_dlp.YoutubeDL(options) as downloader:
 for name in payload['names']:
  info={'uploader':name,'id':'123','upload_date':'20261214','ext':'mp4'}
  for processor in options.get('postprocessors',[]):
   if processor['key']=='MetadataParser': MetadataParserPP(downloader,processor['actions']).run(info)
  paths.append(os.path.basename(os.path.dirname(downloader.prepare_filename(info))))
print(json.dumps(paths))
`, payload]);
  assert.deepEqual(JSON.parse(videoOut), expected);
});
