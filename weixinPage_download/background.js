const LOG_PREFIX = '[微信文章保存器 - Background]';

function log(...args) {
  console.log(LOG_PREFIX, ...args);
}

function logError(...args) {
  console.error(LOG_PREFIX, ...args);
}

function logWarn(...args) {
  console.warn(LOG_PREFIX, ...args);
}

log('Background script 开始加载');

const PARENT_FOLDER = 'WeixinArticles';

let currentDownloadState = {
  articleDir: '',
  imageMap: new Map(),
  pendingDownloads: 0,
  completedDownloads: 0,
  failedDownloads: 0
};

function buildDetailedError(error, context) {
  const errorInfo = {
    message: error?.message || String(error),
    context: context,
    timestamp: new Date().toISOString(),
    stack: error?.stack
  };
  
  logError('详细错误信息:', JSON.stringify(errorInfo, null, 2));
  
  return errorInfo;
}

function hashCode(str) {
  log('hashCode: 计算字符串哈希');
  
  try {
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
    
    const result = ('0000000' + (h1 >>> 0).toString(16)).slice(-8);
    log('hashCode: 结果:', result);
    return result;
  } catch (error) {
    logError('hashCode: 计算失败:', error);
    throw error;
  }
}

function sanitizeFileName(name) {
  log('sanitizeFileName: 处理文件名:', name);
  
  if (!name) {
    logWarn('sanitizeFileName: 文件名为空，使用默认值');
    return '未命名文章';
  }
  
  const result = name.replace(/[\\/:*?"<>|]/g, '_').trim();
  log('sanitizeFileName: 处理后:', result);
  return result;
}

function buildDownloadPath(options, articleInfo) {
  log('buildDownloadPath: 构建下载路径');
  log('buildDownloadPath: options:', options);
  log('buildDownloadPath: articleInfo:', articleInfo);
  
  const date = articleInfo.date ? articleInfo.date + ' ' : '';
  const title = options.customFilename || articleInfo.title;
  const safeTitle = sanitizeFileName(title);
  const category = options.category ? sanitizeFileName(options.category) + '/' : '';
  
  const result = {
    folder: `${PARENT_FOLDER}/${category}${date}${safeTitle}`,
    filename: safeTitle
  };
  
  log('buildDownloadPath: 结果:', result);
  return result;
}

function stringToDataUrl(content, mimeType = 'text/plain') {
  log(`stringToDataUrl: 转换为 Data URL，mimeType: ${mimeType}`);
  log(`stringToDataUrl: 内容长度: ${content?.length || 0}`);
  
  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(content);
    let binary = '';
    for (let i = 0; i < data.length; i++) {
      binary += String.fromCharCode(data[i]);
    }
    const base64 = btoa(binary);
    const result = `data:${mimeType};charset=utf-8;base64,${base64}`;
    
    log('stringToDataUrl: 转换成功，Data URL长度:', result.length);
    return result;
  } catch (error) {
    logError('stringToDataUrl: 转换失败:', error);
    buildDetailedError(error, 'stringToDataUrl');
    throw error;
  }
}

function downloadFile(url, filename, conflictAction = 'uniquify') {
  log(`downloadFile: 开始下载文件`);
  log(`downloadFile: URL: ${url?.substring(0, 100)}${url?.length > 100 ? '...' : ''}`);
  log(`downloadFile: filename: ${filename}`);
  log(`downloadFile: conflictAction: ${conflictAction}`);
  
  return new Promise((resolve, reject) => {
    try {
      log('downloadFile: 调用 chrome.downloads.download');
      
      chrome.downloads.download({
        url: url,
        filename: filename,
        saveAs: false,
        conflictAction: conflictAction
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          const err = chrome.runtime.lastError;
          logError('downloadFile: chrome.downloads.download 错误:', err);
          
          const detailedErr = {
            message: err.message || '下载初始化失败',
            context: 'downloadFile: chrome.downloads.download',
            timestamp: new Date().toISOString(),
            url: url?.substring(0, 200),
            filename: filename
          };
          
          logError('downloadFile: 详细错误信息:', JSON.stringify(detailedErr, null, 2));
          
          reject(new Error(`下载失败: ${err.message}\n\n可能的原因：\n1. URL 无效或无法访问\n2. 权限不足\n3. 文件名包含非法字符\n\n文件名: ${filename}`));
          return;
        }
        
        if (downloadId === undefined) {
          logError('downloadFile: downloadId 为 undefined');
          reject(new Error('下载任务创建失败，没有返回 downloadId'));
          return;
        }
        
        log(`downloadFile: 下载任务已创建，downloadId: ${downloadId}`);
        
        let isCompleted = false;
        
        const onChanged = (delta) => {
          if (delta.id === downloadId && !isCompleted) {
            log(`downloadFile: 下载状态变化，downloadId: ${downloadId}`);
            log(`downloadFile: delta.state:`, delta.state);
            log(`downloadFile: delta.error:`, delta.error);
            
            if (delta.state && delta.state.current === 'complete') {
              isCompleted = true;
              log(`downloadFile: 下载完成，downloadId: ${downloadId}`);
              chrome.downloads.onChanged.removeListener(onChanged);
              resolve({ success: true, downloadId, filename: filename });
            } else if (delta.state && delta.state.current === 'interrupted') {
              isCompleted = true;
              logError(`downloadFile: 下载被中断，downloadId: ${downloadId}`);
              chrome.downloads.onChanged.removeListener(onChanged);
              
              const errorMsg = delta.error ? delta.error.current : '下载被中断';
              reject(new Error(`下载被中断: ${errorMsg}\n文件名: ${filename}`));
            } else if (delta.error) {
              isCompleted = true;
              logError(`downloadFile: 下载错误，downloadId: ${downloadId}, error:`, delta.error);
              chrome.downloads.onChanged.removeListener(onChanged);
              reject(new Error(`下载错误: ${delta.error.current}\n文件名: ${filename}`));
            }
          }
        };
        
        chrome.downloads.onChanged.addListener(onChanged);
        
        const timeoutMs = 60000;
        log(`downloadFile: 设置超时 ${timeoutMs}ms`);
        
        setTimeout(() => {
          if (!isCompleted) {
            isCompleted = true;
            logWarn(`downloadFile: 下载超时，downloadId: ${downloadId}，检查当前状态...`);
            chrome.downloads.onChanged.removeListener(onChanged);
            
            chrome.downloads.search({ id: downloadId }, (results) => {
              if (results && results.length > 0) {
                const item = results[0];
                log(`downloadFile: 超时后查询下载状态:`, {
                  state: item.state,
                  filename: item.filename,
                  bytesReceived: item.bytesReceived,
                  totalBytes: item.totalBytes,
                  error: item.error
                });
                
                if (item.state === 'complete') {
                  log('downloadFile: 虽然超时但实际已完成，标记为成功');
                  resolve({ success: true, downloadId, timeout: true, filename: filename });
                } else if (item.state === 'in_progress') {
                  logWarn('downloadFile: 下载仍在进行中，延长等待时间');
                  resolve({ success: true, downloadId, timeout: true, stillDownloading: true, filename: filename });
                } else {
                  reject(new Error(`下载超时 (${timeoutMs / 1000}秒)\n当前状态: ${item.state}\n文件名: ${filename}`));
                }
              } else {
                reject(new Error(`下载超时 (${timeoutMs / 1000}秒) 且无法查询状态\n文件名: ${filename}`));
              }
            });
          }
        }, timeoutMs);
      });
    } catch (error) {
      logError('downloadFile: 抛出异常:', error);
      buildDetailedError(error, 'downloadFile');
      reject(new Error(`下载异常: ${error.message}\n文件名: ${filename}`));
    }
  });
}

async function downloadImages(imageInfoList, folderPath, imageMap) {
  log('downloadImages: 开始下载图片');
  log('downloadImages: imageInfoList 数量:', imageInfoList?.length || 0);
  log('downloadImages: folderPath:', folderPath);
  log('downloadImages: imageMap 大小:', imageMap?.size || 0);
  
  if (!imageInfoList || imageInfoList.length === 0) {
    log('downloadImages: 没有图片需要下载');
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
  
  log(`downloadImages: 使用 ${concurrency} 并发下载`);
  
  async function processQueue() {
    while (queue.length > 0) {
      const imgInfo = queue.shift();
      log(`processQueue: 处理图片 ${imgInfo.index + 1}/${imageInfoList.length}`);
      log(`processQueue: originalUrl: ${imgInfo.originalUrl?.substring(0, 100)}...`);
      
      const imageName = imageMap.get(imgInfo.originalUrl);
      log(`processQueue: imageName: ${imageName}`);
      
      if (!imageName) {
        logWarn('processQueue: 没有找到文件名映射');
        results.failed++;
        results.errors.push({ url: imgInfo.originalUrl, error: 'No filename mapping' });
        continue;
      }
      
      const imagePath = `${folderPath}/images/${imageName}`;
      log(`processQueue: imagePath: ${imagePath}`);
      
      try {
        log('processQueue: 开始下载...');
        await downloadFile(imgInfo.originalUrl, imagePath, 'overwrite');
        results.completed++;
        log(`processQueue: 下载成功，已完成: ${results.completed}/${results.total}`);
      } catch (error) {
        logError('processQueue: 下载失败:', error);
        results.failed++;
        results.errors.push({ url: imgInfo.originalUrl, error: error.message });
        logWarn('processQueue: 图片下载失败，但继续处理其他图片');
      }
    }
  }
  
  const workers = [];
  for (let i = 0; i < concurrency; i++) {
    workers.push(processQueue());
  }
  
  log('downloadImages: 等待所有下载完成...');
  await Promise.all(workers);
  
  results.success = results.failed === 0;
  log('downloadImages: 最终结果:', results);
  
  return results;
}

async function saveAsHtml(content, pathInfo, options) {
  log('saveAsHtml: 保存为 HTML');
  log('saveAsHtml: pathInfo:', pathInfo);
  
  try {
    if (!content || !content.html) {
      throw new Error('HTML 内容为空');
    }
    
    log('saveAsHtml: 转换为 Data URL...');
    const dataUrl = stringToDataUrl(content.html, 'text/html');
    const filename = `${pathInfo.folder}/${pathInfo.filename}.html`;
    
    log('saveAsHtml: 下载 HTML 文件:', filename);
    await downloadFile(dataUrl, filename, 'overwrite');
    
    log('saveAsHtml: HTML 保存成功');
    return { success: true, format: 'html', filename };
  } catch (error) {
    logError('saveAsHtml: 保存失败:', error);
    buildDetailedError(error, 'saveAsHtml');
    return { success: false, format: 'html', error: error.message };
  }
}

async function saveAsTxt(content, pathInfo, options) {
  log('saveAsTxt: 保存为 TXT');
  log('saveAsTxt: pathInfo:', pathInfo);
  
  try {
    if (!content || !content.txt) {
      throw new Error('TXT 内容为空');
    }
    
    log('saveAsTxt: 转换为 Data URL...');
    const dataUrl = stringToDataUrl(content.txt, 'text/plain');
    const filename = `${pathInfo.folder}/${pathInfo.filename}.txt`;
    
    log('saveAsTxt: 下载 TXT 文件:', filename);
    await downloadFile(dataUrl, filename, 'overwrite');
    
    log('saveAsTxt: TXT 保存成功');
    return { success: true, format: 'txt', filename };
  } catch (error) {
    logError('saveAsTxt: 保存失败:', error);
    buildDetailedError(error, 'saveAsTxt');
    return { success: false, format: 'txt', error: error.message };
  }
}

async function saveAsPdf(content, pathInfo, options) {
  log('saveAsPdf: 准备 PDF 导出');
  log('saveAsPdf: 注意：由于浏览器限制，PDF导出需要用户手动操作');
  
  try {
    if (!content || !content.html) {
      throw new Error('HTML 内容为空');
    }
    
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
    
    log('saveAsPdf: 转换为 Data URL...');
    const dataUrl = stringToDataUrl(pdfHtml, 'text/html');
    const htmlFilename = `${pathInfo.folder}/${pathInfo.filename}_print.html`;
    
    log('saveAsPdf: 下载打印用 HTML 文件:', htmlFilename);
    await downloadFile(dataUrl, htmlFilename, 'overwrite');
    
    log('saveAsPdf: 打印文件保存成功');
    return { 
      success: true, 
      format: 'pdf', 
      note: 'PDF导出需要手动在打印对话框中选择"保存为PDF"，已生成打印用HTML文件',
      filename: htmlFilename
    };
  } catch (error) {
    logError('saveAsPdf: 保存失败:', error);
    buildDetailedError(error, 'saveAsPdf');
    return { success: false, format: 'pdf', error: error.message };
  }
}

async function saveArticle(message) {
  log('saveArticle: ========== 开始保存文章流程 ==========');
  log('saveArticle: 收到消息:', {
    action: message.action,
    hasContent: !!message.content,
    options: message.options,
    hasArticleInfo: !!message.articleInfo,
    hasImageInfo: !!message.imageInfo,
    imageInfoCount: message.imageInfo?.length || 0,
    hasImageMap: !!message.imageMap
  });
  
  const { content, options, articleInfo, imageInfo, imageMap } = message;
  
  try {
    log('saveArticle: 步骤1 - 验证必需参数');
    
    if (!content) {
      throw new Error('content 不能为空');
    }
    
    if (!articleInfo) {
      throw new Error('articleInfo 不能为空');
    }
    
    log('saveArticle: 步骤2 - 构建下载路径');
    const pathInfo = buildDownloadPath(options, articleInfo);
    
    log('saveArticle: 步骤3 - 处理 imageMap');
    const imageMapObj = new Map();
    if (imageMap) {
      log('saveArticle: imageMap 是对象，转换为 Map');
      Object.entries(imageMap).forEach(([key, value]) => {
        imageMapObj.set(key, value);
      });
      log('saveArticle: 转换后 imageMapObj 大小:', imageMapObj.size);
    } else {
      logWarn('saveArticle: 没有提供 imageMap');
    }
    
    currentDownloadState = {
      articleDir: pathInfo.folder,
      imageMap: imageMapObj,
      pendingDownloads: imageInfo ? imageInfo.length : 0,
      completedDownloads: 0,
      failedDownloads: 0
    };
    
    log('saveArticle: currentDownloadState:', currentDownloadState);
    
    const results = {
      success: true,
      message: '',
      format: options.format,
      files: [],
      images: null
    };
    
    log('saveArticle: 步骤4 - 根据格式保存文件');
    
    let formatResult;
    switch (options.format) {
      case 'txt':
        log('saveArticle: 保存为 TXT 格式');
        formatResult = await saveAsTxt(content, pathInfo, options);
        break;
      case 'pdf':
        log('saveArticle: 保存为 PDF 格式');
        formatResult = await saveAsPdf(content, pathInfo, options);
        break;
      case 'html':
      default:
        log('saveArticle: 保存为 HTML 格式（默认）');
        formatResult = await saveAsHtml(content, pathInfo, options);
        break;
    }
    
    results.files.push(formatResult);
    log('saveArticle: formatResult:', formatResult);
    
    if (!formatResult.success) {
      logError('saveArticle: 格式保存失败');
      results.success = false;
      results.message = `保存${options.format.toUpperCase()}文件失败: ${formatResult.error}`;
    }
    
    if (options.saveImages && imageInfo && imageInfo.length > 0) {
      log('saveArticle: 步骤5 - 下载图片（共' + imageInfo.length + '张）');
      
      const imageResult = await downloadImages(imageInfo, pathInfo.folder, imageMapObj);
      results.images = imageResult;
      
      log('saveArticle: imageResult:', imageResult);
      
      if (imageResult.failed > 0) {
        logWarn(`saveArticle: 有 ${imageResult.failed} 张图片下载失败`);
        results.message = `文章保存成功，但有 ${imageResult.failed} 张图片下载失败。成功下载 ${imageResult.completed} 张`;
      }
    } else {
      log('saveArticle: 跳过图片下载（saveImages=false 或没有图片）');
    }
    
    if (results.success) {
      if (!results.message) {
        results.message = `文章保存成功！\n\n保存位置: ${pathInfo.folder}\n格式: ${options.format.toUpperCase()}`;
        if (options.saveImages && imageInfo && imageInfo.length > 0) {
          results.message += `\n图片: ${results.images?.completed || 0}/${results.images?.total || 0} 张`;
        }
      }
    }
    
    log('saveArticle: ========== 保存流程完成 ==========');
    log('saveArticle: 最终 results:', results);
    
    return results;
    
  } catch (error) {
    logError('saveArticle: 保存流程异常:', error);
    buildDetailedError(error, 'saveArticle-主流程');
    
    return {
      success: false,
      message: `保存失败: ${error.message}`,
      error: {
        message: error.message,
        stack: error.stack,
        timestamp: new Date().toISOString()
      }
    };
  }
}

log('saveArticle: 设置 downloads.onDeterminingFilename 监听器');
chrome.downloads.onDeterminingFilename.addListener((downloadItem, suggest) => {
  log('downloads.onDeterminingFilename: 收到请求');
  log('downloads.onDeterminingFilename: downloadItem:', {
    id: downloadItem.id,
    filename: downloadItem.filename,
    url: downloadItem.url?.substring(0, 100),
    byExtensionId: downloadItem.byExtensionId
  });
  
  if (downloadItem.byExtensionId === chrome.runtime.id) {
    log('downloads.onDeterminingFilename: 是本扩展的下载，使用原始文件名:', downloadItem.filename);
    suggest({ filename: downloadItem.filename });
  } else {
    log('downloads.onDeterminingFilename: 不是本扩展的下载，不处理');
  }
});

log('设置 runtime.onMessage 监听器');
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  log('runtime.onMessage: 收到消息');
  log('runtime.onMessage: message.action:', message?.action);
  log('runtime.onMessage: sender:', {
    id: sender.id,
    url: sender.url,
    tab: sender.tab?.id
  });
  
  if (message.action === 'saveArticle' || message.action === 'quickSave') {
    log('runtime.onMessage: 处理 saveArticle/quickSave 消息');
    
    saveArticle(message).then(result => {
      log('runtime.onMessage: saveArticle 完成，result:', {
        success: result.success,
        message: result.message,
        format: result.format
      });
      
      sendResponse(result);
      
      if (result.success) {
        log('runtime.onMessage: 尝试发送通知');
        try {
          chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon4.png',
            title: '保存成功',
            message: result.message || '文章已成功保存'
          }, (notificationId) => {
            log('runtime.onMessage: 通知已创建，notificationId:', notificationId);
          });
        } catch (e) {
          logWarn('runtime.onMessage: 通知发送失败（可能是权限问题）:', e);
        }
      }
    }).catch(error => {
      logError('runtime.onMessage: saveArticle 抛出异常:', error);
      sendResponse({ 
        success: false, 
        message: error.message || '保存失败',
        error: {
          message: error.message,
          stack: error.stack
        }
      });
    });
    
    log('runtime.onMessage: 返回 true（异步响应）');
    return true;
  }
});

log('设置 action.onClicked 监听器');
chrome.action.onClicked.addListener(async (tab) => {
  log('action.onClicked: 扩展图标被点击');
  log('action.onClicked: tab:', {
    id: tab.id,
    url: tab.url,
    title: tab.title
  });
  
  if (tab.url && tab.url.includes('mp.weixin.qq.com')) {
    log('action.onClicked: 是微信文章页面，尝试注入 content script');
    
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
      log('action.onClicked: content script 注入成功');
    } catch (e) {
      logWarn('action.onClicked: content script 注入失败（可能已经注入）:', e);
    }
  } else {
    log('action.onClicked: 不是微信文章页面，不做处理');
  }
});

log('========== Background script 加载完成 ==========');
