const EXAM_IMAGES_URL_REGEX = /^https:\/\/www\.fuflex\.site\/exams\/[^/]+\/images(?:[/?#].*)?$/i;

function isMatchingExamUrl(url) {
  return typeof url === 'string' && EXAM_IMAGES_URL_REGEX.test(url);
}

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

function detectMimeType(bytes, headerContentType) {
  if (bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
      bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
    return 'image/jpeg';
  }
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif';
  }
  if (bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'image/webp';
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4D) {
    return 'image/bmp';
  }

  const normalizedHeader = (headerContentType || '').split(';')[0].trim().toLowerCase();
  if (normalizedHeader.startsWith('image/')) {
    return normalizedHeader;
  }
  return 'image/png';
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

async function fetchImageWithFallback(url) {
  const attempts = [
    { credentials: 'include', cache: 'force-cache' },
    { credentials: 'omit', cache: 'default' }
  ];

  let lastError = null;
  for (const options of attempts) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8'
        }
      });

      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status} ${response.statusText}`);
        continue;
      }

      const buffer = await response.arrayBuffer();
      if (!buffer || buffer.byteLength === 0) {
        lastError = new Error('Empty image response');
        continue;
      }

      const bytes = new Uint8Array(buffer);
      const mimeType = detectMimeType(bytes, response.headers.get('content-type'));
      const base64 = arrayBufferToBase64(buffer);

      return {
        ok: true,
        dataUrl: `data:${mimeType};base64,${base64}`,
        mimeType,
        byteLength: buffer.byteLength
      };
    } catch (err) {
      lastError = err;
    }
  }

  return {
    ok: false,
    error: lastError ? lastError.message : 'Không thể tải ảnh'
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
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

    fetchImageWithFallback(url)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Lỗi fetch ảnh' }));

    return true;
  }

  return false;
});
