/* ==========================================================================
   Grown Up Systems — cart.js
   Full Cart & Quote Checkout page with customer/dealer WhatsApp routing.
   ========================================================================== */

(function () {
  'use strict';

  function render() {
    const list = document.getElementById('cartPageList');
    const summary = document.getElementById('cartPageSummary');
    if (!list || !summary || !window.GUS) return;

    const { getCart, computeCartTotals, formatINR, escapeHtml, buildWhatsAppOrderUrl, clearCart } = window.GUS;
    const cart = getCart();

    if (!cart.length) {
      list.innerHTML = `
        <div class="empty-state">
          <i class="fas fa-shopping-bag" style="font-size:2rem; color:var(--ink-400); margin-bottom:0.75rem;"></i>
          <h3>Your cart is empty</h3>
          <p>Browse Energy, Electricals, or IT products to build your order or quote request.</p>
          <a href="products.html" class="btn btn-dark mt-2">Explore All Products</a>
        </div>
      `;
      summary.innerHTML = '<p class="text-muted">Add products to see your order summary.</p>';
      return;
    }

    list.innerHTML = cart.map((item) => `
      <div class="drawer-item" style="grid-template-columns:82px 1fr auto;">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" style="width:82px; height:82px;">
        <div>
          <span class="badge ${window.GUS.divBadgeClass(item.division)}">${escapeHtml(item.division)}</span>
          <h4 class="mt-1" style="font-size:0.95rem;"><a href="product.html?id=${encodeURIComponent(item.sku)}">${escapeHtml(item.name)}</a></h4>
          <span style="font-size:0.78rem; color:var(--ink-500);">SKU: ${escapeHtml(item.sku)} · ${formatINR(item.price) || 'Price on Request'}</span>
          <div class="mt-1" style="display:flex; align-items:center; gap:0.75rem;">
            <div class="qty-ctrl">
              <button type="button" data-qty-step="${escapeHtml(item.sku)}" data-delta="-1">−</button>
              <span>${item.qty}</span>
              <button type="button" data-qty-step="${escapeHtml(item.sku)}" data-delta="1">+</button>
            </div>
            <button type="button" data-remove-cart="${escapeHtml(item.sku)}" style="background:none; border:0; color:var(--err); cursor:pointer; font-size:0.8rem; font-weight:600;">Remove</button>
          </div>
        </div>
        <strong style="font-family:var(--font-display);">${formatINR((Number(item.price) || 0) * item.qty) || 'Quote'}</strong>
      </div>
    `).join('') + `
      <div class="mt-2" style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem;">
        <a href="products.html" class="btn btn-outline btn-sm">← Continue Shopping</a>
        <button type="button" id="clearCartBtn" class="btn btn-outline btn-sm">Clear Cart</button>
      </div>
    `;

    document.getElementById('clearCartBtn')?.addEventListener('click', clearCart);

    const { totalQty, pricedSubtotal, quoteOnlyCount } = computeCartTotals(cart);
    summary.innerHTML = `
      <h3>Order / Quote Summary</h3>
      <div class="summary-row mt-2"><span>Total Units</span><strong>${totalQty}</strong></div>
      <div class="summary-row mt-1"><span>Priced Subtotal</span><strong>${pricedSubtotal > 0 ? formatINR(pricedSubtotal) : '—'}</strong></div>
      <div class="summary-row mt-1"><span>Items Awaiting Quote</span><strong>${quoteOnlyCount}</strong></div>

      <div style="margin-top:1.25rem; display:flex; flex-direction:column; gap:0.75rem;">
        <div class="field"><label for="coName">Your Name</label><input id="coName" placeholder="e.g. Rajesh Kumar"></div>
        <div class="field"><label for="coPhone">Phone / WhatsApp</label><input id="coPhone" placeholder="+91 ..."></div>
        <div class="field"><label for="coLocation">Town / District</label><input id="coLocation" placeholder="e.g. Kottakkal, Malappuram"></div>
        <div class="field"><label for="coNote">Delivery / Installation Note</label><textarea id="coNote" rows="2" placeholder="Optional note or dealer requirement"></textarea></div>
      </div>

      <div style="display:flex; flex-direction:column; gap:0.55rem; margin-top:1.2rem;">
        <button type="button" id="sendCustomerWa" class="btn btn-whatsapp btn-block">
          <i class="fab fa-whatsapp"></i> Checkout / Quote on WhatsApp
        </button>
        <button type="button" id="sendDealerWa" class="btn btn-dark btn-block">
          <i class="fas fa-truck"></i> Send to Dealer Bulk Desk
        </button>
      </div>
      <p class="text-muted mt-2" style="font-size:0.76rem;">Final billing, GST, and delivery/installation charges are confirmed directly on WhatsApp by our Kottakkal team.</p>
    `;

    function getCustomer() {
      return {
        name: document.getElementById('coName')?.value.trim(),
        phone: document.getElementById('coPhone')?.value.trim(),
        location: document.getElementById('coLocation')?.value.trim(),
        note: document.getElementById('coNote')?.value.trim()
      };
    }

    document.getElementById('sendCustomerWa')?.addEventListener('click', () => {
      window.open(buildWhatsAppOrderUrl(cart, getCustomer(), false), '_blank', 'noopener');
    });
    document.getElementById('sendDealerWa')?.addEventListener('click', () => {
      window.open(buildWhatsAppOrderUrl(cart, getCustomer(), true), '_blank', 'noopener');
    });
  }

  document.addEventListener('DOMContentLoaded', render);
  document.addEventListener('cartUpdated', render);
})();
