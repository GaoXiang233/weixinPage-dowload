const ARTICLE_SELECTORS = {
  title: ['#activity-name', '.activity-name', '#js_name ~ h1', '.rich_media_title'],
  author: ['#js_name', '.rich_media_meta_nickname', '.profile_nickname'],
  publishTime: ['#publish_time', '.rich_media_meta_text', '#js_author_name ~ .rich_media_meta'],
  content: ['#js_content', '.rich_media_content', '#js_content_container'],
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
];

function getElementBySelectors(selectors) {
  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (element) return element;
  }
  return null;
}

function getArticleTitle() {
  const titleElement = getElementBySelectors(ARTICLE_SELECTORS.title);
  if (titleElement) {
    let title = titleElement.innerText || titleElement.textContent;
    title = title.replace(/\n/g, ' ').trim();
    if (title) return title;
  }
  
  const metaTitle = document.querySelector('meta[property="og:title"]');
  if (metaTitle) {
    return metaTitle.getAttribute('content') || '未命名文章';
  }
  
  return document.title || '未命名文章';
}

function getArticleAuthor() {
  const authorElement = getElementBySelectors(ARTICLE_SELECTORS.author);
  if (authorElement) {
    const author = authorElement.innerText || authorElement.textContent;
    return author.trim();
  }
  
  const metaAuthor = document.querySelector('meta[property="og:article:author"]');
  if (metaAuthor) {
    return metaAuthor.getAttribute('content') || '未知作者';
  }
  
  return '未知作者';
}

function getPublishTime() {
  const timeElement = getElementBySelectors(ARTICLE_SELECTORS.publishTime);
  if (timeElement) {
    return timeElement.innerText.trim();
  }
  
  const metaTime = document.querySelector('meta[property="article:published_time"]') ||
                   document.querySelector('meta[name="publish-date"]');
  if (metaTime) {
    return metaTime.getAttribute('content') || '';
  }
  
  return '';
}

function getFormattedDate() {
  const timeText = getPublishTime();
  if (!timeText) return '';
  
  const match = timeText.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (match) {
    const month = match[2].padStart(2, '0');
    const day = match[3].padStart(2, '0');
    return `${match[1]}-${month}-${day}`;
  }
  
  const isoMatch = timeText.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  
  return '';
}

function getArticleContentElement() {
  return getElementBySelectors(ARTICLE_SELECTORS.content);
}

function purifyContent(element, options = {}) {
  if (!element) return null;
  
  const cloned = element.cloneNode(true);
  
  if (options.purify) {
    AD_SELECTORS.forEach(selector => {
      cloned.querySelectorAll(selector).forEach(el => el.remove());
    });
    
    UNNECESSARY_SELECTORS.forEach(selector => {
      cloned.querySelectorAll(selector).forEach(el => el.remove());
    });
    
    cloned.querySelectorAll('script').forEach(el => el.remove());
    cloned.querySelectorAll('style').forEach(el => el.remove());
    cloned.querySelectorAll('iframe').forEach(el => el.remove());
  }
  
  return cloned;
}

function processImages(element, saveImages = true) {
  const imageInfo = [];
  const images = element.querySelectorAll('img');
  
  images.forEach((img, index) => {
    let src = img.getAttribute('data-src') || 
              img.getAttribute('src') || 
              img.getAttribute('data-lazy-src');
    
    if (!src) {
      const style = img.getAttribute('style');
      if (style) {
        const bgMatch = style.match(/url\(['"]?([^'")\s]+)['"]?\)/);
        if (bgMatch) {
          src = bgMatch[1];
        }
      }
    }
    
    if (!src || src.startsWith('data:')) {
      return;
    }
    
    src = src.trim();
    
    if (!src.startsWith('http')) {
      if (src.startsWith('//')) {
        src = 'https:' + src;
      } else if (src.startsWith('/')) {
        src = 'https://mp.weixin.qq.com' + src;
      }
    }
    
    const imageData = {
      originalUrl: src,
      index: index,
      element: img
    };
    
    const wxFormatMatch = src.match(/wx_fmt=(\w+)/);
    imageData.format = wxFormatMatch ? wxFormatMatch[1] : 'jpg';
    
    const dataType = img.getAttribute('data-type');
    if (dataType && !wxFormatMatch) {
      imageData.format = dataType;
    }
    
    imageInfo.push(imageData);
    
    if (saveImages) {
      img.setAttribute('data-original-src', src);
    }
  });
  
  return imageInfo;
}

function generateImageName(imageData) {
  const hash = hashCode(imageData.originalUrl);
  return `${hash}_${imageData.index}.${imageData.format}`;
}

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

function buildHtmlContent(articleInfo, contentElement, imageInfo, options) {
  const title = articleInfo.title;
  const author = articleInfo.author;
  const publishTime = articleInfo.publishTime;
  
  let processedHtml = contentElement.innerHTML;
  
  if (options.saveImages) {
    imageInfo.forEach(imgInfo => {
      const imageName = generateImageName(imgInfo);
      const escapedUrl = escapeRegex(imgInfo.originalUrl);
      const regex = new RegExp(escapedUrl, 'g');
      processedHtml = processedHtml.replace(regex, `images/${imageName}`);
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
  
  return lines.join('\n');
}

function extractPlainText(contentElement) {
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
  
  return text;
}

function getFullArticleText() {
  const title = getArticleTitle();
  const author = getArticleAuthor();
  const contentElement = getArticleContentElement();
  
  if (!contentElement) {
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
  
  return fullText;
}

function getArticleContent(options = {}) {
  const contentElement = getArticleContentElement();
  
  if (!contentElement) {
    return {
      success: false,
      message: '无法找到文章内容，请确保在微信公众号文章页面'
    };
  }
  
  const articleInfo = {
    title: getArticleTitle(),
    author: getArticleAuthor(),
    publishTime: getPublishTime(),
    date: getFormattedDate(),
    url: window.location.href
  };
  
  const purifiedContent = purifyContent(contentElement, options);
  
  const imageInfo = processImages(purifiedContent, options.saveImages);
  
  const imageMap = {};
  imageInfo.forEach(imgInfo => {
    imageMap[imgInfo.originalUrl] = generateImageName(imgInfo);
  });
  
  const htmlContent = buildHtmlContent(articleInfo, purifiedContent, imageInfo, options);
  
  const txtContent = buildTxtContent(articleInfo, purifiedContent);
  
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'getArticleContent') {
    const result = getArticleContent(message.options || {});
    sendResponse(result);
    return true;
  }
  
  if (message.action === 'getFullText') {
    const text = getFullArticleText();
    if (text) {
      sendResponse({ success: true, text: text });
    } else {
      sendResponse({ success: false, message: '无法获取文章内容' });
    }
    return true;
  }
});

function addFloatingButton() {
  if (document.querySelector('.save-article-btn')) {
    return;
  }
  
  const button = document.createElement('button');
  button.textContent = '保存文章';
  button.className = 'save-article-btn';
  button.addEventListener('click', () => {
    button.disabled = true;
    button.textContent = '保存中...';
    
    const result = getArticleContent({
      purify: true,
      saveImages: true
    });
    
    if (result.success) {
      chrome.runtime.sendMessage({
        action: 'quickSave',
        content: result.content,
        imageInfo: result.imageInfo,
        imageMap: result.imageMap,
        articleInfo: result.articleInfo
      }, (response) => {
        if (response && response.success) {
          button.textContent = '保存成功';
          button.style.background = '#10b981';
          setTimeout(() => {
            button.textContent = '保存文章';
            button.style.background = '#07C160';
            button.disabled = false;
          }, 2000);
        } else {
          button.textContent = '保存失败';
          button.style.background = '#ef4444';
          setTimeout(() => {
            button.textContent = '保存文章';
            button.style.background = '#07C160';
            button.disabled = false;
          }, 2000);
        }
      });
    } else {
      button.textContent = '获取失败';
      button.style.background = '#ef4444';
      setTimeout(() => {
        button.textContent = '保存文章';
        button.style.background = '#07C160';
        button.disabled = false;
      }, 2000);
    }
  });
  
  document.body.appendChild(button);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', addFloatingButton);
} else {
  addFloatingButton();
}
