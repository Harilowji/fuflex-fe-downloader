(() => {
  const utils = globalThis.__fuflexUtils || {};
  const EXAM_URL_REGEX = utils.EXAM_IMAGES_URL_REGEX;
  const BATCH_SIZE = 4;
  const PREFS_STORAGE_KEY = 'fuflex_fe_export_prefs_v1';
  const VALID_PDF_LAYOUTS = new Set(['1up', '2up-a4', '4up-a4']);
  const VALID_IMAGE_FORMATS = new Set(['png', 'jpeg']);
  const A4_WIDTH_MM = 210;
  const A4_HEIGHT_MM = 297;
  const PDF_GRID_CONFIGS = {
    '2up-a4': { cols: 1, rows: 2, margin: 8, gap: 8, labelHeight: 5, padding: 1.5, fontSize: 9 },
    '4up-a4': { cols: 2, rows: 2, margin: 8, gap: 6, labelHeight: 4.5, padding: 1.5, fontSize: 8 }
  };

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
    pdfLayoutSelect: document.getElementById('pdfLayoutSelect'),
    imageFormatSelect: document.getElementById('imageFormatSelect'),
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

  function getPdfLayout() {
    const val = els.pdfLayoutSelect?.value;
    return VALID_PDF_LAYOUTS.has(val) ? val : '1up';
  }

  function getImageFormat() {
    const val = els.imageFormatSelect?.value;
    return VALID_IMAGE_FORMATS.has(val) ? val : 'png';
  }

  function loadExportPrefs() {
    try {
      const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (els.pdfLayoutSelect && VALID_PDF_LAYOUTS.has(parsed?.pdfLayout)) {
        els.pdfLayoutSelect.value = parsed.pdfLayout;
      }
      if (els.imageFormatSelect && VALID_IMAGE_FORMATS.has(parsed?.imageFormat)) {
        els.imageFormatSelect.value = parsed.imageFormat;
      }
    } catch {
      // Ignore storage read/parse errors
    }
  }

  function saveExportPrefs() {
    try {
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          pdfLayout: getPdfLayout(),
          imageFormat: getImageFormat()
        })
      );
    } catch {
      // Ignore storage quota/access errors
    }
  }

  function updateButtons() {
    const rangeValid = updateRangeFeedback();
    const canExport = state.isExamPage && !state.isBusy && state.images.length > 0 && rangeValid;
    els.downloadZipBtn.disabled = !canExport;
    els.exportPdfBtn.disabled = !canExport;
    els.rescanBtn.disabled = !state.isExamPage || state.isBusy;
    if (els.pdfLayoutSelect) els.pdfLayoutSelect.disabled = state.isBusy;
    if (els.imageFormatSelect) els.imageFormatSelect.disabled = state.isBusy;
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

  async function fetchImageBatch(batchItems) {
    return Promise.all(
      batchItems.map(async (item) => {
        if (state.cancelRequested) {
          return { ok: false, cancelled: true, item };
        }
        try {
          const data = await fetchSingleImage(item);
          return { ok: true, item, dataUrl: data.dataUrl, mimeType: data.mimeType };
        } catch (err) {
          return { ok: false, item, error: err?.message || 'Lỗi tải ảnh' };
        }
      })
    );
  }

  function yieldToEventLoop() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function loadHtmlImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không thể giải mã dữ liệu ảnh'));
      img.src = dataUrl;
    });
  }

  async function convertDataUrlViaCanvas(dataUrl, targetMime = 'image/png', quality) {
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
      if (targetMime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0);
      const outDataUrl =
        targetMime === 'image/jpeg'
          ? canvas.toDataURL('image/jpeg', typeof quality === 'number' ? quality : 0.85)
          : canvas.toDataURL('image/png');
      return {
        dataUrl: outDataUrl,
        width,
        height
      };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      img.src = '';
    }
  }

  async function prepareImageForPdf(dataUrl, mimeType, imageFormat) {
    const normalizedMime = (mimeType || 'image/png').toLowerCase();

    if (imageFormat === 'jpeg') {
      if (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') {
        const img = await loadHtmlImage(dataUrl);
        try {
          return {
            dataUrl,
            pdfFormat: 'JPEG',
            width: img.naturalWidth,
            height: img.naturalHeight
          };
        } finally {
          img.src = '';
        }
      }
      const converted = await convertDataUrlViaCanvas(dataUrl, 'image/jpeg', 0.85);
      return {
        dataUrl: converted.dataUrl,
        pdfFormat: 'JPEG',
        width: converted.width,
        height: converted.height
      };
    }

    if (normalizedMime === 'image/png' || normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') {
      const img = await loadHtmlImage(dataUrl);
      try {
        return {
          dataUrl,
          pdfFormat: normalizedMime === 'image/png' ? 'PNG' : 'JPEG',
          width: img.naturalWidth,
          height: img.naturalHeight
        };
      } finally {
        img.src = '';
      }
    }

    const converted = await convertDataUrlViaCanvas(dataUrl, 'image/png');
    return {
      dataUrl: converted.dataUrl,
      pdfFormat: 'PNG',
      width: converted.width,
      height: converted.height
    };
  }

  function extractBase64Payload(dataUrl) {
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  }

  function dataUrlToUint8Array(dataUrl) {
    const base64 = extractBase64Payload(dataUrl);
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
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
    const total = targetImages.length;

    state.isBusy = true;
    state.cancelRequested = false;
    setBadge('Đang tải ZIP', 'badge-active');
    updateButtons();

    try {
      const zip = new window.JSZip();
      const nextZipFilename = utils.createZipImageNamer(targetImages, 'png');
      let succeededCount = 0;
      let failedCount = 0;
      let processedCount = 0;

      setProgress(`Đang xử lý 0/${total}...`, 2);

      for (let batchStart = 0; batchStart < total; batchStart += BATCH_SIZE) {
        if (state.cancelRequested) {
          throw new Error('Đã hủy tác vụ theo yêu cầu.');
        }

        const batchItems = targetImages.slice(batchStart, batchStart + BATCH_SIZE);
        const batchResults = await fetchImageBatch(batchItems);

        if (state.cancelRequested) {
          for (let k = 0; k < batchResults.length; k += 1) {
            if (batchResults[k]) batchResults[k].dataUrl = null;
            batchResults[k] = null;
          }
          throw new Error('Đã hủy tác vụ theo yêu cầu.');
        }

        for (let j = 0; j < batchResults.length; j += 1) {
          const entry = batchResults[j];
          try {
            if (state.cancelRequested) {
              throw new Error('Đã hủy tác vụ theo yêu cầu.');
            }
            if (!entry || !entry.ok || !entry.dataUrl) {
              failedCount += 1;
            } else {
              const fileName = nextZipFilename(entry.item, batchStart + j + 1);
              let pngBytes;
              if (entry.mimeType === 'image/png') {
                pngBytes = dataUrlToUint8Array(entry.dataUrl);
              } else {
                const converted = await convertDataUrlViaCanvas(entry.dataUrl, 'image/png');
                pngBytes = dataUrlToUint8Array(converted.dataUrl);
                converted.dataUrl = null;
              }
              zip.file(fileName, pngBytes);
              succeededCount += 1;
            }
          } finally {
            if (entry) entry.dataUrl = null;
            batchResults[j] = null;
          }

          processedCount += 1;
          const pct = 2 + Math.round((processedCount / total) * 82);
          setProgress(`Đang xử lý ${processedCount}/${total}...`, pct);
        }

        await yieldToEventLoop();
      }

      if (succeededCount === 0) {
        throw new Error('Không tải được ảnh nào. Vui lòng kiểm tra kết nối mạng hoặc tải lại trang.');
      }

      setProgress('Đang nén file ZIP...', 85);
      const zipBlob = await zip.generateAsync(
        {
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: 6 }
        },
        (metadata) => {
          const pct = 85 + Math.round((metadata.percent || 0) * 0.14);
          setProgress('Đang nén file ZIP...', pct);
        }
      );

      const outputName = `${getOutputBaseName()}.zip`;
      await triggerDownload(zipBlob, outputName);

      setBadge('Hoàn tất', 'badge-ready');
      const detail =
        failedCount > 0
          ? `Đã lưu ${outputName} (${succeededCount} ảnh, bỏ qua ${failedCount} ảnh lỗi).`
          : `Đã lưu ${outputName} (${succeededCount} ảnh).`;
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
    const total = targetImages.length;
    const pdfLayout = getPdfLayout();
    const imageFormat = getImageFormat();
    const gridConfig = PDF_GRID_CONFIGS[pdfLayout] || null;
    const slotsPerPage = gridConfig ? gridConfig.cols * gridConfig.rows : 1;

    state.isBusy = true;
    state.cancelRequested = false;
    setBadge('Đang xuất PDF', 'badge-active');
    updateButtons();

    try {
      const { jsPDF } = window.jspdf || {};
      if (!jsPDF) {
        throw new Error('Không nạp được thư viện jsPDF local.');
      }

      const MARGIN_MM = 4;
      const TARGET_WIDTH_MM = A4_WIDTH_MM;
      const contentWidth = TARGET_WIDTH_MM - MARGIN_MM * 2;
      let doc = null;
      let succeededCount = 0;
      let failedCount = 0;
      let processedCount = 0;
      let pageCount = 0;

      setProgress(`Đang xử lý 0/${total}...`, 2);

      for (let batchStart = 0; batchStart < total; batchStart += BATCH_SIZE) {
        if (state.cancelRequested) {
          throw new Error('Đã hủy tác vụ theo yêu cầu.');
        }

        const batchItems = targetImages.slice(batchStart, batchStart + BATCH_SIZE);
        const batchResults = await fetchImageBatch(batchItems);

        if (state.cancelRequested) {
          for (let k = 0; k < batchResults.length; k += 1) {
            if (batchResults[k]) batchResults[k].dataUrl = null;
            batchResults[k] = null;
          }
          throw new Error('Đã hủy tác vụ theo yêu cầu.');
        }

        for (let j = 0; j < batchResults.length; j += 1) {
          const entry = batchResults[j];
          try {
            if (state.cancelRequested) {
              throw new Error('Đã hủy tác vụ theo yêu cầu.');
            }
            if (!entry || !entry.ok || !entry.dataUrl) {
              failedCount += 1;
            } else {
              const prepared = await prepareImageForPdf(entry.dataUrl, entry.mimeType, imageFormat);
              const safeW = Math.max(1, prepared.width);
              const safeH = Math.max(1, prepared.height);

              if (!gridConfig) {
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
                pageCount += 1;

                doc.addImage(
                  prepared.dataUrl,
                  prepared.pdfFormat,
                  MARGIN_MM,
                  MARGIN_MM,
                  contentWidth,
                  contentHeight,
                  undefined,
                  'FAST'
                );
              } else {
                const slotIndex = succeededCount % slotsPerPage;
                if (slotIndex === 0) {
                  if (!doc) {
                    doc = new jsPDF({
                      orientation: 'p',
                      unit: 'mm',
                      format: 'a4',
                      compress: true
                    });
                  } else {
                    doc.addPage('a4', 'p');
                  }
                  pageCount += 1;
                }

                // Draw subtle dividers only when additional cells on the page are populated
                if (pdfLayout === '2up-a4' && slotIndex === 1) {
                  doc.setDrawColor(215, 222, 232);
                  doc.setLineWidth(0.25);
                  doc.line(gridConfig.margin, A4_HEIGHT_MM / 2, A4_WIDTH_MM - gridConfig.margin, A4_HEIGHT_MM / 2);
                } else if (pdfLayout === '4up-a4') {
                  if (slotIndex === 1) {
                    doc.setDrawColor(215, 222, 232);
                    doc.setLineWidth(0.25);
                    doc.line(A4_WIDTH_MM / 2, gridConfig.margin, A4_WIDTH_MM / 2, A4_HEIGHT_MM - gridConfig.margin);
                  } else if (slotIndex === 2) {
                    doc.setDrawColor(215, 222, 232);
                    doc.setLineWidth(0.25);
                    doc.line(gridConfig.margin, A4_HEIGHT_MM / 2, A4_WIDTH_MM - gridConfig.margin, A4_HEIGHT_MM / 2);
                  }
                }

                const rect = utils.computeGridCellRect({
                  pageWidth: A4_WIDTH_MM,
                  pageHeight: A4_HEIGHT_MM,
                  cols: gridConfig.cols,
                  rows: gridConfig.rows,
                  slotIndex,
                  imgWidth: safeW,
                  imgHeight: safeH,
                  margin: gridConfig.margin,
                  gap: gridConfig.gap,
                  labelHeight: gridConfig.labelHeight,
                  padding: gridConfig.padding
                });

                const qNum =
                  Number.isInteger(entry.item?.questionNumber) && entry.item.questionNumber > 0
                    ? entry.item.questionNumber
                    : entry.item?.index || batchStart + j + 1;

                doc.setFont('helvetica', 'bold');
                doc.setFontSize(gridConfig.fontSize);
                doc.setTextColor(100, 116, 139);
                doc.text(`Câu ${qNum}`, rect.label.x, rect.label.y);

                doc.addImage(
                  prepared.dataUrl,
                  prepared.pdfFormat,
                  rect.image.x,
                  rect.image.y,
                  rect.image.width,
                  rect.image.height,
                  undefined,
                  'FAST'
                );
              }

              prepared.dataUrl = null;
              succeededCount += 1;
            }
          } finally {
            if (entry) entry.dataUrl = null;
            batchResults[j] = null;
          }

          processedCount += 1;
          const pct = 2 + Math.round((processedCount / total) * 94);
          setProgress(`Đang xử lý ${processedCount}/${total}...`, pct);
        }

        await yieldToEventLoop();
      }

      if (succeededCount === 0 || !doc) {
        throw new Error('Không tải được ảnh nào. Vui lòng kiểm tra kết nối mạng hoặc tải lại trang.');
      }

      setProgress('Đang xuất file PDF...', 98);
      const pdfBlob = doc.output('blob');
      const outputName = `${getOutputBaseName()}.pdf`;
      await triggerDownload(pdfBlob, outputName);

      setBadge('Hoàn tất', 'badge-ready');
      const summary =
        pdfLayout === '1up'
          ? `${pageCount} trang`
          : `${succeededCount} câu / ${pageCount} trang A4`;
      const detail =
        failedCount > 0
          ? `Đã lưu ${outputName} (${summary}, bỏ qua ${failedCount} ảnh lỗi).`
          : `Đã lưu ${outputName} (${summary}).`;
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
    loadExportPrefs();
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      state.tabId = activeTab?.id || null;
      const url = activeTab?.url || '';
      state.isExamPage = Boolean(EXAM_URL_REGEX && EXAM_URL_REGEX.test(url));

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
  els.pdfLayoutSelect?.addEventListener('change', saveExportPrefs);
  els.imageFormatSelect?.addEventListener('change', saveExportPrefs);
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
