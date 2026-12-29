(function () {
  'use strict';
  const SVG = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="#F4F1EC"/><circle cx="200" cy="175" r="32" fill="none" stroke="#A8A29E" stroke-width="5"/><text x="200" y="250" font-family="Arial,sans-serif" font-size="14" fill="#78716C" text-anchor="middle">Grown Up Systems</text></svg>'
  );
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (!t || t.tagName !== 'IMG' || t.dataset.fb) return;
    t.dataset.fb = '1';
    t.src = SVG;
  }, true);
})();
