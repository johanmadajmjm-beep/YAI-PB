/* ══════════════════════════════════════════════════
   tabs.js — Tab & filter lipat untuk halaman Beneficiary dan PJUM
   Hanya mengatur tampilan: blok yang sudah ada dikelompokkan
   ke tab. Data, filter, dan logika grafik tidak diubah.
   Tab yang tidak aktif disimpan di luar layar (bukan display:none)
   agar grafik tetap berukuran benar dan ekspor PDF tetap berfungsi.
   ══════════════════════════════════════════════════ */
(function() {
  var TABS = [['ringkasan', 'Ringkasan'], ['rincian', 'Rincian'], ['data', 'Tabel Data']];
  var CFG = {
    'page-beneficiary': ['bar', 'ringkasan', 'ringkasan', 'rincian', 'rincian', 'data'],
    'page-pjum':        ['bar', 'ringkasan', 'ringkasan', 'rincian', 'rincian', 'data']
  };
  var ICON_FILTER = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>';
  var ICON_PDF = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><polyline points="9 15 12 18 15 15"/></svg>';

  function setup(pageId, map) {
    var page = document.getElementById(pageId);
    if (!page || page.getAttribute('data-tabs-ready')) return;
    var kids = Array.prototype.filter.call(page.children, function(el) { return el.nodeType === 1; });
    /* Pengaman: kalau susunan halaman berbeda dari yang diharapkan, jangan diubah */
    if (kids.length !== map.length || !kids[0].classList.contains('filter-bar')) return;

    var bar = kids[0];
    kids.forEach(function(el, i) {
      if (map[i] !== 'bar') el.setAttribute('data-tab', map[i]);
    });

    var wrap = document.createElement('div');
    wrap.className = 'tabs-bar';
    var list = '<div class="tabs-list" role="tablist">';
    TABS.forEach(function(t, i) {
      list += '<button type="button" role="tab" class="tab-btn' + (i === 0 ? ' active' : '') +
              '" data-tab-target="' + t[0] + '" aria-selected="' + (i === 0) + '">' + t[1] + '</button>';
    });
    list += '</div>';
    wrap.innerHTML = list +
      '<div class="tabs-tools">' +
        '<button type="button" class="tab-tool" data-act="filter" aria-expanded="false">' + ICON_FILTER +
          '<span>Filter</span><span class="tab-badge" hidden>0</span></button>' +
        '<button type="button" class="tab-tool" data-act="pdf" title="Export PDF">' + ICON_PDF + '<span>PDF</span></button>' +
      '</div>';
    page.insertBefore(wrap, bar);
    page.classList.add('has-tabs');

    function show(name) {
      kids.forEach(function(el) {
        var t = el.getAttribute('data-tab');
        if (t) el.classList.toggle('tab-off', t !== name);
      });
      Array.prototype.forEach.call(wrap.querySelectorAll('.tab-btn'), function(b) {
        var on = b.getAttribute('data-tab-target') === name;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    show('ringkasan');

    function countFilters() {
      var n = 0;
      Array.prototype.forEach.call(bar.querySelectorAll('select, input[type="text"]'), function(el) {
        if (el.value !== '') n++;
      });
      var badge = wrap.querySelector('.tab-badge');
      badge.textContent = n;
      badge.hidden = n === 0;
    }
    function later() { setTimeout(countFilters, 80); }
    bar.addEventListener('change', later);
    bar.addEventListener('input', later);
    bar.addEventListener('click', later);

    wrap.addEventListener('click', function(e) {
      var tb = e.target.closest('.tab-btn');
      if (tb) { show(tb.getAttribute('data-tab-target')); return; }
      var tool = e.target.closest('.tab-tool');
      if (!tool) return;
      if (tool.getAttribute('data-act') === 'filter') {
        var open = page.classList.toggle('filters-open');
        tool.setAttribute('aria-expanded', open ? 'true' : 'false');
        tool.classList.toggle('on', open);
      } else if (tool.getAttribute('data-act') === 'pdf') {
        var ex = bar.querySelector('.btn-export');
        if (ex) ex.click();
      }
    });
    page.setAttribute('data-tabs-ready', '1');
    countFilters();
  }

  Object.keys(CFG).forEach(function(id) { setup(id, CFG[id]); });
})();

