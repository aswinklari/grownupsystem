/* ==========================================================================
   Grown Up Systems — catalog-page.js
   Powers energy.html, electricals.html, it.html, and products.html with fast
   client-side filtering across 1,800+ deduplicated products + pagination.
   ========================================================================== */

(function () {
  'use strict';

  const PAGE_SIZE = 24;

  async function init() {
    const grid = document.getElementById('catalogGrid');
    if (!grid || !window.GUS) return;

    const { loadCatalog, renderProductCard, escapeHtml } = window.GUS;
    const lockedDivision = document.body.dataset.catalogDivision || '';
    const params = new URLSearchParams(window.location.search);

    const state = {
      division: lockedDivision || params.get('division') || 'all',
      category: params.get('category') || 'all',
      brand: params.get('brand') || 'all',
      availability: 'all',
      pricedOnly: false,
      q: (params.get('q') || '').trim(),
      sort: 'featured',
      page: 1
    };

    try {
      const catalog = await loadCatalog();

      const divBar = document.getElementById('divisionTabs');
      const catStrip = document.getElementById('divisionCategoryStrip');
      const catList = document.getElementById('filterCategoryList');
      const brandList = document.getElementById('filterBrandList');
      const searchInput = document.getElementById('catalogSearchInput');
      const sortSelect = document.getElementById('catalogSort');
      const availSelect = document.getElementById('catalogAvailability');
      const pricedToggle = document.getElementById('catalogPricedOnly');
      const resultCount = document.getElementById('catalogResultCount');
      const pagination = document.getElementById('catalogPagination');
      const clearBtn = document.getElementById('clearFiltersBtn');

      if (searchInput && state.q) searchInput.value = state.q;

      function scopedByDiv() {
        return state.division === 'all'
          ? catalog.products
          : catalog.products.filter((p) => p.division === state.division);
      }

      function renderDivisionTabs() {
        if (!divBar) return;
        const buttons = [
          { slug: 'all', label: 'All Divisions', count: catalog.products.length },
          ...catalog.divisions.map((d) => ({ slug: d.slug, label: d.short, count: d.count }))
        ];
        divBar.innerHTML = buttons.map((b) => `
          <button type="button" class="pill ${state.division === b.slug ? 'is-active' : ''}" data-div="${b.slug}">
            ${escapeHtml(b.label)} <span class="pill-count">${b.count}</span>
          </button>
        `).join('');
        divBar.querySelectorAll('[data-div]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.division = btn.dataset.div;
            state.category = 'all';
            state.brand = 'all';
            state.page = 1;
            renderAll();
          });
        });
      }

      function renderCategoryStrip() {
        if (!catStrip) return;
        const cats = catalog.categories.filter((c) => state.division === 'all' || c.division === state.division);
        catStrip.innerHTML = cats.map((c) => `
          <button type="button" class="cat-tile" data-strip-cat="${escapeHtml(c.slug)}" style="border-color:${state.category === c.slug ? 'var(--ink-900)' : 'var(--border)'}; text-align:left; padding:0; cursor:pointer;">
            <div class="cat-tile__img"><img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.name)}" loading="lazy"></div>
            <div class="cat-tile__body">
              <h3>${escapeHtml(c.name)}</h3>
              <span class="cat-tile__count">${c.count}</span>
            </div>
          </button>
        `).join('');
        catStrip.querySelectorAll('[data-strip-cat]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.category = state.category === btn.dataset.stripCat ? 'all' : btn.dataset.stripCat;
            state.page = 1;
            renderAll();
            document.getElementById('catalogResultsAnchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        });
      }

      function renderFilterLists() {
        const base = scopedByDiv();
        if (catList) {
          const catMap = new Map();
          base.forEach((p) => {
            const cur = catMap.get(p.category) || { name: p.categoryName, count: 0 };
            cur.count += 1;
            catMap.set(p.category, cur);
          });
          catList.innerHTML = [
            `<li><button type="button" class="${state.category === 'all' ? 'is-active' : ''}" data-cat="all"><span>All Categories</span><span>${base.length}</span></button></li>`,
            ...Array.from(catMap.entries()).sort((a, b) => b[1].count - a[1].count).map(([slug, info]) =>
              `<li><button type="button" class="${state.category === slug ? 'is-active' : ''}" data-cat="${escapeHtml(slug)}"><span>${escapeHtml(info.name)}</span><span>${info.count}</span></button></li>`
            )
          ].join('');
          catList.querySelectorAll('[data-cat]').forEach((btn) => {
            btn.addEventListener('click', () => {
              state.category = btn.dataset.cat;
              state.page = 1;
              renderAll();
            });
          });
        }

        if (brandList) {
          const brandScope = state.category === 'all' ? base : base.filter((p) => p.category === state.category);
          const bMap = new Map();
          brandScope.forEach((p) => bMap.set(p.brand, (bMap.get(p.brand) || 0) + 1));
          const sorted = Array.from(bMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 22);
          brandList.innerHTML = [
            `<li><button type="button" class="${state.brand === 'all' ? 'is-active' : ''}" data-brand="all"><span>All Brands</span><span>${brandScope.length}</span></button></li>`,
            ...sorted.map(([b, cnt]) =>
              `<li><button type="button" class="${state.brand === b ? 'is-active' : ''}" data-brand="${escapeHtml(b)}"><span>${escapeHtml(b)}</span><span>${cnt}</span></button></li>`
            )
          ].join('');
          brandList.querySelectorAll('[data-brand]').forEach((btn) => {
            btn.addEventListener('click', () => {
              state.brand = btn.dataset.brand;
              state.page = 1;
              renderAll();
            });
          });
        }
      }

      function getFiltered() {
        const ql = state.q.toLowerCase();
        const items = scopedByDiv().filter((p) => {
          if (state.category !== 'all' && p.category !== state.category) return false;
          if (state.brand !== 'all' && p.brand !== state.brand) return false;
          if (state.availability !== 'all' && p.availability !== state.availability) return false;
          if (state.pricedOnly && !(Number(p.price) > 0)) return false;
          if (ql && !`${p.name} ${p.brand} ${p.categoryName} ${p.sku}`.toLowerCase().includes(ql)) return false;
          return true;
        });

        items.sort((a, b) => {
          if (state.sort === 'name-asc') return a.name.localeCompare(b.name);
          if (state.sort === 'name-desc') return b.name.localeCompare(a.name);
          if (state.sort === 'price-asc') {
            const pa = Number(a.price) > 0 ? Number(a.price) : Infinity;
            const pb = Number(b.price) > 0 ? Number(b.price) : Infinity;
            return pa - pb;
          }
          if (state.sort === 'price-desc') {
            const pa = Number(a.price) > 0 ? Number(a.price) : -1;
            const pb = Number(b.price) > 0 ? Number(b.price) : -1;
            return pb - pa;
          }
          return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) ||
                 (a.availability === 'in-stock' ? -1 : 1) - (b.availability === 'in-stock' ? -1 : 1) ||
                 a.name.localeCompare(b.name);
        });
        return items;
      }

      function renderPagination(totalPages) {
        if (!pagination) return;
        if (totalPages <= 1) { pagination.innerHTML = ''; return; }
        const btns = [];
        btns.push(`<button type="button" class="page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>←</button>`);
        const start = Math.max(1, state.page - 2);
        const end = Math.min(totalPages, start + 4);
        for (let p = start; p <= end; p++) {
          btns.push(`<button type="button" class="page-btn ${p === state.page ? 'is-active' : ''}" data-page="${p}">${p}</button>`);
        }
        if (end < totalPages) {
          btns.push(`<span style="color:var(--ink-400); padding:0 4px;">…</span>`);
          btns.push(`<button type="button" class="page-btn" data-page="${totalPages}">${totalPages}</button>`);
        }
        btns.push(`<button type="button" class="page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>→</button>`);
        pagination.innerHTML = btns.join('');
        pagination.querySelectorAll('[data-page]').forEach((b) => {
          b.addEventListener('click', () => {
            const next = Number(b.dataset.page);
            if (next >= 1 && next <= totalPages) {
              state.page = next;
              renderProducts();
              document.getElementById('catalogResultsAnchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          });
        });
      }

      function renderProducts() {
        const items = getFiltered();
        const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
        if (state.page > totalPages) state.page = totalPages;
        const slice = items.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);

        if (resultCount) {
          resultCount.textContent = `${items.length.toLocaleString('en-IN')} product${items.length === 1 ? '' : 's'}`;
        }

        if (!slice.length) {
          grid.innerHTML = `<div class="empty-state"><p>No products match those filters.</p><button type="button" class="btn btn-dark btn-sm mt-1" id="emptyResetBtn">Clear Filters</button></div>`;
          document.getElementById('emptyResetBtn')?.addEventListener('click', resetAll);
        } else {
          grid.innerHTML = slice.map(renderProductCard).join('');
        }
        renderPagination(totalPages);
      }

      function renderAll() {
        renderDivisionTabs();
        renderCategoryStrip();
        renderFilterLists();
        renderProducts();
      }

      function resetAll() {
        state.division = lockedDivision || 'all';
        state.category = 'all';
        state.brand = 'all';
        state.availability = 'all';
        state.pricedOnly = false;
        state.q = '';
        state.sort = 'featured';
        state.page = 1;
        if (searchInput) searchInput.value = '';
        if (sortSelect) sortSelect.value = 'featured';
        if (availSelect) availSelect.value = 'all';
        if (pricedToggle) pricedToggle.checked = false;
        renderAll();
      }

      let searchTimer = null;
      searchInput?.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          state.q = searchInput.value.trim();
          state.page = 1;
          renderProducts();
        }, 140);
      });
      sortSelect?.addEventListener('change', () => { state.sort = sortSelect.value; state.page = 1; renderProducts(); });
      availSelect?.addEventListener('change', () => { state.availability = availSelect.value; state.page = 1; renderProducts(); });
      pricedToggle?.addEventListener('change', () => { state.pricedOnly = pricedToggle.checked; state.page = 1; renderProducts(); });
      clearBtn?.addEventListener('click', resetAll);

      renderAll();
    } catch (err) {
      console.error(err);
      grid.innerHTML = '<div class="empty-state">Unable to load products right now. Please refresh.</div>';
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
