/* ═══════════════════════════════════════════════
   utils.js — Shared helpers
═══════════════════════════════════════════════ */

window.v = function(id) {
  var el = document.getElementById(id);
  return el ? el.value.trim() : '';
};

/* ═══════════════════════════════════════════════
   Filter multi-pilih
   - <select> asli tetap dipakai sebagai penyimpan data (atribut multiple),
     tampilannya diganti dropdown centang (msInit).
   - Tidak ada yang dipilih = "Semua".
   - vs(id) -> array nilai terpilih. Untuk <select> biasa tetap jalan.
   ═══════════════════════════════════════════════ */
window.asArr = function(x) { return Array.isArray(x) ? x : (x ? [x] : []); };

window.vs = function(id) {
  var el = document.getElementById(id);
  if (!el) return [];
  if (!el.multiple) { var x = (el.value || '').trim(); return x ? [x] : []; }
  var out = [];
  for (var i = 0; i < el.options.length; i++) {
    var o = el.options[i];
    if (o.selected && o.value !== '') out.push(o.value);
  }
  return out;
};

/* Teks ringkasan untuk PDF/ekspor: "A, B, C" */
window.vt = function(id, labelFn) {
  return window.vs(id).map(function(x) {
    return x === '__blank__' ? '(Tanggal Kosong)' : (labelFn ? labelFn(x) : x);
  }).join(', ');
};

/* Daftar pilihan -> peta pencarian cepat (null jika kosong = semua) */
window.selKeys = function(arr, normFn) {
  arr = window.asArr(arr);
  if (!arr.length) return null;
  var m = Object.create(null);
  arr.forEach(function(x) { m[normFn ? normFn(x) : x] = 1; });
  return m;
};

/* Cocokkan tanggal dengan pilihan tahun/bulan. pos,len = bagian dari yyyy-mm-dd */
window.tglOk = function(tgl, sel, pos, len) {
  sel = window.asArr(sel);
  if (!sel.length) return true;
  if (!tgl) return sel.indexOf('__blank__') >= 0;
  return sel.indexOf(tgl.slice(pos, pos + len)) >= 0;
};

function _msEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

window.populateSel = function(id, values, labelFn) {
  var el = document.getElementById(id);
  if (!el) return;
  var multi = !!el.multiple;
  var keep = multi ? window.vs(id) : (el.value ? [el.value] : []);
  el.innerHTML = (multi ? '' : '<option value="">Semua</option>') +
    values.map(function(val) {
      return '<option value="' + _msEsc(val) + '">' + _msEsc(labelFn ? labelFn(val) : val) + '</option>';
    }).join('');
  if (keep.length) {
    var opts = Array.from(el.options);
    if (multi) {
      opts.forEach(function(o) { if (keep.indexOf(o.value) >= 0) o.selected = true; });
    } else if (opts.some(function(o) { return o.value === keep[0]; })) {
      el.value = keep[0];
    }
  }
  window.msSync(id);
};

/* ── Dropdown centang ── */
window.msInit = function(id) {
  var el = document.getElementById(id);
  if (!el || el._ms) return;
  el.multiple = true;
  for (var i = el.options.length - 1; i >= 0; i--) {
    if (el.options[i].value === '') el.remove(i);
  }
  el.style.display = 'none';

  var wrap = document.createElement('div');
  wrap.className = 'ms';
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ms-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  var panel = document.createElement('div');
  panel.className = 'ms-panel';
  panel.hidden = true;
  var search = document.createElement('input');
  search.type = 'text';
  search.className = 'ms-search';
  search.placeholder = 'Cari…';
  search.autocomplete = 'off';
  var list = document.createElement('div');
  list.className = 'ms-list';
  list.setAttribute('role', 'listbox');
  var foot = document.createElement('div');
  foot.className = 'ms-foot';
  var clr = document.createElement('button');
  clr.type = 'button';
  clr.className = 'ms-clear';
  clr.textContent = 'Bersihkan pilihan';
  foot.appendChild(clr);
  panel.appendChild(search);
  panel.appendChild(list);
  panel.appendChild(foot);
  wrap.appendChild(btn);
  wrap.appendChild(panel);
  el.parentNode.insertBefore(wrap, el.nextSibling);
  el._ms = { wrap: wrap, btn: btn, panel: panel, list: list, search: search };

  function fire() { el.dispatchEvent(new Event('change', { bubbles: true })); }

  function renderList() {
    var q = search.value.trim().toLowerCase();
    var html = '';
    /* Belum ada pilihan = Semua: tampilkan semua item tercentang */
    var noneSel = true;
    for (var k0 = 0; k0 < el.options.length; k0++) {
      if (el.options[k0].value !== '' && el.options[k0].selected) { noneSel = false; break; }
    }
    for (var k = 0; k < el.options.length; k++) {
      var o = el.options[k];
      var txt = o.text;
      if (q && txt.toLowerCase().indexOf(q) < 0) continue;
      html += '<label class="ms-item"><input type="checkbox" data-i="' + k + '"' +
        ((o.selected || (noneSel && !el._msNone && o.value !== '')) ? ' checked' : '') + '><span>' + _msEsc(txt) + '</span></label>';
    }
    list.innerHTML = html || '<div class="ms-empty">Tidak ada pilihan</div>';
  }
  el._ms.render = renderList;

  function close() {
    panel.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    wrap.classList.remove('open');
  }
  function open() {
    document.querySelectorAll('.ms.open').forEach(function(w) {
      if (w !== wrap && w._close) w._close();
    });
    search.value = '';
    el._msNone = false;
    renderList();
    panel.hidden = false;
    wrap.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    var r = btn.getBoundingClientRect();
    panel.classList.toggle('ms-right', r.left + 280 > window.innerWidth);
    search.focus();
  }
  wrap._close = close;

  btn.addEventListener('click', function(e) {
    e.stopPropagation();
    if (panel.hidden) open(); else close();
  });
  panel.addEventListener('click', function(e) { e.stopPropagation(); });
  list.addEventListener('change', function(e) {
    var cb = e.target;
    if (!cb || cb.type !== 'checkbox') return;
    var o = el.options[parseInt(cb.getAttribute('data-i'), 10)];
    if (!o) return;
    var real = [];
    for (var r = 0; r < el.options.length; r++) { if (el.options[r].value !== '') real.push(el.options[r]); }
    var anySel = real.some(function(x) { return x.selected; });
    if (!anySel && !cb.checked) {
      /* Tampilan 'semua tercentang' lalu satu di-uncheck: pilih semua kecuali item itu */
      real.forEach(function(x) { x.selected = true; });
      o.selected = false;
    } else {
      o.selected = cb.checked;
    }
    /* Semua terpilih = sama dengan Semua (kosongkan pilihan, tampil tercentang semua) */
    if (real.length && real.every(function(x) { return x.selected; })) {
      real.forEach(function(x) { x.selected = false; });
      el._msNone = false;
    } else {
      /* Tidak ada yang terpilih setelah uncheck terakhir: tampil tanpa centang */
      el._msNone = !real.some(function(x) { return x.selected; });
    }
    window.msSync(id, true);
    fire();
  });
  search.addEventListener('input', renderList);
  clr.addEventListener('click', function() {
    for (var k = 0; k < el.options.length; k++) el.options[k].selected = false;
    el._msNone = true; /* Bersihkan: hilangkan semua centang */
    window.msSync(id);
    renderList();
    fire();
  });
  wrap.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { close(); btn.focus(); }
  });
  if (!window._msDocBound) {
    window._msDocBound = true;
    document.addEventListener('click', function() {
      document.querySelectorAll('.ms.open').forEach(function(w) { if (w._close) w._close(); });
    });
  }
  window.msSync(id);
};

window.msInitAll = function(ids) { window.asArr(ids).forEach(window.msInit); };

/* Perbarui teks tombol (dan daftar jika sedang terbuka) */
window.msSync = function(id, keepList) {
  var el = document.getElementById(id);
  if (!el || !el._ms) return;
  var names = [];
  for (var i = 0; i < el.options.length; i++) {
    if (el.options[i].selected && el.options[i].value !== '') names.push(el.options[i].text);
  }
  var b = el._ms.btn;
  b.textContent = names.length === 0 ? 'Semua' : (names.length === 1 ? names[0] : names.length + ' dipilih');
  b.title = names.join(', ');
  b.classList.toggle('has-sel', names.length > 0);
  if (!keepList && !el._ms.panel.hidden) el._ms.render();
};

/* Kosongkan satu/lebih filter (reset) */
window.clearSel = function(ids) {
  window.asArr(ids).forEach(function(id) {
    var el = document.getElementById(id);
    if (!el) return;
    if (el.multiple) { for (var i = 0; i < el.options.length; i++) el.options[i].selected = false; }
    else el.value = '';
    window.msSync(id);
  });
};

window.setEl = function(id, html) {
  var el = document.getElementById(id);
  if (el) el.innerHTML = html;
};

window.setCard = function(id, value, sub) {
  var el = document.getElementById(id);
  if (!el) return;
  var valEl = el.querySelector('.stat-value');
  var subEl = el.querySelector('.stat-sub');
  if (valEl) valEl.innerHTML = value;
  if (subEl) subEl.innerHTML = sub || '';
};

/* ═══════════════════════════════════════════════
   Unique Beneficiary Helpers
   Key unik = nama(lowercase) + '|' + desa
   Satu orang yang ikut banyak kegiatan tetap dihitung 1
═══════════════════════════════════════════════ */

/* benefKey: kembalikan unique key untuk satu row benef */
window.benefKey = function(r) {
  var B = window.B;
  return (r[B.nama]||'').toLowerCase() + '|' + (r[B.desa]||'');
};

/* countUniqBenef: hitung jumlah orang unik dalam array benef */
window.countUniqBenef = function(arr) {
  var s = {};
  arr.forEach(function(r) { s[benefKey(r)] = 1; });
  return Object.keys(s).length;
};

/* groupCountUniq: group by groupKeyFn, hitung orang unik per group
   Return object { groupKey: uniqueCount } */
window.groupCountUniq = function(arr, groupKeyFn) {
  var groups = {};
  arr.forEach(function(r) {
    var gk = groupKeyFn(r);
    if (!gk || gk === '—' || gk === '') return;
    if (!groups[gk]) groups[gk] = {};
    groups[gk][benefKey(r)] = 1;
  });
  var result = {};
  Object.keys(groups).forEach(function(k) {
    result[k] = Object.keys(groups[k]).length;
  });
  return result;
};

/* countUniqByGender: hitung orang unik untuk gender tertentu */
window.countUniqByGender = function(arr, gender) {
  var B = window.B;
  var s = {};
  arr.forEach(function(r) {
    if (r[B.gender] === gender) s[benefKey(r)] = 1;
  });
  return Object.keys(s).length;
};

/* ═══════════════════════════════════════════════
   Sortable tables — registry global (v4.4)
   HTML: <th class="th-sort" data-tbl="key" data-col="i">
   Renderer membaca window.SORT[key] = {col, dir}
═══════════════════════════════════════════════ */
window.SORT = {};
window._sortHandlers = {};

/* Comparator numeric-aware: angka dibanding numerik, teks pakai locale id */
window.cmpVals = function(a, b) {
  var an = (typeof a === 'number'), bn = (typeof b === 'number');
  if (an && bn) return a - b;
  var as = String(a == null ? '' : a), bs = String(b == null ? '' : b);
  /* baris kosong/— selalu di bawah */
  var ae = (!as || as === '—'), be = (!bs || bs === '—');
  if (ae && be) return 0; if (ae) return 1; if (be) return -1;
  if (/^-?\d+([.,]\d+)?$/.test(as) && /^-?\d+([.,]\d+)?$/.test(bs)) {
    return parseFloat(as.replace(',', '.')) - parseFloat(bs.replace(',', '.'));
  }
  return as.localeCompare(bs, 'id', { sensitivity: 'base' });
};

document.addEventListener('click', function(e) {
  var th = e.target && e.target.closest ? e.target.closest('th.th-sort') : null;
  if (!th) return;
  var key = th.getAttribute('data-tbl');
  var col = parseInt(th.getAttribute('data-col'), 10);
  if (!key || isNaN(col)) return;
  var st = window.SORT[key];
  if (st && st.col === col) st.dir = -st.dir;
  else st = { col: col, dir: 1 };
  window.SORT[key] = st;
  /* update indikator panah di thead terkait */
  var row = th.parentElement;
  if (row) Array.prototype.forEach.call(row.children, function(c) { c.removeAttribute('data-dir'); });
  th.setAttribute('data-dir', st.dir === 1 ? 'asc' : 'desc');
  if (window._sortHandlers[key]) window._sortHandlers[key]();
});

/* ── Laporan Singkat (tab Ringkasan): kartu teks otomatis dari data terfilter ── */
function lapEsc(x){ return String(x==null?'':x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function lapB(x){ return '<strong>'+lapEsc(x)+'</strong>'; }
function lapNum(n){ return (Number(n)||0).toLocaleString('id-ID'); }
function lapPct(a,b){ return b ? (a/b*100).toFixed(1).replace('.',',') : '0'; }
/* pairs: [[idFilter, labelFn|null, namaTampil], ...] -> "Program: A, B · Tahun: 2025" */
function lapScope(pairs){
  var out=[];
  pairs.forEach(function(p){ var t=vt(p[0],p[1]); if(t) out.push(p[2]+': '+t); });
  return out.join(' · ');
}
/* Buat/perbarui kartu di dalam .chart-grid yang memuat canvasId (tidak menambah anak langsung halaman) */
function lapRender(cardId, canvasId, scope, paras){
  var cv=document.getElementById(canvasId); if(!cv) return;
  var grid=cv.closest('.chart-grid'); if(!grid) return;
  var card=document.getElementById(cardId);
  if(!card){ card=document.createElement('div'); card.id=cardId; card.className='chart-card lap-card'; grid.appendChild(card); }
  card.innerHTML='<div class="chart-title">Laporan Singkat</div>'+
    '<div class="chart-sub">'+lapEsc(scope||'Seluruh data')+'</div>'+
    '<div class="lap-body">'+paras.map(function(p){return '<p>'+p+'</p>';}).join('')+'</div>';
}
