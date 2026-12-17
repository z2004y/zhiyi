/*
 * 文章列表的筛选 / 排序 / 分页。
 * 只在包含 PostList 的页面（首页、/blog/、标签页）需要，
 * 由 PostList.astro 的 <script> 引入，不再挂在全站脚本里。
 */

/* ---------- 文章筛选、排序与分页 (参考 blog.zhilu.site) ---------- */
function initPostLists() {
  document.querySelectorAll<HTMLElement>('[data-post-list]').forEach((list) => {
    if (list.dataset.listInit === '1') return;
    list.dataset.listInit = '1';

    const cards = [...list.querySelectorAll<HTMLElement>('[data-post-card]')];
    const grid = list.querySelector<HTMLElement>('[data-post-grid]');
    const empty = list.querySelector<HTMLElement>('[data-empty-state]');
    const filterButtons = [...list.querySelectorAll<HTMLButtonElement>('[data-filter]')];
    const sortButtons = [...list.querySelectorAll<HTMLButtonElement>('[data-sort]')];
    const directionButton = list.querySelector<HTMLButtonElement>('[data-sort-direction]');
    const pagination = list.querySelector<HTMLElement>('[data-pagination]');
    const pageNumbersWrap = list.querySelector<HTMLElement>('[data-page-numbers]');
    const prevBtn = list.querySelector<HTMLButtonElement>('[data-page-prev]');
    const nextBtn = list.querySelector<HTMLButtonElement>('[data-page-next]');

    const pageSize = Number(list.dataset.pageSize || '6');
    const params = new URLSearchParams(window.location.search);

    let filter = params.get('category') ?? 'all';
    if (!filterButtons.some((button) => button.dataset.filter === filter)) filter = 'all';
    let sort = params.get('sort') === 'updated' ? 'updated' : 'date';
    let direction = params.get('asc') === '1' ? 1 : -1;
    let currentPage = 1;

    function renderPagination(totalMatching: number) {
      if (!pagination || !pageNumbersWrap) return;
      const totalPages = Math.ceil(totalMatching / pageSize);

      if (totalPages <= 1) {
        pagination.hidden = true;
        return;
      }

      pagination.hidden = false;
      pagination.setAttribute('aria-label', `第 ${currentPage} 页，共 ${totalPages} 页`);

      if (prevBtn) prevBtn.disabled = currentPage <= 1;
      if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

      pageNumbersWrap.innerHTML = '';
      for (let i = 1; i <= totalPages; i++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pagination-num ${i === currentPage ? 'active' : ''}`;
        btn.setAttribute('aria-label', `第 ${i} 页`);
        btn.textContent = String(i);
        btn.addEventListener('click', () => {
          currentPage = i;
          apply(false, true);
        });
        pageNumbersWrap.appendChild(btn);
      }
    }

    function apply(updateUrl = true, scrollToTop = false) {
      const key = sort === 'updated' ? 'updated' : 'date';
      list.dataset.sortMode = sort;

      // 1. 排序（首次渲染已是正确顺序，比对后无变化就不动 DOM，避免强制重排）
      const sortedCards = [...cards].sort((a, b) => {
        const delta =
          new Date(a.dataset[key] || '').valueOf() - new Date(b.dataset[key] || '').valueOf();
        return direction === 1 ? delta : -delta;
      });
      const domOrder = [...(grid?.children ?? [])];
      const orderChanged = sortedCards.some((card, i) => domOrder[i] !== card);
      if (orderChanged) {
        const frag = document.createDocumentFragment();
        sortedCards.forEach((card) => frag.appendChild(card));
        grid?.appendChild(frag);
      }

      // 2. 筛选
      const matchedCards = sortedCards.filter((card) => {
        return filter === 'all' || card.dataset.category === filter;
      });

      // 3. 计算分页
      const totalMatching = matchedCards.length;
      const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
      if (currentPage > totalPages) currentPage = 1;

      const startIndex = (currentPage - 1) * pageSize;
      const endIndex = startIndex + pageSize;

      sortedCards.forEach((card) => {
        const isMatched = matchedCards.includes(card);
        if (!isMatched) {
          card.hidden = true;
        } else {
          const matchIndex = matchedCards.indexOf(card);
          card.hidden = !(matchIndex >= startIndex && matchIndex < endIndex);
        }
      });

      renderPagination(totalMatching);

      filterButtons.forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
      });
      sortButtons.forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.sort === sort));
      });
      if (directionButton) {
        const ascending = direction === 1;
        directionButton.classList.toggle('is-ascending', ascending);
        directionButton.setAttribute('aria-pressed', String(ascending));
        directionButton.setAttribute(
          'aria-label',
          ascending ? '当前升序，点击切换为降序' : '当前降序，点击切换为升序',
        );
        directionButton.title = ascending ? '当前升序' : '当前降序';
      }

      list.dataset.view = 'list';
      if (empty) empty.hidden = totalMatching > 0;

      if (scrollToTop) {
        list.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      if (updateUrl) {
        const next = new URL(window.location.href);
        filter === 'all'
          ? next.searchParams.delete('category')
          : next.searchParams.set('category', filter);
        sort === 'date'
          ? next.searchParams.delete('sort')
          : next.searchParams.set('sort', sort);
        next.searchParams.delete('view');
        direction === -1
          ? next.searchParams.delete('asc')
          : next.searchParams.set('asc', '1');
        window.history.replaceState({}, '', next);
      }
    }

    prevBtn?.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage -= 1;
        apply(false, true);
      }
    });

    nextBtn?.addEventListener('click', () => {
      const matchedCount = cards.filter((c) => filter === 'all' || c.dataset.category === filter).length;
      const totalPages = Math.ceil(matchedCount / pageSize);
      if (currentPage < totalPages) {
        currentPage += 1;
        apply(false, true);
      }
    });

    filterButtons.forEach((button) => {
      button.addEventListener('click', () => {
        filter = button.dataset.filter ?? 'all';
        currentPage = 1;
        apply();
      });
    });
    sortButtons.forEach((button) => {
      button.addEventListener('click', () => {
        sort = button.dataset.sort === 'updated' ? 'updated' : 'date';
        apply();
      });
    });
    directionButton?.addEventListener('click', () => {
      direction = direction === 1 ? -1 : 1;
      apply();
    });

    apply(false);
  });
}

function scheduleIdle(cb: () => void) {
  if ('requestIdleCallback' in window) {
    (window as any).requestIdleCallback(cb, { timeout: 2000 });
  } else {
    window.setTimeout(cb, 1);
  }
}

export function initPostList() {
  scheduleIdle(initPostLists);
}
