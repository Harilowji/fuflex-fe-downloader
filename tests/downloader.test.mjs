import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  isMatchingExamUrl,
  isSafeHttpUrl,
  sanitizeFilename,
  detectMimeType,
  sortQuestionItems
} = require('../scripts/utils.js');

test('isMatchingExamUrl matches valid FUFLEX exam image URLs only', () => {
  assert.equal(isMatchingExamUrl('https://www.fuflex.site/exams/CEA201_FA26/images'), true);
  assert.equal(isMatchingExamUrl('https://www.fuflex.site/exams/abc-1/images?view=all'), true);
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
