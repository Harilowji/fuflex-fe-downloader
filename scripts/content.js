(() => {
  if (window.__fuflexFeDownloaderLoaded) {
    return;
  }
  window.__fuflexFeDownloaderLoaded = true;

  const utils = globalThis.__fuflexUtils || {};
  const EXAM_URL_REGEX =
    utils.EXAM_IMAGES_URL_REGEX || /^https:\/\/(?:www\.)?fuflex\.site\/exams\/([^/]+)\/images(?:[/?#].*)?$/i;
  const QUESTION_IMG_SELECTOR = 'img[alt^="Câu hỏi"]';
  const FALLBACK_ALT_REGEX = /(?:câu(?:\s*hỏi)?|cau(?:\s*hoi)?|question)/i;

  let activeScanToken = 0;

  function isExamImagesPage() {
    return EXAM_URL_REGEX.test(window.location.href);
  }

  function sanitizeFilename(name) {
    if (typeof utils.sanitizeFilename === 'function') {
      return utils.sanitizeFilename(name);
    }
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
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(cleaned)) {
      cleaned = `${cleaned}_exam`;
    }
    return cleaned;
  }

  function isElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function extractExamTitle() {
    const ignoredTexts = new Set([
      'fuflex',
      'trang chủ',
      'đề thi',
      'đăng nhập',
      'đăng ký',
      'tài khoản',
      'menu',
      'danh sách câu hỏi',
      'chế độ xem'
    ]);

    const examCodePattern = /[A-Z]{2,}[0-9]{2,}[A-Z0-9_-]*/i;
    const candidateSelectors = [
      'main h3',
      'header h3',
      'h3',
      'main h1',
      'main h2',
      'header h1',
      'header h2',
      '[data-exam-title]'
    ];

    const candidates = [];
    for (const selector of candidateSelectors) {
      const nodes = document.querySelectorAll(selector);
      for (const node of nodes) {
        if (!isElementVisible(node)) continue;
        const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text || text.length > 160) continue;
        if (ignoredTexts.has(text.toLowerCase())) continue;
        candidates.push({ tag: node.tagName.toLowerCase(), text });
      }
    }

    // Ưu tiên h3 hoặc text có mã môn/mã đề thi (ví dụ: CEA201_FA26_FE_443202)
    const codeMatch = candidates.find((c) => examCodePattern.test(c.text));
    if (codeMatch) {
      return sanitizeFilename(codeMatch.text);
    }

    const h3Match = candidates.find((c) => c.tag === 'h3');
    if (h3Match) {
      return sanitizeFilename(h3Match.text);
    }

    if (candidates.length > 0) {
      return sanitizeFilename(candidates[0].text);
    }

    // Fallback từ URL: /exams/<examId>/images
    const urlMatch = window.location.href.match(EXAM_URL_REGEX);
    if (urlMatch && urlMatch[1]) {
      try {
        return sanitizeFilename(decodeURIComponent(urlMatch[1]));
      } catch {
        return sanitizeFilename(urlMatch[1]);
      }
    }

    const docTitle = (document.title || '')
      .replace(/\s*[|\-–]\s*fuflex.*$/i, '')
      .trim();
    return sanitizeFilename(docTitle || 'FUFLEX_Exam');
  }

  function queryQuestionImageNodes() {
    const primary = Array.from(document.querySelectorAll(QUESTION_IMG_SELECTOR));
    if (primary.length > 0) {
      return primary;
    }

    const containers = [
      document.querySelector('main'),
      document.querySelector('[role="main"]'),
      document.querySelector('article'),
      document.body
    ].filter(Boolean);

    const seenRoots = new Set();
    for (const root of containers) {
      if (seenRoots.has(root)) continue;
      seenRoots.add(root);
      const matched = Array.from(root.querySelectorAll('img[alt]')).filter((img) => {
        if (img.closest('header, nav, footer')) return false;
        const alt = (img.getAttribute('alt') || '').trim();
        return Boolean(alt) && FALLBACK_ALT_REGEX.test(alt);
      });
      if (matched.length > 0) {
        return matched;
      }
    }
    return [];
  }

  function getQuestionImages() {
    const nodes = queryQuestionImageNodes();
    const items = nodes.map((img, domIndex) => {
      const alt = (img.getAttribute('alt') || '').trim();
      const numMatch = alt.match(/(\d+)/);
      const questionNumber = numMatch ? parseInt(numMatch[1], 10) : null;
      return { img, alt, domIndex, questionNumber };
    });
    if (typeof utils.sortQuestionItems === 'function') {
      return utils.sortQuestionItems(items);
    }
    return items.sort((a, b) => {
      if (a.questionNumber !== null && b.questionNumber !== null && a.questionNumber !== b.questionNumber) {
        return a.questionNumber - b.questionNumber;
      }
      return a.domIndex - b.domIndex;
    });
  }

  function isImageLoaded(img) {
    const src = img.currentSrc || img.src || '';
    return Boolean(src) && img.complete && img.naturalWidth > 0;
  }

  function collectImageStats() {
    const items = getQuestionImages();
    let loaded = 0;
    const list = items.map((item, idx) => {
      const ok = isImageLoaded(item.img);
      if (ok) loaded += 1;
      return {
        index: idx + 1,
        questionNumber: item.questionNumber ?? idx + 1,
        alt: item.alt || `Câu hỏi ${idx + 1}`,
        src: item.img.currentSrc || item.img.src || '',
        loaded: ok,
        width: item.img.naturalWidth || 0,
        height: item.img.naturalHeight || 0
      };
    });

    return {
      total: items.length,
      loaded,
      items: list
    };
  }

  function isButtonMarkedActive(el) {
    if (!el) return false;
    if (el.getAttribute('aria-pressed') === 'true') return true;
    if (el.getAttribute('aria-selected') === 'true') return true;
    if (el.getAttribute('aria-current') === 'true') return true;
    if (el.getAttribute('aria-checked') === 'true') return true;
    if (el.dataset && el.dataset.state === 'active') return true;
    if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio') && el.checked) return true;

    const cls = (el.className || '').toString().toLowerCase();
    return /\b(active|selected|is-active)\b/.test(cls);
  }

  function findVerticalScrollControl() {
    const interactive = document.querySelectorAll(
      'button, [role="button"], a, label, [role="tab"], [role="radio"], [role="switch"], input[type="button"], input[type="radio"], input[type="checkbox"]'
    );

    let bestMatch = null;
    for (const el of interactive) {
      if (!isElementVisible(el)) continue;
      const rawText =
        el.tagName === 'INPUT'
          ? el.value || el.getAttribute('aria-label') || ''
          : el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '';
      const normalized = rawText.replace(/\s+/g, ' ').trim().toLowerCase();
      if (!normalized || normalized.length > 60) continue;

      if (normalized === 'cuộn dọc') {
        return el;
      }
      if (normalized.includes('cuộn dọc') && !bestMatch) {
        bestMatch = el;
      }
    }
    return bestMatch;
  }

  function detectSlideModeIndicators() {
    const buttons = document.querySelectorAll('button, [role="button"], [role="tab"]');
    for (const el of buttons) {
      if (!isElementVisible(el)) continue;
      const text = (el.textContent || el.getAttribute('aria-label') || '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      if (
        (text.includes('từng câu') || text.includes('từng ảnh') || text.includes('slide')) &&
        isButtonMarkedActive(el)
      ) {
        return true;
      }
    }
    return false;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function ensureVerticalScrollMode() {
    const initialCount = queryQuestionImageNodes().length;
    const control = findVerticalScrollControl();

    if (!control) {
      const slideLikely = initialCount <= 1 && detectSlideModeIndicators();
      return {
        foundControl: false,
        switched: false,
        needsManualSwitch: slideLikely,
        warning: slideLikely
          ? 'Không tìm thấy nút "Cuộn dọc" tự động. Vui lòng chuyển sang chế độ Cuộn dọc trên trang rồi quét lại.'
          : null
      };
    }

    const isToggle =
      control.getAttribute('role') === 'switch' ||
      control.hasAttribute('aria-checked') ||
      (control.tagName === 'INPUT' && control.type === 'checkbox');

    const alreadyActive = isButtonMarkedActive(control);
    const inSlideMode = detectSlideModeIndicators();

    // Nếu là switch/checkbox đã bật sẵn thì không click lại kẻo bị tắt
    if (isToggle && alreadyActive) {
      return { foundControl: true, switched: false, needsManualSwitch: false, warning: null };
    }

    // Nếu chưa đánh dấu active hoặc trang đang ở slide mode / chỉ hiện <= 1 ảnh -> click nút Cuộn dọc
    if (!alreadyActive || inSlideMode || initialCount <= 1) {
      if (!control.disabled) {
        control.click();
        await sleep(650);
        return { foundControl: true, switched: true, needsManualSwitch: false, warning: null };
      }
    }

    return { foundControl: true, switched: false, needsManualSwitch: false, warning: null };
  }

  function getScrollContainer() {
    const firstImg = queryQuestionImageNodes()[0] || null;
    if (firstImg) {
      let parent = firstImg.parentElement;
      while (parent && parent !== document.body && parent !== document.documentElement) {
        const style = window.getComputedStyle(parent);
        const overflowY = style.overflowY;
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          parent.scrollHeight > parent.clientHeight + 60
        ) {
          return parent;
        }
        parent = parent.parentElement;
      }
    }
    return document.scrollingElement || document.documentElement;
  }

  function getScrollMetrics(container) {
    const isRoot =
      container === document.documentElement ||
      container === document.body ||
      container === document.scrollingElement;
    if (isRoot) {
      return {
        isRoot: true,
        scrollTop: window.scrollY || document.documentElement.scrollTop || 0,
        scrollHeight: Math.max(
          document.documentElement.scrollHeight,
          document.body ? document.body.scrollHeight : 0
        ),
        clientHeight: window.innerHeight || document.documentElement.clientHeight
      };
    }
    return {
      isRoot: false,
      scrollTop: container.scrollTop,
      scrollHeight: container.scrollHeight,
      clientHeight: container.clientHeight
    };
  }

  function scrollContainerTo(container, top, behavior = 'smooth') {
    const isRoot =
      container === document.documentElement ||
      container === document.body ||
      container === document.scrollingElement;
    if (isRoot) {
      window.scrollTo({ top, behavior });
    } else {
      container.scrollTo({ top, behavior });
    }
  }

  function sendScanProgress(payload) {
    try {
      chrome.runtime.sendMessage({ type: 'SCAN_PROGRESS', ...payload }).catch(() => {});
    } catch {
      // Popup có thể đã đóng
    }
  }

  async function waitForStragglerImages(scanToken, maxWaitMs = 9000) {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      if (scanToken !== activeScanToken) return;

      const items = getQuestionImages();
      const pending = items.filter((item) => !isImageLoaded(item.img));
      const stats = collectImageStats();
      sendScanProgress({
        phase: 'loading_images',
        title: extractExamTitle(),
        total: stats.total,
        loaded: stats.loaded
      });

      if (pending.length === 0) {
        break;
      }

      // Ép eager load và cuộn tới ảnh còn thiếu đầu tiên để kích hoạt lazy-load nếu cần
      for (const item of pending) {
        if (item.img.loading === 'lazy') {
          item.img.loading = 'eager';
        }
      }
      pending[0].img.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(350);
    }
  }

  async function blobUrlToDataUrl(blobUrl) {
    const response = await fetch(blobUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Không thể đọc blob URL'));
      reader.readAsDataURL(blob);
    });
  }

  async function resolveImageSources(items) {
    const resolved = [];
    for (const item of items) {
      let src = item.src;
      if (src && src.startsWith('blob:')) {
        try {
          src = await blobUrlToDataUrl(src);
        } catch {
          // Giữ nguyên để thử fallback qua canvas nếu cần
        }
      }
      resolved.push({
        ...item,
        src
      });
    }
    return resolved;
  }

  async function scanAndLoadAllImages() {
    if (!isExamImagesPage()) {
      return {
        ok: false,
        isExamPage: false,
        error: 'Trang hiện tại không khớp https://(www.)fuflex.site/exams/*/images*'
      };
    }

    const scanToken = ++activeScanToken;
    const title = extractExamTitle();

    sendScanProgress({
      phase: 'checking_mode',
      title,
      total: 0,
      loaded: 0
    });

    const modeResult = await ensureVerticalScrollMode();
    if (scanToken !== activeScanToken) {
      return { ok: false, cancelled: true };
    }

    // Chờ DOM render ảnh đầu tiên nếu vừa chuyển từ chế độ khác sang Cuộn dọc
    if (queryQuestionImageNodes().length === 0) {
      const waitEnd = Date.now() + 1500;
      while (Date.now() < waitEnd && queryQuestionImageNodes().length === 0) {
        if (scanToken !== activeScanToken) {
          return { ok: false, cancelled: true };
        }
        await sleep(150);
      }
    }

    const container = getScrollContainer();
    const initialMetrics = getScrollMetrics(container);

    // Đưa về đầu trang trước khi cuộn mượt từ đầu đến cuối
    scrollContainerTo(container, 0, 'auto');
    await sleep(200);

    let currentTop = 0;
    let unchangedBottomPasses = 0;
    let lastScrollHeight = initialMetrics.scrollHeight;
    const maxSteps = 400;

    for (let step = 0; step < maxSteps; step += 1) {
      if (scanToken !== activeScanToken) {
        return { ok: false, cancelled: true };
      }

      const metrics = getScrollMetrics(container);
      const stepDistance = Math.max(260, Math.floor(metrics.clientHeight * 0.72));
      const maxScrollTop = Math.max(0, metrics.scrollHeight - metrics.clientHeight);

      currentTop = Math.min(maxScrollTop, currentTop + stepDistance);
      scrollContainerTo(container, currentTop, 'smooth');

      // Ép các ảnh đã xuất hiện tải ngay
      const allImgs = queryQuestionImageNodes();
      for (const img of allImgs) {
        if (img.loading === 'lazy') {
          img.loading = 'eager';
        }
      }

      await sleep(260);

      const stats = collectImageStats();
      sendScanProgress({
        phase: 'scrolling',
        title,
        total: stats.total,
        loaded: stats.loaded,
        scrollPercent: maxScrollTop > 0 ? Math.min(100, Math.round((currentTop / maxScrollTop) * 100)) : 100
      });

      const updatedMetrics = getScrollMetrics(container);
      const updatedMaxTop = Math.max(0, updatedMetrics.scrollHeight - updatedMetrics.clientHeight);

      if (currentTop >= updatedMaxTop - 4) {
        if (updatedMetrics.scrollHeight > lastScrollHeight + 20) {
          lastScrollHeight = updatedMetrics.scrollHeight;
          unchangedBottomPasses = 0;
        } else {
          unchangedBottomPasses += 1;
          if (unchangedBottomPasses >= 2) {
            break;
          }
          await sleep(300);
        }
      }
    }

    // Chờ các ảnh còn lại tải xong hoàn toàn (complete && naturalWidth > 0)
    await waitForStragglerImages(scanToken, 9000);
    if (scanToken !== activeScanToken) {
      return { ok: false, cancelled: true };
    }

    // Cuộn nhẹ về đầu trang sau khi quét xong
    scrollContainerTo(container, 0, 'smooth');

    const finalStats = collectImageStats();
    const resolvedItems = await resolveImageSources(finalStats.items);

    let warning = modeResult.warning;
    if (!warning && finalStats.total <= 1 && detectSlideModeIndicators()) {
      warning = 'Trang có thể vẫn đang ở chế độ Từng câu. Hãy chuyển sang "Cuộn dọc" rồi bấm Quét lại.';
    }

    return {
      ok: true,
      isExamPage: true,
      title: extractExamTitle(),
      total: finalStats.total,
      loaded: finalStats.loaded,
      images: resolvedItems.filter((item) => item.loaded && item.src),
      warning
    };
  }

  async function captureImageFromDom(index) {
    const items = getQuestionImages();
    const target = items[index - 1];
    if (!target || !isImageLoaded(target.img)) {
      return { ok: false, error: 'Ảnh chưa tải xong trên DOM' };
    }

    const src = target.img.currentSrc || target.img.src;
    if (src.startsWith('blob:')) {
      try {
        const dataUrl = await blobUrlToDataUrl(src);
        const mimeMatch = typeof dataUrl === 'string' && dataUrl.match(/^data:([^;]+);/i);
        return { ok: true, dataUrl, mimeType: mimeMatch ? mimeMatch[1].toLowerCase() : 'image/png' };
      } catch (err) {
        return { ok: false, error: err?.message || 'Lỗi đọc blob URL' };
      }
    }

    try {
      const response = await fetch(src, { credentials: 'include' });
      if (response.ok) {
        const blob = await response.blob();
        if (!blob.type || blob.type.startsWith('image/')) {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('FileReader error'));
            reader.readAsDataURL(blob);
          });
          return { ok: true, dataUrl, mimeType: blob.type || 'image/png' };
        }
      }
    } catch {
      // Fallback sang canvas bên dưới
    }

    const canvas = document.createElement('canvas');
    try {
      canvas.width = target.img.naturalWidth;
      canvas.height = target.img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { ok: false, error: 'Không khởi tạo được canvas 2D' };
      }
      ctx.drawImage(target.img, 0, 0);
      const dataUrl = canvas.toDataURL('image/png');
      return { ok: true, dataUrl, mimeType: 'image/png' };
    } catch (err) {
      return { ok: false, error: err?.message || 'Canvas bị chặn CORS' };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender?.id && chrome.runtime?.id && sender.id !== chrome.runtime.id) {
      return false;
    }
    if (!message || typeof message !== 'object') {
      return false;
    }

    if (message.type === 'GET_PAGE_INFO') {
      if (!isExamImagesPage()) {
        sendResponse({ ok: true, isExamPage: false });
        return false;
      }
      const stats = collectImageStats();
      sendResponse({
        ok: true,
        isExamPage: true,
        title: extractExamTitle(),
        total: stats.total,
        loaded: stats.loaded,
        needsVerticalSwitch: stats.total <= 1 && detectSlideModeIndicators()
      });
      return false;
    }

    if (message.type === 'SCAN_IMAGES') {
      scanAndLoadAllImages()
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ ok: false, error: err?.message || 'Lỗi quét ảnh' }));
      return true;
    }

    if (message.type === 'CANCEL_SCAN') {
      activeScanToken += 1;
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'CAPTURE_IMAGE_FROM_DOM') {
      captureImageFromDom(message.index)
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ ok: false, error: err?.message || 'Lỗi capture DOM' }));
      return true;
    }

    return false;
  });
})();
