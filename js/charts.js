/* ═══════════════════════════════════════════════
   charts.js — Chart.js factory helpers
═══════════════════════════════════════════════ */

window.CHARTS = {};

/* Palet seri (hanya untuk grafik garis multi-seri). Grafik batang memakai satu warna. */
window.PALETTE = [
  '#F97316','#4F8EF7','#22C55E','#8B5CF6','#14B8A6'
];

/* Donut: satu hue oranye, dari tua ke muda mengikuti urutan besar-kecil irisan */
window.donutColor = function(i, n) {
  var a = [194, 65, 12], b = [254, 215, 170];
  var t = n > 1 ? i / (n - 1) : 0;
  return 'rgb(' + a.map(function(v, k) { return Math.round(v + (b[k] - v) * t); }).join(',') + ')';
};
window.donutColors = function(n) {
  var out = [];
  for (var i = 0; i < n; i++) out.push(donutColor(i, n));
  return out;
};

/* Warna chart per tema. Canvas tidak bisa membaca CSS variable,
   jadi nilainya dipegang di sini dan diselaraskan dengan css/style.css. */
window.THEME = {
  light: {
    tick: '#6B665B', legend: '#4C5470', grid: '#F1EEE7', border: '#EAE5DB',
    tipBg: '#1C2237', tipTitle: '#FFFFFF', tipBody: '#C9CEDF', tipBorder: 'rgba(255,255,255,.08)',
    surface: '#FFFFFF', accentO: '#C2410C', accentB: '#1D4ED8'
  },
  dark: {
    tick: '#9AA1B9', legend: '#B4BAD0', grid: '#232B45', border: '#2A3350',
    tipBg: '#0E1322', tipTitle: '#FFFFFF', tipBody: '#C9CEDF', tipBorder: 'rgba(255,255,255,.14)',
    surface: '#171E33', accentO: '#FB923C', accentB: '#7FAEFA'
  }
};
window.themeColors = function() {
  return THEME[document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'];
};

function baseTooltip() {
  var t = themeColors();
  return {
    backgroundColor: t.tipBg,
    titleColor: t.tipTitle,
    bodyColor: t.tipBody,
    borderColor: t.tipBorder,
    borderWidth: 1,
    cornerRadius: 9,
    padding: 10,
    titleFont: { family: 'Inter', size: 12, weight: '700' },
    bodyFont: { family: 'Inter', size: 11 }
  };
}

function baseScale() {
  var t = themeColors();
  return { ticks: { color: t.tick, font: { size: 11, family: 'Inter' } }, grid: { color: t.grid }, border: { color: t.border } };
}

/* Terapkan tema ke semua chart yang sudah tampil, tanpa mengambil ulang data */
window.applyChartTheme = function(mode) {
  mode = mode || (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  var T = THEME[mode], F = THEME[mode === 'dark' ? 'light' : 'dark'];
  var keys = ['tick', 'grid', 'border', 'accentO', 'accentB'];
  function sw(c) {
    for (var i = 0; i < keys.length; i++) { if (F[keys[i]] === c) return T[keys[i]]; }
    return c;
  }
  Object.keys(window.CHARTS || {}).forEach(function(id) {
    var ch = window.CHARTS[id];
    if (!ch || !ch.options) return;
    try {
      var o = ch.options, p = o.plugins || {};
      if (p.legend && p.legend.labels) p.legend.labels.color = T.legend;
      if (p.tooltip) {
        p.tooltip.backgroundColor = T.tipBg;
        p.tooltip.titleColor = T.tipTitle;
        p.tooltip.bodyColor = T.tipBody;
        p.tooltip.borderColor = T.tipBorder;
      }
      Object.keys(o.scales || {}).forEach(function(k) {
        var s = o.scales[k];
        if (s.ticks && s.ticks.color) s.ticks.color = sw(s.ticks.color);
        if (s.grid && s.grid.color) s.grid.color = sw(s.grid.color);
        if (s.border && s.border.color) s.border.color = sw(s.border.color);
        if (s.title && s.title.color) s.title.color = sw(s.title.color);
      });
      var type = ch.config && ch.config.type;
      ch.data.datasets.forEach(function(ds) {
        if (ds.pointBackgroundColor === F.surface) ds.pointBackgroundColor = T.surface;
        if (type === 'doughnut' && ds.borderColor === F.surface) ds.borderColor = T.surface;
      });
      ch.update('none');
    } catch (e) { console.warn('applyChartTheme', id, e); }
  });
};

window.mkChart = function(id, type, labels, datasets, extra) {
  extra = extra || {};
  if (window.CHARTS[id]) { window.CHARTS[id].destroy(); }
  var el = document.getElementById(id);
  if (!el) return;

  var opts = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 400 },
    plugins: {
      legend: {
        display: !extra.noLegend,
        labels: { color: themeColors().legend, font: { size: 12, family: 'Inter' }, boxWidth: 10, boxHeight: 10, borderRadius: 3, useBorderRadius: true, padding: 14 }
      },
      tooltip: baseTooltip()
    }
  };

  /* Scales for bar/line */
  if (type === 'bar' || type === 'line') {
    opts.scales = {
      x: baseScale(),
      y: baseScale()
    };
    if (extra.yFmt) {
      opts.scales.y.ticks = Object.assign({}, opts.scales.y.ticks, { callback: extra.yFmt });
      if (extra.indexAxis === 'y') {
        opts.scales.x.ticks = Object.assign({}, opts.scales.x.ticks, { callback: extra.yFmt });
        delete opts.scales.y.ticks.callback;
      }
      /* Tooltip hover HARUS tampilkan angka persis, bukan versi ringkas
         sumbu (mis. "2.960.000" bukan "3,0 jt") — supaya tidak terlihat
         seperti data salah/dibulatkan sepihak. yFmt tetap dipakai khusus
         untuk label sumbu; tooltipFmt (default: window.fmt, Rupiah penuh)
         dipakai untuk tooltip. Set extra.tooltipFmt eksplisit kalau memang
         butuh tooltip ringkas juga. */
      var tipFmt = extra.tooltipFmt || window.fmt || extra.yFmt;
      opts.plugins.tooltip.callbacks = {
        label: function(ctx) {
          var val = extra.indexAxis === 'y'
            ? ctx.parsed.x
            : (ctx.parsed.y !== undefined ? ctx.parsed.y : ctx.parsed);
          return tipFmt(val);
        }
      };
    }
    if (extra.stacked) {
      opts.scales.x.stacked = true;
      opts.scales.y.stacked = true;
    }
    if (extra.indexAxis) opts.indexAxis = extra.indexAxis;
    /* Bar horizontal: tampilkan SEMUA label kategori (Chart.js default
       melewati sebagian label saat ruang sempit, sehingga ada batang tanpa nama) */
    if (extra.indexAxis === 'y') {
      opts.scales.y.ticks = Object.assign({}, opts.scales.y.ticks, {
        autoSkip: false,
        font: { size: 10, family: 'Inter' }
      });
    }
  }

  /* Donut/pie */
  if (extra.cutout || type === 'doughnut') {
    opts.cutout = extra.cutout || '65%';
    delete opts.scales;
  }

  /* Override with extra.extra */
  if (extra.extra) {
    if (extra.extra.scales) opts.scales = extra.extra.scales;
    if (extra.extra.cutout) opts.cutout = extra.extra.cutout;
  }

  window.CHARTS[id] = new Chart(el, { type: type, data: { labels: labels, datasets: datasets }, options: opts });
  return window.CHARTS[id];
};

window.mkBar = function(id, labels, data, color, opts) {
  opts = opts || {};
  return mkChart(id, 'bar', labels, [{
    label: opts.label || 'Jumlah',
    data: data,
    backgroundColor: color || PALETTE[0],
    borderRadius: 5,
    borderSkipped: false
  }], opts);
};

window.mkBarH = function(id, labels, data, colors, opts) {
  opts = opts || {};
  return mkChart(id, 'bar', labels, [{
    label: opts.label || 'Jumlah',
    data: data,
    backgroundColor: colors || PALETTE[0],
    borderRadius: 4,
    borderSkipped: false
  }], Object.assign({}, opts, { indexAxis: 'y', noLegend: true }));
};

window.mkLine = function(id, labels, data, color, opts) {
  opts = opts || {};
  return mkChart(id, 'line', labels, [{
    label: opts.label || 'Jumlah',
    data: data,
    borderColor: color || PALETTE[0],
    borderWidth: 2.5,
    backgroundColor: (color || PALETTE[0]) + '22',
    fill: true,
    tension: .38,
    pointRadius: 3,
    pointHoverRadius: 5,
    pointBackgroundColor: themeColors().surface,
    pointBorderColor: color || PALETTE[0],
    pointBorderWidth: 2
  }], opts);
};

window.mkDonut = function(id, labels, data, colors) {
  return mkChart(id, 'doughnut', labels, [{
    data: data,
    backgroundColor: colors || donutColors(data.length),
    borderWidth: 2,
    borderColor: themeColors().surface,
    borderRadius: 3,
    hoverOffset: 5
  }], { cutout: '65%', noLegend: true });
};

window.mkMultiBar = function(id, labels, datasets, opts) {
  opts = opts || {};
  return mkChart(id, 'bar', labels, datasets, opts);
};

