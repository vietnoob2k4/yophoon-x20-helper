import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as mupdf from 'mupdf';
import { PAD_MODES } from '../src/mangaRenamer.js';
import { computePdfPagePadWidth, formatPdfPageFileName } from '../src/pdfConverter.js';
import { createAppServer } from '../src/server.js';

function createSamplePdfBuffer(pageCount) {
  const doc = new mupdf.PDFDocument();
  try {
    for (let i = 0; i < pageCount; i += 1) {
      const shade = ((i % 5) * 0.15 + 0.2).toFixed(2);
      const page = doc.addPage(
        [0, 0, 200, 300],
        0,
        null,
        `q ${shade} ${shade} 0.9 rg 0 0 200 300 re f Q`
      );
      doc.insertPage(-1, page);
    }
    return Buffer.from(doc.saveToBuffer('').asUint8Array());
  } finally {
    doc.destroy();
  }
}

test('computePdfPagePadWidth and formatPdfPageFileName pad sequentially up to 10000+', () => {
  assert.equal(computePdfPagePadWidth(9, PAD_MODES.AUTO), 2);
  assert.equal(computePdfPagePadWidth(99, PAD_MODES.AUTO), 2);
  assert.equal(computePdfPagePadWidth(120, PAD_MODES.AUTO), 3);
  assert.equal(computePdfPagePadWidth(10000, PAD_MODES.AUTO), 5);
  assert.equal(computePdfPagePadWidth(12, PAD_MODES.FIXED_5), 5);

  assert.equal(formatPdfPageFileName(1, 2, 'jpg'), '01.jpg');
  assert.equal(formatPdfPageFileName(10, 3, 'jpg'), '010.jpg');
  assert.equal(formatPdfPageFileName(10000, 5, 'png'), '10000.png');
});

test('end-to-end HTTP PDF workflow scans folder, lists PDFs via browse, and exports ordered JPG & PNG images', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-pdf-test-'));
  const server = createAppServer();

  try {
    const pdf1 = path.join(rootDir, 'Tập 1.pdf');
    const pdf10 = path.join(rootDir, 'Tập 10.pdf');
    await fs.writeFile(pdf1, createSamplePdfBuffer(3));
    await fs.writeFile(pdf10, createSamplePdfBuffer(2));

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Verify UI includes PDF tab and confirmation modal
    const html = await (await fetch(baseUrl)).text();
    assert.ok(html.includes('id="pdfTabPanel"'));
    assert.ok(html.includes('id="pdfConfirmModal"'));

    // Verify /api/browse returns .pdf files when ext=.pdf is passed
    const browseRes = await fetch(
      `${baseUrl}/api/browse?path=${encodeURIComponent(rootDir)}&ext=.pdf`
    );
    assert.equal(browseRes.status, 200);
    const browseData = await browseRes.json();
    assert.deepEqual(
      browseData.files.map((f) => f.name),
      ['Tập 1.pdf', 'Tập 10.pdf']
    );

    // Scan folder of PDFs
    const scanRes = await fetch(`${baseUrl}/api/pdf/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: rootDir,
        padMode: 'auto',
        imageFormat: 'jpg',
        normalizeNames: true,
        outputMode: 'alongside'
      })
    });
    assert.equal(scanRes.status, 200);
    const scan = await scanRes.json();
    assert.equal(scan.summary.totalPdfs, 2);
    assert.equal(scan.summary.readyPdfs, 2);
    assert.equal(scan.summary.totalPages, 5);
    assert.equal(scan.items[0].outputRelativeFolder, 'Tap_01');
    assert.equal(scan.items[0].sampleRange, '01.jpg … 03.jpg');
    assert.equal(scan.items[1].outputRelativeFolder, 'Tap_10');

    // Convert PDFs to JPG via HTTP + SSE
    const convertRes = await fetch(`${baseUrl}/api/pdf/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: rootDir,
        filePaths: scan.items.map((i) => i.filePath),
        padMode: 'auto',
        imageFormat: 'jpg',
        dpi: 100,
        normalizeNames: true,
        outputMode: 'alongside'
      })
    });
    assert.equal(convertRes.status, 202);
    const job = await convertRes.json();

    const sseRes = await fetch(`${baseUrl}/api/pdf/jobs/${job.id}/events`);
    assert.equal(sseRes.status, 200);
    const sseText = await sseRes.text();
    assert.ok(sseText.includes('event: job_done'));

    const finalJob = await (await fetch(`${baseUrl}/api/pdf/jobs/${job.id}`)).json();
    assert.equal(finalJob.status, 'completed');
    assert.equal(finalJob.completedCount, 2);

    const tap01Files = (await fs.readdir(path.join(rootDir, 'Tap_01'))).sort();
    assert.deepEqual(tap01Files, ['01.jpg', '02.jpg', '03.jpg']);
    const jpgHeader = await fs.readFile(path.join(rootDir, 'Tap_01', '01.jpg'));
    assert.equal(jpgHeader[0], 0xff);
    assert.equal(jpgHeader[1], 0xd8);

    const tap10Files = (await fs.readdir(path.join(rootDir, 'Tap_10'))).sort();
    assert.deepEqual(tap10Files, ['01.jpg', '02.jpg']);

    // Also test single PDF file + fixed_5 + PNG + custom output folder
    const customOut = path.join(rootDir, 'custom_png');
    const convertPngRes = await fetch(`${baseUrl}/api/pdf/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: pdf1,
        padMode: 'fixed_5',
        imageFormat: 'png',
        dpi: 100,
        normalizeNames: true,
        outputMode: 'custom',
        customOutputDir: customOut
      })
    });
    assert.equal(convertPngRes.status, 202);
    const pngJob = await convertPngRes.json();
    await (await fetch(`${baseUrl}/api/pdf/jobs/${pngJob.id}/events`)).text();

    const pngFiles = (await fs.readdir(path.join(customOut, 'Tap_01'))).sort();
    assert.deepEqual(pngFiles, ['00001.png', '00002.png', '00003.png']);
    const pngHeader = await fs.readFile(path.join(customOut, 'Tap_01', '00001.png'));
    assert.equal(pngHeader[0], 0x89);
    assert.equal(pngHeader[1], 0x50);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(rootDir, { recursive: true, force: true });
  }
});
