import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import AdmZip from 'adm-zip';
import * as mupdf from 'mupdf';
import { processComicImageBuffer } from '../src/comicConverter.js';
import { createAppServer } from '../src/server.js';

function createSolidPng(width, height, fillByte = 180) {
  const pm = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, width, height], false);
  pm.clear(fillByte);
  const png = pm.asPNG();
  pm.destroy();
  return Buffer.from(png);
}

function createSplitSpreadPng(width, height, leftByte = 30, rightByte = 220) {
  const pm = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, width, height], false);
  const pixels = pm.getPixels();
  const mid = Math.floor(width / 2);
  const stride = pm.getStride();
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * stride;
    for (let x = 0; x < width; x += 1) {
      const val = x < mid ? leftByte : rightByte;
      const off = rowOff + x * 3;
      pixels[off] = val;
      pixels[off + 1] = val;
      pixels[off + 2] = val;
    }
  }
  const png = pm.asPNG();
  pm.destroy();
  return Buffer.from(png);
}

function sampleCenterBrightness(imgBuf) {
  const img = new mupdf.Image(imgBuf);
  const pm = img.toPixmap();
  try {
    const x = Math.floor(pm.getWidth() / 2);
    const y = Math.floor(pm.getHeight() / 2);
    const n = pm.getNumberOfComponents();
    const off = y * pm.getStride() + x * n;
    return {
      width: pm.getWidth(),
      height: pm.getHeight(),
      r: pm.getPixels()[off]
    };
  } finally {
    pm.destroy();
    img.destroy();
  }
}

test('processComicImageBuffer downscales oversized portrait images for X20', () => {
  const bigPng = createSolidPng(1600, 2400, 150);
  const outputs = processComicImageBuffer(bigPng, '.png', {
    optimizeMode: 'x20_800',
    imageFormat: 'jpg',
    jpegQuality: 80,
    splitDoublePages: false
  });

  assert.equal(outputs.length, 1);
  assert.equal(outputs[0].ext, 'jpg');

  const info = sampleCenterBrightness(outputs[0].buffer);
  assert.ok(info.width <= 800, `Expected width <= 800, got ${info.width}`);
  assert.ok(info.height <= 1200, `Expected height <= 1200, got ${info.height}`);
});

test('processComicImageBuffer splits double-page spreads in RTL and LTR order', () => {
  const spreadPng = createSplitSpreadPng(1600, 1000, 20, 230);

  const rtl = processComicImageBuffer(spreadPng, '.png', {
    optimizeMode: 'x20_800',
    imageFormat: 'jpg',
    jpegQuality: 80,
    splitDoublePages: true,
    splitDirection: 'rtl'
  });
  assert.equal(rtl.length, 2);
  const rtlFirst = sampleCenterBrightness(rtl[0].buffer);
  const rtlSecond = sampleCenterBrightness(rtl[1].buffer);
  assert.ok(rtlFirst.r > 180, 'RTL first page should be bright right half');
  assert.ok(rtlSecond.r < 70, 'RTL second page should be dark left half');

  const ltr = processComicImageBuffer(spreadPng, '.png', {
    optimizeMode: 'x20_800',
    imageFormat: 'jpg',
    jpegQuality: 80,
    splitDoublePages: true,
    splitDirection: 'ltr'
  });
  assert.equal(ltr.length, 2);
  const ltrFirst = sampleCenterBrightness(ltr[0].buffer);
  const ltrSecond = sampleCenterBrightness(ltr[1].buffer);
  assert.ok(ltrFirst.r < 70, 'LTR first page should be dark left half');
  assert.ok(ltrSecond.r > 180, 'LTR second page should be bright right half');
});

test('end-to-end HTTP CBZ workflow scans, extracts, splits spreads, and optimizes images', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yophoon-comic-test-'));
  const cbzPath = path.join(tmpDir, 'Tap 1.cbz');

  const zip = new AdmZip();
  zip.addFile('1.png', createSolidPng(1200, 1800, 100));
  zip.addFile('2.png', createSplitSpreadPng(1600, 1000, 30, 220));
  zip.addFile('10.png', createSolidPng(1200, 1800, 200));
  zip.writeZip(cbzPath);

  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const scanRes = await fetch(`${baseUrl}/api/comic/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: tmpDir,
        optimizeMode: 'x20_800',
        imageFormat: 'jpg',
        splitDoublePages: true,
        splitDirection: 'rtl'
      })
    });
    assert.equal(scanRes.status, 200);
    const scanData = await scanRes.json();
    assert.equal(scanData.summary.totalArchives, 1);
    assert.equal(scanData.summary.readyArchives, 1);
    assert.equal(scanData.summary.totalImages, 3);

    const convertRes = await fetch(`${baseUrl}/api/comic/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: tmpDir,
        filePaths: [cbzPath],
        optimizeMode: 'x20_800',
        imageFormat: 'jpg',
        splitDoublePages: true,
        splitDirection: 'rtl',
        jpegQuality: 80
      })
    });
    assert.equal(convertRes.status, 202);
    const jobStart = await convertRes.json();

    let finalJob = jobStart;
    const deadline = Date.now() + 10000;
    while (finalJob.status === 'running' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
      const pollRes = await fetch(`${baseUrl}/api/comic/jobs/${jobStart.id}`);
      finalJob = await pollRes.json();
    }

    assert.equal(finalJob.status, 'completed');
    assert.equal(finalJob.items[0].outputPages, 4);

    const outFiles = (await fs.readdir(finalJob.items[0].outputFolder)).sort();
    assert.deepEqual(outFiles, ['01.jpg', '02.jpg', '03.jpg', '04.jpg']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

