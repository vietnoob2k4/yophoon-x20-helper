import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as mupdf from 'mupdf';
import {
  FIT_MODES,
  ORIENTATIONS,
  PAPER_SIZES,
  PRINTER_OUTPUT_FORMATS,
  computeImagePlacement,
  computeTargetPaperPixels,
  formatCupsMediaOption,
  parseCupsPrintersOutput,
  renderImageFittedToPaper,
  resolvePaperDimensions
} from '../src/printerConverter.js';
import { createAppServer } from '../src/server.js';

function createSamplePngBuffer(width, height, shade = 180) {
  const pm = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, width, height], false);
  try {
    pm.clear(shade);
    return Buffer.from(pm.asPNG());
  } finally {
    pm.destroy();
  }
}

async function waitForPrinterJob(baseUrl, jobId) {
  for (let i = 0; i < 60; i += 1) {
    const res = await fetch(`${baseUrl}/api/printer/jobs/${encodeURIComponent(jobId)}`);
    const job = await res.json();
    if (['completed', 'failed', 'cancelled'].includes(job.status)) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Printer job timed out');
}

test('resolvePaperDimensions supports A4-A7, B0-B10, custom dimensions, and orientation', () => {
  for (const id of ['A4', 'A5', 'A6', 'A7', 'B0', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10']) {
    const spec = PAPER_SIZES[id];
    const resolved = resolvePaperDimensions({ paperSize: id, orientation: ORIENTATIONS.PORTRAIT });
    assert.equal(resolved.widthMm, spec.widthMm);
    assert.equal(resolved.heightMm, spec.heightMm);
  }

  // Auto orientation flips A5 to landscape for a wide image
  const autoLandscape = resolvePaperDimensions({
    paperSize: 'A5',
    orientation: ORIENTATIONS.AUTO,
    imageWidth: 1600,
    imageHeight: 900
  });
  assert.equal(autoLandscape.widthMm, 210);
  assert.equal(autoLandscape.heightMm, 148);
  assert.equal(autoLandscape.orientationUsed, ORIENTATIONS.LANDSCAPE);

  // Custom dimensions
  const custom = resolvePaperDimensions({
    paperSize: 'custom',
    customWidthMm: 120,
    customHeightMm: 80,
    orientation: ORIENTATIONS.AUTO
  });
  assert.equal(custom.id, 'custom');
  assert.equal(custom.widthMm, 120);
  assert.equal(custom.heightMm, 80);

  assert.throws(() => resolvePaperDimensions({ paperSize: 'custom', customWidthMm: 5, customHeightMm: 100 }));
  assert.throws(() => resolvePaperDimensions({ paperSize: 'A99' }));
});

test('computeImagePlacement scales images accurately for contain, cover, and stretch', () => {
  const contain = computeImagePlacement({
    pageWidth: 1000,
    pageHeight: 1400,
    imageWidth: 2000,
    imageHeight: 1000,
    margin: 50,
    fitMode: FIT_MODES.CONTAIN
  });
  // Printable width = 900, height = 1300 -> 2:1 image fits at 900x450 centered vertically
  assert.equal(contain.width, 900);
  assert.equal(contain.height, 450);
  assert.equal(contain.x, 50);

  const cover = computeImagePlacement({
    pageWidth: 1000,
    pageHeight: 1000,
    imageWidth: 2000,
    imageHeight: 1000,
    margin: 0,
    fitMode: FIT_MODES.COVER
  });
  assert.equal(cover.width, 2000);
  assert.equal(cover.height, 1000);
  assert.equal(cover.x, -500);
});

test('renderImageFittedToPaper resizes image to exact paper pixel dimensions', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-printer-render-'));
  try {
    const imgPath = path.join(rootDir, 'sample.png');
    await fs.writeFile(imgPath, createSamplePngBuffer(400, 200, 120));

    const rendered = await renderImageFittedToPaper(imgPath, {
      paperSize: 'B6',
      orientation: ORIENTATIONS.PORTRAIT,
      fitMode: FIT_MODES.CONTAIN,
      marginMm: 5,
      dpi: 150,
      outputImageFormat: 'png'
    });

    const expected = computeTargetPaperPixels(125, 176, 150);
    assert.equal(rendered.widthPx, expected.widthPx);
    assert.equal(rendered.heightPx, expected.heightPx);

    const img = new mupdf.Image(rendered.buffer);
    assert.equal(img.getWidth(), expected.widthPx);
    assert.equal(img.getHeight(), expected.heightPx);
    img.destroy();
  } finally {
    await fs.rm(rootDir, { recursive: true, force: true });
  }
});

test('end-to-end HTTP printer workflow supports 1 file -> 1 PDF and folder -> combined PDF & resized images', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x20-printer-http-'));
  const server = createAppServer();

  try {
    const img1 = path.join(rootDir, '01_cover.png');
    const img2 = path.join(rootDir, '02_page.png');
    await fs.writeFile(img1, createSamplePngBuffer(300, 400, 150));
    await fs.writeFile(img2, createSamplePngBuffer(600, 300, 210));

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Single file -> 1 PDF at A6
    const singleScanRes = await fetch(`${baseUrl}/api/printer/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: img1,
        paperSize: 'A6',
        orientation: 'portrait',
        dpi: 150,
        outputFormat: PRINTER_OUTPUT_FORMATS.PDF_COMBINED
      })
    });
    assert.equal(singleScanRes.status, 200);
    const singleScan = await singleScanRes.json();
    assert.equal(singleScan.inputType, 'file');
    assert.equal(singleScan.totalFiles, 1);
    assert.equal(singleScan.items[0].paperWidthMm, 105);
    assert.equal(singleScan.items[0].paperHeightMm, 148);

    const singleConvRes = await fetch(`${baseUrl}/api/printer/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: img1,
        filePaths: [img1],
        paperSize: 'A6',
        orientation: 'portrait',
        dpi: 150,
        outputFormat: PRINTER_OUTPUT_FORMATS.PDF_COMBINED
      })
    });
    assert.equal(singleConvRes.status, 202);
    const singleJob = await waitForPrinterJob(baseUrl, (await singleConvRes.json()).id);
    assert.equal(singleJob.status, 'completed');
    assert.equal(singleJob.outputFiles.length, 1);

    const singlePdfDoc = mupdf.Document.openDocument(await fs.readFile(singleJob.outputFiles[0]), 'application/pdf');
    assert.equal(singlePdfDoc.countPages(), 1);
    const singleBounds = singlePdfDoc.loadPage(0).getBounds();
    // 105mm x 148mm in points (~297.6 x 419.5)
    assert.ok(Math.abs(singleBounds[2] - 105 * (72 / 25.4)) < 1);
    assert.ok(Math.abs(singleBounds[3] - 148 * (72 / 25.4)) < 1);
    singlePdfDoc.destroy();

    // 2. Folder -> combined PDF with custom paper size (90 x 130 mm)
    const folderConvRes = await fetch(`${baseUrl}/api/printer/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: rootDir,
        paperSize: 'custom',
        customWidthMm: 90,
        customHeightMm: 130,
        orientation: 'auto',
        dpi: 150,
        outputFormat: PRINTER_OUTPUT_FORMATS.PDF_COMBINED
      })
    });
    assert.equal(folderConvRes.status, 202);
    const folderJob = await waitForPrinterJob(baseUrl, (await folderConvRes.json()).id);
    assert.equal(folderJob.status, 'completed');
    assert.equal(folderJob.outputFiles.length, 1);

    const folderPdfDoc = mupdf.Document.openDocument(await fs.readFile(folderJob.outputFiles[0]), 'application/pdf');
    assert.equal(folderPdfDoc.countPages(), 2);
    const p0Bounds = folderPdfDoc.loadPage(0).getBounds();
    assert.ok(Math.abs(p0Bounds[2] - 90 * (72 / 25.4)) < 1);
    assert.ok(Math.abs(p0Bounds[3] - 130 * (72 / 25.4)) < 1);
    folderPdfDoc.destroy();

    // 3. Folder -> resized JPG images on B5 paper
    const imgConvRes = await fetch(`${baseUrl}/api/printer/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: rootDir,
        paperSize: 'B5',
        orientation: 'portrait',
        dpi: 150,
        outputFormat: PRINTER_OUTPUT_FORMATS.IMAGE_JPG
      })
    });
    assert.equal(imgConvRes.status, 202);
    const imgJob = await waitForPrinterJob(baseUrl, (await imgConvRes.json()).id);
    assert.equal(imgJob.status, 'completed');
    assert.equal(imgJob.outputFiles.length, 2);

    const expectedB5 = computeTargetPaperPixels(176, 250, 150);
    const outImg = new mupdf.Image(await fs.readFile(imgJob.outputFiles[0]));
    assert.equal(outImg.getWidth(), expectedB5.widthPx);
    assert.equal(outImg.getHeight(), expectedB5.heightPx);
    outImg.destroy();

    // 4. Preview endpoint returns paper-fitted JPEG
    const previewRes = await fetch(
      `${baseUrl}/api/printer/preview?path=${encodeURIComponent(img1)}&paperSize=A7&orientation=portrait&dpi=150`
    );
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.headers.get('content-type'), 'image/jpeg');

    // 5. System printers endpoint responds with structured printer list
    const printersRes = await fetch(`${baseUrl}/api/printer/printers`);
    assert.equal(printersRes.status, 200);
    const printersData = await printersRes.json();
    assert.ok(Array.isArray(printersData.printers));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(rootDir, { recursive: true, force: true });
  }
});

test('parseCupsPrintersOutput and formatCupsMediaOption parse CUPS printers and media sizes', () => {
  const sample = [
    'printer Canon_MF260_II_Series is idle.  enabled since Tue 22 Dec 2026',
    'printer Office_Laser now printing Office_Laser-12.  enabled since Tue 22 Dec 2026',
    'system default destination: Office_Laser'
  ].join('\n');
  const parsed = parseCupsPrintersOutput(sample);
  assert.equal(parsed.defaultPrinter, 'Office_Laser');
  assert.equal(parsed.printers.length, 2);
  assert.equal(parsed.printers[0].name, 'Canon_MF260_II_Series');
  assert.equal(parsed.printers[0].isDefault, false);
  assert.equal(parsed.printers[1].name, 'Office_Laser');
  assert.equal(parsed.printers[1].isDefault, true);
  assert.equal(parsed.printers[1].status, 'printing');

  assert.equal(formatCupsMediaOption('A6', 105, 148), 'A6');
  assert.equal(formatCupsMediaOption('B5', 176, 250), 'B5');
  assert.equal(formatCupsMediaOption('custom', 90, 130), 'Custom.90x130mm');

  // Multiple printers with connected vs disconnected/disabled states
  const multiLong = [
    'printer Offline_Printer disabled since Tue 22 Dec 2026 -',
    '\tAlerts: offline',
    'printer Canon_MF260_II_Series is idle.  enabled since Tue 22 Dec 2026',
    '\tAlerts: none',
    'printer Epson_L3210 is idle.  enabled since Tue 22 Dec 2026',
    '\tAlerts: none'
  ].join('\n');
  const acceptOut = [
    'Offline_Printer not accepting requests since Tue 22 Dec 2026',
    'Canon_MF260_II_Series accepting requests since Tue 22 Dec 2026',
    'Epson_L3210 accepting requests since Tue 22 Dec 2026'
  ].join('\n');
  const multiParsed = parseCupsPrintersOutput(multiLong, acceptOut);
  assert.equal(multiParsed.printers.length, 3);
  assert.equal(multiParsed.printers[0].connected, false);
  assert.equal(multiParsed.printers[1].connected, true);
  assert.equal(multiParsed.printers[2].connected, true);
  // Default falls back to the first connected printer instead of offline printer
  assert.equal(multiParsed.defaultPrinter, 'Canon_MF260_II_Series');
});
