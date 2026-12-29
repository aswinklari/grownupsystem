/* ==========================================================================
   Grown Up Systems — home.js
   Powers the Dynamic-style hero carousel, live division counts, category
   showcase, tabbed featured bestsellers, gallery preview, and reviews.
   ========================================================================== */

(function () {
  'use strict';

  function initHeroCarousel() {
    const carousel = document.getElementById('heroCarousel');
    if (!carousel) return;

    const slides = carousel.querySelectorAll('.hero-slide');
    const dots = carousel.querySelectorAll('.hero-dot');
    const prev = carousel.querySelector('.hero-arrow--prev');
    const next = carousel.querySelector('.hero-arrow--next');
    let idx = 0;
    let timer = null;

    function show(n) {
      idx = (n + slides.length) % slides.length;
      slides.forEach((s, i) => s.classList.toggle('is-active', i === idx));
      dots.forEach((d, i) => {
        d.classList.toggle('is-active', i === idx);
        d.setAttribute('aria-pressed', String(i === idx));
      });
    }

    function start() {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      stop();
      timer = setInterval(() => show(idx + 1), 6000);
    }

    function stop() {
      if (timer) clearInterval(timer);
      timer = null;
    }

    dots.forEach((d, i) => d.addEventListener('click', () => { show(i); start(); }));
    prev?.addEventListener('click', () => { show(idx - 1); start(); });
    next?.addEventListener('click', () => { show(idx + 1); start(); });
    carousel.addEventListener('mouseenter', stop);
    carousel.addEventListener('mouseleave', start);
    start();
  }

  async function hydrateHome() {
    if (!window.GUS) return;
    const { loadCatalog, renderProductCard, escapeHtml } = window.GUS;

    try {
      const catalog = await loadCatalog();

      // Update division product counts
      catalog.divisions.forEach((d) => {
        document.querySelectorAll(`[data-div-count="${d.slug}"]`).forEach((el) => {
          el.textContent = `${d.count} items`;
        });
      });

      // Category showcase strip (pick top categories across all 3 divisions)
      const catGrid = document.getElementById('homeCategoryGrid');
      if (catGrid) {
        const picked = [
          'solar-panels', 'inverters-ups', 'fans-cooling',
          'led-lighting', 'printers', 'pos-billing'
        ].map((slug) => catalog.categories.find((c) => c.slug === slug)).filter(Boolean);

        catGrid.innerHTML = picked.map((c) => `
          <a href="${escapeHtml(c.division)}.html?category=${encodeURIComponent(c.slug)}" class="cat-tile">
            <div class="cat-tile__img"><img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.name)}" loading="lazy"></div>
            <div class="cat-tile__body">
              <h3>${escapeHtml(c.name)}</h3>
              <span class="cat-tile__count">${c.count}</span>
            </div>
          </a>
        `).join('');
      }

      // Featured bestsellers with division filter tabs
      const featGrid = document.getElementById('featuredProductGrid');
      const featTabs = document.getElementById('featuredTabs');
      function renderFeatured(div = 'all') {
        if (!featGrid) return;
        let items;
        if (div === 'all') {
          const e = catalog.products.filter((p) => p.division === 'energy' && p.featured).slice(0, 3);
          const el = catalog.products.filter((p) => p.division === 'electricals' && p.featured).slice(0, 3);
          const it = catalog.products.filter((p) => p.division === 'it' && p.featured).slice(0, 2);
          items = [...e, ...el, ...it];
        } else {
          items = catalog.products.filter((p) => p.division === div && p.featured).slice(0, 8);
        }
        featGrid.innerHTML = items.map(renderProductCard).join('');
      }

      if (featTabs) {
        featTabs.querySelectorAll('.pill').forEach((btn) => {
          btn.addEventListener('click', () => {
            featTabs.querySelectorAll('.pill').forEach((b) => b.classList.toggle('is-active', b === btn));
            renderFeatured(btn.dataset.featDiv);
          });
        });
      }
      renderFeatured('all');
    } catch (err) {
      console.error('home.js catalog error:', err);
    }

    // Gallery preview
    const galGrid = document.getElementById('homeGalleryGrid');
    if (galGrid) {
      try {
        const res = await fetch('data/gallery.json');
        const items = (await res.json()).slice(0, 4);
        galGrid.innerHTML = items.map((item) => `
          <a href="gallery.html" class="gallery-tile">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy">
            <div class="gallery-tile__cap">${escapeHtml(item.title)}</div>
          </a>
        `).join('');
      } catch {}
    }

    // Testimonials
    const revGrid = document.getElementById('homeReviewsGrid');
    if (revGrid) {
      try {
        const res = await fetch('data/testimonials.json');
        const revs = await res.json();
        revGrid.innerHTML = revs.map((r) => `
          <article class="panel-card" style="display:flex; flex-direction:column; gap:0.75rem;">
            <div style="color:#d97706; font-size:0.9rem;">${'<i class="fas fa-star"></i>'.repeat(Number(r.rating) || 5)}</div>
            <p style="flex:1; font-size:0.92rem; color:var(--ink-700);">“${escapeHtml(r.text)}”</p>
            <strong style="font-size:0.86rem; color:var(--ink-900);">${escapeHtml(r.name)}</strong>
          </article>
        `).join('');
      } catch {}
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initHeroCarousel();
    hydrateHome();
  });
})();
