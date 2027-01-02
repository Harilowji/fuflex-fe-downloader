(() => {
  const EXAM_IMAGES_URL_REGEX = /^https:\/\/(?:www\.)?fuflex\.site\/exams\/([^/]+)\/images(?:[/?#].*)?$/i;

  function isMatchingExamUrl(url) {
    return typeof url === 'string' && EXAM_IMAGES_URL_REGEX.test(url);
  }

  function isSafeHttpUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return false;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

  function sanitizeFilename(name) {
    if (!name || typeof name !== 'string') return 'FUFLEX_Exam';
    let cleaned = name
      .trim()
      .replace(/[\x00-\x1f\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[_.\-]+|[_.\-]+$/g, '')
      .slice(0, 120)
      .replace(/[_.\-]+$/g, '');
    if (!cleaned) return 'FUFLEX_Exam';
    if (WINDOWS_RESERVED_NAME.test(cleaned)) {
      cleaned = `${cleaned}_exam`;
    }
    return cleaned;
  }

  function detectMimeType(bytes, headerContentType) {
    if (bytes && bytes.length >= 8 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
        bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) {
      return 'image/png';
    }
    if (bytes && bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
      return 'image/jpeg';
    }
    if (bytes && bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return 'image/gif';
    }
    if (bytes && bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
      return 'image/webp';
    }
    if (bytes && bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4D) {
      return 'image/bmp';
    }

    const normalizedHeader = (headerContentType || '').split(';')[0].trim().toLowerCase();
    if (normalizedHeader.startsWith('image/')) {
      return normalizedHeader;
    }
    return 'image/png';
  }

  function sortQuestionItems(items) {
    return [...items].sort((a, b) => {
      if (a.questionNumber !== null && b.questionNumber !== null && a.questionNumber !== b.questionNumber) {
        return a.questionNumber - b.questionNumber;
      }
      return a.domIndex - b.domIndex;
    });
  }

  function sliceQuestionRange(items, startIdx, endIdx) {
    if (!Array.isArray(items) || items.length === 0) {
      return { ok: true, start: 0, end: 0, slice: [] };
    }
    const total = items.length;
    const rawStart = parseInt(startIdx, 10);
    const rawEnd = parseInt(endIdx, 10);
    const start = Number.isInteger(rawStart) ? Math.max(1, Math.min(total, rawStart)) : 1;
    const end = Number.isInteger(rawEnd) ? Math.max(1, Math.min(total, rawEnd)) : total;
    if (Number.isInteger(rawStart) && Number.isInteger(rawEnd) && rawStart > rawEnd) {
      return { ok: false, start: rawStart, end: rawEnd, slice: [] };
    }
    return {
      ok: true,
      start,
      end,
      slice: items.slice(start - 1, end)
    };
  }

  function computeQuestionPadDigits(items) {
    let maxNum = Array.isArray(items) ? items.length : 0;
    if (Array.isArray(items)) {
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const num = Number.isInteger(item?.questionNumber) && item.questionNumber > 0
          ? item.questionNumber
          : Number.isInteger(item?.index) && item.index > 0
            ? item.index
            : i + 1;
        if (num > maxNum) maxNum = num;
      }
    }
    return Math.max(2, String(Math.max(1, maxNum)).length);
  }

  function createZipImageNamer(items, ext = 'png') {
    const padDigits = computeQuestionPadDigits(items);
    const usedCounts = new Map();
    const safeExt = String(ext || 'png').replace(/^\.+/, '').toLowerCase() || 'png';

    return function nextFilename(item, fallbackNumber = 1) {
      const rawNum = Number.isInteger(item?.questionNumber) && item.questionNumber > 0
        ? item.questionNumber
        : Number.isInteger(item?.index) && item.index > 0
          ? item.index
          : Math.max(1, parseInt(fallbackNumber, 10) || 1);
      const padded = String(rawNum).padStart(padDigits, '0');
      const seen = (usedCounts.get(rawNum) || 0) + 1;
      usedCounts.set(rawNum, seen);
      return seen === 1
        ? `Cau_${padded}.${safeExt}`
        : `Cau_${padded}_${seen}.${safeExt}`;
    };
  }

  function computeGridCellRect({
    pageWidth = 210,
    pageHeight = 297,
    cols = 1,
    rows = 2,
    slotIndex = 0,
    imgWidth = 1,
    imgHeight = 1,
    margin = 8,
    gap = 6,
    labelHeight = 5,
    padding = 1.5
  } = {}) {
    const safeCols = Math.max(1, Math.floor(cols) || 1);
    const safeRows = Math.max(1, Math.floor(rows) || 1);
    const totalSlots = safeCols * safeRows;
    const normalizedSlot = ((Math.floor(slotIndex) || 0) % totalSlots + totalSlots) % totalSlots;
    const col = normalizedSlot % safeCols;
    const row = Math.floor(normalizedSlot / safeCols);

    const cellWidth = Math.max(1, (pageWidth - margin * 2 - gap * (safeCols - 1)) / safeCols);
    const cellHeight = Math.max(1, (pageHeight - margin * 2 - gap * (safeRows - 1)) / safeRows);
    const cellX = margin + col * (cellWidth + gap);
    const cellY = margin + row * (cellHeight + gap);

    const availX = cellX + padding;
    const availY = cellY + labelHeight + padding;
    const availWidth = Math.max(1, cellWidth - padding * 2);
    const availHeight = Math.max(1, cellHeight - labelHeight - padding * 2);

    const safeImgW = Math.max(1, Number(imgWidth) || 1);
    const safeImgH = Math.max(1, Number(imgHeight) || 1);
    const scale = Math.min(availWidth / safeImgW, availHeight / safeImgH);
    const drawWidth = safeImgW * scale;
    const drawHeight = safeImgH * scale;

    const drawX = availX + (availWidth - drawWidth) / 2;
    const drawY = availY + (availHeight - drawHeight) / 2;

    return {
      col,
      row,
      cell: { x: cellX, y: cellY, width: cellWidth, height: cellHeight },
      label: { x: cellX + padding, y: cellY + labelHeight * 0.72 },
      image: { x: drawX, y: drawY, width: drawWidth, height: drawHeight }
    };
  }

  const api = {
    EXAM_IMAGES_URL_REGEX,
    isMatchingExamUrl,
    isSafeHttpUrl,
    sanitizeFilename,
    detectMimeType,
    sortQuestionItems,
    sliceQuestionRange,
    computeQuestionPadDigits,
    createZipImageNamer,
    computeGridCellRect
  };

  globalThis.__fuflexUtils = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
