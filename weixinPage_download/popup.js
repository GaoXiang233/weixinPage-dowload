let currentTabInfo = null;

// DOM元素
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

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
  await initTheme();
  await checkCurrentTab();
  await loadLibrary();
  bindEvents();
});

// 初始化主题（深色/浅色模式自动适配）
function initTheme() {
  const isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (isDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    document.documentElement.setAttribute('data-theme', e.matches ? 'dark' : 'light');
  });
}

// 检查当前标签页
async function checkCurrentTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && tab.url.includes('mp.weixin.qq.com')) {
      currentTabInfo = tab;
      updateStatus('ready', '检测到微信文章页面');
      saveBtn.disabled = false;
      copyBtn.disabled = false;
    } else {
      updateStatus('warning', '请打开微信文章页面');
      saveBtn.disabled = true;
      copyBtn.disabled = true;
    }
  } catch (error) {
    console.error('检查标签页失败:', error);
    updateStatus('error', '无法检测页面失败');
  }
}

// 更新状态显示
function updateStatus(status, message) {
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

// 显示通知
function showNotification(message, type = 'info') {
  notification.className = 'notification notification-' + type;
  notificationText.textContent = message;
  notification.classList.remove('hidden');
  
  setTimeout(() => {
    notification.classList.add('hidden');
  }, 3000);
}

// 显示进度条
function showProgress(progress, text) {
  progressContainer.classList.remove('hidden');
  progressFill.style.width = progress + '%';
  progressText.textContent = text;
}

// 隐藏进度条
function hideProgress() {
  progressContainer.classList.add('hidden');
}

// 获取用户选项
function getOptions() {
  const format = document.querySelector('input[name="format"]:checked').value;
  const purify = document.getElementById('purify-content').checked;
  const saveImages = document.getElementById('save-images').checked;
  const customFilename = document.getElementById('custom-filename').value.trim();
  const category = document.getElementById('category-select').value;
  
  return { format, purify, saveImages, customFilename, category };
}

// 保存文章
async function saveArticle() {
  if (!currentTabInfo) {
    showNotification('请先打开微信文章页面', 'error');
    return;
  }

  const options = getOptions();
  
  try {
    updateStatus('working', '正在保存文章...');
    saveBtn.disabled = true;
    saveBtn.classList.add('btn-loading');
    showProgress(10, '正在解析文章内容...');

    // 向content script发送消息
    const response = await chrome.tabs.sendMessage(currentTabInfo.id, {
      action: 'getArticleContent',
      options: options
    });

    if (!response || !response.success) {
      throw new Error(response?.message || '获取文章内容失败');
    }

    showProgress(30, '正在处理文章内容...');

    // 向background发送保存请求
    const saveResponse = await chrome.runtime.sendMessage({
      action: 'saveArticle',
      content: response.content,
      options: options,
      articleInfo: response.articleInfo
    });

    showProgress(100, saveResponse.success ? '保存完成！' : '保存失败');
    
    if (saveResponse.success) {
      updateStatus('success', '保存成功');
      showNotification('文章保存成功！', 'success');
      
      // 添加到离线文库
      await addToLibrary(response.articleInfo, options);
      await loadLibrary();
    } else {
      throw new Error(saveResponse.message || '保存失败');
    }

  } catch (error) {
    console.error('保存文章失败:', error);
    updateStatus('error', '保存失败');
    showNotification(error.message || '保存失败，请重试', 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.classList.remove('btn-loading');
    setTimeout(hideProgress, 1000);
  }
}

// 复制全文
async function copyFullText() {
  if (!currentTabInfo) {
    showNotification('请先打开微信文章页面', 'error');
    return;
  }

  try {
    updateStatus('working', '正在获取文章内容...');
    copyBtn.disabled = true;

    const response = await chrome.tabs.sendMessage(currentTabInfo.id, {
      action: 'getFullText'
    });

    if (response && response.success && response.text) {
      await navigator.clipboard.writeText(response.text);
      updateStatus('success', '复制成功');
      showNotification('全文已复制到剪贴板', 'success');
    } else {
      throw new Error(response?.message || '获取内容失败');
    }
  } catch (error) {
    console.error('复制失败:', error);
    updateStatus('error', '复制失败');
    showNotification(error.message || '复制失败，请重试', 'error');
  } finally {
    copyBtn.disabled = false;
  }
}

// 添加到离线文库
async function addToLibrary(articleInfo, options) {
  try {
    const result = await chrome.storage.local.get('articleLibrary');
    const library = result.articleLibrary || [];
    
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
    
    library.unshift(article);
    
    // 限制最多保存100篇
    if (library.length > 100) {
      library.splice(100);
    }
    
    await chrome.storage.local.set({ articleLibrary: library });
  } catch (error) {
    console.error('添加到文库失败:', error);
  }
}

// 加载离线文库
async function loadLibrary() {
  try {
    const result = await chrome.storage.local.get('articleLibrary');
    const library = result.articleLibrary || [];
    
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
    console.error('加载文库失败:', error);
    libraryList.innerHTML = '<div class="empty-state">加载失败</div>';
  }
}

// 工具函数
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(isoString) {
  const date = new Date(isoString);
  return `${date.getFullYear()}-${String(date.getMonth() + 1)}-${String(date.getDate())}`;
}

// 绑定事件
function bindEvents() {
  saveBtn.addEventListener('click', saveArticle);
  copyBtn.addEventListener('click', copyFullText);
  refreshLibraryBtn.addEventListener('click', loadLibrary);
}

// 监听来自background的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'progressUpdate') {
    showProgress(message.progress, message.text);
  }
});
