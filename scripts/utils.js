(() => {
  const EXAM_IMAGES_URL_REGEX = /^https:\/\/www\.fuflex\.site\/exams\/([^/]+)\/images(?:[/?#].*)?$/i;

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

  const api = {
    EXAM_IMAGES_URL_REGEX,
    isMatchingExamUrl,
    isSafeHttpUrl,
    sanitizeFilename,
    detectMimeType,
    sortQuestionItems,
    sliceQuestionRange
  };

  globalThis.__fuflexUtils = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
