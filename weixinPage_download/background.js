const PARENT_FOLDER = 'WeixinArticles';

let currentDownloadState = {
  articleDir: '',
  imageMap: new Map(),
  pendingDownloads: 0,
  completedDownloads: 0,
  failedDownloads: 0
};

function hashCode(str) {
  const encoder = new TextEncoder();
  const data = encoder.encode(str);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  
  for (let i = 0; i < data.length; i++) {
    const byte = data[i];
    h1 = Math.imul(h1 ^ byte, 2654435761);
    h2 = Math.imul(h2 ^ byte, 1597334677);
  }
  
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  
  return ('0000000' + (h1 >>> 0).toString(16)).slice(-8);
}

function sanitizeFileName(name) {
  if (!name) return '未命名文章';
  return name.replace(/[\\/:*?"<>|]/g, '_').trim();
}

function buildDownloadPath(options, articleInfo) {
  const date = articleInfo.date ? articleInfo.date + ' ' : '';
  const title = options.customFilename || articleInfo.title;
  const safeTitle = sanitizeFileName(title);
  const category = options.category ? sanitizeFileName(options.category) + '/' : '';
  
  return {
    folder: `${PARENT_FOLDER}/${category}${date}${safeTitle}`,
    filename: safeTitle
  };
}

function stringToDataUrl(content, mimeType = 'text/plain') {
  const encoder = new TextEncoder();
  const data = encoder.encode(content);
  let binary = '';
  for (let i = 0; i < data.length; i++) {
    binary += String.fromCharCode(data[i]);
  }
  const base64 = btoa(binary);
  return `data:${mimeType};charset=utf-8;base64,${base64}`;
}

function downloadFile(url, filename, conflictAction = 'uniquify') {
  return new Promise((resolve, reject) => {
    chrome.downloads.download({
      url: url,
      filename: filename,
      saveAs: false,
      conflictAction: conflictAction
    }, (downloadId) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      
      const onChanged = (delta) => {
        if (delta.id === downloadId) {
          if (delta.state && delta.state.current === 'complete') {
            chrome.downloads.onChanged.removeListener(onChanged);
            resolve({ success: true, downloadId });
          } else if (delta.error) {
            chrome.downloads.onChanged.removeListener(onChanged);
            reject(new Error(delta.error.current));
          }
        }
      };
      
      chrome.downloads.onChanged.addListener(onChanged);
      
      setTimeout(() => {
        chrome.downloads.onChanged.removeListener(onChanged);
        resolve({ success: true, downloadId, timeout: true });
      }, 30000);
    });
  });
}

async function downloadImages(imageInfoList, folderPath, imageMap) {
  if (!imageInfoList || imageInfoList.length === 0) {
    return { success: true, total: 0, completed: 0, failed: 0 };
  }
  
  const results = {
    total: imageInfoList.length,
    completed: 0,
    failed: 0,
    errors: []
  };
  
  const concurrency = 5;
  const queue = [...imageInfoList];
  
  async function processQueue() {
    while (queue.length > 0) {
      const imgInfo = queue.shift();
      const imageName = imageMap.get(imgInfo.originalUrl);
      
      if (!imageName) {
        results.failed++;
        results.errors.push({ url: imgInfo.originalUrl, error: 'No filename mapping' });
        continue;
      }
      
      const imagePath = `${folderPath}/images/${imageName}`;
      
      try {
        await downloadFile(imgInfo.originalUrl, imagePath, 'overwrite');
        results.completed++;
      } catch (error) {
        results.failed++;
        results.errors.push({ url: imgInfo.originalUrl, error: error.message });
        console.warn('Image download failed:', imgInfo.originalUrl, error);
      }
    }
  }
  
  const workers = [];
  for (let i = 0; i < concurrency; i++) {
    workers.push(processQueue());
  }
  
  await Promise.all(workers);
  
  results.success = results.failed === 0;
  return results;
}

async function saveAsHtml(content, pathInfo, options) {
  const dataUrl = stringToDataUrl(content.html, 'text/html');
  const filename = `${pathInfo.folder}/${pathInfo.filename}.html`;
  
  try {
    await downloadFile(dataUrl, filename, 'overwrite');
    return { success: true, format: 'html', filename };
  } catch (error) {
    return { success: false, format: 'html', error: error.message };
  }
}

async function saveAsTxt(content, pathInfo, options) {
  const dataUrl = stringToDataUrl(content.txt, 'text/plain');
  const filename = `${pathInfo.folder}/${pathInfo.filename}.txt`;
  
  try {
    await downloadFile(dataUrl, filename, 'overwrite');
    return { success: true, format: 'txt', filename };
  } catch (error) {
    return { success: false, format: 'txt', error: error.message };
  }
}

async function saveAsPdf(content, pathInfo, options) {
  const htmlContent = content.html;
  
  const pdfHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${pathInfo.filename}</title>
  <style>
    @media print {
      body { -webkit-print-color-adjust: exact; }
      .article-wrapper { box-shadow: none !important; }
    }
  </style>
</head>
<body>
  ${htmlContent}
  <script>
    window.onload = function() {
      setTimeout(() => {
        window.print();
      }, 500);
    };
  </script>
</body>
</html>
  `;
  
  const dataUrl = stringToDataUrl(pdfHtml, 'text/html');
  const htmlFilename = `${pathInfo.folder}/${pathInfo.filename}_print.html`;
  
  try {
    await downloadFile(dataUrl, htmlFilename, 'overwrite');
    
    return { 
      success: true, 
      format: 'pdf', 
      note: 'PDF导出需要手动在打印对话框中选择"保存为PDF"',
      filename: htmlFilename
    };
  } catch (error) {
    return { success: false, format: 'pdf', error: error.message };
  }
}

async function saveArticle(message) {
  const { content, options, articleInfo, imageInfo, imageMap } = message;
  
  const pathInfo = buildDownloadPath(options, articleInfo);
  
  const imageMapObj = new Map();
  if (imageMap) {
    Object.entries(imageMap).forEach(([key, value]) => {
      imageMapObj.set(key, value);
    });
  }
  
  currentDownloadState = {
    articleDir: pathInfo.folder,
    imageMap: imageMapObj,
    pendingDownloads: imageInfo ? imageInfo.length : 0,
    completedDownloads: 0,
    failedDownloads: 0
  };
  
  const results = {
    success: true,
    message: '',
    format: options.format,
    files: [],
    images: null
  };
  
  try {
    let formatResult;
    switch (options.format) {
      case 'txt':
        formatResult = await saveAsTxt(content, pathInfo, options);
        break;
      case 'pdf':
        formatResult = await saveAsPdf(content, pathInfo, options);
        break;
      case 'html':
      default:
        formatResult = await saveAsHtml(content, pathInfo, options);
        break;
    }
    
    results.files.push(formatResult);
    
    if (!formatResult.success) {
      results.success = false;
      results.message = `保存${options.format.toUpperCase()}文件失败: ${formatResult.error}`;
    }
    
    if (options.saveImages && imageInfo && imageInfo.length > 0) {
      const imageResult = await downloadImages(imageInfo, pathInfo.folder, imageMapObj);
      results.images = imageResult;
      
      if (imageResult.failed > 0) {
        results.message = `文章保存成功，但有 ${imageResult.failed} 张图片下载失败`;
      }
    }
    
    if (results.success) {
      if (!results.message) {
        results.message = `文章保存成功！已保存到: ${pathInfo.folder}`;
      }
    }
    
  } catch (error) {
    results.success = false;
    results.message = error.message || '保存失败';
  }
  
  return results;
}

chrome.downloads.onDeterminingFilename.addListener((downloadItem, suggest) => {
  if (downloadItem.byExtensionId === chrome.runtime.id) {
    suggest({ filename: downloadItem.filename });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'saveArticle' || message.action === 'quickSave') {
    saveArticle(message).then(result => {
      sendResponse(result);
      
      if (result.success) {
        try {
          chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon4.png',
            title: '保存成功',
            message: result.message || '文章已成功保存'
          });
        } catch (e) {
          console.log('Notification not available');
        }
      }
    }).catch(error => {
      sendResponse({ success: false, message: error.message });
    });
    return true;
  }
});

chrome.action.onClicked.addListener(async (tab) => {
  if (tab.url && tab.url.includes('mp.weixin.qq.com')) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
    } catch (e) {
      console.log('Content script may already be injected');
    }
  }
});
