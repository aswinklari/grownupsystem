/* ==========================================================================
   Grown Up Systems — admin.js
   ADMIN/ADMIN Login Gate + 4-tab Management Workspace:
   1. Customer Purchases / Orders (status updates + CSV export)
   2. Price & Stock Editor (Base Rate Excl. GST, GST %, Incl. GST auto-calc,
      MRP, Stock Qty, In Stock / Out of Stock / On Order, Featured)
   3. Upload Prices & Stock Sheet (Excel .xlsx / CSV / JSON)
   4. Goods & Services Report (SAC 99xxxx removed + duplicates ignored)
   ========================================================================== */

(function () {
  'use strict';

  const SESSION_KEY = 'gus_admin_session_v1';
  const PAGE_SIZE = 28;
  let catalog = null;
  let overrides = {};
  let pendingMatches = null;
  let editState = { div: 'all', stock: 'all', priced: 'all', q: '', page: 1 };

  function escapeHtml(s) { return window.GUS.escapeHtml(s); }
  function normName(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }

  /* ---------- Login Gate ---------- */
  function isAuthed() {
    return sessionStorage.getItem(SESSION_KEY) === 'true';
  }

  function showDashboard() {
    document.getElementById('adminLoginView').hidden = true;
    document.getElementById('adminApp').hidden = false;
    bootWorkspace();
  }

  function showLogin() {
    document.getElementById('adminLoginView').hidden = false;
    document.getElementById('adminApp').hidden = true;
  }

  function refreshStats() {
    if (!catalog) return;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('statTotal', catalog.products.length.toLocaleString('en-IN'));
    set('statInStock', catalog.products.filter((p) => p.availability === 'in-stock').length.toLocaleString('en-IN'));
    set('statOutStock', catalog.products.filter((p) => p.availability === 'out-of-stock').length.toLocaleString('en-IN'));
    set('statOrders', window.GUS.getOrders().length.toLocaleString('en-IN'));
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function escCsv(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  /* ---------- Tab 1: Customer Purchases / Orders ---------- */
  function renderOrders() {
    const wrap = document.getElementById('adminOrdersWrap');
    if (!wrap) return;
    const orders = window.GUS.getOrders();
    refreshStats();

    if (!orders.length) {
      wrap.innerHTML = `<div class="empty-state"><i class="fas fa-receipt" style="font-size:1.8rem; color:var(--ink-400); margin-bottom:0.6rem;"></i><p>No customer purchases recorded in this browser yet.</p><span style="font-size:0.82rem;">Orders placed via Cart → WhatsApp Checkout appear here automatically.</span></div>`;
      return;
    }

    const statuses = ['Pending', 'Confirmed', 'Dispatched', 'Delivered', 'Cancelled'];
    wrap.innerHTML = `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Total (Incl. GST)</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${orders.map((o, idx) => `
              <tr>
                <td><code style="font-size:0.75rem;">${escapeHtml(o.id)}</code><br><span class="badge ${o.channel.includes('Dealer') ? 'badge-dark' : 'badge-energy'}" style="margin-top:4px;">${escapeHtml(o.channel)}</span></td>
                <td style="font-size:0.78rem; white-space:nowrap;">${escapeHtml(new Date(o.createdAt).toLocaleString('en-IN'))}</td>
                <td><strong>${escapeHtml(o.customerName)}</strong><br><span style="font-size:0.75rem; color:var(--ink-500);">${escapeHtml(o.phone)}${o.location ? ' · ' + escapeHtml(o.location) : ''}</span></td>
                <td style="font-size:0.78rem;">${o.items.map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join('<br>')}</td>
                <td><strong>${window.GUS.formatINR(o.subtotalInclTax) || 'Quote'}</strong>${o.quoteOnlyCount ? `<br><span style="font-size:0.72rem; color:var(--warn);">+${o.quoteOnlyCount} quote item(s)</span>` : ''}</td>
                <td>
                  <select data-order-status="${idx}">
                    ${statuses.map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                </td>
                <td><button type="button" class="btn btn-outline btn-sm" data-del-order="${idx}" aria-label="Delete order"><i class="fas fa-trash"></i></button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    wrap.querySelectorAll('[data-order-status]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const list = window.GUS.getOrders();
        list[Number(sel.dataset.orderStatus)].status = sel.value;
        window.GUS.saveOrders(list);
        window.GUS.toast(`Order status updated to ${sel.value}`);
      });
    });

    wrap.querySelectorAll('[data-del-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const list = window.GUS.getOrders();
        list.splice(Number(btn.dataset.delOrder), 1);
        window.GUS.saveOrders(list);
        renderOrders();
      });
    });
  }

  function exportOrdersCsv() {
    const orders = window.GUS.getOrders();
    if (!orders.length) { window.GUS.toast('No orders to export yet.'); return; }
    const headers = ['order_id', 'date', 'channel', 'customer', 'phone', 'location', 'items', 'total_incl_gst', 'status'];
    const rows = [
      headers.join(','),
      ...orders.map((o) => [
        o.id, o.createdAt, o.channel, o.customerName, o.phone, o.location,
        o.items.map((i) => `${i.name} (${i.sku}) x${i.qty}`).join(' | '),
        o.subtotalInclTax, o.status
      ].map(escCsv).join(','))
    ];
    downloadFile(rows.join('\n'), 'grownup-customer-orders.csv', 'text/csv;charset=utf-8');
  }

  /* ---------- Tab 2: Price & Stock Editor ---------- */
  function renderEditorTable() {
    const tbody = document.getElementById('adminEditorBody');
    const pager = document.getElementById('adminEditorPager');
    if (!tbody || !catalog) return;

    const q = editState.q.toLowerCase();
    const list = catalog.products.filter((p) => {
      if (editState.div !== 'all' && p.division !== editState.div) return false;
      if (editState.stock !== 'all' && p.availability !== editState.stock) return false;
      if (editState.priced === 'priced' && !(Number(p.price) > 0)) return false;
      if (editState.priced === 'unpriced' && Number(p.price) > 0) return false;
      if (q && !`${p.name} ${p.sku} ${p.brand} ${p.hsn || ''} ${p.categoryName}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (editState.page > totalPages) editState.page = totalPages;
    const slice = list.slice((editState.page - 1) * PAGE_SIZE, editState.page * PAGE_SIZE);

    tbody.innerHTML = slice.map((p) => `
      <tr data-row-sku="${escapeHtml(p.sku)}">
        <td><code style="font-size:0.72rem;">${escapeHtml(p.sku)}</code></td>
        <td><strong>${escapeHtml(p.name)}</strong><br><span style="font-size:0.72rem; color:var(--ink-500);">${escapeHtml(p.brand)} · ${escapeHtml(p.categoryName)}${p.hsn ? ` · HSN ${escapeHtml(p.hsn)}` : ''}</span></td>
        <td><input type="number" min="0" step="0.01" value="${p.baseRate ?? ''}" placeholder="Excl." data-edit="baseRate" style="width:94px;"></td>
        <td>
          <select data-edit="gstRate" style="width:74px;">
            ${[5, 12, 18, 28].map((r) => `<option value="${r}" ${Number(p.gstRate || 18) === r ? 'selected' : ''}>${r}%</option>`).join('')}
          </select>
        </td>
        <td><input type="number" min="0" step="1" value="${p.price ?? ''}" placeholder="Incl." data-edit="price" style="width:94px; font-weight:700;"></td>
        <td><input type="number" min="0" step="1" value="${p.stockQty ?? 0}" data-edit="stockQty" style="width:74px;"></td>
        <td>
          <select data-edit="availability" style="width:118px;">
            <option value="in-stock" ${p.availability === 'in-stock' ? 'selected' : ''}>In Stock</option>
            <option value="out-of-stock" ${p.availability === 'out-of-stock' ? 'selected' : ''}>Out of Stock</option>
            <option value="on-order" ${p.availability === 'on-order' ? 'selected' : ''}>On Order</option>
          </select>
        </td>
        <td style="text-align:center;"><input type="checkbox" data-edit="featured" ${p.featured ? 'checked' : ''} aria-label="Featured"></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr').forEach((tr) => {
      const sku = tr.dataset.rowSku;
      const prod = catalog.products.find((x) => x.sku === sku);
      const baseEl = tr.querySelector('[data-edit="baseRate"]');
      const gstEl = tr.querySelector('[data-edit="gstRate"]');
      const priceEl = tr.querySelector('[data-edit="price"]');
      const qtyEl = tr.querySelector('[data-edit="stockQty"]');
      const availEl = tr.querySelector('[data-edit="availability"]');

      function savePatch(patch) {
        Object.assign(prod, patch);
        overrides[sku] = { ...(overrides[sku] || {}), ...patch };
        window.GUS.saveOverrides(overrides);
        refreshStats();
      }

      baseEl?.addEventListener('change', () => {
        const b = Number(baseEl.value);
        const gst = Number(gstEl.value) || 18;
        if (baseEl.value !== '' && Number.isFinite(b) && b > 0) {
          const incl = Math.round(b * (1 + gst / 100));
          priceEl.value = incl;
          savePatch({ baseRate: Number(b.toFixed(2)), gstRate: gst, price: incl });
        } else {
          priceEl.value = '';
          savePatch({ baseRate: null, price: null });
        }
      });

      gstEl?.addEventListener('change', () => {
        const gst = Number(gstEl.value) || 18;
        const b = Number(prod.baseRate);
        if (Number.isFinite(b) && b > 0) {
          const incl = Math.round(b * (1 + gst / 100));
          priceEl.value = incl;
          savePatch({ gstRate: gst, price: incl });
        } else {
          savePatch({ gstRate: gst });
        }
      });

      priceEl?.addEventListener('change', () => {
        const pr = Number(priceEl.value);
        const gst = Number(gstEl.value) || 18;
        if (priceEl.value !== '' && Number.isFinite(pr) && pr > 0) {
          const b = Number((pr / (1 + gst / 100)).toFixed(2));
          baseEl.value = b;
          savePatch({ price: Math.round(pr), baseRate: b, gstRate: gst });
        } else {
          savePatch({ price: null });
        }
      });

      qtyEl?.addEventListener('change', () => {
        const qn = Math.max(0, Math.round(Number(qtyEl.value) || 0));
        qtyEl.value = qn;
        const nextAvail = prod.availability === 'on-order' ? 'on-order' : (qn > 0 ? 'in-stock' : 'out-of-stock');
        availEl.value = nextAvail;
        savePatch({ stockQty: qn, availability: nextAvail });
      });

      availEl?.addEventListener('change', () => savePatch({ availability: availEl.value }));
      tr.querySelector('[data-edit="featured"]')?.addEventListener('change', (e) => savePatch({ featured: e.target.checked }));
    });

    if (pager) {
      pager.innerHTML = totalPages <= 1 ? '' : `
        <button type="button" class="page-btn" ${editState.page <= 1 ? 'disabled' : ''} id="admPrev">← Prev</button>
        <span style="font-size:0.84rem; font-weight:600;">Page ${editState.page} of ${totalPages} (${list.length} items)</span>
        <button type="button" class="page-btn" ${editState.page >= totalPages ? 'disabled' : ''} id="admNext">Next →</button>
      `;
      document.getElementById('admPrev')?.addEventListener('click', () => { editState.page--; renderEditorTable(); });
      document.getElementById('admNext')?.addEventListener('click', () => { editState.page++; renderEditorTable(); });
    }
  }

  /* ---------- Tab 3: CSV/Excel/JSON Upload ---------- */
  function parseCsvLine(line) {
    const out = []; let cur = ''; let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = !inQ;
      else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }

  function parseCsv(text) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim());
    if (!lines.length) return [];
    const headers = parseCsvLine(lines[0]);
    return lines.slice(1).map((line) => {
      const vals = parseCsvLine(line);
      const obj = {};
      headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
      return obj;
    });
  }

  function pickCol(row, cands) {
    const keys = Object.keys(row);
    for (const c of cands) {
      const f = keys.find((k) => k.trim().toLowerCase() === c);
      if (f !== undefined) return row[f];
    }
    for (const c of cands) {
      const f = keys.find((k) => k.trim().toLowerCase().includes(c));
      if (f !== undefined) return row[f];
    }
    return undefined;
  }

  function toNum(v) {
    if (v === undefined || v === null || String(v).trim() === '') return undefined;
    const n = Number(String(v).replace(/[₹,\s%]/g, ''));
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  }

  function processUploadedRows(rows) {
    const bySku = new Map(catalog.products.map((p) => [p.sku.toUpperCase(), p]));
    const byName = new Map(catalog.products.map((p) => [normName(p.name), p]));
    const matched = {}; let dups = 0; let unmatched = 0;
    const seen = new Set();

    rows.forEach((row) => {
      const skuRaw = String(pickCol(row, ['sku', 'id', 'product id', 'code']) || '').trim().toUpperCase();
      const nameRaw = String(pickCol(row, ['name', 'product', 'particulars', 'title', 'item']) || '').trim();
      const product = (skuRaw && bySku.get(skuRaw)) || (nameRaw && byName.get(normName(nameRaw)));
      if (!product) { unmatched++; return; }
      if (seen.has(product.sku)) { dups++; return; }
      seen.add(product.sku);

      const gst = toNum(pickCol(row, ['gstrate', 'gst', 'tax'])) ?? product.gstRate ?? 18;
      const baseRate = toNum(pickCol(row, ['baserate', 'base rate', 'excl', 'rate']));
      const inclPrice = toNum(pickCol(row, ['price', 'selling price', 'incl']));
      const mrp = toNum(pickCol(row, ['mrp', 'list price']));
      const qty = toNum(pickCol(row, ['stockqty', 'qty', 'quantity', 'stock']));
      const availRaw = String(pickCol(row, ['availability', 'status']) || '').trim().toLowerCase();
      const featRaw = String(pickCol(row, ['featured']) || '').trim().toLowerCase();

      const patch = {};
      if (gst !== undefined) patch.gstRate = gst;
      if (inclPrice !== undefined && inclPrice > 0) {
        patch.price = Math.round(inclPrice);
        patch.baseRate = Number((inclPrice / (1 + gst / 100)).toFixed(2));
      } else if (baseRate !== undefined && baseRate > 0) {
        patch.baseRate = Number(baseRate.toFixed(2));
        patch.price = Math.round(baseRate * (1 + gst / 100));
      }
      if (mrp !== undefined) patch.mrp = mrp > 0 ? Math.round(mrp) : null;
      if (qty !== undefined) {
        patch.stockQty = Math.round(qty);
        if (!availRaw) patch.availability = qty > 0 ? 'in-stock' : 'out-of-stock';
      }
      if (availRaw.includes('order')) patch.availability = 'on-order';
      else if (availRaw.includes('out') || availRaw.includes('off')) patch.availability = 'out-of-stock';
      else if (availRaw.includes('in')) patch.availability = 'in-stock';
      if (featRaw === 'true' || featRaw === 'yes' || featRaw === '1') patch.featured = true;
      else if (featRaw === 'false' || featRaw === 'no' || featRaw === '0') patch.featured = false;

      if (Object.keys(patch).length) matched[product.sku] = patch;
    });

    pendingMatches = matched;
    const preview = document.getElementById('uploadPreview');
    const count = Object.keys(matched).length;
    preview.hidden = false;
    preview.innerHTML = `
      <div class="callout ${count ? '' : 'callout-warn'} mt-2">
        <i class="fas fa-check-circle"></i>
        <div>
          <strong>${count} products matched</strong> (${dups} duplicates ignored · ${unmatched} unmatched skipped).
          ${count ? `<div class="mt-2" style="display:flex; gap:0.5rem;">
            <button type="button" class="btn btn-dark btn-sm" id="applyUploadBtn">Apply ${count} Updates Live</button>
            <button type="button" class="btn btn-outline btn-sm" id="cancelUploadBtn">Cancel</button>
          </div>` : ''}
        </div>
      </div>
    `;
    document.getElementById('cancelUploadBtn')?.addEventListener('click', () => { pendingMatches = null; preview.hidden = true; });
    document.getElementById('applyUploadBtn')?.addEventListener('click', async () => {
      Object.entries(pendingMatches).forEach(([sku, patch]) => {
        overrides[sku] = { ...(overrides[sku] || {}), ...patch };
      });
      window.GUS.saveOverrides(overrides);
      window.GUS.invalidateCatalogCache();
      catalog = await window.GUS.loadCatalog();
      refreshStats();
      renderEditorTable();
      preview.innerHTML = `<div class="callout mt-2"><i class="fas fa-check"></i><span>Applied ${count} updates! Click <strong>Export prices.json</strong> to publish permanently for all visitors.</span></div>`;
      window.GUS.toast(`Updated ${count} products!`);
    });
  }

  async function handleFile(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    try {
      if (ext === 'json') {
        const data = JSON.parse(await file.text());
        processUploadedRows(data.prices ? Object.entries(data.prices).map(([sku, val]) => ({ sku, ...val })) : data);
      } else if (ext === 'csv') {
        processUploadedRows(parseCsv(await file.text()));
      } else if (ext === 'xlsx' || ext === 'xls') {
        if (!window.XLSX) { window.GUS.toast('Please save spreadsheet as CSV and upload.'); return; }
        const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
        processUploadedRows(window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }));
      } else {
        window.GUS.toast('Unsupported file type. Upload .xlsx, .csv, or .json.');
      }
    } catch {
      window.GUS.toast('Could not parse file.');
    }
  }

  function downloadTemplateCsv() {
    const headers = ['sku', 'name', 'division', 'hsn', 'baseRate', 'gstRate', 'price', 'mrp', 'stockQty', 'availability', 'featured'];
    const rows = [
      headers.join(','),
      ...catalog.products.map((p) => [
        p.sku, p.name, p.division, p.hsn || '', p.baseRate ?? '', p.gstRate ?? 18,
        p.price ?? '', p.mrp ?? '', p.stockQty ?? 0, p.availability, p.featured ? 'true' : 'false'
      ].map(escCsv).join(','))
    ];
    downloadFile(rows.join('\n'), 'grownup-prices-and-stock-template.csv', 'text/csv;charset=utf-8');
  }

  function exportPricesJson() {
    const out = {};
    catalog.products.forEach((p) => {
      out[p.sku] = {
        baseRate: p.baseRate ?? null,
        gstRate: p.gstRate ?? 18,
        price: p.price ?? null,
        mrp: p.mrp ?? null,
        stockQty: p.stockQty ?? 0,
        availability: p.availability,
        featured: Boolean(p.featured)
      };
    });
    downloadFile(JSON.stringify({ updatedAt: new Date().toISOString(), prices: out }, null, 2), 'prices.json', 'application/json;charset=utf-8');
    window.GUS.toast('Exported prices.json!');
  }

  /* ---------- Tab 4: Goods & Services Report ---------- */
  async function loadDedupReport() {
    const el = document.getElementById('dedupReportContent');
    if (!el) return;
    try {
      const rep = await (await fetch('data/dedup-report.json')).json();
      el.innerHTML = `
        <div class="callout mb-0">
          <i class="fas fa-filter"></i>
          <div>
            Processed <strong>${rep.summary.rawRows}</strong> stock rows →
            <strong>${rep.summary.uniqueProducts}</strong> goods products kept
            (<strong>${rep.summary.inStock}</strong> In Stock · <strong>${rep.summary.outOfStock}</strong> Out of Stock · <strong>${rep.summary.onOrder}</strong> On Order),
            <strong>${rep.summary.servicesRemoved}</strong> Service/SAC 99xxxx rows removed,
            <strong>${rep.summary.duplicatesIgnored}</strong> duplicate stocks ignored,
            <strong>${rep.summary.noiseFiltered}</strong> internal hardware/other rows filtered.
          </div>
        </div>
        <h3 class="mt-3">Removed Service / SAC 99xxxx Stocks (first 40)</h3>
        <div class="admin-table-wrap mt-2">
          <table class="admin-table"><thead><tr><th>Removed Service Row</th><th>Reason</th></tr></thead>
          <tbody>${(rep.servicesSample || []).slice(0, 40).map((s) => `<tr><td>${escapeHtml(s.raw)}</td><td>${escapeHtml(s.reason)}</td></tr>`).join('')}</tbody></table>
        </div>
        <h3 class="mt-3">Ignored Duplicate Stocks (${rep.summary.duplicatesIgnored})</h3>
        <div class="admin-table-wrap mt-2">
          <table class="admin-table"><thead><tr><th>Duplicate Row</th><th>Kept Item</th><th>Division</th></tr></thead>
          <tbody>${(rep.duplicatesSample || []).slice(0, 40).map((d) => `<tr><td>${escapeHtml(d.raw)}</td><td><strong>${escapeHtml(d.kept)}</strong></td><td>${escapeHtml(d.division)}</td></tr>`).join('')}</tbody></table>
        </div>
      `;
    } catch {
      el.innerHTML = '<p class="empty-state">Report unavailable.</p>';
    }
  }

  let booted = false;
  async function bootWorkspace() {
    if (booted) { renderOrders(); return; }
    booted = true;
    catalog = await window.GUS.loadCatalog();
    overrides = window.GUS.getOverrides();
    refreshStats();
    renderOrders();
    renderEditorTable();
    loadDedupReport();

    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.adminTab;
        document.querySelectorAll('[data-admin-tab]').forEach((b) => b.classList.toggle('is-active', b === btn));
        document.querySelectorAll('[data-admin-pane]').forEach((p) => { p.hidden = p.dataset.adminPane !== target; });
        if (target === 'orders') renderOrders();
      });
    });

    const dz = document.getElementById('priceDropzone');
    const fi = document.getElementById('priceFileInput');
    dz?.addEventListener('click', () => fi?.click());
    fi?.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
    dz?.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-dragover'); });
    dz?.addEventListener('dragleave', () => dz.classList.remove('is-dragover'));
    dz?.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('is-dragover'); handleFile(e.dataTransfer?.files?.[0]); });

    document.getElementById('downloadTemplateBtn')?.addEventListener('click', downloadTemplateCsv);
    document.getElementById('exportPricesBtn')?.addEventListener('click', exportPricesJson);
    document.getElementById('exportOrdersCsvBtn')?.addEventListener('click', exportOrdersCsv);
    document.getElementById('clearOrdersBtn')?.addEventListener('click', () => {
      if (confirm('Clear all saved customer purchases in this browser?')) { window.GUS.saveOrders([]); renderOrders(); }
    });
    document.getElementById('resetOverridesBtn')?.addEventListener('click', async () => {
      if (!confirm('Reset all local browser price/stock edits back to repo data?')) return;
      overrides = {};
      window.GUS.saveOverrides({});
      window.GUS.invalidateCatalogCache();
      catalog = await window.GUS.loadCatalog();
      refreshStats();
      renderEditorTable();
      window.GUS.toast('Reverted to default catalog.');
    });

    let t = null;
    document.getElementById('adminSearch')?.addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { editState.q = e.target.value.trim(); editState.page = 1; renderEditorTable(); }, 150);
    });
    document.getElementById('adminDivFilter')?.addEventListener('change', (e) => { editState.div = e.target.value; editState.page = 1; renderEditorTable(); });
    document.getElementById('adminStockFilter')?.addEventListener('change', (e) => { editState.stock = e.target.value; editState.page = 1; renderEditorTable(); });
    document.getElementById('adminPricedFilter')?.addEventListener('change', (e) => { editState.priced = e.target.value; editState.page = 1; renderEditorTable(); });
  }

  document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('adminLoginForm');
    if (!loginForm) return;

    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const u = (document.getElementById('adminUser')?.value || '').trim().toUpperCase();
      const p = (document.getElementById('adminPass')?.value || '').trim().toUpperCase();
      const err = document.getElementById('adminLoginErr');
      if (u === 'ADMIN' && p === 'ADMIN') {
        sessionStorage.setItem(SESSION_KEY, 'true');
        err.hidden = true;
        showDashboard();
      } else {
        err.hidden = false;
        err.textContent = 'Invalid username or password. Please try again.';
      }
    });

    document.getElementById('adminLogoutBtn')?.addEventListener('click', () => {
      sessionStorage.removeItem(SESSION_KEY);
      showLogin();
    });

    if (isAuthed()) showDashboard();
    else showLogin();
  });
})();
