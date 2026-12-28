(() => {
  const utils = globalThis.__fuflexUtils || {};
  const EXAM_URL_REGEX = utils.EXAM_IMAGES_URL_REGEX || /^https:\/\/www\.fuflex\.site\/exams\/[^/]+\/images(?:[/?#].*)?$/i;
  const FETCH_CONCURRENCY = 4;

  const els = {
    statusBadge: document.getElementById('statusBadge'),
    inactiveNotice: document.getElementById('inactiveNotice'),
    warningNotice: document.getElementById('warningNotice'),
    warningText: document.getElementById('warningText'),
    examCard: document.getElementById('examCard'),
    examTitle: document.getElementById('examTitle'),
    imageCount: document.getElementById('imageCount'),
    customFilenameInput: document.getElementById('customFilenameInput'),
    rangeStartInput: document.getElementById('rangeStartInput'),
    rangeEndInput: document.getElementById('rangeEndInput'),
    rangeValidationHint: document.getElementById('rangeValidationHint'),
    rescanBtn: document.getElementById('rescanBtn'),
    progressSection: document.getElementById('progressSection'),
    progressStatus: document.getElementById('progressStatus'),
    progressPercent: document.getElementById('progressPercent'),
    progressBar: document.getElementById('progressBar'),
    progressTrack: document.querySelector('.progress-track'),
    progressDetail: document.getElementById('progressDetail'),
    downloadZipBtn: document.getElementById('downloadZipBtn'),
    exportPdfBtn: document.getElementById('exportPdfBtn'),
    cancelBtn: document.getElementById('cancelBtn')
  };

  const state = {
    tabId: null,
    isExamPage: false,
    examTitle: 'FUFLEX_Exam',
    images: [],
    total: 0,
    loaded: 0,
    isBusy: false,
    cancelRequested: false
  };

  function setBadge(text, variant) {
    els.statusBadge.textContent = text;
    els.statusBadge.className = `badge ${variant}`;
  }

  function setProgress(statusText, percent, mode = 'normal', detailText = '') {
    const safePercent = Math.max(0, Math.min(100, Math.round(percent)));
    els.progressStatus.textContent = statusText;
    els.progressPercent.textContent = `${safePercent}%`;
    els.progressBar.style.width = `${safePercent}%`;
    els.progressTrack?.setAttribute('aria-valuenow', String(safePercent));

    els.progressBar.classList.remove('is-done', 'is-error');
    if (mode === 'done') els.progressBar.classList.add('is-done');
    if (mode === 'error') els.progressBar.classList.add('is-error');

    if (detailText) {
      els.progressDetail.textContent = detailText;
      els.progressDetail.classList.remove('hidden');
    } else {
      els.progressDetail.textContent = '';
      els.progressDetail.classList.add('hidden');
    }
  }

  function setWarning(message) {
    if (message) {
      els.warningText.textContent = message;
      els.warningNotice.classList.remove('hidden');
    } else {
      els.warningText.textContent = '';
      els.warningNotice.classList.add('hidden');
    }
  }

  function getSelectedRange() {
    if (typeof utils.sliceQuestionRange === 'function') {
      return utils.sliceQuestionRange(
        state.images,
        els.rangeStartInput?.value,
        els.rangeEndInput?.value
      );
    }
    return { ok: true, start: 1, end: state.images.length, slice: state.images };
  }

  function getOutputBaseName() {
    const raw = els.customFilenameInput?.value.trim() || state.examTitle;
    return typeof utils.sanitizeFilename === 'function' ? utils.sanitizeFilename(raw) : raw || 'FUFLEX_Exam';
  }

  function updateRangeFeedback() {
    if (!els.rangeValidationHint) return true;
    if (state.images.length === 0) {
      els.rangeValidationHint.textContent = '';
      els.rangeValidationHint.classList.remove('is-error');
      return true;
    }
    const res = getSelectedRange();
    if (!res.ok) {
      els.rangeValidationHint.textContent = `Khoảng câu không hợp lệ: Từ câu (${res.start}) > Đến câu (${res.end}).`;
      els.rangeValidationHint.classList.add('is-error');
      return false;
    }
    els.rangeValidationHint.textContent = `Sẽ xuất ${res.slice.length}/${state.images.length} ảnh (câu ${res.start}–${res.end}).`;
    els.rangeValidationHint.classList.remove('is-error');
    return true;
  }

  function updateExamDisplay(title, loaded, total) {
    if (title) {
      state.examTitle = title;
      els.examTitle.textContent = title;
      els.examTitle.title = title;
      if (els.customFilenameInput && !els.customFilenameInput.dataset.userEdited) {
        els.customFilenameInput.value = title;
      }
    }
    state.loaded = loaded;
    state.total = total;
    els.imageCount.textContent = `Tìm thấy ${loaded}/${total} ảnh`;
  }

  function updateButtons() {
    const rangeValid = updateRangeFeedback();
    const canExport = state.isExamPage && !state.isBusy && state.images.length > 0 && rangeValid;
    els.downloadZipBtn.disabled = !canExport;
    els.exportPdfBtn.disabled = !canExport;
    els.rescanBtn.disabled = !state.isExamPage || state.isBusy;
    if (els.cancelBtn) {
      els.cancelBtn.classList.toggle('hidden', !state.isBusy);
      els.cancelBtn.disabled = !state.isBusy || state.cancelRequested;
    }
  }

  async function ensureContentScript(tabId) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, { type: 'GET_PAGE_INFO' });
      if (response) return response;
    } catch {
      // Content script chưa có (ví dụ tab mở trước khi cài extension hoặc Next.js SPA route)
    }

    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['scripts/utils.js', 'scripts/content.js']
    });
    return chrome.tabs.sendMessage(tabId, { type: 'GET_PAGE_INFO' });
  }

  async function runScan() {
    if (!state.tabId || !state.isExamPage || state.isBusy) return null;

    state.isBusy = true;
    state.cancelRequested = false;
    setWarning('');
    setBadge('Đang quét', 'badge-active');
    setProgress('Đang quét ảnh...', 8);
    updateButtons();

    try {
      const result = await chrome.tabs.sendMessage(state.tabId, { type: 'SCAN_IMAGES' });
      if (result?.cancelled) {
        setBadge('Đã hủy', 'badge-inactive');
        setProgress('Đã hủy quét ảnh', 0);
        return null;
      }
      if (!result || !result.ok) {
        throw new Error(result?.error || 'Không thể quét ảnh trên trang này.');
      }

      state.images = Array.isArray(result.images) ? result.images : [];
      updateExamDisplay(result.title || state.examTitle, result.loaded || 0, result.total || 0);
      if (els.rangeStartInput && els.rangeEndInput && state.images.length > 0) {
        els.rangeStartInput.max = String(state.images.length);
        els.rangeEndInput.max = String(state.images.length);
        els.rangeStartInput.value = '1';
        els.rangeEndInput.value = String(state.images.length);
      }

      if (result.warning) {
        setWarning(result.warning);
      }

      if (state.images.length === 0) {
        setBadge('Không có ảnh', 'badge-inactive');
        setProgress('Không tìm thấy ảnh câu hỏi nào', 0, 'error');
      } else {
        setBadge('Sẵn sàng', 'badge-ready');
        setProgress(
          'Sẵn sàng xuất file',
          100,
          'done',
          `Đã tải đầy đủ ${state.images.length} ảnh câu hỏi.`
        );
      }

      return result;
    } catch (err) {
      setBadge('Lỗi quét', 'badge-inactive');
      setProgress('Quét ảnh thất bại', 0, 'error', err?.message || 'Vui lòng tải lại trang và thử lại.');
      return null;
    } finally {
      state.isBusy = false;
      updateButtons();
    }
  }

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender?.id && chrome.runtime?.id && sender.id !== chrome.runtime.id) return;
    if (!message || message.type !== 'SCAN_PROGRESS') return;
    if (sender?.tab?.id && state.tabId && sender.tab.id !== state.tabId) return;
    if (!state.isBusy) return;

    updateExamDisplay(message.title || state.examTitle, message.loaded || 0, message.total || 0);

    if (message.phase === 'checking_mode') {
      setProgress('Đang kiểm tra chế độ Cuộn dọc...', 12);
    } else if (message.phase === 'scrolling') {
      const pct = 15 + Math.round((message.scrollPercent || 0) * 0.65);
      setProgress(`Đang quét ảnh... (${message.loaded || 0}/${message.total || 0})`, pct);
    } else if (message.phase === 'loading_images') {
      const ratio = message.total > 0 ? message.loaded / message.total : 0;
      const pct = 80 + Math.round(ratio * 18);
      setProgress(`Đang chờ ảnh tải xong... (${message.loaded || 0}/${message.total || 0})`, pct);
    }
  });

  async function fetchSingleImage(imageItem) {
    if (imageItem.src && imageItem.src.startsWith('data:image/')) {
      const mimeMatch = imageItem.src.match(/^data:([^;]+);/i);
      return {
        dataUrl: imageItem.src,
        mimeType: mimeMatch ? mimeMatch[1].toLowerCase() : 'image/png'
      };
    }

    let bgResponse = null;
    let bgError = null;
    try {
      bgResponse = await chrome.runtime.sendMessage({
        type: 'FETCH_IMAGE',
        url: imageItem.src
      });
    } catch (err) {
      bgError = err;
    }

    if (bgResponse && bgResponse.ok && bgResponse.dataUrl) {
      return {
        dataUrl: bgResponse.dataUrl,
        mimeType: bgResponse.mimeType || 'image/png'
      };
    }

    // Fallback: thử lấy trực tiếp từ DOM qua content script nếu background fetch bị chặn
    const domResponse = await chrome.tabs.sendMessage(state.tabId, {
      type: 'CAPTURE_IMAGE_FROM_DOM',
      index: imageItem.index
    });

    if (domResponse && domResponse.ok && domResponse.dataUrl) {
      return {
        dataUrl: domResponse.dataUrl,
        mimeType: domResponse.mimeType || 'image/png'
      };
    }

    throw new Error(bgResponse?.error || bgError?.message || domResponse?.error || `Không tải được ảnh câu ${imageItem.index}`);
  }

  async function fetchAllImagesWithProgress(images) {
    const total = images.length;
    const results = new Array(total);
    let nextIndex = 0;
    let completed = 0;
    let failedCount = 0;

    async function worker() {
      while (!state.cancelRequested) {
        const current = nextIndex;
        nextIndex += 1;
        if (current >= total) break;

        const item = images[current];
        try {
          const data = await fetchSingleImage(item);
          results[current] = { ok: true, item, ...data };
        } catch (err) {
          failedCount += 1;
          results[current] = { ok: false, item, error: err?.message || 'Lỗi tải ảnh' };
        }

        completed += 1;
        const pct = Math.round((completed / total) * 80);
        setProgress(`Đang tải ${completed}/${total}...`, pct);
      }
    }

    const poolSize = Math.min(FETCH_CONCURRENCY, total);
    await Promise.all(Array.from({ length: poolSize }, () => worker()));

    if (state.cancelRequested) {
      throw new Error('Đã hủy tác vụ theo yêu cầu.');
    }

    const validResults = results.filter((r) => r && r.ok);
    if (validResults.length === 0) {
      throw new Error('Không tải được ảnh nào. Vui lòng kiểm tra kết nối mạng hoặc tải lại trang.');
    }

    return { validResults, failedCount };
  }

  function loadHtmlImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không thể giải mã dữ liệu ảnh'));
      img.src = dataUrl;
    });
  }

  async function convertDataUrlToPngDataUrl(dataUrl) {
    const img = await loadHtmlImage(dataUrl);
    const canvas = document.createElement('canvas');
    try {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Không khởi tạo được canvas 2D');
      }
      ctx.drawImage(img, 0, 0);
      const pngDataUrl = canvas.toDataURL('image/png');
      return {
        dataUrl: pngDataUrl,
        width,
        height
      };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      img.src = '';
    }
  }

  function extractBase64Payload(dataUrl) {
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  }

  async function triggerDownload(blob, filename) {
    const blobUrl = URL.createObjectURL(blob);
    let cleaned = false;
    let fallbackTimer = null;
    let onChanged = null;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (onChanged) {
        chrome.downloads.onChanged.removeListener(onChanged);
        onChanged = null;
      }
      URL.revokeObjectURL(blobUrl);
    };

    try {
      const downloadId = await chrome.downloads.download({
        url: blobUrl,
        filename,
        saveAs: false
      });

      onChanged = (delta) => {
        if (delta.id === downloadId && delta.state && delta.state.current !== 'in_progress') {
          cleanup();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      fallbackTimer = setTimeout(cleanup, 60000);
    } catch {
      const anchor = document.createElement('a');
      try {
        anchor.href = blobUrl;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        fallbackTimer = setTimeout(cleanup, 15000);
      }
    }
  }

  async function handleExportZip() {
    if (state.isBusy || state.images.length === 0) return;
    const rangeRes = getSelectedRange();
    if (!rangeRes.ok || rangeRes.slice.length === 0) return;
    const targetImages = rangeRes.slice;

    state.isBusy = true;
    state.cancelRequested = false;
    setBadge('Đang tải ZIP', 'badge-active');
    updateButtons();

    try {
      setProgress(`Đang tải 0/${targetImages.length}...`, 2);
      const { validResults, failedCount } = await fetchAllImagesWithProgress(targetImages);

      setProgress('Đang đóng gói...', 84);
      const zip = new window.JSZip();
      const padDigits = Math.max(2, String(validResults.length).length);

      for (let i = 0; i < validResults.length; i += 1) {
        if (state.cancelRequested) {
          throw new Error('Đã hủy tác vụ theo yêu cầu.');
        }
        const entry = validResults[i];
        const fileName = `Cau_${String(i + 1).padStart(padDigits, '0')}.png`;

        let pngBase64;
        if (entry.mimeType === 'image/png') {
          pngBase64 = extractBase64Payload(entry.dataUrl);
        } else {
          const converted = await convertDataUrlToPngDataUrl(entry.dataUrl);
          pngBase64 = extractBase64Payload(converted.dataUrl);
        }

        zip.file(fileName, pngBase64, { base64: true });
      }

      const zipBlob = await zip.generateAsync(
        {
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: 6 }
        },
        (metadata) => {
          const pct = 85 + Math.round((metadata.percent || 0) * 0.14);
          setProgress('Đang đóng gói...', pct);
        }
      );

      const outputName = `${getOutputBaseName()}.zip`;
      await triggerDownload(zipBlob, outputName);

      setBadge('Hoàn tất', 'badge-ready');
      const detail =
        failedCount > 0
          ? `Đã lưu ${outputName} (${validResults.length} ảnh, bỏ qua ${failedCount} ảnh lỗi).`
          : `Đã lưu ${outputName} (${validResults.length} ảnh).`;
      setProgress('Hoàn tất!', 100, 'done', detail);
    } catch (err) {
      setBadge('Lỗi xuất ZIP', 'badge-inactive');
      setProgress('Xuất ZIP thất bại', 0, 'error', err?.message || 'Đã xảy ra lỗi khi tạo file ZIP.');
    } finally {
      state.isBusy = false;
      updateButtons();
    }
  }

  async function handleExportPdf() {
    if (state.isBusy || state.images.length === 0) return;
    const rangeRes = getSelectedRange();
    if (!rangeRes.ok || rangeRes.slice.length === 0) return;
    const targetImages = rangeRes.slice;

    state.isBusy = true;
    state.cancelRequested = false;
    setBadge('Đang xuất PDF', 'badge-active');
    updateButtons();

    try {
      const { jsPDF } = window.jspdf || {};
      if (!jsPDF) {
        throw new Error('Không nạp được thư viện jsPDF local.');
      }

      setProgress(`Đang tải 0/${targetImages.length}...`, 2);
      const { validResults, failedCount } = await fetchAllImagesWithProgress(targetImages);

      setProgress('Đang đóng gói...', 82);

      const MARGIN_MM = 4;
      const TARGET_WIDTH_MM = 210;
      const contentWidth = TARGET_WIDTH_MM - MARGIN_MM * 2;
      let doc = null;

      for (let i = 0; i < validResults.length; i += 1) {
        if (state.cancelRequested) {
          throw new Error('Đã hủy tác vụ theo yêu cầu.');
        }
        const entry = validResults[i];
        let imgDataUrl = entry.dataUrl;
        let pdfFormat = 'PNG';
        let widthPx = 0;
        let heightPx = 0;

        if (entry.mimeType === 'image/png' || entry.mimeType === 'image/jpeg') {
          const img = await loadHtmlImage(entry.dataUrl);
          widthPx = img.naturalWidth;
          heightPx = img.naturalHeight;
          img.src = '';
          pdfFormat = entry.mimeType === 'image/jpeg' ? 'JPEG' : 'PNG';
        } else {
          const converted = await convertDataUrlToPngDataUrl(entry.dataUrl);
          imgDataUrl = converted.dataUrl;
          widthPx = converted.width;
          heightPx = converted.height;
          pdfFormat = 'PNG';
        }

        const safeW = Math.max(1, widthPx);
        const safeH = Math.max(1, heightPx);
        const contentHeight = contentWidth * (safeH / safeW);
        const pageWidth = TARGET_WIDTH_MM;
        const pageHeight = Math.max(20, contentHeight + MARGIN_MM * 2);
        const orientation = pageWidth >= pageHeight ? 'l' : 'p';

        if (!doc) {
          doc = new jsPDF({
            orientation,
            unit: 'mm',
            format: [pageWidth, pageHeight],
            compress: true
          });
        } else {
          doc.addPage([pageWidth, pageHeight], orientation);
        }

        doc.addImage(
          imgDataUrl,
          pdfFormat,
          MARGIN_MM,
          MARGIN_MM,
          contentWidth,
          contentHeight,
          undefined,
          'FAST'
        );

        const pct = 82 + Math.round(((i + 1) / validResults.length) * 16);
        setProgress('Đang đóng gói...', pct);

        if (i % 3 === 2) {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }

      const pdfBlob = doc.output('blob');
      const outputName = `${getOutputBaseName()}.pdf`;
      await triggerDownload(pdfBlob, outputName);

      setBadge('Hoàn tất', 'badge-ready');
      const detail =
        failedCount > 0
          ? `Đã lưu ${outputName} (${validResults.length} trang, bỏ qua ${failedCount} ảnh lỗi).`
          : `Đã lưu ${outputName} (${validResults.length} trang).`;
      setProgress('Hoàn tất!', 100, 'done', detail);
    } catch (err) {
      setBadge('Lỗi xuất PDF', 'badge-inactive');
      setProgress('Xuất PDF thất bại', 0, 'error', err?.message || 'Đã xảy ra lỗi khi tạo file PDF.');
    } finally {
      state.isBusy = false;
      updateButtons();
    }
  }

  async function init() {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      state.tabId = activeTab?.id || null;
      const url = activeTab?.url || '';
      state.isExamPage = EXAM_URL_REGEX.test(url);

      if (!state.isExamPage || !state.tabId) {
        setBadge('Không khả dụng', 'badge-inactive');
        els.inactiveNotice.classList.remove('hidden');
        els.examCard.classList.add('hidden');
        els.progressSection.classList.add('hidden');
        updateButtons();
        return;
      }

      els.inactiveNotice.classList.add('hidden');
      els.examCard.classList.remove('hidden');
      els.progressSection.classList.remove('hidden');

      const info = await ensureContentScript(state.tabId);
      if (info && info.isExamPage) {
        updateExamDisplay(info.title || 'FUFLEX_Exam', info.loaded || 0, info.total || 0);
      }

      await runScan();
    } catch (err) {
      setBadge('Lỗi kết nối', 'badge-inactive');
      setProgress('Không kết nối được với trang', 0, 'error', err?.message || 'Hãy tải lại tab rồi mở lại extension.');
      updateButtons();
    }
  }

  els.customFilenameInput?.addEventListener('input', () => {
    els.customFilenameInput.dataset.userEdited = 'true';
  });
  els.rangeStartInput?.addEventListener('input', updateButtons);
  els.rangeEndInput?.addEventListener('input', updateButtons);
  els.rescanBtn.addEventListener('click', () => {
    runScan();
  });
  els.downloadZipBtn.addEventListener('click', handleExportZip);
  els.exportPdfBtn.addEventListener('click', handleExportPdf);
  if (els.cancelBtn) {
    els.cancelBtn.addEventListener('click', async () => {
      state.cancelRequested = true;
      updateButtons();
      setProgress('Đang hủy tác vụ...', 0);
      if (state.tabId) {
        try {
          await chrome.tabs.sendMessage(state.tabId, { type: 'CANCEL_SCAN' });
        } catch {
          // Ignore if content script is idle
        }
      }
    });
  }

  init();
})();
