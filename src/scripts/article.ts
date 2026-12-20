/*
 * 文章页专属逻辑：目录联动 / 阅读增强 / 图片灯箱 / 代码块工具栏。
 * 由 BlogPost.astro 的 <script> 引入，只在文章页加载。
 */

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/*
 * 页面滚动锁：锁在 <html> 上，不锁 <body>。
 * body 一旦 overflow:hidden，它就成了新的滚动容器，页面里 position:sticky 的
 * 侧边栏（文章页桌面端常驻侧栏）立刻失去粘性，跟着页面上移。
 * 锁 html 时 html 仍是滚动容器，sticky 照常贴顶，滚动位置也不丢；
 * html 上的 scrollbar-gutter:stable 保证隐藏滚动条不引起内容宽度跳动。
 * 与 SiteLayout.astro 里的 lockPageScroll/unlockPageScroll 保持同一套逻辑。
 */
function lockPageScroll() {
  document.documentElement.style.overflow = 'hidden';
}

function unlockPageScroll() {
  if (document.documentElement.style.overflow === 'hidden') {
    document.documentElement.style.overflow = '';
  }
}

/* ---------- 目录高亮与平滑跟随 (精准几何对齐与文章底部锁定算法) ---------- */
function initToc() {
  const headings = [...document.querySelectorAll<HTMLElement>(
    '.prose h2[id]:not(.sr-only):not(#footnote-label), .prose h3[id]:not(.sr-only), .prose h4[id]:not(.sr-only)'
  )];
  const tocEl = document.querySelector<HTMLElement>('.toc');
  const tocBody = document.querySelector<HTMLElement>('[data-toc-body]');
  const asideTrack = document.querySelector<HTMLElement>('.blog-aside-track');
  const prose = document.querySelector<HTMLElement>('.prose');
  if (asideTrack) asideTrack.style.transform = '';
  if (!headings.length || !tocEl) return;

  /*
   * 注入平滑指示器药丸（紧贴左侧轨道线）。
   * 挂在 .toc-body 而不是 <ol class="toc"> 上：<ol> 的直接子元素只能是 <li>，
   * 塞一个 <span> 进去会破坏列表语义（Lighthouse a11y: list）。
   * .toc-body 是 position:relative 且与 .toc 左边缘对齐，坐标算法不用变。
   */
  const tocTrack = tocEl.parentElement ?? tocEl;
  let indicator = tocTrack.querySelector<HTMLElement>('.toc-indicator');
  if (!indicator) {
    indicator = document.createElement('span');
    indicator.className = 'toc-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    tocTrack.appendChild(indicator);
  }

  let lastActiveId: string | null = null;
  let ticking = false;

  function updateTocState() {
    /* 先读完几何信息再统一写，避免读写交替触发同步重排 */
    const scrollY = window.scrollY;
    const proseRect = prose?.getBoundingClientRect();
    const isDesktop = window.innerWidth >= 1024;

    // 核心机制：当滚动到文章底部（离开文章正文进入评论区或页脚），目录停止跟随视口移动，固定停靠在文章正文底部
    let overflow = 0;
    if (asideTrack && proseRect && isDesktop) {
      const stickyTop = parseFloat(window.getComputedStyle(asideTrack).top) || 24;
      const asideHeight = asideTrack.offsetHeight;
      overflow = scrollY + stickyTop + asideHeight - (proseRect.bottom + scrollY);
    }
    const isAsideLockedAtBottom = overflow > 0;

    // 判定文章正文是否已读到底部（正文底部进入屏幕或滚出，或目录已停靠在正文末尾）
    const isArticleBottom = proseRect ? proseRect.bottom <= window.innerHeight : false;
    const isPageBottom = window.innerHeight + scrollY >= document.documentElement.scrollHeight - 50;
    const isBottom = isArticleBottom || isPageBottom || isAsideLockedAtBottom;

    let currentId: string | null = null;
    if (isBottom) {
      currentId = headings[headings.length - 1].id;
    } else {
      // 标题按文档顺序排列，rect.top 单调不减 → 二分找「top ≤ 120 的最后一个」，从 O(n) 次几何读取降到 O(log n)
      let lo = 0;
      let hi = headings.length - 1;
      let found = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (headings[mid].getBoundingClientRect().top <= 120) {
          found = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (found >= 0) currentId = headings[found].id;
    }

    /* ---- 以下开始写 style/class ---- */
    if (asideTrack) {
      if (isAsideLockedAtBottom) {
        asideTrack.style.transform = `translateY(-${overflow}px)`;
      } else if (asideTrack.style.transform) {
        asideTrack.style.transform = '';
      }
    }

    if (!currentId && headings.length > 0 && scrollY < 200) {
      currentId = headings[0].id;
    }

    if (currentId !== lastActiveId) {
      lastActiveId = currentId;

      tocEl.querySelectorAll('li.active').forEach((el) => el.classList.remove('active'));
      tocEl.querySelectorAll('li.has-active').forEach((el) => el.classList.remove('has-active'));
      tocEl.querySelectorAll('a[aria-current]').forEach((el) => el.removeAttribute('aria-current'));

      if (currentId) {
        const activeLi = tocEl.querySelector<HTMLLIElement>(`li[data-toc-item="${currentId}"]`);
        if (activeLi) {
          activeLi.classList.add('active');
          const link = activeLi.querySelector<HTMLAnchorElement>(`a[data-toc-link="${currentId}"]`);
          if (link) {
            link.setAttribute('aria-current', 'true');

            // 严密对齐：计算当前链接在 .toc 轨道线上的精确垂直坐标
            if (indicator) {
              const tocRect = tocEl.getBoundingClientRect();
              const linkRect = link.getBoundingClientRect();
              const top = linkRect.top - tocRect.top;
              indicator.style.transform = `translateY(${top}px)`;
              indicator.style.height = `${linkRect.height}px`;
              indicator.style.opacity = '1';
            }

            // 目录视口平滑滚动：仅当目标项超出当前目录可视区域且未到底部时微调，底部完全保持静止
            if (tocBody && !isBottom) {
              const bodyRect = tocBody.getBoundingClientRect();
              const linkRect = link.getBoundingClientRect();
              const isVisible = linkRect.top >= bodyRect.top + 8 && linkRect.bottom <= bodyRect.bottom - 8;
              if (!isVisible) {
                const targetScrollTop = tocBody.scrollTop + (linkRect.top - bodyRect.top) - (bodyRect.height / 2 - linkRect.height / 2);
                tocBody.scrollTo({
                  top: Math.max(0, targetScrollTop),
                  behavior: 'smooth',
                });
              }
            }
          }

          // 递归往上寻找父级 li，添加 has-active
          let parent = activeLi.parentElement?.closest('li');
          while (parent && tocEl.contains(parent)) {
            parent.classList.add('has-active');
            parent = parent.parentElement?.closest('li');
          }
        }
      } else if (indicator) {
        indicator.style.opacity = '0';
      }
    }

    ticking = false;
  }

  function onScroll() {
    if (!ticking) {
      requestAnimationFrame(updateTocState);
      ticking = true;
    }
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  /* 首次定位放到下一帧：别在 DOM 刚增强完、布局已失效时同步读几何（强制重排） */
  requestAnimationFrame(updateTocState);
}

/* ---------- Retypeset 风格的阅读增强 ---------- */
function enhanceReading() {
  document.querySelectorAll<HTMLElement>('.prose pre').forEach((pre) => {
    if (pre.parentElement?.classList.contains('code-block-wrapper')) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'code-block-wrapper';
    pre.parentNode?.insertBefore(wrapper, pre);

    const header = document.createElement('div');
    header.className = 'code-block-header';

    const language =
      pre.dataset.language ??
      pre.querySelector('code')?.className.match(/language-([\w-]+)/)?.[1];
    if (language) {
      const badge = document.createElement('span');
      badge.className = 'code-language';
      badge.textContent = language;
      header.appendChild(badge);
    }

    const tools = document.createElement('div');
    tools.className = 'code-block-tools';

    /* 长代码默认折叠：按行数判定（不读 getBoundingClientRect，避免逐个强制重排） */
    const lineCount = pre.querySelectorAll('code > .line').length ||
      (pre.textContent ?? '').split('\n').length;
    const isLongCode = lineCount > 20;
    if (isLongCode) {
      pre.dataset.lineCount = String(lineCount);
      const foldButton = document.createElement('button');
      foldButton.type = 'button';
      foldButton.className = 'code-fold-button';
      foldButton.dataset.codeFold = '';
      foldButton.setAttribute('aria-expanded', 'false');
      foldButton.setAttribute('aria-label', `展开全部 ${lineCount} 行代码`);
      foldButton.innerHTML = `
        <span class="fold-text" data-fold-label>展开全部 ${lineCount} 行</span>
        <svg class="fold-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      `;
      tools.appendChild(foldButton);
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'code-copy-button';
    button.dataset.codeCopy = '';
    button.setAttribute('aria-label', '复制代码');
    button.innerHTML = `
      <svg class="icon-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>
      <svg class="icon-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 13 4 4L19 7"/></svg>
      <span class="copy-text">复制</span>
    `;
    tools.appendChild(button);
    header.appendChild(tools);

    wrapper.appendChild(header);
    wrapper.appendChild(pre);

    if (isLongCode) {
      wrapper.classList.add('is-foldable', 'is-folded');
    }
  });

  /* Markdown Callouts 解析增强 */
  document.querySelectorAll<HTMLElement>('.prose blockquote').forEach((quote) => {
    if (quote.dataset.alertProcessed === '1') return;
    quote.dataset.alertProcessed = '1';

    const firstP = quote.querySelector('p');
    if (!firstP) return;

    const match = firstP.innerHTML.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*<br\s*\/?>)?/i);
    if (match) {
      const type = match[1].toLowerCase();
      quote.classList.add('prose-callout', `callout-${type}`);
      firstP.innerHTML = firstP.innerHTML.replace(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*<br\s*\/?>)?/i, '').trim();

      const titleMap: Record<string, string> = {
        note: '说明',
        tip: '提示',
        important: '重要',
        warning: '警告',
        caution: '注意',
      };

      const calloutTitle = document.createElement('div');
      calloutTitle.className = 'callout-title';
      calloutTitle.innerHTML = `<span class="callout-icon"></span><strong>${titleMap[type] || match[1]}</strong>`;
      quote.insertBefore(calloutTitle, firstP);
    }
  });

  document.querySelectorAll<HTMLElement>('.prose h2[id]:not(.sr-only):not(#footnote-label), .prose h3[id]:not(.sr-only)').forEach((heading) => {
    if (heading.querySelector('.heading-anchor')) return;
    const anchor = document.createElement('a');
    anchor.className = 'heading-anchor';
    anchor.href = `#${heading.id}`;
    anchor.setAttribute('aria-label', `链接到「${heading.textContent}」`);
    anchor.textContent = '#';
    heading.appendChild(anchor);
  });

  /* Markdown 任务列表的 checkbox 是 disabled 的纯展示元素，补上可访问名称 */
  document.querySelectorAll<HTMLInputElement>('.prose .task-list-item > input[type="checkbox"]').forEach((box) => {
    if (box.hasAttribute('aria-label')) return;
    const item = box.closest('.task-list-item');
    const text = item?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 60) ?? '';
    box.setAttribute('aria-label', `${box.checked ? '已完成' : '未完成'}：${text}`);
  });

  ensureZoomOverlay();
}

function ensureZoomOverlay() {
  let overlay = document.getElementById('image-zoom-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'image-zoom-overlay';
    overlay.className = 'zoom-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '图片查看器');
    overlay.tabIndex = -1;
    document.body.appendChild(overlay);
  }
  return overlay;
}

function closeZoom() {
  document.querySelectorAll('.zoom-img').forEach((img) => img.remove());
  document.querySelectorAll('.zoom-caption-tooltip').forEach((el) => el.remove());
  const overlay = document.getElementById('image-zoom-overlay');
  if (overlay) {
    overlay.classList.remove('is-visible');
    overlay.style.display = 'none';
  }
  unlockPageScroll();
}

function zoomImage(img: HTMLImageElement) {
  if (!img.complete || (img.naturalWidth && img.naturalWidth < 40)) return;
  const overlay = ensureZoomOverlay();
  const rect = img.getBoundingClientRect();
  const clone = img.cloneNode() as HTMLImageElement;
  clone.className = 'zoom-img';
  clone.removeAttribute('loading');
  clone.removeAttribute('id');

  // 获取原图真实物理尺寸与宽高比
  const naturalWidth = img.naturalWidth || rect.width;
  const naturalHeight = img.naturalHeight || rect.height;
  const naturalAspect = naturalWidth / naturalHeight;

  const startWidth = rect.width;
  const startHeight = rect.width / naturalAspect;

  Object.assign(clone.style, {
    top: `${rect.top}px`,
    left: `${rect.left}px`,
    width: `${startWidth}px`,
    height: `${startHeight}px`,
    objectFit: 'contain',
    transformOrigin: 'center center',
  });

  lockPageScroll();
  document.body.appendChild(clone);
  overlay.style.display = 'block';
  overlay.setAttribute('tabindex', '-1');
  (overlay as HTMLElement).focus();

  // 舒适预览尺寸计算：避免图片过大占满整个屏幕，留出优雅的呼吸边距 (参考 Zhilu / Medium 灯箱规范)
  const isMobile = window.innerWidth <= 640;
  // 桌面端最大宽度约束在 860px 且不超过视口 76%，最大高度约束在 620px 且不超过视口 74%
  const maxVw = isMobile ? window.innerWidth * 0.9 : Math.min(window.innerWidth * 0.76, 860);
  const maxVh = isMobile ? window.innerHeight * 0.8 : Math.min(window.innerHeight * 0.74, 620);

  let targetWidth = Math.min(naturalWidth, maxVw);
  let targetHeight = targetWidth / naturalAspect;

  if (targetHeight > maxVh) {
    targetHeight = maxVh;
    targetWidth = targetHeight * naturalAspect;
  }

  // 避免小图过度无节制拉伸
  if (naturalWidth < 420) {
    targetWidth = Math.min(naturalWidth * 1.4, targetWidth);
    targetHeight = targetWidth / naturalAspect;
  }

  const scale = targetWidth / startWidth;
  const deltaX = window.innerWidth / 2 - (rect.left + startWidth / 2);
  const deltaY = window.innerHeight / 2 - (rect.top + startHeight / 2);

  requestAnimationFrame(() => {
    overlay.classList.add('is-visible');
    clone.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) scale(${scale})`;

    // 若图片带有描述/图注，展示底部胶囊提示条 (参考 blog.zhilu.site / Lightbox)
    const caption = img.alt || img.getAttribute('title');
    if (caption && caption.trim()) {
      const tooltip = document.createElement('div');
      tooltip.className = 'zoom-caption-tooltip';
      tooltip.innerHTML = `<span class="caption-text">${caption}</span><button class="caption-close" type="button" aria-label="关闭预览">✕</button>`;
      tooltip.querySelector('.caption-close')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeZoom();
      });
      document.body.appendChild(tooltip);
    }
  });
}

/* ---------- 文章页事件委托（代码块折叠/复制、图片灯箱、目录链接、评论跳转） ---------- */
document.addEventListener('click', async (event) => {
  const target = event.target as Element | null;
  if (!target) return;

  const foldButton = target.closest<HTMLButtonElement>('[data-code-fold]');
  if (foldButton) {
    const wrapper = foldButton.closest<HTMLElement>('.code-block-wrapper');
    const isFolded = wrapper?.classList.toggle('is-folded');
    const expanded = !isFolded;
    foldButton.setAttribute('aria-expanded', String(expanded));
    const label = foldButton.querySelector<HTMLElement>('[data-fold-label]');
    const lines = wrapper?.querySelector('pre')?.dataset.lineCount ?? '';
    if (label) {
      label.textContent = expanded ? '收起代码' : `展开全部 ${lines} 行`;
    }
    foldButton.setAttribute(
      'aria-label',
      expanded ? '收起代码' : `展开全部 ${lines} 行代码`,
    );
    return;
  }

  const copyButton = target.closest<HTMLButtonElement>('[data-code-copy]');
  if (copyButton) {
    const wrapper = copyButton.closest<HTMLElement>('.code-block-wrapper');
    const pre = wrapper?.querySelector('pre');
    const codeLines = Array.from(pre?.querySelectorAll<HTMLElement>('.line') || []);
    const code = codeLines.length > 0
      ? codeLines.map((l) => l.textContent ?? '').join('\n')
      : (pre?.innerText || pre?.textContent || '');
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      copyButton.classList.add('copied');
      document.dispatchEvent(new CustomEvent('site-toast', { detail: { message: '代码已复制到剪贴板' } }));
      window.setTimeout(() => copyButton.classList.remove('copied'), 2000);
    } catch {
      window.prompt('复制代码：', code);
    }
    return;
  }

  const proseImage = target.closest<HTMLImageElement>('.prose img');
  if (proseImage) {
    event.preventDefault();
    zoomImage(proseImage);
    return;
  }

  if (target.closest('#image-zoom-overlay') || target.classList.contains('zoom-img')) {
    closeZoom();
    return;
  }

  /* 目录卡头：跳转到评论区 */
  if (target.closest('[data-comment-jump]')) {
    const commentEl =
      document.querySelector<HTMLElement>('.z-comment') ??
      document.getElementById('waline');
    if (commentEl) {
      const top = commentEl.getBoundingClientRect().top + window.scrollY - 24;
      window.scrollTo({ top, behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
    return;
  }

  const tocLink = target.closest<HTMLAnchorElement>('a[data-toc-link]');
  if (tocLink) {
    const asideTrack = document.querySelector<HTMLElement>('.blog-aside-track');
    const overlay = document.querySelector<HTMLElement>('[data-sidebar-overlay]');
    const isDrawerOpen = asideTrack?.classList.contains('is-open');

    if (isDrawerOpen) {
      asideTrack.classList.remove('is-open');
      overlay?.classList.remove('is-visible');
      document.querySelectorAll('[data-aside-toggle]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      document.body.style.overflow = '';
    }

    const id = tocLink.dataset.tocLink;
    const targetHeading = id ? document.getElementById(id) : null;
    if (targetHeading) {
      event.preventDefault();
      const executeScroll = () => {
        const top = targetHeading.getBoundingClientRect().top + window.scrollY - 24;
        window.scrollTo({ top, behavior: reduceMotion() ? 'auto' : 'smooth' });
      };
      if (isDrawerOpen) {
        requestAnimationFrame(executeScroll);
      } else {
        executeScroll();
      }
    }
    return;
  }

  if (target.closest('.zoom-overlay')) closeZoom();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.querySelector('.zoom-img')) closeZoom();
});

window.addEventListener('resize', () => {
  if (document.querySelector('.zoom-img')) closeZoom();
});

function scheduleIdle(cb: () => void) {
  if ('requestIdleCallback' in window) {
    (window as any).requestIdleCallback(cb, { timeout: 2000 });
  } else {
    window.setTimeout(cb, 1);
  }
}

export function initArticle() {
  const start = () => {
    scheduleIdle(initToc);
    scheduleIdle(enhanceReading);
  };
  if (document.readyState !== 'loading') start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
