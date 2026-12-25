/* ══════════════════════════════════════════════════
   tabs.js — Tab & filter lipat untuk halaman data
   Hanya mengatur tampilan: blok yang sudah ada dikelompokkan
   ke tab. Data, filter, dan logika grafik tidak diubah.
   Tab yang tidak aktif disimpan di luar layar (bukan display:none)
   agar grafik tetap berukuran benar dan ekspor PDF tetap berfungsi.
   ══════════════════════════════════════════════════ */
(function() {
  var TABS = [['ringkasan', 'Ringkasan'], ['rincian', 'Rincian'], ['data', 'Tabel Data']];
  var STD = ['bar', 'ringkasan', 'ringkasan', 'rincian', 'rincian', 'data'];
  /* mode 'tabs'  : tab + filter lipat; mode 'filter': hanya filter lipat (tanpa tab) */
  var CFG = {
    'page-beneficiary': { mode: 'tabs',   map: STD },
    'page-pjum':        { mode: 'tabs',   map: ['bar', 'ringkasan', 'ringkasan', 'ringkasan', 'rincian', 'rincian', 'data'] },
    'page-wilayah':     { mode: 'tabs',   map: STD },
    'page-dashboard':   { mode: 'filter', map: ['bar', 'x', 'x', 'x', 'x'] },
    'page-laporan':     { mode: 'tabs',   bar: 1,
                          tabs: [['ringkasan', 'Ringkasan'], ['program', 'Per Program'], ['staf', 'Per Staf']],
                          map: ['head', 'bar', 'ringkasan', 'ringkasan', 'program', 'staf'] }
  };
  var ICON_FILTER = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>';
  var ICON_PDF = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><polyline points="9 15 12 18 15 15"/></svg>';

  /* Fungsi export PDF tiap halaman; Word dan Excel memakai isi yang sama */
  var EXP = {
    'page-dashboard':   { pdf: 'exportDashPDF' },
    'page-beneficiary': { pdf: 'exportBenefPDF' },
    'page-pjum':        { pdf: 'exportPjumPDF' },
    'page-wilayah':     { pdf: 'exportWilayahPDF' },
    'page-laporan':     { pdf: 'exportLaporanPDF', excel: 'exportLaporanExcel' },
    'page-analitik':    { pdf: 'exportAnalitikPDF' }
  };
  function expOpts(pageId) {
    var e = EXP[pageId] || {}, o = {};
    Object.keys(e).forEach(function(k) {
      o[k] = function() { var f = window[e[k]]; if (typeof f === 'function') f(); };
    });
    return o;
  }
  var EXPORT_BTN = '<button type="button" class="tab-tool" data-act="export" title="Export" aria-haspopup="menu">' + ICON_PDF + '<span>Export</span></button>';

  function tabButtons(list) {
    var h = '<div class="tabs-list" role="tablist">';
    list.forEach(function(t, i) {
      h += '<button type="button" role="tab" class="tab-btn' + (i === 0 ? ' active' : '') +
           '" data-tab-target="' + t[0] + '" aria-selected="' + (i === 0) + '">' + t[1] + '</button>';
    });
    return h + '</div>';
  }

  function bindTabs(wrap, items, scope) {
    function show(name) {
      items.forEach(function(el) {
        var t = el.getAttribute('data-tab');
        if (t) el.classList.toggle('tab-off', t !== name);
      });
      Array.prototype.forEach.call(wrap.querySelectorAll('.tab-btn'), function(b) {
        var on = b.getAttribute('data-tab-target') === name;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    wrap.addEventListener('click', function(e) {
      var tb = e.target.closest('.tab-btn');
      if (tb) show(tb.getAttribute('data-tab-target'));
    });
    show(wrap.querySelector('.tab-btn').getAttribute('data-tab-target'));
  }

  function setup(pageId, cfg) {
    var page = document.getElementById(pageId);
    if (!page || page.getAttribute('data-tabs-ready')) return;
    var map = cfg.map;
    var kids = Array.prototype.filter.call(page.children, function(el) { return el.nodeType === 1; });
    /* Pengaman: kalau susunan halaman berbeda dari yang diharapkan, jangan diubah */
    if (kids.length !== map.length || !kids[cfg.bar || 0].classList.contains('filter-bar')) return;

    var bar = kids[cfg.bar || 0];
    var withTabs = cfg.mode === 'tabs';
    if (withTabs) {
      kids.forEach(function(el, i) {
        if (map[i] !== 'bar' && map[i] !== 'head') el.setAttribute('data-tab', map[i]);
      });
    }

    var wrap = document.createElement('div');
    wrap.className = 'tabs-bar' + (withTabs ? '' : ' no-tabs');
    wrap.innerHTML = (withTabs ? tabButtons(cfg.tabs || TABS) : '') +
      '<div class="tabs-tools">' +
        '<button type="button" class="tab-tool" data-act="filter" aria-expanded="false">' + ICON_FILTER +
          '<span>Filter</span><span class="tab-badge" hidden>0</span></button>' +
        EXPORT_BTN +
      '</div>';
    page.insertBefore(wrap, bar);
    page.classList.add('has-tabs');
    if (withTabs) bindTabs(wrap, kids);

    function countFilters() {
      var n = 0;
      /* Hitung filter yang benar-benar terpilih; kotak cari di dalam dropdown tidak ikut dihitung */
      Array.prototype.forEach.call(bar.querySelectorAll('select'), function(el) {
        if (el._ms) { if (el._ms.btn.classList.contains('has-sel')) n++; }
        else if (el.value !== '') n++;
      });
      Array.prototype.forEach.call(bar.querySelectorAll('input[type="text"]'), function(el) {
        if (el.closest('.ms')) return;
        if (el.value.trim() !== '') n++;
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
      var tool = e.target.closest('.tab-tool');
      if (!tool) return;
      if (tool.getAttribute('data-act') === 'filter') {
        var open = page.classList.toggle('filters-open');
        tool.setAttribute('aria-expanded', open ? 'true' : 'false');
        tool.classList.toggle('on', open);
      } else if (tool.getAttribute('data-act') === 'export') {
        if (typeof window.openExportMenu === 'function') window.openExportMenu(tool, expOpts(pageId));
      }
    });
    page.setAttribute('data-tabs-ready', '1');
    countFilters();
  }

  /* Analisis Data: tanpa filter; tab membagi blok analisis */
  function setupAnalitik() {
    var page = document.getElementById('page-analitik');
    if (!page || page.getAttribute('data-tabs-ready')) return;
    var layout = page.querySelector('.analitik-layout');
    var main = layout && layout.querySelector('.analitik-main');
    var rail = layout && layout.querySelector('.insight-rail');
    if (!main) return;
    var blocks = Array.prototype.filter.call(main.children, function(el) { return el.nodeType === 1; });
    var groups = ['banding', 'profil', 'tren', 'tren'];
    /* Pengaman: kalau susunan halaman berbeda dari yang diharapkan, jangan diubah */
    if (blocks.length !== groups.length) return;
    blocks.forEach(function(el, i) { el.setAttribute('data-tab', groups[i]); });

    var wrap = document.createElement('div');
    wrap.className = 'tabs-bar';
    wrap.innerHTML = tabButtons([['banding', 'Perbandingan'], ['profil', 'Profil Benef'], ['tren', 'Tren & Kualitas']]) +
      '<div class="tabs-tools">' + EXPORT_BTN + '</div>';
    wrap.addEventListener('click', function(e) {
      var tool = e.target.closest('.tab-tool');
      if (tool && typeof window.openExportMenu === 'function') window.openExportMenu(tool, expOpts('page-analitik'));
    });
    layout.parentNode.insertBefore(wrap, layout);
    layout.classList.add('tabbed');
    bindTabs(wrap, blocks);
    page.setAttribute('data-tabs-ready', '1');
  }

  Object.keys(CFG).forEach(function(id) { setup(id, CFG[id]); });
  setupAnalitik();
})();
