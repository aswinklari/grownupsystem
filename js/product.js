/* ==========================================================================
   Grown Up Systems — product.js
   Dynamic product detail page (?id=SKU) with GST-inclusive pricing, stock
   status badge, qty stepper, WhatsApp enquiry, and related products.
   ========================================================================== */

(function () {
  'use strict';

  async function init() {
    const container = document.getElementById('pdpRoot');
    if (!container || !window.GUS) return;

    const { loadCatalog, renderPriceHtml, renderProductCard, stockBadgeHtml, formatINR, addToCart, escapeHtml, divBadgeClass, WA_CUSTOMER } = window.GUS;
    const sku = new URLSearchParams(window.location.search).get('id');

    if (!sku) {
      container.innerHTML = '<div class="empty-state"><h2>Product not specified</h2><a href="products.html" class="btn btn-dark mt-2">Explore Catalog</a></div>';
      return;
    }

    try {
      const catalog = await loadCatalog();
      const p = catalog.products.find((x) => x.sku === sku);
      if (!p) {
        container.innerHTML = '<div class="empty-state"><h2>Product not found</h2><a href="products.html" class="btn btn-dark mt-2">Explore Catalog</a></div>';
        return;
      }

      document.title = `${p.name} | ${p.divisionName} — Grown Up Systems`;
      const waMsg = `Hello Grown Up Systems, I am enquiring about:\n${p.name} (SKU: ${p.sku})\nPrice shown: ${formatINR(p.price) ? formatINR(p.price) + ' (incl. ' + p.gstRate + '% GST)' : 'Price on request'}`;
      const stockText = p.availability === 'in-stock'
        ? 'In Stock at Kottakkal'
        : (p.availability === 'on-order' ? 'Arranged on Customer Order' : 'Currently Out of Stock (Confirm restock on WhatsApp)');

      container.innerHTML = `
        <nav style="font-size:0.82rem; color:var(--ink-500); margin-bottom:1.25rem;" aria-label="Breadcrumb">
          <a href="index.html">Home</a> /
          <a href="${escapeHtml(p.division)}.html">${escapeHtml(p.divisionName)}</a> /
          <a href="${escapeHtml(p.division)}.html?category=${encodeURIComponent(p.category)}">${escapeHtml(p.categoryName)}</a> /
          <span style="color:var(--ink-900);">${escapeHtml(p.name)}</span>
        </nav>

        <div class="pdp-grid">
          <div class="pdp-media">
            <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}">
          </div>

          <div style="display:flex; flex-direction:column; gap:1rem;">
            <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
              <span class="badge ${divBadgeClass(p.division)}">${escapeHtml(p.divisionName)}</span>
              ${stockBadgeHtml(p)}
            </div>

            <h1 style="font-size:clamp(1.55rem, 3vw, 2.2rem); margin:0;">${escapeHtml(p.name)}</h1>
            <p class="text-muted" style="margin:0; font-size:0.9rem;">Brand: <strong>${escapeHtml(p.brand)}</strong> · SKU: <code>${escapeHtml(p.sku)}</code></p>

            <div style="padding:0.75rem 0; border-block:1px solid var(--border);">${renderPriceHtml(p)}</div>

            ${p.onOrderNote ? `<div class="callout callout-warn"><i class="fas fa-info-circle"></i><span>${escapeHtml(p.onOrderNote)}</span></div>` : ''}

            <div style="display:flex; align-items:center; gap:0.85rem; flex-wrap:wrap;">
              <div class="qty-ctrl" style="height:44px;">
                <button type="button" id="pdpMinus" style="width:38px; height:42px;">−</button>
                <span id="pdpQty" style="min-width:34px; font-size:0.95rem;">1</span>
                <button type="button" id="pdpPlus" style="width:38px; height:42px;">+</button>
              </div>
              <button type="button" id="pdpAddBtn" class="btn btn-dark btn-lg" style="flex:1;">
                <i class="fas fa-shopping-bag"></i> ${p.availability === 'out-of-stock' ? 'Add to Quote Request' : 'Add to Cart'}
              </button>
            </div>

            <a href="https://wa.me/${WA_CUSTOMER}?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-lg btn-block">
              <i class="fab fa-whatsapp"></i> Confirm Availability on WhatsApp
            </a>

            <table class="pdp-specs" aria-label="Product details">
              <tr><td>Division</td><td>${escapeHtml(p.divisionName)}</td></tr>
              <tr><td>Category</td><td>${escapeHtml(p.categoryName)}</td></tr>
              <tr><td>Brand</td><td>${escapeHtml(p.brand)}</td></tr>
              <tr><td>GST Slab</td><td>${p.gstRate || 18}% GST (included in price)</td></tr>
              ${p.hsn ? `<tr><td>HSN Code</td><td>${escapeHtml(p.hsn)}</td></tr>` : ''}
              <tr><td>Stock Status</td><td>${escapeHtml(stockText)}</td></tr>
              <tr><td>Sales &amp; Service</td><td>Sales across Kerala · Service in Malappuram</td></tr>
            </table>
          </div>
        </div>
      `;

      let qty = 1;
      document.getElementById('pdpMinus')?.addEventListener('click', () => {
        qty = Math.max(1, qty - 1);
        document.getElementById('pdpQty').textContent = qty;
      });
      document.getElementById('pdpPlus')?.addEventListener('click', () => {
        qty = Math.min(99, qty + 1);
        document.getElementById('pdpQty').textContent = qty;
      });
      document.getElementById('pdpAddBtn')?.addEventListener('click', () => addToCart(p.sku, qty));

      const relGrid = document.getElementById('relatedProductsGrid');
      if (relGrid) {
        const related = catalog.products
          .filter((x) => x.division === p.division && x.category === p.category && x.sku !== p.sku)
          .slice(0, 4);
        relGrid.innerHTML = related.map(renderProductCard).join('');
      }
    } catch (err) {
      console.error(err);
      container.innerHTML = '<div class="empty-state">Unable to load product details.</div>';
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
