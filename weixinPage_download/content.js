const LOG_PREFIX = '[微信文章保存器 - Content]';

function log(...args) {
  console.log(LOG_PREFIX, ...args);
}

function logError(...args) {
  console.error(LOG_PREFIX, ...args);
}

function logWarn(...args) {
  console.warn(LOG_PREFIX, ...args);
}

log('Content script 开始加载');

const ARTICLE_SELECTORS = {
  title: ['#activity-name', '.activity-name', '#js_name ~ h1', '.rich_media_title', 'h1.rich_media_title'],
  author: ['#js_name', '.rich_media_meta_nickname', '.profile_nickname', '#js_author_name'],
  publishTime: ['#publish_time', '.rich_media_meta_text', '#js_author_name ~ .rich_media_meta', '.rich_media_meta_list .rich_media_meta'],
  content: ['#js_content', '.rich_media_content', '#js_content_container', '.rich_media_area_primary_inner'],
};

const AD_SELECTORS = [
  '.weui-desktop-popover__wrapper',
  '.js_sponsor_article',
  '.recommend_feed',
  '.weui-desktop-popover',
  '.weui-desktop-popover__mask',
  '#js_ad_content',
  '.ad_container',
  '.advertisement',
  '[class*="ad_"]',
  '[class*="advert"]',
  '#js_reward_area',
  '.reward_area',
  '#js_bottom_ad',
  '.share_iframe',
  '.qr_code_pc_inner',
  '.qr_code_pc',
  '#js_like_section',
  '.like_section',
  '#js_top_banner',
  '.top_banner',
];

const UNNECESSARY_SELECTORS = [
  '#js_toobar',
  '.toobar',
  '#js_profile_qrcode',
  '.profile_container',
  '#js_comments_area',
  '.comments_area',
  '#js_discuss_area',
  '.discuss_area',
  '.original_panel',
  '#js_original',
  '.praise_top_area',
  '#js_top_ad_area',
  '.rich_media_tool',
  '#js_topic_related',
  '.topic_related',
  '#js_related_post',
  '.related_post',
  '#js_share_bottom',
  '.share_bottom',
];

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

function getElementBySelectors(selectors) {
  log('getElementBySelectors: 尝试选择器列表:', selectors);
  
  for (const selector of selectors) {
    try {
      const element = document.querySelector(selector);
      if (element) {
        log(`getElementBySelectors: 找到元素，选择器: ${selector}`);
        return element;
      }
    } catch (error) {
      logWarn(`getElementBySelectors: 选择器 "${selector}" 无效:`, error);
    }
  }
  
  logWarn('getElementBySelectors: 没有找到任何元素');
  return null;
}

function getArticleTitle() {
  log('getArticleTitle: 开始获取文章标题');
  
  const titleElement = getElementBySelectors(ARTICLE_SELECTORS.title);
  if (titleElement) {
    let title = titleElement.innerText || titleElement.textContent;
    title = title.replace(/\n/g, ' ').trim();
    if (title) {
      log('getArticleTitle: 从元素获取标题:', title);
      return title;
    }
  }
  
  log('getArticleTitle: 尝试从 meta 标签获取');
  const metaTitle = document.querySelector('meta[property="og:title"]');
  if (metaTitle) {
    const title = metaTitle.getAttribute('content') || '未命名文章';
    log('getArticleTitle: 从 og:title 获取:', title);
    return title;
  }
  
  const metaTitle2 = document.querySelector('meta[name="title"]');
  if (metaTitle2) {
    const title = metaTitle2.getAttribute('content') || '未命名文章';
    log('getArticleTitle: 从 meta[name=title] 获取:', title);
    return title;
  }
  
  log('getArticleTitle: 使用 document.title:', document.title);
  return document.title || '未命名文章';
}

function getArticleAuthor() {
  log('getArticleAuthor: 开始获取文章作者');
  
  const authorElement = getElementBySelectors(ARTICLE_SELECTORS.author);
  if (authorElement) {
    const author = (authorElement.innerText || authorElement.textContent).trim();
    if (author) {
      log('getArticleAuthor: 从元素获取作者:', author);
      return author;
    }
  }
  
  log('getArticleAuthor: 尝试从 meta 标签获取');
  const metaAuthor = document.querySelector('meta[property="og:article:author"]');
  if (metaAuthor) {
    const author = metaAuthor.getAttribute('content') || '未知作者';
    log('getArticleAuthor: 从 og:article:author 获取:', author);
    return author;
  }
  
  logWarn('getArticleAuthor: 无法获取作者，使用默认值');
  return '未知作者';
}

function getPublishTime() {
  log('getPublishTime: 开始获取发布时间');
  
  const timeElement = getElementBySelectors(ARTICLE_SELECTORS.publishTime);
  if (timeElement) {
    const time = timeElement.innerText.trim();
    if (time) {
      log('getPublishTime: 从元素获取时间:', time);
      return time;
    }
  }
  
  log('getPublishTime: 尝试从 meta 标签获取');
  const metaTime = document.querySelector('meta[property="article:published_time"]') ||
                   document.querySelector('meta[name="publish-date"]') ||
                   document.querySelector('meta[property="og:updated_time"]');
  if (metaTime) {
    const time = metaTime.getAttribute('content') || '';
    log('getPublishTime: 从 meta 获取时间:', time);
    return time;
  }
  
  logWarn('getPublishTime: 无法获取发布时间');
  return '';
}

function getFormattedDate() {
  log('getFormattedDate: 开始格式化日期');
  
  const timeText = getPublishTime();
  if (!timeText) {
    logWarn('getFormattedDate: 没有时间文本');
    return '';
  }
  
  log('getFormattedDate: 原始时间文本:', timeText);
  
  const match = timeText.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (match) {
    const month = match[2].padStart(2, '0');
    const day = match[3].padStart(2, '0');
    const result = `${match[1]}-${month}-${day}`;
    log('getFormattedDate: 从中文日期解析:', result);
    return result;
  }
  
  const isoMatch = timeText.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const result = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    log('getFormattedDate: 从ISO日期解析:', result);
    return result;
  }
  
  logWarn('getFormattedDate: 无法解析日期格式');
  return '';
}

function getArticleContentElement() {
  log('getArticleContentElement: 开始获取文章内容元素');
  
  const element = getElementBySelectors(ARTICLE_SELECTORS.content);
  
  if (element) {
    log('getArticleContentElement: 找到内容元素，子元素数量:', element.children.length);
    log('getArticleContentElement: 元素HTML长度:', element.innerHTML?.length || 0);
  } else {
    logError('getArticleContentElement: 没有找到内容元素！');
    
    log('getArticleContentElement: 尝试输出页面HTML结构摘要:');
    const body = document.body;
    log('  - body 子元素数量:', body?.children?.length || 0);
    log('  - body.innerHTML 前500字符:', body?.innerHTML?.substring(0, 500));
    
    log('getArticleContentElement: 尝试查找所有可能的内容容器:');
    const allDivs = document.querySelectorAll('div');
    log('  - 页面上所有 div 数量:', allDivs.length);
    
    const richMediaDivs = document.querySelectorAll('[class*="rich_media"]');
    log('  - 包含 rich_media 的 div 数量:', richMediaDivs.length);
    richMediaDivs.forEach((div, i) => {
      log(`    [${i}] class: ${div.className}, 子元素: ${div.children.length}`);
    });
    
    const jsContentDivs = document.querySelectorAll('[id*="js_content"]');
    log('  - 包含 js_content 的元素数量:', jsContentDivs.length);
    jsContentDivs.forEach((div, i) => {
      log(`    [${i}] id: ${div.id}, class: ${div.className}, 子元素: ${div.children.length}`);
    });
  }
  
  return element;
}

function purifyContent(element, options = {}) {
  log('purifyContent: 开始净化内容，purify选项:', options.purify);
  
  if (!element) {
    logError('purifyContent: 元素为空');
    return null;
  }
  
  const cloned = element.cloneNode(true);
  log('purifyContent: 已克隆元素');
  
  if (options.purify) {
    log('purifyContent: 开始移除广告和冗余元素');
    
    let removedCount = 0;
    
    AD_SELECTORS.forEach(selector => {
      try {
        const elements = cloned.querySelectorAll(selector);
        if (elements.length > 0) {
          log(`purifyContent: 找到 ${elements.length} 个广告元素，选择器: ${selector}`);
          elements.forEach(el => {
            el.remove();
            removedCount++;
          });
        }
      } catch (error) {
        logWarn(`purifyContent: 选择器 "${selector}" 执行失败:`, error);
      }
    });
    
    UNNECESSARY_SELECTORS.forEach(selector => {
      try {
        const elements = cloned.querySelectorAll(selector);
        if (elements.length > 0) {
          log(`purifyContent: 找到 ${elements.length} 个冗余元素，选择器: ${selector}`);
          elements.forEach(el => {
            el.remove();
            removedCount++;
          });
        }
      } catch (error) {
        logWarn(`purifyContent: 选择器 "${selector}" 执行失败:`, error);
      }
    });
    
    const scripts = cloned.querySelectorAll('script');
    log(`purifyContent: 移除 ${scripts.length} 个 script 标签`);
    scripts.forEach(el => el.remove());
    
    const styles = cloned.querySelectorAll('style');
    log(`purifyContent: 移除 ${styles.length} 个 style 标签`);
    styles.forEach(el => el.remove());
    
    const iframes = cloned.querySelectorAll('iframe');
    log(`purifyContent: 移除 ${iframes.length} 个 iframe 标签`);
    iframes.forEach(el => el.remove());
    
    log(`purifyContent: 共移除 ${removedCount} 个元素`);
  }
  
  log('purifyContent: 净化完成，剩余HTML长度:', cloned.innerHTML?.length || 0);
  return cloned;
}

function processImages(element, saveImages = true) {
  log('processImages: 开始处理图片，saveImages:', saveImages);
  
  const imageInfo = [];
  const images = element.querySelectorAll('img');
  
  log(`processImages: 找到 ${images.length} 个 img 标签`);
  
  images.forEach((img, index) => {
    log(`processImages: 处理图片 ${index + 1}/${images.length}`);
    
    let src = img.getAttribute('data-src') || 
              img.getAttribute('src') || 
              img.getAttribute('data-lazy-src');
    
    log(`processImages: 初始 src: ${src?.substring(0, 100)}...`);
    
    if (!src) {
      log('processImages: 没有找到 src，尝试从 style 背景获取');
      const style = img.getAttribute('style');
      if (style) {
        const bgMatch = style.match(/url\(['"]?([^'")\s]+)['"]?\)/);
        if (bgMatch) {
          src = bgMatch[1];
          log(`processImages: 从背景获取 src: ${src?.substring(0, 100)}...`);
        }
      }
    }
    
    if (!src || src.startsWith('data:')) {
      log(`processImages: 跳过无效 src: ${src?.substring(0, 50)}...`);
      return;
    }
    
    src = src.trim();
    
    if (!src.startsWith('http')) {
      log(`processImages: 补全相对路径: ${src}`);
      if (src.startsWith('//')) {
        src = 'https:' + src;
      } else if (src.startsWith('/')) {
        src = 'https://mp.weixin.qq.com' + src;
      } else {
        logWarn(`processImages: 无法处理的路径格式: ${src}`);
        return;
      }
      log(`processImages: 补全后: ${src}`);
    }
    
    const imageData = {
      originalUrl: src,
      index: index,
      element: null
    };
    
    const wxFormatMatch = src.match(/wx_fmt=(\w+)/);
    imageData.format = wxFormatMatch ? wxFormatMatch[1] : 'jpg';
    log(`processImages: wx_fmt: ${imageData.format}`);
    
    const dataType = img.getAttribute('data-type');
    if (dataType && !wxFormatMatch) {
      imageData.format = dataType;
      log(`processImages: data-type: ${dataType}`);
    }
    
    imageInfo.push(imageData);
    log(`processImages: 添加图片信息，当前总数: ${imageInfo.length}`);
    
    if (saveImages) {
      img.setAttribute('data-original-src', src);
    }
  });
  
  log(`processImages: 处理完成，有效图片数量: ${imageInfo.length}`);
  return imageInfo;
}

function generateImageName(imageData) {
  log('generateImageName: 生成图片名称');
  const hash = hashCode(imageData.originalUrl);
  const name = `${hash}_${imageData.index}.${imageData.format}`;
  log('generateImageName:', name);
  return name;
}

function hashCode(str) {
  log('hashCode: 计算哈希');
  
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

function buildHtmlContent(articleInfo, contentElement, imageInfo, options) {
  log('buildHtmlContent: 开始构建HTML内容');
  
  const title = articleInfo.title;
  const author = articleInfo.author;
  const publishTime = articleInfo.publishTime;
  
  log('buildHtmlContent: 文章信息:', { title, author, publishTime });
  
  let processedHtml = contentElement.innerHTML;
  log('buildHtmlContent: 原始HTML长度:', processedHtml.length);
  
  if (options.saveImages && imageInfo.length > 0) {
    log('buildHtmlContent: 开始替换图片URL，图片数量:', imageInfo.length);
    
    imageInfo.forEach(imgInfo => {
      const imageName = generateImageName(imgInfo);
      const escapedUrl = escapeRegex(imgInfo.originalUrl);
      const regex = new RegExp(escapedUrl, 'g');
      
      const beforeCount = (processedHtml.match(regex) || []).length;
      log(`buildHtmlContent: 替换前匹配次数: ${beforeCount}, URL: ${imgInfo.originalUrl.substring(0, 80)}...`);
      
      processedHtml = processedHtml.replace(regex, `images/${imageName}`);
      
      const afterCount = (processedHtml.match(new RegExp(`images/${escapeRegex(imageName)}`, 'g')) || []).length;
      log(`buildHtmlContent: 替换后匹配次数: ${afterCount}`);
    });
  }
  
  const styles = `
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 20px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        background-color: #f7f8fa;
        color: #333;
      }
      .article-wrapper {
        max-width: 720px;
        margin: 0 auto;
        background: white;
        padding: 40px;
        box-shadow: 0 2px 12px rgba(0,0,0,0.08);
        border-radius: 8px;
      }
      .article-header {
        margin-bottom: 30px;
        padding-bottom: 20px;
        border-bottom: 1px solid #eee;
      }
      .article-title {
        font-size: 24px;
        font-weight: 600;
        line-height: 1.5;
        margin: 0 0 16px 0;
        color: #1f2937;
      }
      .article-meta {
        font-size: 14px;
        color: #6b7280;
      }
      .article-meta span {
        margin-right: 20px;
      }
      .article-content {
        font-size: 16px;
        line-height: 1.8;
        color: #333;
      }
      .article-content img {
        max-width: 100%;
        height: auto;
        display: block;
        margin: 16px auto;
        border-radius: 4px;
      }
      .article-content p {
        margin: 16px 0;
        text-align: justify;
      }
      .article-content h1, .article-content h2, .article-content h3, 
      .article-content h4, .article-content h5, .article-content h6 {
        margin: 24px 0 16px 0;
        font-weight: 600;
        line-height: 1.4;
      }
      .article-content blockquote {
        margin: 16px 0;
        padding: 12px 16px;
        background-color: #f9fafb;
        border-left: 4px solid #07C160;
        color: #4b5563;
      }
      .article-content ul, .article-content ol {
        margin: 16px 0;
        padding-left: 24px;
      }
      .article-content li {
        margin: 8px 0;
      }
      .article-content table {
        width: 100%;
        border-collapse: collapse;
        margin: 16px 0;
      }
      .article-content th, .article-content td {
        border: 1px solid #e5e7eb;
        padding: 8px 12px;
        text-align: left;
      }
      .article-content th {
        background-color: #f9fafb;
        font-weight: 600;
      }
      .article-footer {
        margin-top: 40px;
        padding-top: 20px;
        border-top: 1px solid #eee;
        font-size: 12px;
        color: #9ca3af;
        text-align: center;
      }
      @media (prefers-color-scheme: dark) {
        body { background-color: #111827; color: #e5e7eb; }
        .article-wrapper { background: #1f2937; box-shadow: 0 2px 12px rgba(0,0,0,0.3); }
        .article-header { border-bottom-color: #374151; }
        .article-title { color: #f9fafb; }
        .article-meta { color: #9ca3af; }
        .article-content { color: #d1d5db; }
        .article-content blockquote { background-color: #374151; color: #d1d5db; }
        .article-content th, .article-content td { border-color: #4b5563; }
        .article-content th { background-color: #374151; }
        .article-footer { border-top-color: #374151; color: #6b7280; }
      }
    </style>
  `;
  
  const metaInfo = `
    <div class="article-header">
      <h1 class="article-title">${escapeHtml(title)}</h1>
      <div class="article-meta">
        <span>作者：${escapeHtml(author)}</span>
        ${publishTime ? `<span>发布时间：${escapeHtml(publishTime)}</span>` : ''}
        <span>保存时间：${new Date().toLocaleString('zh-CN')}</span>
      </div>
    </div>
  `;
  
  const footer = `
    <div class="article-footer">
      本文由「微信文章保存器」扩展保存 | ${new Date().toLocaleDateString('zh-CN')}
    </div>
  `;
  
  const fullHtml = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  ${styles}
</head>
<body>
  <div class="article-wrapper">
    ${metaInfo}
    <div class="article-content">
      ${processedHtml}
    </div>
    ${footer}
  </div>
</body>
</html>
  `.trim();
  
  log('buildHtmlContent: 构建完成，HTML长度:', fullHtml.length);
  return fullHtml;
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildTxtContent(articleInfo, contentElement) {
  log('buildTxtContent: 开始构建TXT内容');
  
  const lines = [];
  
  lines.push(articleInfo.title);
  lines.push('='.repeat(articleInfo.title.length));
  lines.push('');
  
  lines.push(`作者：${articleInfo.author}`);
  if (articleInfo.publishTime) {
    lines.push(`发布时间：${articleInfo.publishTime}`);
  }
  lines.push(`保存时间：${new Date().toLocaleString('zh-CN')}`);
  lines.push('');
  lines.push('-'.repeat(50));
  lines.push('');
  
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = contentElement.innerHTML;
  
  tempDiv.querySelectorAll('img').forEach(img => {
    const alt = img.getAttribute('alt') || '图片';
    const src = img.getAttribute('data-src') || img.getAttribute('src') || '';
    img.replaceWith(`\n[图片: ${alt}]\n`);
  });
  
  tempDiv.querySelectorAll('br').forEach(br => {
    br.replaceWith('\n');
  });
  
  tempDiv.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6').forEach(el => {
    if (el.tagName.match(/^H[1-6]$/)) {
      const level = parseInt(el.tagName[1]);
      const prefix = '#'.repeat(level) + ' ';
      el.innerHTML = prefix + el.innerHTML + '\n\n';
    } else {
      el.innerHTML = el.innerHTML + '\n';
    }
  });
  
  tempDiv.querySelectorAll('blockquote').forEach(blockquote => {
    const text = blockquote.innerText.trim();
    const quotedLines = text.split('\n').map(line => '> ' + line).join('\n');
    blockquote.replaceWith('\n' + quotedLines + '\n');
  });
  
  tempDiv.querySelectorAll('a').forEach(a => {
    const text = a.innerText.trim();
    const href = a.getAttribute('href') || '';
    a.replaceWith(href ? `${text}(${href})` : text);
  });
  
  let text = tempDiv.innerText;
  
  text = text.replace(/\n{3,}/g, '\n\n');
  
  text = text.trim();
  
  lines.push(text);
  
  lines.push('');
  lines.push('-'.repeat(50));
  lines.push('本文由「微信文章保存器」扩展保存');
  
  const result = lines.join('\n');
  log('buildTxtContent: 构建完成，长度:', result.length);
  return result;
}

function extractPlainText(contentElement) {
  log('extractPlainText: 开始提取纯文本');
  
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = contentElement.innerHTML;
  
  tempDiv.querySelectorAll('script, style, iframe').forEach(el => el.remove());
  
  tempDiv.querySelectorAll('img').forEach(img => {
    const alt = img.getAttribute('alt') || '图片';
    img.replaceWith(`[图片: ${alt}]`);
  });
  
  tempDiv.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  tempDiv.querySelectorAll('p, div').forEach(el => {
    el.innerHTML = el.innerHTML + '\n';
  });
  
  let text = tempDiv.innerText;
  text = text.replace(/\n{3,}/g, '\n\n');
  text = text.trim();
  
  log('extractPlainText: 提取完成，长度:', text.length);
  return text;
}

function getFullArticleText() {
  log('getFullArticleText: 开始获取全文文本');
  
  const title = getArticleTitle();
  const author = getArticleAuthor();
  const contentElement = getArticleContentElement();
  
  if (!contentElement) {
    logError('getFullArticleText: 没有找到内容元素');
    return null;
  }
  
  const purifiedContent = purifyContent(contentElement, { purify: true });
  const contentText = extractPlainText(purifiedContent);
  
  const fullText = `
标题：${title}
作者：${author}
${getPublishTime() ? `发布时间：${getPublishTime()}` : ''}

${contentText}
  `.trim();
  
  log('getFullArticleText: 获取完成，长度:', fullText.length);
  return fullText;
}

function getArticleContent(options = {}) {
  log('getArticleContent: ========== 开始获取文章内容 ==========');
  log('getArticleContent: options:', options);
  
  const contentElement = getArticleContentElement();
  
  if (!contentElement) {
    logError('getArticleContent: 无法找到文章内容元素！');
    
    const pageInfo = {
      url: window.location.href,
      title: document.title,
      readyState: document.readyState,
      bodyChildrenCount: document.body?.children?.length || 0
    };
    
    log('getArticleContent: 页面信息:', pageInfo);
    
    return {
      success: false,
      message: `无法找到文章内容，请确保在微信公众号文章页面。

页面URL: ${pageInfo.url}
页面标题: ${pageInfo.title}
页面状态: ${pageInfo.readyState}

可能的原因：
1. 页面未完全加载
2. 公众号页面结构已更新
3. 不是标准的公众号文章页面

建议：
- 刷新页面试试
- 确认是在 mp.weixin.qq.com 域名下
- 打开开发者工具查看控制台日志`,
      pageInfo: pageInfo
    };
  }
  
  log('getArticleContent: 开始收集文章元信息');
  
  const articleInfo = {
    title: getArticleTitle(),
    author: getArticleAuthor(),
    publishTime: getPublishTime(),
    date: getFormattedDate(),
    url: window.location.href
  };
  
  log('getArticleContent: articleInfo:', articleInfo);
  
  log('getArticleContent: 开始净化内容');
  const purifiedContent = purifyContent(contentElement, options);
  
  log('getArticleContent: 开始处理图片');
  const imageInfo = processImages(purifiedContent, options.saveImages);
  
  log('getArticleContent: 构建 imageMap');
  const imageMap = {};
  imageInfo.forEach(imgInfo => {
    imageMap[imgInfo.originalUrl] = generateImageName(imgInfo);
  });
  log('getArticleContent: imageMap 大小:', Object.keys(imageMap).length);
  
  log('getArticleContent: 构建HTML内容');
  const htmlContent = buildHtmlContent(articleInfo, purifiedContent, imageInfo, options);
  
  log('getArticleContent: 构建TXT内容');
  const txtContent = buildTxtContent(articleInfo, purifiedContent);
  
  log('getArticleContent: ========== 获取完成 ==========');
  log('getArticleContent: 结果摘要:', {
    success: true,
    htmlLength: htmlContent.length,
    txtLength: txtContent.length,
    imageCount: imageInfo.length
  });
  
  return {
    success: true,
    content: {
      html: htmlContent,
      txt: txtContent
    },
    imageInfo: imageInfo,
    imageMap: imageMap,
    articleInfo: articleInfo
  };
}

log('设置 runtime.onMessage 监听器');
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  log('runtime.onMessage: 收到消息');
  log('runtime.onMessage: message:', message);
  log('runtime.onMessage: sender:', sender);
  
  if (message.action === 'getArticleContent') {
    log('runtime.onMessage: 处理 getArticleContent 消息');
    
    try {
      const result = getArticleContent(message.options || {});
      log('runtime.onMessage: 发送响应:', { success: result.success, message: result.message?.substring(0, 100) });
      sendResponse(result);
    } catch (error) {
      logError('runtime.onMessage: 处理 getArticleContent 时抛出异常:', error);
      buildDetailedError(error, 'getArticleContent');
      sendResponse({
        success: false,
        message: `处理时发生错误: ${error.message}`,
        error: {
          message: error.message,
          stack: error.stack
        }
      });
    }
    return true;
  }
  
  if (message.action === 'getFullText') {
    log('runtime.onMessage: 处理 getFullText 消息');
    
    try {
      const text = getFullArticleText();
      if (text) {
        sendResponse({ success: true, text: text });
      } else {
        sendResponse({ success: false, message: '无法获取文章内容' });
      }
    } catch (error) {
      logError('runtime.onMessage: 处理 getFullText 时抛出异常:', error);
      buildDetailedError(error, 'getFullText');
      sendResponse({
        success: false,
        message: `获取全文时发生错误: ${error.message}`
      });
    }
    return true;
  }
});

function addFloatingButton() {
  log('addFloatingButton: 检查是否已存在浮动按钮');
  
  if (document.querySelector('.save-article-btn')) {
    log('addFloatingButton: 按钮已存在，跳过');
    return;
  }
  
  log('addFloatingButton: 创建浮动保存按钮');
  
  const button = document.createElement('button');
  button.textContent = '保存文章';
  button.className = 'save-article-btn';
  button.style.cssText = `
    position: fixed; 
    top: 20px; 
    right: 20px; 
    z-index: 9999; 
    padding: 10px 20px; 
    background: #07C160; 
    color: white; 
    border: none; 
    border-radius: 8px; 
    cursor: pointer;
    font-size: 14px;
    font-weight: 500;
    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
    transition: all 0.15s ease;
  `;
  
  button.addEventListener('mouseenter', () => {
    button.style.background = '#06ad56';
    button.style.transform = 'translateY(-1px)';
    button.style.boxShadow = '0 10px 15px -3px rgba(0, 0, 0, 0.1)';
  });
  
  button.addEventListener('mouseleave', () => {
    button.style.background = '#07C160';
    button.style.transform = 'none';
    button.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1)';
  });
  
  button.addEventListener('click', async () => {
    log('addFloatingButton: 浮动按钮被点击');
    
    button.disabled = true;
    button.textContent = '保存中...';
    button.style.background = '#999';
    
    function resetButton(status, message) {
      button.textContent = message;
      if (status === 'success') {
        button.style.background = '#10b981';
      } else {
        button.style.background = '#ef4444';
      }
      setTimeout(() => {
        button.textContent = '保存文章';
        button.style.background = '#07C160';
        button.disabled = false;
      }, 3000);
    }
    
    try {
      log('addFloatingButton: 调用 getArticleContent');
      const result = getArticleContent({
        purify: true,
        saveImages: true
      });
      
      log('addFloatingButton: getArticleContent 结果:', {
        success: result.success,
        message: result.message?.substring(0, 100)
      });
      
      if (!result.success) {
        logError('addFloatingButton: 获取内容失败:', result);
        const errorMsg = result.message || '获取文章内容失败';
        alert('保存失败: ' + errorMsg);
        resetButton('error', '获取失败');
        return;
      }
      
      if (!result.content) {
        logError('addFloatingButton: result.content 为空');
        alert('保存失败: 文章内容为空');
        resetButton('error', '内容为空');
        return;
      }
      
      log('addFloatingButton: 获取内容成功，发送到后台');
      log('addFloatingButton: 消息内容:', {
        hasContentHtml: !!result.content?.html,
        hasContentTxt: !!result.content?.txt,
        imageInfoCount: result.imageInfo?.length || 0,
        articleInfo: result.articleInfo
      });
      
      const message = {
        action: 'quickSave',
        content: result.content,
        imageInfo: result.imageInfo,
        imageMap: result.imageMap,
        articleInfo: result.articleInfo,
        options: {
          format: 'html',
          purify: true,
          saveImages: true,
          customFilename: '',
          category: ''
        }
      };
      
      log('addFloatingButton: 发送消息到后台...');
      
      chrome.runtime.sendMessage(message, (response) => {
        log('addFloatingButton: 收到后台响应');
        
        if (chrome.runtime.lastError) {
          const err = chrome.runtime.lastError;
          logError('addFloatingButton: Chrome runtime error:', err);
          
          const errorMsg = err.message || '与后台通信失败';
          logError('addFloatingButton: 错误详情:', {
            message: errorMsg,
            context: '浮动按钮点击-sendMessage',
            timestamp: new Date().toISOString()
          });
          
          alert(`保存失败: ${errorMsg}\n\n可能的原因：\n1. 扩展后台服务未运行\n2. 请尝试刷新页面后重试\n3. 或者通过扩展弹窗操作`);
          resetButton('error', '通信失败');
          return;
        }
        
        log('addFloatingButton: 响应内容:', response ? {
          success: response.success,
          message: response.message?.substring(0, 200)
        } : 'null');
        
        if (!response) {
          logError('addFloatingButton: 响应为 null');
          alert('保存失败: 后台没有响应，请重试');
          resetButton('error', '无响应');
          return;
        }
        
        if (response.success) {
          log('addFloatingButton: 保存成功');
          alert('保存成功！\n\n' + (response.message || ''));
          resetButton('success', '保存成功');
        } else {
          logError('addFloatingButton: 保存失败:', response);
          const errorDetails = response.error ? 
            `\n\n错误详情: ${response.error.message || response.error}` : '';
          alert('保存失败: ' + (response.message || '未知错误') + errorDetails);
          resetButton('error', '保存失败');
        }
      });
      
    } catch (error) {
      logError('addFloatingButton: 点击处理异常:', error);
      buildDetailedError(error, '浮动按钮点击');
      
      const errorMsg = error.message || '未知错误';
      const stack = error.stack || '';
      
      logError('addFloatingButton: 异常详情:', {
        message: errorMsg,
        stack: stack.substring(0, 500),
        timestamp: new Date().toISOString()
      });
      
      alert(`保存失败: ${errorMsg}\n\n请打开开发者工具查看控制台日志`);
      resetButton('error', '错误');
    }
  });
  
  document.body.appendChild(button);
  log('addFloatingButton: 浮动按钮已添加到页面');
}

if (document.readyState === 'loading') {
  log('文档仍在加载，等待 DOMContentLoaded');
  document.addEventListener('DOMContentLoaded', addFloatingButton);
} else {
  log('文档已加载完成，立即添加按钮');
  addFloatingButton();
}

log('========== Content script 加载完成 ==========');
