importScripts('./utils.js');

const { isMatchingExamUrl, isSafeHttpUrl, detectMimeType } = globalThis.__fuflexUtils;

function updateTabBadge(tabId, url) {
  if (!tabId) return;
  if (isMatchingExamUrl(url)) {
    chrome.action.setBadgeText({ tabId, text: 'FE' }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#3b82f6' }).catch(() => {});
  } else {
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    updateTabBadge(tabId, changeInfo.url || tab?.url);
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    updateTabBadge(tabId, tab?.url);
  } catch {
    // Ignore tabs we cannot inspect
  }
});

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

const FETCH_TIMEOUT_MS = 15000;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

async function fetchImageWithFallback(url) {
  const attempts = [
    { credentials: 'include', cache: 'force-cache' },
    { credentials: 'omit', cache: 'default' }
  ];

  let lastError = null;
  for (const options of attempts) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8'
        }
      });

      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status} ${response.statusText}`);
        continue;
      }

      const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (contentType && (contentType.startsWith('text/') || contentType === 'application/json' || contentType === 'application/xml')) {
        lastError = new Error(`Phản hồi không phải ảnh (${contentType})`);
        continue;
      }

      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > MAX_IMAGE_BYTES) {
        lastError = new Error('Kích thước ảnh vượt quá giới hạn 25 MB');
        continue;
      }

      const buffer = await response.arrayBuffer();
      if (!buffer || buffer.byteLength === 0) {
        lastError = new Error('Empty image response');
        continue;
      }
      if (buffer.byteLength > MAX_IMAGE_BYTES) {
        lastError = new Error('Kích thước ảnh vượt quá giới hạn 25 MB');
        continue;
      }

      const bytes = new Uint8Array(buffer);
      const mimeType = detectMimeType(bytes, contentType);
      const base64 = arrayBufferToBase64(buffer);

      return {
        ok: true,
        dataUrl: `data:${mimeType};base64,${base64}`,
        mimeType,
        byteLength: buffer.byteLength
      };
    } catch (err) {
      lastError = err?.name === 'AbortError' ? new Error('Hết thời gian tải ảnh') : err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    ok: false,
    error: lastError ? lastError.message : 'Không thể tải ảnh'
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender?.id && chrome.runtime?.id && sender.id !== chrome.runtime.id) {
    return false;
  }
  if (!message || typeof message !== 'object') {
    return false;
  }

  if (message.type === 'FETCH_IMAGE') {
    const { url } = message;
    if (!url || typeof url !== 'string') {
      sendResponse({ ok: false, error: 'URL ảnh không hợp lệ' });
      return false;
    }

    if (url.startsWith('data:image/')) {
      const mimeMatch = url.match(/^data:([^;]+);/i);
      sendResponse({
        ok: true,
        dataUrl: url,
        mimeType: mimeMatch ? mimeMatch[1].toLowerCase() : 'image/png',
        byteLength: url.length
      });
      return false;
    }

    if (!isSafeHttpUrl(url)) {
      sendResponse({ ok: false, error: 'Chỉ hỗ trợ URL HTTP/HTTPS hợp lệ' });
      return false;
    }

    fetchImageWithFallback(url)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Lỗi fetch ảnh' }));

    return true;
  }

  return false;
});
