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
