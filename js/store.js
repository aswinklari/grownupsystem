/* ==========================================================================
   Grown Up Systems — store.js
   Core commerce engine: loads goods-only catalog.json, merges data/prices.json
   + local Admin overrides, renders GST-inclusive prices & stock status badges,
   manages cart drawer, quick view modal, global search, and customer orders.
   ========================================================================== */

(function () {
  'use strict';

  const CATALOG_URL = 'data/catalog.json';
  const PRICES_URL = 'data/prices.json';
  const CART_KEY = 'gus_cart_v2';
  const OVERRIDES_KEY = 'gus_price_overrides_v1';
  const ORDERS_KEY = 'gus_orders_v1';
  const WA_CUSTOMER = '919846302700';
  const WA_DEALER = '919605567200';

  let catalogPromise = null;
  let cachedCatalog = null;

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatINR(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return null;
    return '₹' + Math.round(n).toLocaleString('en-IN');
  }

  function toast(msg) {
    let el = document.getElementById('siteToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'siteToast';
      el.className = 'site-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(window.__gusToastTimer);
    window.__gusToastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
  }

  function getOverrides() {
    try { return JSON.parse(localStorage.getItem(OVERRIDES_KEY) || '{}') || {}; }
    catch { return {}; }
  }

  function saveOverrides(map) {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(map || {}));
  }

  /* ---------- Customer Purchases / Orders Log ---------- */
  function getOrders() {
    try {
      const arr = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  function saveOrders(list) {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(list || []));
  }

  function recordOrder(cart, customer = {}, isDealer = false) {
    const totals = computeCartTotals(cart);
    const id = `GUS-${new Date().getFullYear()}-${String(1000 + Math.floor(Math.random() * 9000))}`;
    const order = {
      id,
      createdAt: new Date().toISOString(),
      channel: isDealer ? 'Dealer / Bulk' : 'Customer',
      customerName: customer.name || 'Walk-in / WhatsApp Guest',
      phone: customer.phone || '',
      location: customer.location || '',
      note: customer.note || '',
      items: cart.map((i) => ({
        sku: i.sku,
        name: i.name,
        qty: i.qty,
        unitPrice: i.price,
        gstRate: i.gstRate || 18
      })),
      totalUnits: totals.totalQty,
      subtotalInclTax: totals.pricedSubtotal,
      quoteOnlyCount: totals.quoteOnlyCount,
      status: 'Pending'
    };
    const orders = getOrders();
    orders.unshift(order);
    saveOrders(orders);
    return order;
  }

  function mergeOverride(target, patch) {
    if (!patch || typeof patch !== 'object') return;
    ['price', 'baseRate', 'gstRate', 'mrp', 'stockQty', 'availability', 'featured'].forEach((k) => {
      if (patch[k] !== undefined) target[k] = patch[k];
    });
  }

  async function loadCatalog() {
    if (cachedCatalog) return cachedCatalog;
    if (catalogPromise) return catalogPromise;

    catalogPromise = (async () => {
      const [catRes, priceRes] = await Promise.all([
        fetch(CATALOG_URL),
        fetch(PRICES_URL).catch(() => null)
      ]);
      if (!catRes.ok) throw new Error('Unable to load product catalog.');
      const catalog = await catRes.json();

      const repoPrices = (priceRes && priceRes.ok)
        ? ((await priceRes.json()).prices || {})
        : {};
      const localOverrides = getOverrides();

      catalog.products = (catalog.products || []).map((p) => {
        const merged = { ...p };
        mergeOverride(merged, repoPrices[p.sku]);
        mergeOverride(merged, localOverrides[p.sku]);
        return merged;
      });

      cachedCatalog = catalog;
      return catalog;
    })();

    return catalogPromise;
  }

  function invalidateCatalogCache() {
    cachedCatalog = null;
    catalogPromise = null;
  }

  /* ---------- Cart Persistence ---------- */
  function getCart() {
    try {
      const arr = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  function saveCart(items) {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
    updateCartUI();
    document.dispatchEvent(new CustomEvent('cartUpdated', { detail: items }));
  }

  async function addToCart(sku, qty = 1) {
    const catalog = await loadCatalog();
    const product = catalog.products.find((p) => p.sku === sku);
    if (!product) return;

    const cart = getCart();
    const existing = cart.find((item) => item.sku === sku);
    if (existing) {
      existing.qty = Math.min(99, existing.qty + qty);
      existing.price = product.price;
      existing.mrp = product.mrp;
      existing.gstRate = product.gstRate;
    } else {
      cart.push({
        sku: product.sku,
        name: product.name,
        division: product.division,
        brand: product.brand,
        image: product.image,
        price: product.price,
        mrp: product.mrp,
        gstRate: product.gstRate || 18,
        qty: Math.max(1, qty)
      });
    }
    saveCart(cart);
    toast(`Added to cart: ${product.name.slice(0, 36)}`);
  }

  function updateQty(sku, qty) {
    let cart = getCart();
    if (qty <= 0) cart = cart.filter((i) => i.sku !== sku);
    else {
      const item = cart.find((i) => i.sku === sku);
      if (item) item.qty = Math.min(99, qty);
    }
    saveCart(cart);
  }

  function removeFromCart(sku) {
    saveCart(getCart().filter((i) => i.sku !== sku));
  }

  function clearCart() {
    saveCart([]);
  }

  function computeCartTotals(cart) {
    let totalQty = 0;
    let pricedSubtotal = 0;
    let quoteOnlyCount = 0;
    cart.forEach((item) => {
      totalQty += item.qty;
      const p = Number(item.price);
      if (Number.isFinite(p) && p > 0) pricedSubtotal += p * item.qty;
      else quoteOnlyCount += item.qty;
    });
    return { totalQty, pricedSubtotal, quoteOnlyCount };
  }

  function buildWhatsAppOrderUrl(cart, customer = {}, isDealer = false, orderId = '') {
    const number = isDealer ? WA_DEALER : WA_CUSTOMER;
    const { pricedSubtotal, quoteOnlyCount } = computeCartTotals(cart);

    const lines = [
      `Hello Grown Up Systems, I would like to place an order${orderId ? ` (Ref: ${orderId})` : ''}:`
    ];
    if (customer.name) lines.push(`Name: ${customer.name}`);
    if (customer.phone) lines.push(`Phone: ${customer.phone}`);
    if (customer.location) lines.push(`Location: ${customer.location}`);
    lines.push('');

    cart.forEach((item, idx) => {
      const pStr = formatINR(item.price);
      const gst = item.gstRate ? ` (incl. ${item.gstRate}% GST)` : '';
      lines.push(`${idx + 1}. ${item.name} (${item.sku}) × ${item.qty} — ${pStr ? pStr + ' ea' + gst : 'Price on request'}`);
    });

    lines.push('');
    if (pricedSubtotal > 0) lines.push(`Total (Incl. GST): ${formatINR(pricedSubtotal)}`);
    if (quoteOnlyCount > 0) lines.push(`Items Awaiting Final Quote: ${quoteOnlyCount}`);
    if (customer.note) lines.push(`Note: ${customer.note}`);

    return `https://wa.me/${number}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  /* ---------- UI Badges & Rendering ---------- */
  function renderPriceHtml(p) {
    const cur = formatINR(p.price);
    if (!cur) {
      return `<div class="price-block"><span class="price-quote">Price on Request</span></div>`;
    }
    const mrp = formatINR(p.mrp);
    const showMrp = mrp && Number(p.mrp) > Number(p.price);
    const gstLabel = p.gstRate ? `Incl. ${p.gstRate}% GST` : 'Incl. GST';
    return `
      <div class="price-block">
        <span class="price-current">${cur}</span>
        ${showMrp ? `<span class="price-mrp">${mrp}</span>` : ''}
        <span class="price-tax">${escapeHtml(gstLabel)}</span>
      </div>
    `;
  }

  function stockBadgeHtml(p) {
    if (p.availability === 'in-stock') return '<span class="badge badge-ok">In Stock</span>';
    if (p.availability === 'on-order') return '<span class="badge badge-order">On Order</span>';
    return '<span class="badge badge-out">Out of Stock</span>';
  }

  function divBadgeClass(div) {
    if (div === 'energy') return 'badge-energy';
    if (div === 'electricals') return 'badge-electricals';
    return 'badge-it';
  }

  function renderProductCard(p) {
    const discountPct = (Number(p.mrp) > Number(p.price) && Number(p.price) > 0)
      ? Math.round((1 - Number(p.price) / Number(p.mrp)) * 100)
      : 0;
    const isOut = p.availability === 'out-of-stock';

    return `
      <article class="product-card" data-sku="${escapeHtml(p.sku)}">
        <div class="product-card__media">
          <div class="product-card__badges">
            ${stockBadgeHtml(p)}
            ${discountPct >= 5 ? `<span class="badge badge-sale">-${discountPct}%</span>` : ''}
          </div>
          <a href="product.html?id=${encodeURIComponent(p.sku)}">
            <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" ${isOut ? 'style="opacity:0.78;"' : ''}>
          </a>
          <div class="product-card__quickbar">
            <button type="button" class="quickbar-btn" data-add-cart="${escapeHtml(p.sku)}">
              <i class="fas fa-plus"></i> ${isOut ? 'Request Quote' : 'Add to Cart'}
            </button>
            <button type="button" class="quickbar-btn is-icon" data-quick-view="${escapeHtml(p.sku)}" aria-label="Quick view ${escapeHtml(p.name)}">
              <i class="fas fa-eye"></i>
            </button>
          </div>
        </div>
        <div class="product-card__body">
          <div class="product-card__meta">
            <span>${escapeHtml(p.brand)}</span>
            <span>${escapeHtml(p.division === 'it' ? 'IT' : p.division)}</span>
          </div>
          <h3 class="product-card__title">
            <a href="product.html?id=${encodeURIComponent(p.sku)}">${escapeHtml(p.name)}</a>
          </h3>
          <div class="product-card__footer">
            ${renderPriceHtml(p)}
            <button type="button" class="card-add-btn" data-add-cart="${escapeHtml(p.sku)}" aria-label="Add ${escapeHtml(p.name)} to cart">
              <i class="fas fa-plus"></i>
            </button>
          </div>
        </div>
      </article>
    `;
  }

  /* ---------- Cart Drawer ---------- */
  function openCartDrawer() {
    document.getElementById('cartDrawer')?.classList.add('is-open');
    document.getElementById('drawerBackdrop')?.classList.add('is-open');
    document.getElementById('cartDrawer')?.setAttribute('aria-hidden', 'false');
    document.body.classList.add('drawer-open');
    updateCartUI();
  }

  function closeCartDrawer() {
    document.getElementById('cartDrawer')?.classList.remove('is-open');
    document.getElementById('drawerBackdrop')?.classList.remove('is-open');
    document.getElementById('cartDrawer')?.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('drawer-open');
  }

  function updateCartUI() {
    const cart = getCart();
    const { totalQty, pricedSubtotal, quoteOnlyCount } = computeCartTotals(cart);

    const badge = document.getElementById('headerCartBadge');
    if (badge) {
      badge.textContent = totalQty;
      badge.hidden = totalQty === 0;
    }

    const body = document.getElementById('cartDrawerBody');
    const foot = document.getElementById('cartDrawerFoot');
    if (!body || !foot) return;

    if (!cart.length) {
      body.innerHTML = `
        <div class="empty-state">
          <i class="fas fa-shopping-bag" style="font-size:1.8rem; color:var(--ink-400); margin-bottom:0.6rem;"></i>
          <p>Your cart is empty.</p>
          <a href="products.html" class="btn btn-dark btn-sm mt-2">Explore Products</a>
        </div>
      `;
      foot.innerHTML = '';
      return;
    }

    body.innerHTML = cart.map((item) => `
      <div class="drawer-item">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">
        <div>
          <h4><a href="product.html?id=${encodeURIComponent(item.sku)}">${escapeHtml(item.name)}</a></h4>
          <span style="font-size:0.76rem; color:var(--ink-500);">${formatINR(item.price) ? `${formatINR(item.price)} (incl. ${item.gstRate || 18}% GST)` : 'Price on Request'}</span>
          <div class="mt-1" style="display:flex; align-items:center; gap:0.6rem;">
            <div class="qty-ctrl">
              <button type="button" data-qty-step="${escapeHtml(item.sku)}" data-delta="-1" aria-label="Decrease quantity">−</button>
              <span>${item.qty}</span>
              <button type="button" data-qty-step="${escapeHtml(item.sku)}" data-delta="1" aria-label="Increase quantity">+</button>
            </div>
            <button type="button" data-remove-cart="${escapeHtml(item.sku)}" style="background:none;border:0;color:var(--ink-400);cursor:pointer;font-size:0.78rem;">Remove</button>
          </div>
        </div>
        <strong style="font-size:0.86rem;">${formatINR((Number(item.price) || 0) * item.qty) || 'Quote'}</strong>
      </div>
    `).join('');

    foot.innerHTML = `
      ${pricedSubtotal > 0 ? `<div class="summary-row is-total"><span>Total (Incl. GST)</span><span>${formatINR(pricedSubtotal)}</span></div>` : ''}
      ${quoteOnlyCount > 0 ? `<div class="summary-row"><span>Items awaiting quote</span><span>${quoteOnlyCount}</span></div>` : ''}
      <a href="cart.html" class="btn btn-dark btn-block">Proceed to Checkout</a>
      <button type="button" class="btn btn-whatsapp btn-block" id="drawerQuickWaBtn">
        <i class="fab fa-whatsapp"></i> Quick Order on WhatsApp
      </button>
    `;

    document.getElementById('drawerQuickWaBtn')?.addEventListener('click', () => {
      const ord = recordOrder(cart, {}, false);
      toast(`Order saved (${ord.id})`);
      window.open(buildWhatsAppOrderUrl(cart, {}, false, ord.id), '_blank', 'noopener');
    });
  }

  /* ---------- Quick View Modal ---------- */
  async function openQuickView(sku) {
    const modal = document.getElementById('quickViewModal');
    const card = document.getElementById('quickViewCard');
    if (!modal || !card) return;

    const catalog = await loadCatalog();
    const p = catalog.products.find((x) => x.sku === sku);
    if (!p) return;

    const waMsg = `Hello Grown Up Systems, I am enquiring about:\n${p.name} (${p.sku})\nPrice shown: ${formatINR(p.price) ? formatINR(p.price) + ' (incl. ' + p.gstRate + '% GST)' : 'Price on request'}`;

    card.innerHTML = `
      <button type="button" class="icon-close modal-card__close" id="closeQuickViewBtn" aria-label="Close quick view">&times;</button>
      <div class="modal-card__media">
        <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}">
      </div>
      <div class="modal-card__body">
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <span class="badge ${divBadgeClass(p.division)}">${escapeHtml(p.divisionName)}</span>
          ${stockBadgeHtml(p)}
        </div>
        <h2 style="font-size:1.35rem; margin-bottom:0;">${escapeHtml(p.name)}</h2>
        <p class="text-muted" style="font-size:0.84rem; margin:0;">Brand: <strong>${escapeHtml(p.brand)}</strong> · SKU: ${escapeHtml(p.sku)}</p>
        <div style="padding:0.5rem 0;">${renderPriceHtml(p)}</div>
        ${p.onOrderNote ? `<div class="callout callout-warn"><i class="fas fa-info-circle"></i><span>${escapeHtml(p.onOrderNote)}</span></div>` : ''}
        <div style="display:flex; flex-direction:column; gap:0.55rem; margin-top:auto;">
          <button type="button" class="btn btn-dark btn-block" data-add-cart="${escapeHtml(p.sku)}">
            <i class="fas fa-shopping-bag"></i> ${p.availability === 'out-of-stock' ? 'Add to Quote Request' : 'Add to Cart'}
          </button>
          <a href="https://wa.me/${WA_CUSTOMER}?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-block">
            <i class="fab fa-whatsapp"></i> Ask on WhatsApp
          </a>
          <a href="product.html?id=${encodeURIComponent(p.sku)}" class="btn btn-outline btn-block btn-sm">View Full Details</a>
        </div>
      </div>
    `;

    modal.hidden = false;
    document.body.classList.add('modal-open');
    document.getElementById('closeQuickViewBtn')?.addEventListener('click', closeQuickView);
  }

  function closeQuickView() {
    const modal = document.getElementById('quickViewModal');
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
  }

  /* ---------- Global Header Search ---------- */
  function bindGlobalSearch() {
    const input = document.getElementById('globalSearchInput');
    const pop = document.getElementById('globalSearchPop');
    if (!input || !pop || input.dataset.bound === 'true') return;
    input.dataset.bound = 'true';

    let timer = null;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim().toLowerCase();
      if (q.length < 2) { pop.hidden = true; return; }
      timer = setTimeout(async () => {
        const catalog = await loadCatalog();
        const hits = catalog.products
          .filter((p) => `${p.name} ${p.brand} ${p.categoryName} ${p.sku}`.toLowerCase().includes(q))
          .slice(0, 7);

        if (!hits.length) {
          pop.innerHTML = `<p class="text-muted" style="padding:0.75rem; font-size:0.82rem; margin:0;">No matches for “${escapeHtml(input.value)}”.</p>`;
        } else {
          pop.innerHTML = hits.map((p) => `
            <a href="product.html?id=${encodeURIComponent(p.sku)}" class="search-hit">
              <img src="${escapeHtml(p.image)}" alt="">
              <div>
                <strong>${escapeHtml(p.name)}</strong>
                <span>${escapeHtml(p.brand)} · ${p.availability === 'in-stock' ? 'In Stock' : (p.availability === 'on-order' ? 'On Order' : 'Out of Stock')}</span>
              </div>
              <span style="font-weight:700; color:var(--ink-900);">${formatINR(p.price) || 'Quote'}</span>
            </a>
          `).join('') + `<a href="products.html?q=${encodeURIComponent(input.value.trim())}" class="btn btn-outline btn-sm btn-block mt-1">View all matches →</a>`;
        }
        pop.hidden = false;
      }, 150);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && input.value.trim()) {
        window.location.href = `products.html?q=${encodeURIComponent(input.value.trim())}`;
      }
    });

    document.addEventListener('click', (e) => {
      if (!pop.contains(e.target) && e.target !== input) pop.hidden = true;
    });
  }

  function bindGlobalUI() {
    updateCartUI();
    bindGlobalSearch();

    const header = document.getElementById('siteHeader');
    if (header && !header.dataset.scrollBound) {
      header.dataset.scrollBound = 'true';
      window.addEventListener('scroll', () => header.classList.toggle('scrolled', window.scrollY > 18), { passive: true });
    }

    const navToggle = document.getElementById('navToggle');
    const mainNav = document.getElementById('mainNav');
    if (navToggle && mainNav && !navToggle.dataset.bound) {
      navToggle.dataset.bound = 'true';
      navToggle.addEventListener('click', () => {
        const open = mainNav.classList.toggle('is-open');
        navToggle.setAttribute('aria-expanded', String(open));
        document.body.classList.toggle('nav-open', open);
      });
    }

    document.getElementById('openCartBtn')?.addEventListener('click', openCartDrawer);
    document.getElementById('closeCartBtn')?.addEventListener('click', closeCartDrawer);
    document.getElementById('drawerBackdrop')?.addEventListener('click', closeCartDrawer);
    document.getElementById('quickViewModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'quickViewModal') closeQuickView();
    });
  }

  document.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-add-cart]');
    if (addBtn) { e.preventDefault(); addToCart(addBtn.dataset.addCart, 1); return; }
    const qvBtn = e.target.closest('[data-quick-view]');
    if (qvBtn) { e.preventDefault(); openQuickView(qvBtn.dataset.quickView); return; }
    const stepBtn = e.target.closest('[data-qty-step]');
    if (stepBtn) {
      const sku = stepBtn.dataset.qtyStep;
      const item = getCart().find((i) => i.sku === sku);
      if (item) updateQty(sku, item.qty + Number(stepBtn.dataset.delta));
      return;
    }
    const rmBtn = e.target.closest('[data-remove-cart]');
    if (rmBtn) removeFromCart(rmBtn.dataset.removeCart);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeCartDrawer(); closeQuickView(); }
  });

  document.addEventListener('partialsLoaded', bindGlobalUI);

  window.GUS = {
    loadCatalog,
    invalidateCatalogCache,
    getOverrides,
    saveOverrides,
    getOrders,
    saveOrders,
    recordOrder,
    getCart,
    addToCart,
    updateQty,
    removeFromCart,
    clearCart,
    computeCartTotals,
    buildWhatsAppOrderUrl,
    renderProductCard,
    renderPriceHtml,
    stockBadgeHtml,
    formatINR,
    escapeHtml,
    divBadgeClass,
    toast,
    openCartDrawer,
    openQuickView,
    OVERRIDES_KEY,
    ORDERS_KEY,
    WA_CUSTOMER,
    WA_DEALER
  };
})();
