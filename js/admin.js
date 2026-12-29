/* ==========================================================================
   Grown Up Systems — admin.js
   Price Upload & Catalog Management Studio:
   1. Upload CSV / Excel (.xlsx via SheetJS) / JSON price sheets
   2. Auto-detect SKU / Product Name / Price / MRP / Availability / Featured
   3. Deduplicate uploaded rows & match to catalog SKUs
   4. Download pre-filled Price Template CSV for all 1,872 products
   5. Export permanent prices.json (to commit to data/prices.json on GitHub)
   6. Inline Price / MRP / Stock / Featured editor saved in localStorage
   7. Inspect duplicate & non-product rows filtered from StkSum.xlsx
   ========================================================================== */

(function () {
  'use strict';

  const PAGE_SIZE = 30;
  let catalog = null;
  let overrides = {};
  let pendingMatches = null;
  let editState = { div: 'all', priced: 'all', q: '', page: 1 };

  function escapeHtml(s) { return window.GUS.escapeHtml(s); }

  function normName(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  }

  function refreshStats() {
    if (!catalog) return;
    const total = catalog.products.length;
    const priced = catalog.products.filter((p) => Number(p.price) > 0).length;
    const localCount = Object.keys(overrides).length;
    const featured = catalog.products.filter((p) => p.featured).length;

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('statTotal', total.toLocaleString('en-IN'));
    set('statPriced', priced.toLocaleString('en-IN'));
    set('statUnpriced', (total - priced).toLocaleString('en-IN'));
    set('statLocal', localCount.toLocaleString('en-IN'));
    set('statFeatured', featured.toLocaleString('en-IN'));
  }

  /* ---------- CSV Parsing & Generation ---------- */
  function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ',' && !inQuotes) { out.push(cur.trim()); cur = ''; }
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

  function downloadTemplateCsv() {
    const headers = ['sku', 'name', 'division', 'category', 'brand', 'price', 'mrp', 'availability', 'featured'];
    const esc = (v) => {
      const s = String(v == null ? '' : v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [
      headers.join(','),
      ...catalog.products.map((p) => [
        p.sku, p.name, p.division, p.category, p.brand,
        p.price ?? '', p.mrp ?? '', p.availability, p.featured ? 'true' : 'false'
      ].map(esc).join(','))
    ];
    downloadFile(rows.join('\n'), 'grownup-price-template.csv', 'text/csv;charset=utf-8');
    window.GUS.toast('Downloaded template CSV for ' + catalog.products.length + ' products.');
  }

  function exportPricesJson() {
    const out = {};
    catalog.products.forEach((p) => {
      const ov = overrides[p.sku];
      if (Number(p.price) > 0 || Number(p.mrp) > 0 || ov) {
        out[p.sku] = {
          price: Number(p.price) > 0 ? Number(p.price) : null,
          mrp: Number(p.mrp) > 0 ? Number(p.mrp) : null,
          availability: p.availability || 'in-stock',
          featured: Boolean(p.featured)
        };
      }
    });
    const payload = JSON.stringify({ updatedAt: new Date().toISOString(), prices: out }, null, 2);
    downloadFile(payload, 'prices.json', 'application/json;charset=utf-8');
    window.GUS.toast('Exported prices.json — upload it to data/prices.json in GitHub!');
  }

  /* ---------- Smart Sheet Matching ---------- */
  function pickCol(row, candidates) {
    const keys = Object.keys(row);
    for (const c of candidates) {
      const found = keys.find((k) => k.trim().toLowerCase() === c);
      if (found !== undefined) return row[found];
    }
    for (const c of candidates) {
      const found = keys.find((k) => k.trim().toLowerCase().includes(c));
      if (found !== undefined) return row[found];
    }
    return undefined;
  }

  function toNum(v) {
    if (v === undefined || v === null || String(v).trim() === '') return undefined;
    const n = Number(String(v).replace(/[₹,\s]/g, ''));
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  }

  function processUploadedRows(rows) {
    const bySku = new Map(catalog.products.map((p) => [p.sku.toUpperCase(), p]));
    const byName = new Map(catalog.products.map((p) => [normName(p.name), p]));

    const matched = {};
    let dups = 0;
    let unmatched = 0;
    const seenSkus = new Set();

    rows.forEach((row) => {
      const skuRaw = String(pickCol(row, ['sku', 'id', 'product id', 'code']) || '').trim().toUpperCase();
      const nameRaw = String(pickCol(row, ['name', 'product', 'particulars', 'title', 'item']) || '').trim();
      const product = (skuRaw && bySku.get(skuRaw)) || (nameRaw && byName.get(normName(nameRaw)));
      if (!product) { unmatched++; return; }

      if (seenSkus.has(product.sku)) { dups++; return; }
      seenSkus.add(product.sku);

      const price = toNum(pickCol(row, ['price', 'selling price', 'sale price', 'rate', 'sp']));
      const mrp = toNum(pickCol(row, ['mrp', 'list price', 'regular price']));
      const availRaw = String(pickCol(row, ['availability', 'stock', 'status']) || '').trim().toLowerCase();
      const featRaw = String(pickCol(row, ['featured']) || '').trim().toLowerCase();

      const patch = {};
      if (price !== undefined) patch.price = price > 0 ? price : null;
      if (mrp !== undefined) patch.mrp = mrp > 0 ? mrp : null;
      if (availRaw.includes('order')) patch.availability = 'on-order';
      else if (availRaw.includes('in') || availRaw === 'yes') patch.availability = 'in-stock';
      if (featRaw === 'true' || featRaw === 'yes' || featRaw === '1') patch.featured = true;
      else if (featRaw === 'false' || featRaw === 'no' || featRaw === '0') patch.featured = false;

      if (Object.keys(patch).length) matched[product.sku] = patch;
    });

    pendingMatches = matched;
    const preview = document.getElementById('uploadPreview');
    if (!preview) return;
    const matchCount = Object.keys(matched).length;
    preview.hidden = false;
    preview.innerHTML = `
      <div class="callout ${matchCount ? '' : 'callout-warn'} mt-2">
        <i class="fas fa-check-circle"></i>
        <div>
          <strong>${matchCount} products matched</strong> (${dups} duplicate rows ignored · ${unmatched} unmatched rows skipped).
          ${matchCount ? `<div class="mt-2" style="display:flex; gap:0.6rem; flex-wrap:wrap;">
            <button type="button" class="btn btn-dark btn-sm" id="applyUploadBtn">Apply ${matchCount} Price Updates Live</button>
            <button type="button" class="btn btn-outline btn-sm" id="cancelUploadBtn">Cancel</button>
          </div>` : '<br>Make sure your file includes a <code>sku</code> or <code>name</code> column and a <code>price</code> column (download the template above for exact columns).'}
        </div>
      </div>
    `;
    document.getElementById('cancelUploadBtn')?.addEventListener('click', () => {
      pendingMatches = null;
      preview.hidden = true;
    });
    document.getElementById('applyUploadBtn')?.addEventListener('click', async () => {
      Object.entries(pendingMatches).forEach(([sku, patch]) => {
        overrides[sku] = { ...(overrides[sku] || {}), ...patch };
      });
      window.GUS.saveOverrides(overrides);
      window.GUS.invalidateCatalogCache();
      catalog = await window.GUS.loadCatalog();
      refreshStats();
      renderEditorTable();
      preview.innerHTML = `<div class="callout mt-2"><i class="fas fa-check"></i><span>Applied ${matchCount} updates! Preview your storefront right away, then click <strong>Export prices.json</strong> to publish permanently.</span></div>`;
      window.GUS.toast(`Updated ${matchCount} products!`);
    });
  }

  async function handleFile(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    try {
      if (ext === 'json') {
        const data = JSON.parse(await file.text());
        if (data && data.prices && typeof data.prices === 'object') {
          const rows = Object.entries(data.prices).map(([sku, val]) => ({ sku, ...val }));
          processUploadedRows(rows);
        } else if (Array.isArray(data)) {
          processUploadedRows(data);
        }
      } else if (ext === 'csv') {
        processUploadedRows(parseCsv(await file.text()));
      } else if (ext === 'xlsx' || ext === 'xls') {
        if (!window.XLSX) {
          window.GUS.toast('Excel parser CDN unavailable — please save as CSV and upload.');
          return;
        }
        const buf = await file.arrayBuffer();
        const wb = window.XLSX.read(buf, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = window.XLSX.utils.sheet_to_json(ws, { defval: '' });
        processUploadedRows(rows);
      } else {
        window.GUS.toast('Please upload a .csv, .xlsx, or .json file.');
      }
    } catch (err) {
      console.error(err);
      window.GUS.toast('Could not parse file. Check format and try again.');
    }
  }

  /* ---------- Inline Price Editor Table ---------- */
  function renderEditorTable() {
    const tbody = document.getElementById('adminEditorBody');
    const pager = document.getElementById('adminEditorPager');
    if (!tbody) return;

    const q = editState.q.toLowerCase();
    const list = catalog.products.filter((p) => {
      if (editState.div !== 'all' && p.division !== editState.div) return false;
      if (editState.priced === 'priced' && !(Number(p.price) > 0)) return false;
      if (editState.priced === 'unpriced' && Number(p.price) > 0) return false;
      if (q && !`${p.name} ${p.sku} ${p.brand} ${p.categoryName}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (editState.page > totalPages) editState.page = totalPages;
    const slice = list.slice((editState.page - 1) * PAGE_SIZE, editState.page * PAGE_SIZE);

    tbody.innerHTML = slice.map((p) => `
      <tr data-row-sku="${escapeHtml(p.sku)}">
        <td><code style="font-size:0.75rem;">${escapeHtml(p.sku)}</code></td>
        <td><strong>${escapeHtml(p.name)}</strong><br><span style="font-size:0.73rem; color:var(--ink-500);">${escapeHtml(p.brand)} · ${escapeHtml(p.categoryName)}</span></td>
        <td><span class="badge ${window.GUS.divBadgeClass(p.division)}">${escapeHtml(p.division)}</span></td>
        <td><input type="number" min="0" step="1" value="${p.price ?? ''}" placeholder="Quote" data-edit="price" aria-label="Selling price for ${escapeHtml(p.name)}"></td>
        <td><input type="number" min="0" step="1" value="${p.mrp ?? ''}" placeholder="MRP" data-edit="mrp" aria-label="MRP for ${escapeHtml(p.name)}"></td>
        <td>
          <select data-edit="availability" aria-label="Availability for ${escapeHtml(p.name)}">
            <option value="in-stock" ${p.availability === 'in-stock' ? 'selected' : ''}>In Stock</option>
            <option value="on-order" ${p.availability === 'on-order' ? 'selected' : ''}>On Order</option>
          </select>
        </td>
        <td style="text-align:center;"><input type="checkbox" data-edit="featured" ${p.featured ? 'checked' : ''} aria-label="Featured"></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr').forEach((tr) => {
      const sku = tr.dataset.rowSku;
      const prod = catalog.products.find((x) => x.sku === sku);
      tr.querySelectorAll('[data-edit]').forEach((el) => {
        el.addEventListener('change', () => {
          const field = el.dataset.edit;
          let val;
          if (field === 'featured') val = el.checked;
          else if (field === 'availability') val = el.value;
          else {
            const n = Number(el.value);
            val = el.value === '' ? null : (Number.isFinite(n) && n > 0 ? n : null);
          }
          prod[field] = val;
          overrides[sku] = { ...(overrides[sku] || {}), [field]: val };
          window.GUS.saveOverrides(overrides);
          refreshStats();
        });
      });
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

  /* ---------- Duplicate & Noise Report ---------- */
  async function loadDedupReport() {
    const el = document.getElementById('dedupReportContent');
    if (!el) return;
    try {
      const res = await fetch('data/dedup-report.json');
      const rep = await res.json();
      el.innerHTML = `
        <div class="callout mb-0">
          <i class="fas fa-filter"></i>
          <div>
            Processed <strong>${rep.summary.rawRows}</strong> rows from <code>StkSum.xlsx</code> →
            <strong>${rep.summary.uniqueProducts}</strong> clean products kept,
            <strong>${rep.summary.duplicatesIgnored}</strong> duplicate stocks ignored,
            <strong>${rep.summary.noiseFiltered}</strong> accounting/expense/hardware rows removed.
            <em>Zero cost rates were exported.</em>
          </div>
        </div>
        <h3 class="mt-3">Sample Ignored Duplicates (showing first ${Math.min(50, rep.duplicatesSample.length)})</h3>
        <div class="admin-table-wrap mt-2">
          <table class="admin-table">
            <thead><tr><th>Ignored Duplicate Row</th><th>Kept Canonical Product</th><th>Division</th></tr></thead>
            <tbody>
              ${rep.duplicatesSample.slice(0, 50).map((d) => `
                <tr><td>${escapeHtml(d.raw)}</td><td><strong>${escapeHtml(d.kept)}</strong></td><td><span class="badge ${window.GUS.divBadgeClass(d.division)}">${escapeHtml(d.division)}</span></td></tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <h3 class="mt-3">Sample Filtered Non-Products / Expenses (first 50)</h3>
        <div class="admin-table-wrap mt-2">
          <table class="admin-table">
            <thead><tr><th>Filtered Raw Row</th><th>Reason</th></tr></thead>
            <tbody>
              ${rep.noiseSample.slice(0, 50).map((n) => `<tr><td>${escapeHtml(n.raw)}</td><td>${escapeHtml(n.reason)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch {
      el.innerHTML = '<p class="empty-state">Unable to load deduplication report.</p>';
    }
  }

  async function init() {
    if (!document.getElementById('adminApp') || !window.GUS) return;
    catalog = await window.GUS.loadCatalog();
    overrides = window.GUS.getOverrides();
    refreshStats();
    renderEditorTable();
    loadDedupReport();

    // Tabs
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.adminTab;
        document.querySelectorAll('[data-admin-tab]').forEach((b) => b.classList.toggle('is-active', b === btn));
        document.querySelectorAll('[data-admin-pane]').forEach((p) => { p.hidden = p.dataset.adminPane !== target; });
      });
    });

    // Dropzone & file input
    const dropzone = document.getElementById('priceDropzone');
    const fileInput = document.getElementById('priceFileInput');
    dropzone?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
    dropzone?.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('is-dragover'); });
    dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      handleFile(e.dataTransfer?.files?.[0]);
    });

    // Buttons
    document.getElementById('downloadTemplateBtn')?.addEventListener('click', downloadTemplateCsv);
    document.getElementById('exportPricesBtn')?.addEventListener('click', exportPricesJson);
    document.getElementById('resetOverridesBtn')?.addEventListener('click', async () => {
      if (!confirm('Clear all local browser price edits and revert to repo data/prices.json?')) return;
      overrides = {};
      window.GUS.saveOverrides({});
      window.GUS.invalidateCatalogCache();
      catalog = await window.GUS.loadCatalog();
      refreshStats();
      renderEditorTable();
      window.GUS.toast('Reverted to repo prices.json.');
    });

    // Editor filters
    let t = null;
    document.getElementById('adminSearch')?.addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { editState.q = e.target.value.trim(); editState.page = 1; renderEditorTable(); }, 150);
    });
    document.getElementById('adminDivFilter')?.addEventListener('change', (e) => { editState.div = e.target.value; editState.page = 1; renderEditorTable(); });
    document.getElementById('adminPricedFilter')?.addEventListener('change', (e) => { editState.priced = e.target.value; editState.page = 1; renderEditorTable(); });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
