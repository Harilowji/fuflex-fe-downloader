import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  isMatchingExamUrl,
  isSafeHttpUrl,
  sanitizeFilename,
  detectMimeType,
  sortQuestionItems,
  sliceQuestionRange,
  createZipImageNamer,
  computeGridCellRect
} = require('../scripts/utils.js');

test('isMatchingExamUrl matches both www and apex FUFLEX exam image URLs only', () => {
  assert.equal(isMatchingExamUrl('https://www.fuflex.site/exams/CEA201_FA26/images'), true);
  assert.equal(isMatchingExamUrl('https://www.fuflex.site/exams/abc-1/images?view=all'), true);
  assert.equal(isMatchingExamUrl('https://fuflex.site/exams/CEA201_FA26/images'), true);
  assert.equal(isMatchingExamUrl('https://fuflex.site/exams/abc-1/images?view=all#q2'), true);
  assert.equal(isMatchingExamUrl('http://fuflex.site/exams/1/images'), false);
  assert.equal(isMatchingExamUrl('https://sub.fuflex.site/exams/1/images'), false);
  assert.equal(isMatchingExamUrl('https://evil.example/exams/1/images'), false);
});

test('isSafeHttpUrl permits http/https and rejects file/javascript/ftp', () => {
  assert.equal(isSafeHttpUrl('https://cdn.example.com/q1.png'), true);
  assert.equal(isSafeHttpUrl('http://localhost:8080/q1.png'), true);
  assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
});

test('detectMimeType identifies PNG, JPEG, WEBP, GIF, BMP magic bytes', () => {
  assert.equal(detectMimeType(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])), 'image/png');
  assert.equal(detectMimeType(new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0])), 'image/jpeg');
  assert.equal(detectMimeType(new Uint8Array([0x47, 0x49, 0x46, 0x38])), 'image/gif');
  assert.equal(detectMimeType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])), 'image/webp');
  assert.equal(detectMimeType(new Uint8Array([0x00, 0x01]), 'image/avif; charset=utf-8'), 'image/avif');
});

test('sanitizeFilename and sortQuestionItems normalize exam artifacts deterministically', () => {
  assert.equal(sanitizeFilename('  CEA201: FA26 / Final?  '), 'CEA201_FA26_Final');
  assert.equal(sanitizeFilename('CON'), 'CON_exam');
  assert.equal(sanitizeFilename(`${'a'.repeat(119)}..b`), 'a'.repeat(119));
  assert.equal(sanitizeFilename("Test\x00\x1fName"), 'Test_Name');
  assert.equal(sanitizeFilename(''), 'FUFLEX_Exam');

  const sorted = sortQuestionItems([
    { domIndex: 0, questionNumber: 10 },
    { domIndex: 1, questionNumber: 2 },
    { domIndex: 2, questionNumber: null }
  ]);
  assert.deepEqual(sorted.map((x) => x.domIndex), [1, 0, 2]);
});


import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('sliceQuestionRange returns bounded slices and rejects inverted ranges', () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }];
  const ok = sliceQuestionRange(items, 2, 4);
  assert.equal(ok.ok, true);
  assert.equal(ok.slice.length, 3);
  assert.equal(ok.slice[0].id, 2);
  assert.equal(ok.slice[2].id, 4);

  const bad = sliceQuestionRange(items, 5, 2);
  assert.equal(bad.ok, false);
  assert.equal(bad.slice.length, 0);
});

test('createZipImageNamer preserves questionNumber across ranges, gaps, and duplicates', () => {
  // Range 20-40 with missing/failed question 21 and duplicate question 20
  const rangeItems = [
    { index: 1, questionNumber: 20 },
    { index: 2, questionNumber: 20 },
    { index: 3, questionNumber: 21 },
    { index: 4, questionNumber: 22 },
    { index: 5, questionNumber: 40 }
  ];
  const nextName = createZipImageNamer(rangeItems, 'png');
  assert.equal(nextName(rangeItems[0], 1), 'Cau_20.png');
  assert.equal(nextName(rangeItems[1], 2), 'Cau_20_2.png');
  // Simulate item 21 failing fetch: item 22 must still be Cau_22.png
  assert.equal(nextName(rangeItems[3], 4), 'Cau_22.png');
  assert.equal(nextName(rangeItems[4], 5), 'Cau_40.png');

  // 3-digit zero padding for 100+ questions
  const largeItems = [{ questionNumber: 5 }, { questionNumber: 105 }];
  const nextLarge = createZipImageNamer(largeItems, 'png');
  assert.equal(nextLarge(largeItems[0], 1), 'Cau_005.png');
  assert.equal(nextLarge(largeItems[1], 2), 'Cau_105.png');
});

test('computeGridCellRect lays out 2-up and 4-up A4 grids with aspect ratio preserved', () => {
  // 2-up A4 (1x2 stacked vertically)
  const top2 = computeGridCellRect({
    pageWidth: 210,
    pageHeight: 297,
    cols: 1,
    rows: 2,
    slotIndex: 0,
    imgWidth: 1600,
    imgHeight: 900,
    margin: 8,
    gap: 8,
    labelHeight: 5,
    padding: 1.5
  });
  const bot2 = computeGridCellRect({
    pageWidth: 210,
    pageHeight: 297,
    cols: 1,
    rows: 2,
    slotIndex: 1,
    imgWidth: 800,
    imgHeight: 1200,
    margin: 8,
    gap: 8,
    labelHeight: 5,
    padding: 1.5
  });

  assert.equal(top2.row, 0);
  assert.equal(bot2.row, 1);
  assert.ok(top2.cell.y + top2.cell.height < bot2.cell.y, '2-up cells must not overlap');
  assert.ok(Math.abs((top2.image.width / top2.image.height) - (1600 / 900)) < 1e-6);
  assert.ok(Math.abs((bot2.image.width / bot2.image.height) - (800 / 1200)) < 1e-6);
  assert.ok(bot2.image.y + bot2.image.height <= 297 - 8);

  // 4-up A4 (2x2 grid)
  const slots4 = [0, 1, 2, 3].map((slotIndex) =>
    computeGridCellRect({
      pageWidth: 210,
      pageHeight: 297,
      cols: 2,
      rows: 2,
      slotIndex,
      imgWidth: slotIndex % 2 === 0 ? 1200 : 700,
      imgHeight: slotIndex % 2 === 0 ? 800 : 1100,
      margin: 8,
      gap: 6,
      labelHeight: 4.5,
      padding: 1.5
    })
  );

  assert.deepEqual(
    slots4.map((s) => [s.col, s.row]),
    [[0, 0], [1, 0], [0, 1], [1, 1]]
  );
  assert.ok(slots4[0].cell.x + slots4[0].cell.width < slots4[1].cell.x, 'left/right columns separated');
  assert.ok(slots4[0].cell.y + slots4[0].cell.height < slots4[2].cell.y, 'top/bottom rows separated');
  for (const s of slots4) {
    assert.ok(s.image.x >= s.cell.x);
    assert.ok(s.image.y >= s.cell.y + 4.5);
    assert.ok(s.image.x + s.image.width <= s.cell.x + s.cell.width + 1e-6);
    assert.ok(s.image.y + s.image.height <= s.cell.y + s.cell.height + 1e-6);
  }
  assert.ok(Math.abs((slots4[0].image.width / slots4[0].image.height) - (1200 / 800)) < 1e-6);
  assert.ok(Math.abs((slots4[1].image.width / slots4[1].image.height) - (700 / 1100)) < 1e-6);
});

test('manifest.json v1.1.0 covers www+apex, avoids plain-HTTP wildcard, and popup.js stays safe', () => {
  const manifest = JSON.parse(readFileSync(resolve(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, '1.1.0');
  assert.equal(manifest.host_permissions.includes('*://*/*'), false);
  assert.equal(manifest.host_permissions.includes('https://www.fuflex.site/*'), true);
  assert.equal(manifest.host_permissions.includes('https://fuflex.site/*'), true);
  assert.equal(manifest.content_scripts[0].matches.includes('https://www.fuflex.site/exams/*/images*'), true);
  assert.equal(manifest.content_scripts[0].matches.includes('https://fuflex.site/exams/*/images*'), true);
  assert.equal(existsSync(resolve(ROOT, manifest.action.default_popup)), true);
  assert.equal(existsSync(resolve(ROOT, manifest.background.service_worker)), true);

  const popupJs = readFileSync(resolve(ROOT, 'popup/popup.js'), 'utf8');
  assert.equal(/\binnerHTML\b/.test(popupJs), false);
  assert.equal(/\balert\s*\(/.test(popupJs), false);
  assert.equal(/fuflex\\\.site/.test(popupJs), false, 'popup.js should reuse utils.EXAM_IMAGES_URL_REGEX');
});
