/* ==========================================================================
   Grown Up Systems — includes.js
   Loads shared header, footer, slide-out cart drawer, and quick-view modal.
   ========================================================================== */

(function () {
  'use strict';

  const DRAWER_HTML = `
    <div class="drawer-backdrop" id="drawerBackdrop"></div>
    <aside class="cart-drawer" id="cartDrawer" aria-label="Shopping Cart" aria-hidden="true">
      <div class="cart-drawer__head">
        <h2>Your Cart &amp; Quote List</h2>
        <button type="button" class="icon-close" id="closeCartBtn" aria-label="Close cart">&times;</button>
      </div>
      <div class="cart-drawer__body" id="cartDrawerBody">
        <p class="empty-state">Your cart is empty.</p>
      </div>
      <div class="cart-drawer__foot" id="cartDrawerFoot"></div>
    </aside>
    <div class="modal" id="quickViewModal" hidden role="dialog" aria-modal="true" aria-label="Product Quick View">
      <div class="modal-card" id="quickViewCard"></div>
    </div>
  `;

  function ensureFavicon() {
    if (document.querySelector('link[rel="icon"]')) return;
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/png';
    link.href = 'images/logo/favicon.png';
    document.head.appendChild(link);
  }

  async function loadPartial(url, el) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      el.innerHTML = await res.text();
    } catch (err) {
      console.error(`Failed to load ${url}:`, err);
    }
  }

  async function init() {
    ensureFavicon();
    const headerEl = document.getElementById('header-placeholder');
    const footerEl = document.getElementById('footer-placeholder');

    await Promise.allSettled([
      headerEl ? loadPartial('partials/header.html', headerEl) : Promise.resolve(),
      footerEl ? loadPartial('partials/footer.html', footerEl) : Promise.resolve()
    ]);

    if (!document.getElementById('cartDrawer')) {
      document.body.insertAdjacentHTML('beforeend', DRAWER_HTML);
    }

    const page = document.body.dataset.page || '';
    document.querySelectorAll('.nav-link').forEach((link) => {
      link.classList.toggle('is-active', link.dataset.nav === page);
    });

    const yearEl = document.getElementById('currentYear');
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    document.dispatchEvent(new CustomEvent('partialsLoaded'));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
