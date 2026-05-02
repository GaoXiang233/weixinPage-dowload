const LOG_PREFIX = '[微信文章保存器 - Popup]';

function log(...args) {
  console.log(LOG_PREFIX, ...args);
}

function logError(...args) {
  console.error(LOG_PREFIX, ...args);
}

function logWarn(...args) {
  console.warn(LOG_PREFIX, ...args);
}

let currentTabInfo = null;

const statusIndicator = document.getElementById('status-indicator');
const statusText = document.getElementById('status-text');
const saveBtn = document.getElementById('save-btn');
const copyBtn = document.getElementById('copy-btn');
const refreshLibraryBtn = document.getElementById('refresh-library');
const progressContainer = document.getElementById('progress-container');
const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const notification = document.getElementById('notification');
const notificationText = document.getElementById('notification-text');
const libraryList = document.getElementById('library-list');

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

document.addEventListener('DOMContentLoaded', async () => {
  log('Popup 初始化开始');
  
  try {
    await initTheme();
    log('主题初始化完成');
    
    await checkCurrentTab();
    log('标签页检查完成');
    
    await loadLibrary();
    log('离线文库加载完成');
    
    bindEvents();
    log('事件绑定完成');
    
    log('Popup 初始化成功');
  } catch (error) {
    logError('Popup 初始化失败:', error);
    buildDetailedError(error, 'Popup初始化');
  }
});

function initTheme() {
  log('initTheme: 检查系统主题设置');
  
  const isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  log(`initTheme: 当前系统主题为 ${isDark ? '深色' : '浅色'}`);
  
  if (isDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    log(`initTheme: 系统主题切换为 ${e.matches ? '深色' : '浅色'}`);
    document.documentElement.setAttribute('data-theme', e.matches ? 'dark' : 'light');
  });
}

async function checkCurrentTab() {
  log('checkCurrentTab: 开始检查当前标签页');
  
  try {
    log('checkCurrentTab: 调用 chrome.tabs.query');
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    log('checkCurrentTab: 获取到标签页信息:', {
      id: tab?.id,
      url: tab?.url,
      title: tab?.title
    });
    
    if (tab && tab.url && tab.url.includes('mp.weixin.qq.com')) {
      currentTabInfo = tab;
      log('checkCurrentTab: 检测到微信文章页面');
      updateStatus('ready', '检测到微信文章页面');
      saveBtn.disabled = false;
      copyBtn.disabled = false;
    } else {
      log('checkCurrentTab: 当前页面不是微信文章页面');
      updateStatus('warning', '请打开微信文章页面');
      saveBtn.disabled = true;
      copyBtn.disabled = true;
    }
  } catch (error) {
    logError('checkCurrentTab: 检查标签页失败:', error);
    buildDetailedError(error, '检查标签页');
    updateStatus('error', '无法检测页面: ' + error.message);
  }
}

function updateStatus(status, message) {
  log(`updateStatus: 状态更新为 [${status}] - ${message}`);
  
  const statusClasses = {
    idle: 'status-idle',
    ready: 'status-ready',
    working: 'status-working',
    success: 'status-success',
    error: 'status-error',
    warning: 'status-warning'
  };
  
  statusIndicator.className = 'status-indicator ' + (statusClasses[status] || 'status-idle');
  statusText.textContent = message;
}

function showNotification(message, type = 'info') {
  log(`showNotification: [${type}] ${message}`);
  
  notification.className = 'notification notification-' + type;
  notificationText.textContent = message;
  notification.classList.remove('hidden');
  
  setTimeout(() => {
    notification.classList.add('hidden');
  }, 5000);
}

function showProgress(progress, text) {
  log(`showProgress: ${progress}% - ${text}`);
  
  progressContainer.classList.remove('hidden');
  progressFill.style.width = progress + '%';
  progressText.textContent = text;
}

function hideProgress() {
  log('hideProgress: 隐藏进度条');
  progressContainer.classList.add('hidden');
}

function getOptions() {
  const format = document.querySelector('input[name="format"]:checked').value;
  const purify = document.getElementById('purify-content').checked;
  const saveImages = document.getElementById('save-images').checked;
  const customFilename = document.getElementById('custom-filename').value.trim();
  const category = document.getElementById('category-select').value;
  
  const options = { format, purify, saveImages, customFilename, category };
  log('getOptions: 用户选项:', options);
  
  return options;
}

function sendMessageWithTimeout(tabId, message, timeout = 10000) {
  log(`sendMessageWithTimeout: 向标签页 ${tabId} 发送消息，超时 ${timeout}ms`);
  log('sendMessageWithTimeout: 消息内容:', JSON.stringify(message, (key, value) => {
    if (typeof value === 'string' && value.length > 200) {
      return value.substring(0, 200) + '...(已截断)';
    }
    return value;
  }, 2));
  
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      logError('sendMessageWithTimeout: 消息发送超时');
      reject(new Error(`消息发送超时 (${timeout}ms)，请确保在微信文章页面，并且刷新页面试试`));
    }, timeout);
    
    try {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        clearTimeout(timeoutId);
        
        if (chrome.runtime.lastError) {
          logError('sendMessageWithTimeout: Chrome runtime error:', chrome.runtime.lastError);
          reject(new Error(`通信错误: ${chrome.runtime.lastError.message}\n请尝试刷新页面后重试`));
          return;
        }
        
        log('sendMessageWithTimeout: 收到响应:', response ? { success: response.success, message: response.message } : '无响应');
        resolve(response);
      });
    } catch (error) {
      clearTimeout(timeoutId);
      logError('sendMessageWithTimeout: 发送消息时抛出异常:', error);
      reject(error);
    }
  });
}

function sendRuntimeMessageWithTimeout(message, timeout = 30000) {
  log(`sendRuntimeMessageWithTimeout: 向后台发送消息，超时 ${timeout}ms`);
  log('sendRuntimeMessageWithTimeout: 消息内容:', JSON.stringify(message, (key, value) => {
    if (typeof value === 'string' && value.length > 200) {
      return value.substring(0, 200) + '...(已截断)';
    }
    return value;
  }, 2));
  
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      logError('sendRuntimeMessageWithTimeout: 后台消息发送超时');
      reject(new Error(`后台处理超时 (${timeout}ms)`));
    }, timeout);
    
    try {
      chrome.runtime.sendMessage(message, (response) => {
        clearTimeout(timeoutId);
        
        if (chrome.runtime.lastError) {
          logError('sendRuntimeMessageWithTimeout: Chrome runtime error:', chrome.runtime.lastError);
          reject(new Error(`后台通信错误: ${chrome.runtime.lastError.message}`));
          return;
        }
        
        log('sendRuntimeMessageWithTimeout: 收到后台响应:', response ? { success: response.success, message: response.message } : '无响应');
        resolve(response);
      });
    } catch (error) {
      clearTimeout(timeoutId);
      logError('sendRuntimeMessageWithTimeout: 发送消息时抛出异常:', error);
      reject(error);
    }
  });
}

function collectDebugInfo() {
  const debugInfo = {
    timestamp: new Date().toISOString(),
    extensionId: chrome.runtime.id,
    manifestVersion: chrome.runtime.getManifest?.()?.manifest_version || 'unknown',
    userAgent: navigator.userAgent.substring(0, 200),
    currentTab: currentTabInfo ? {
      id: currentTabInfo.id,
      url: currentTabInfo.url,
      title: currentTabInfo.title
    } : null
  };
  
  log('collectDebugInfo: 调试信息:', debugInfo);
  return debugInfo;
}

function formatErrorMessage(error, context) {
  const debugInfo = collectDebugInfo();
  
  let message = error?.message || String(error);
  let suggestions = [];
  let debugSteps = [];
  
  if (message.includes('超时') || message.includes('timeout')) {
    suggestions = [
      '1. 确保页面已完全加载完成',
      '2. 刷新页面 (F5) 后重试',
      '3. 检查网络连接是否稳定'
    ];
    debugSteps = [
      '打开开发者工具 (F12)',
      '切换到 Console 标签',
      '查看带有 "[微信文章保存器 - Content]" 前缀的日志',
      '刷新页面后观察是否有 "Content script 开始加载" 日志'
    ];
  } else if (message.includes('通信错误') || message.includes('runtime') || message.includes('Chrome')) {
    suggestions = [
      '1. 刷新页面后重试',
      '2. 重新加载扩展 (在扩展管理页面点击刷新)',
      '3. 关闭并重新打开浏览器'
    ];
    debugSteps = [
      '打开扩展管理页面 (chrome://extensions/)',
      '找到"微信文章保存器"扩展',
      '点击刷新按钮重新加载扩展',
      '然后刷新公众号页面重试'
    ];
  } else if (message.includes('无法找到文章内容') || message.includes('找不到内容') || message.includes('内容为空')) {
    suggestions = [
      '1. 确保当前页面是微信公众号文章',
      '2. 确认URL包含 mp.weixin.qq.com',
      '3. 页面可能已改版，请打开开发者工具查看日志'
    ];
    debugSteps = [
      '打开开发者工具 (F12)',
      '切换到 Console 标签',
      '查看页面结构摘要日志',
      '确认页面中是否包含 js_content 或 rich_media_content 元素'
    ];
  } else if (message.includes('下载') || message.includes('download')) {
    suggestions = [
      '1. 检查网络连接',
      '2. 确保有足够的磁盘空间',
      '3. 图片URL可能已过期，尝试刷新页面'
    ];
    debugSteps = [
      '打开开发者工具 (F12)',
      '切换到 Network 标签',
      '尝试保存文章观察网络请求',
      '查看是否有失败的图片请求'
    ];
  } else {
    suggestions = [
      '1. 刷新页面后重试',
      '2. 重新加载扩展',
      '3. 查看控制台日志获取更多信息'
    ];
    debugSteps = [
      '打开开发者工具 (F12)',
      '切换到 Console 标签',
      '查看详细的错误日志',
      '将日志截图或复制以便排查问题'
    ];
  }
  
  const formattedMessage = `[错误] ${context}\n\n${message}\n\n━━━━━━━━━━━━━━━━━━━━━━\n建议操作：\n${suggestions.join('\n')}\n\n━━━━━━━━━━━━━━━━━━━━━━\n调试步骤：\n${debugSteps.join('\n')}\n\n━━━━━━━━━━━━━━━━━━━━━━\n时间：${debugInfo.timestamp}\n扩展ID：${debugInfo.extensionId}`;
  
  return {
    userMessage: `${message}\n\n💡 建议：${suggestions[0] || '查看控制台日志获取更多信息'}`,
    detailedMessage: formattedMessage,
    debugInfo: debugInfo
  };
}

async function saveArticle() {
  log('saveArticle: ========== 开始保存文章流程 ==========');
  log('saveArticle: 收集初始调试信息...');
  collectDebugInfo();
  
  if (!currentTabInfo) {
    logWarn('saveArticle: currentTabInfo 为空');
    showNotification('请先打开微信文章页面', 'error');
    return;
  }
  
  log('saveArticle: 当前标签页:', {
    id: currentTabInfo.id,
    url: currentTabInfo.url,
    title: currentTabInfo.title
  });
  
  const options = getOptions();
  log('saveArticle: 用户选项:', options);
  
  try {
    updateStatus('working', '正在保存文章...');
    saveBtn.disabled = true;
    saveBtn.classList.add('btn-loading');
    showProgress(5, '正在与页面建立通信...');
    
    log('saveArticle: 步骤1 - 向content script请求文章内容');
    
    let contentResponse;
    try {
      showProgress(10, '正在解析文章内容...');
      log('saveArticle: 发送消息到 content script，tabId:', currentTabInfo.id);
      
      contentResponse = await sendMessageWithTimeout(currentTabInfo.id, {
        action: 'getArticleContent',
        options: options
      }, 20000);
      
      log('saveArticle: content script 响应:', contentResponse ? {
        success: contentResponse.success,
        message: contentResponse.message?.substring(0, 200),
        hasContent: !!contentResponse.content,
        hasContentHtml: !!contentResponse.content?.html,
        hasContentTxt: !!contentResponse.content?.txt,
        hasImageInfo: !!contentResponse.imageInfo,
        imageCount: contentResponse.imageInfo?.length || 0,
        hasArticleInfo: !!contentResponse.articleInfo
      } : 'null');
      
    } catch (error) {
      logError('saveArticle: 从content script获取内容失败:', error);
      buildDetailedError(error, '获取文章内容-ContentScript');
      
      const formatted = formatErrorMessage(error, '获取文章内容');
      log('saveArticle: 格式化错误信息:', formatted);
      
      throw new Error(formatted.detailedMessage);
    }
    
    if (!contentResponse) {
      logError('saveArticle: contentResponse 为 null/undefined');
      log('saveArticle: 可能的原因：');
      log('  1. Content script 未注入');
      log('  2. 消息监听器未设置');
      log('  3. 页面不是 mp.weixin.qq.com 域名');
      
      const errorMsg = `页面没有响应\n\n━━━━━━━━━━━━━━━━━━━━━━\n可能的原因：\n1. Content Script 未成功注入\n2. 页面不是标准的微信公众号文章\n3. 扩展权限问题\n\n━━━━━━━━━━━━━━━━━━━━━━\n建议操作：\n1. 刷新页面 (F5)\n2. 确认 URL 包含 mp.weixin.qq.com\n3. 重新加载扩展后重试\n\n━━━━━━━━━━━━━━━━━━━━━━\n调试步骤：\n1. 打开开发者工具 (F12)\n2. 切换到 Console 标签\n3. 查看是否有 "[微信文章保存器 - Content]" 前缀的日志\n4. 如果没有，请刷新页面`;
      
      throw new Error(errorMsg);
    }
    
    if (!contentResponse.success) {
      logError('saveArticle: contentResponse.success 为 false');
      log('saveArticle: contentResponse:', JSON.stringify(contentResponse, null, 2));
      
      const pageInfo = contentResponse.pageInfo || {};
      const additionalInfo = pageInfo.url ? `\n\n页面URL: ${pageInfo.url}\n页面标题: ${pageInfo.title}\n页面状态: ${pageInfo.readyState}` : '';
      
      throw new Error((contentResponse.message || '解析文章内容失败') + additionalInfo);
    }
    
    if (!contentResponse.content) {
      logError('saveArticle: contentResponse.content 为空');
      log('saveArticle: contentResponse 键:', Object.keys(contentResponse));
      
      throw new Error('文章内容为空\n\n━━━━━━━━━━━━━━━━━━━━━━\n可能的原因：\n1. 页面内容加载不完整\n2. 页面结构已更新\n3. 内容选择器失效\n\n━━━━━━━━━━━━━━━━━━━━━━\n建议：\n1. 刷新页面试试\n2. 打开开发者工具查看控制台日志\n3. 查看页面结构摘要信息');
    }
    
    if (!contentResponse.content.html && !contentResponse.content.txt) {
      logError('saveArticle: content.html 和 content.txt 都为空');
      throw new Error('文章内容为空，请检查页面是否正确加载');
    }
    
    log('saveArticle: 文章信息:', {
      title: contentResponse.articleInfo?.title,
      author: contentResponse.articleInfo?.author,
      date: contentResponse.articleInfo?.date,
      imageCount: contentResponse.imageInfo?.length || 0,
      htmlLength: contentResponse.content?.html?.length || 0,
      txtLength: contentResponse.content?.txt?.length || 0
    });
    
    showProgress(40, '文章内容解析完成，准备保存...');
    
    log('saveArticle: 步骤2 - 向background发送保存请求');
    
    let saveResponse;
    try {
      showProgress(50, '正在保存文件...');
      
      const saveMessage = {
        action: 'saveArticle',
        content: contentResponse.content,
        options: options,
        articleInfo: contentResponse.articleInfo,
        imageInfo: contentResponse.imageInfo,
        imageMap: contentResponse.imageMap
      };
      
      log('saveArticle: 发送到background的消息包含:', {
        action: saveMessage.action,
        hasContentHtml: !!saveMessage.content?.html,
        hasContentTxt: !!saveMessage.content?.txt,
        imageInfoCount: saveMessage.imageInfo?.length || 0,
        hasImageMap: !!saveMessage.imageMap,
        articleInfo: saveMessage.articleInfo ? {
          title: saveMessage.articleInfo.title,
          author: saveMessage.articleInfo.author
        } : null,
        options: saveMessage.options
      });
      
      log('saveArticle: 等待后台响应（最长120秒）...');
      saveResponse = await sendRuntimeMessageWithTimeout(saveMessage, 120000);
      
      log('saveArticle: background响应:', saveResponse ? {
        success: saveResponse.success,
        message: saveResponse.message?.substring(0, 300),
        format: saveResponse.format,
        filesCount: saveResponse.files?.length || 0,
        images: saveResponse.images ? {
          total: saveResponse.images.total,
          completed: saveResponse.images.completed,
          failed: saveResponse.images.failed
        } : null
      } : 'null');
      
    } catch (error) {
      logError('saveArticle: 后台保存失败:', error);
      buildDetailedError(error, '保存文件-Background');
      
      const formatted = formatErrorMessage(error, '保存文件');
      throw new Error(formatted.detailedMessage);
    }
    
    if (!saveResponse) {
      logError('saveArticle: saveResponse 为 null');
      log('saveArticle: 可能的原因：');
      log('  1. Background service worker 未运行');
      log('  2. 消息处理超时');
      log('  3. 扩展异常');
      
      throw new Error(`后台没有响应\n\n━━━━━━━━━━━━━━━━━━━━━━\n可能的原因：\n1. 后台服务未运行\n2. 处理超时\n3. 扩展异常\n\n━━━━━━━━━━━━━━━━━━━━━━\n建议操作：\n1. 重新加载扩展\n2. 关闭并重新打开浏览器\n3. 查看扩展管理页面的错误`);
    }
    
    showProgress(100, saveResponse.success ? '保存完成！' : '保存失败');
    
    if (saveResponse.success) {
      log('saveArticle: ========== 保存成功！==========');
      updateStatus('success', '保存成功');
      
      let successMsg = saveResponse.message || '文章保存成功！';
      if (saveResponse.images && saveResponse.images.failed > 0) {
        successMsg += `\n\n⚠️ 注意：有 ${saveResponse.images.failed} 张图片下载失败`;
        successMsg += `\n   成功下载 ${saveResponse.images.completed}/${saveResponse.images.total} 张`;
      }
      
      showNotification(successMsg, 'success');
      
      if (contentResponse.articleInfo) {
        log('saveArticle: 添加到离线文库');
        try {
          await addToLibrary(contentResponse.articleInfo, options);
          await loadLibrary();
          log('saveArticle: 离线文库更新完成');
        } catch (libError) {
          logWarn('saveArticle: 添加到文库失败（不影响保存）:', libError);
        }
      }
    } else {
      logError('saveArticle: ========== 保存失败 ==========');
      logError('saveArticle: saveResponse:', JSON.stringify(saveResponse, null, 2));
      
      let errorMsg = saveResponse.message || '保存失败，原因未知';
      
      if (saveResponse.error) {
        const err = saveResponse.error;
        errorMsg += `\n\n━━━━━━━━━━━━━━━━━━━━━━\n错误详情：`;
        if (err.message) errorMsg += `\n- 消息: ${err.message}`;
        if (err.stack) errorMsg += `\n- 堆栈: ${err.stack.substring(0, 200)}...`;
        if (err.timestamp) errorMsg += `\n- 时间: ${err.timestamp}`;
      }
      
      if (saveResponse.files && saveResponse.files.length > 0) {
        const failedFiles = saveResponse.files.filter(f => !f.success);
        if (failedFiles.length > 0) {
          errorMsg += `\n\n━━━━━━━━━━━━━━━━━━━━━━\n失败的文件：`;
          failedFiles.forEach((f, i) => {
            errorMsg += `\n${i + 1}. ${f.format.toUpperCase()}: ${f.error || '未知错误'}`;
          });
        }
      }
      
      throw new Error(errorMsg);
    }
    
  } catch (error) {
    logError('saveArticle: ========== 保存流程异常 ==========');
    logError('saveArticle: 错误:', error);
    buildDetailedError(error, '保存文章-主流程');
    
    updateStatus('error', '保存失败');
    
    const errorMessage = error.message || '保存失败，请重试';
    log('saveArticle: 显示错误通知:', errorMessage.substring(0, 200));
    
    showNotification(errorMessage, 'error');
    
  } finally {
    log('saveArticle: ========== 清理状态 ==========');
    saveBtn.disabled = false;
    saveBtn.classList.remove('btn-loading');
    setTimeout(hideProgress, 3000);
  }
}

async function copyFullText() {
  log('copyFullText: 开始复制全文');
  
  if (!currentTabInfo) {
    showNotification('请先打开微信文章页面', 'error');
    return;
  }
  
  try {
    updateStatus('working', '正在获取文章内容...');
    copyBtn.disabled = true;
    
    log('copyFullText: 向content script请求纯文本');
    
    const response = await sendMessageWithTimeout(currentTabInfo.id, {
      action: 'getFullText'
    }, 10000);
    
    if (response && response.success && response.text) {
      log('copyFullText: 获取到文本，长度:', response.text.length);
      
      try {
        await navigator.clipboard.writeText(response.text);
        log('copyFullText: 复制到剪贴板成功');
        updateStatus('success', '复制成功');
        showNotification('全文已复制到剪贴板（共' + response.text.length + '字）', 'success');
      } catch (clipError) {
        logError('copyFullText: 剪贴板操作失败:', clipError);
        throw new Error('无法访问剪贴板: ' + clipError.message);
      }
    } else {
      logError('copyFullText: 获取内容失败:', response);
      throw new Error(response?.message || '获取内容失败，请刷新页面试试');
    }
    
  } catch (error) {
    logError('copyFullText: 复制失败:', error);
    buildDetailedError(error, '复制全文');
    updateStatus('error', '复制失败');
    showNotification(error.message || '复制失败，请重试', 'error');
  } finally {
    copyBtn.disabled = false;
  }
}

async function addToLibrary(articleInfo, options) {
  log('addToLibrary: 添加到离线文库');
  
  try {
    const result = await chrome.storage.local.get('articleLibrary');
    const library = result.articleLibrary || [];
    
    log('addToLibrary: 当前文库数量:', library.length);
    
    const article = {
      id: Date.now().toString(),
      title: articleInfo.title,
      author: articleInfo.author,
      date: articleInfo.date,
      category: options.category || '未分类',
      format: options.format,
      savedAt: new Date().toISOString(),
      url: articleInfo.url
    };
    
    log('addToLibrary: 新文章信息:', {
      title: article.title,
      category: article.category,
      format: article.format
    });
    
    library.unshift(article);
    
    if (library.length > 100) {
      log('addToLibrary: 文库超过100篇，截取最近100篇');
      library.splice(100);
    }
    
    await chrome.storage.local.set({ articleLibrary: library });
    log('addToLibrary: 保存成功，当前数量:', library.length);
    
  } catch (error) {
    logError('addToLibrary: 添加到文库失败:', error);
    throw error;
  }
}

async function loadLibrary() {
  log('loadLibrary: 加载离线文库');
  
  try {
    const result = await chrome.storage.local.get('articleLibrary');
    const library = result.articleLibrary || [];
    
    log('loadLibrary: 文库数量:', library.length);
    
    if (library.length === 0) {
      libraryList.innerHTML = '<div class="empty-state">暂无已保存文章</div>';
      return;
    }
    
    const grouped = {};
    library.forEach(article => {
      const category = article.category || '未分类';
      if (!grouped[category]) {
        grouped[category] = [];
      }
      grouped[category].push(article);
    });
    
    log('loadLibrary: 分类统计:', Object.keys(grouped).map(k => `${k}: ${grouped[k].length}`));
    
    let html = '';
    for (const [category, articles] of Object.entries(grouped)) {
      html += `
        <div class="library-category">
          <div class="category-header">
            <span class="category-name">${escapeHtml(category)}</span>
            <span class="category-count">${articles.length} 篇</span>
          </div>
          <div class="category-articles">
            ${articles.slice(0, 5).map(article => `
              <div class="library-item" data-id="${article.id}">
                <div class="item-title">${escapeHtml(article.title)}</div>
                <div class="item-meta">
                  <span class="item-author">${escapeHtml(article.author)}</span>
                  <span class="item-date">${formatDate(article.savedAt)}</span>
                  <span class="item-format">${article.format.toUpperCase()}</span>
                </div>
              </div>
            `).join('')}
            ${articles.length > 5 ? `<div class="more-item">还有 ${articles.length - 5} 篇更多...</div>` : ''}
          </div>
        </div>
      `;
    }
    
    libraryList.innerHTML = html;
    
  } catch (error) {
    logError('loadLibrary: 加载文库失败:', error);
    buildDetailedError(error, '加载离线文库');
    libraryList.innerHTML = '<div class="empty-state">加载失败: ' + escapeHtml(error.message) + '</div>';
  }
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function bindEvents() {
  log('bindEvents: 绑定按钮事件');
  
  saveBtn.addEventListener('click', (e) => {
    log('bindEvents: 保存按钮被点击');
    saveArticle();
  });
  
  copyBtn.addEventListener('click', (e) => {
    log('bindEvents: 复制按钮被点击');
    copyFullText();
  });
  
  refreshLibraryBtn.addEventListener('click', (e) => {
    log('bindEvents: 刷新文库按钮被点击');
    loadLibrary();
  });
  
  log('bindEvents: 事件绑定完成');
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  log('chrome.runtime.onMessage: 收到消息:', message);
  
  if (message.action === 'progressUpdate') {
    showProgress(message.progress, message.text);
  }
});

log('popup.js 脚本加载完成');
