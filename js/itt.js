/* ═══════════════════════════════════════════════════════════════
   itt.js — Halaman ITT (Indicator Tracking Table)
   Tiga tab: ITT, Budget, Form (sub-tab ITT dan Budget).
   Hak akses ditentukan server (admin, finance, koordinator = lihat+ubah;
   staf = lihat saja). Halaman ini hanya menampilkan dan mengirim data.
═══════════════════════════════════════════════════════════════ */
(function() {
  'use strict';

  var S = { daftar: null, data: null, tab: 'itt', sub: 'itt', sibuk: false, siap: false, bulan: false,
            progItt: '', progBud: '', formProg: '', budProg: '', at: 0, seq: 0 };
  var CACHE_KEY = 'yai_itt_v1', CACHE_UMUR = 24 * 60 * 60 * 1000, SEGAR = 20000;
  var NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var JENIS = [['jumlah', 'Jumlah'], ['kumulatif', 'Kumulatif'], ['persentase', 'Persentase'], ['rata-rata', 'Rata-rata']];
  var _ubahItt = null, _ubahBud = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(id) { return document.getElementById(id); }
  function angka(v) {
    if (v === '' || v == null) return null;
    var n = Number(String(v).replace(',', '.'));
    return isFinite(n) ? n : null;
  }
  function fmt(n, d) {
    if (n == null) return '—';
    return n.toLocaleString('id-ID', { maximumFractionDigits: d == null ? 2 : d });
  }
  function rp(n) { return n == null ? '—' : 'Rp ' + Math.round(n).toLocaleString('id-ID'); }

  /* ── Server ── */
  function panggil(body) {
    body.token = window.AUTH ? window.AUTH.getToken() : '';
    return fetch(window.GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    }).then(function(r) { return r.json(); }).then(function(res) {
      if (res && res.kode === 'TOKEN') { window.AUTH.expire(); throw new Error('sesi'); }
      return res;
    });
  }
  function pesan(teks, jenis) {
    var el = $('itt-pesan');
    if (!el) return;
    el.className = teks ? jenis : '';
    el.textContent = teks || '';
    if (teks) { try { el.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }
  function gagal(e) {
    if (e && e.message === 'sesi') return;
    pesan('Tidak bisa terhubung ke server. Coba lagi.', 'err');
  }

  /* ── Gaya ── */
  function gaya() {
    if ($('itt-style')) return;
    var st = document.createElement('style');
    st.id = 'itt-style';
    st.textContent = [
      '#itt-pesan{display:none;margin-bottom:12px;padding:9px 13px;border-radius:9px;font-size:12.5px;}',
      '#itt-pesan.err{display:block;background:#FEE2E2;color:#991B1B;}',
      '#itt-pesan.ok{display:block;background:var(--green-lt);color:var(--green-text);}',
      '.itt-blok{margin-bottom:18px;}',
      '.itt-blok .table-header{flex-wrap:wrap;gap:8px;}',
      '.itt-meta{font-size:11.5px;color:var(--text3);}',
      '.itt-tbl{min-width:760px;}',
      '.itt-tbl th,.itt-tbl td{vertical-align:top;font-size:12px;}',
      '.itt-tbl td.grp{background:var(--surface-2);min-width:170px;max-width:220px;white-space:normal;overflow-wrap:anywhere;}',
      '.itt-tbl td.ind{min-width:200px;max-width:240px;white-space:normal;overflow-wrap:anywhere;}',
      '.itt-kode{font-weight:800;color:var(--orange-text);margin-right:4px;}',
      '.itt-num{text-align:right;white-space:nowrap;}',
      '.itt-m{display:none;}',
      '.itt-tbl.show-m .itt-m{display:table-cell;}',
      '.itt-in{width:64px;padding:4px 6px;border:1px solid var(--border);border-radius:6px;background:var(--card);color:var(--text);font:inherit;font-size:12px;text-align:right;}',
      '.itt-in:disabled{background:var(--surface-2);border-color:transparent;}',
      '.itt-kom{width:140px;min-height:34px;padding:4px 6px;border:1px solid var(--border);border-radius:6px;background:var(--card);color:var(--text);font:inherit;font-size:11.5px;resize:vertical;}',
      '.itt-kom:disabled{background:var(--surface-2);border-color:transparent;}',
      '.itt-p{display:inline-block;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:800;}',
      '.itt-p.h{background:var(--green-lt);color:var(--green-text);}',
      '.itt-p.k{background:var(--yellow-lt);color:var(--yellow-text);}',
      '.itt-p.m{background:var(--red-lt);color:var(--red-text);}',
      '.itt-p.n{background:var(--surface-2);color:var(--text3);}',
      '.itt-kosong{padding:26px 14px;text-align:center;color:var(--text3);font-size:12.5px;}',
      '.itt-ptabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px;}',
      '.itt-ptabs button{padding:6px 13px;border-radius:99px;border:1px solid var(--border);background:var(--card);color:var(--text);font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}',
      '.itt-ptabs button.on{background:var(--orange-lt);border-color:var(--orange);color:var(--orange-text);}',
      '.itt-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px 12px;margin-bottom:12px;}',
      '.itt-form .fg{min-width:0;}',
      '.itt-form .pasang{grid-column:1/-1;display:grid;grid-template-columns:150px minmax(0,1fr);gap:12px;}',
      '.itt-form input,.itt-form select{width:100%;box-sizing:border-box;}',
      '.itt-kunci{opacity:.45;pointer-events:none;}',
      '.itt-info{margin:0 0 12px;padding:9px 13px;border-radius:9px;font-size:12.5px;background:var(--yellow-lt);color:var(--yellow-text);}',
      '.itt-act button{padding:4px 10px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--text);font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;margin-right:4px;}',
      '.itt-act button.hapus{color:#991B1B;border-color:#FCA5A5;}',
      '.itt-sub{font-size:13px;font-weight:800;margin:18px 0 8px;}',
      '#itt-pane-form .chart-card{overflow:visible;}',
      '#itt-pane-form .chart-card:first-child{position:relative;z-index:5;}'
    ].join('');
    document.head.appendChild(st);
  }

  /* ── Olah data ── */
  function objek(tabel) {
    var kol = tabel.kolom || [], hasil = [];
    (tabel.baris || []).forEach(function(r) {
      var o = {};
      kol.forEach(function(k, i) { o[k] = r[i]; });
      hasil.push(o);
    });
    return hasil;
  }
  function bentukItt(o) {
    return {
      id: String(o.ID), kodeOC: String(o.Kode_OC || ''), outcome: o.Outcome || '', kodeIO: String(o.Kode_IO || ''), io: o.IO || '',
      kodeOP: String(o.Kode_OP || ''), output: o.Output || '', kodeInd: String(o.Kode_Indikator || ''), indikator: o.Indikator || '',
      jenis: o.Jenis_Hitungan || 'jumlah', target: angka(o.Target), tahun: parseInt(o.Tahun, 10),
      kom: [o.Komentar_K1 || '', o.Komentar_K2 || '', o.Komentar_K3 || '', o.Komentar_K4 || ''], raw: o
    };
  }
  function bentukBud(o) {
    return { id: String(o.ID), kodeOP: String(o.Kode_OP || ''), kodeAkt: String(o.Kode_Aktivitas || ''), aktivitas: o.Aktivitas || '',
             kodeBL: String(o.Kode_Budgetline || ''), item: o.Item_Budget || '', budget: angka(o.Budget_Rp) || 0 };
  }
  function urutkan(p) {
    function urut(a, b) { return String(a).localeCompare(String(b), 'id', { numeric: true }); }
    p.rows.sort(function(a, b) {
      return urut(a.kodeOC, b.kodeOC) || urut(a.kodeIO, b.kodeIO) || urut(a.kodeOP, b.kodeOP) || urut(a.kodeInd, b.kodeInd) || (a.tahun - b.tahun);
    });
    p.bud.sort(function(a, b) { return urut(a.kodeOP, b.kodeOP) || urut(a.kodeAkt, b.kodeAkt) || urut(a.kodeBL, b.kodeBL); });
  }
  function olah(p) {
    p.rows = objek(p.itt).map(bentukItt);
    p.bud = objek(p.budget).map(bentukBud);
    urutkan(p);
    delete p.itt; delete p.budget;
    return p;
  }

  /* ── Cache di browser (data lama tampil dulu, lalu diperbarui di latar belakang) ──
     Disimpan di sessionStorage per pengguna; dihapus saat logout (kuncinya terdaftar di auth.js). */
  function penggunaIni() {
    var se = window.AUTH && window.AUTH.getSession ? window.AUTH.getSession() : null;
    return se ? String(se.username || '') : '';
  }
  function simpanCache() {
    try {
      var u = penggunaIni();
      if (!u || !S.data) return;
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ u: u, at: S.at || Date.now(), daftar: S.daftar, data: S.data }));
    } catch (e) { try { sessionStorage.removeItem(CACHE_KEY); } catch (e2) {} }
  }
  function bacaCache() {
    try {
      var c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      if (!c || c.u !== penggunaIni() || !c.data || !c.daftar || (Date.now() - c.at) > CACHE_UMUR) return false;
      S.daftar = c.daftar; S.data = c.data; S.at = c.at;
      return true;
    } catch (e) { return false; }
  }
  function sedangMengetik() {
    var a = document.activeElement, h = $('page-itt');
    return !!(a && h && h.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  }

  function lengkap(p) {
    return !!(p && p.tahunMulai && p.bulanAkhir && p.tahunAkhir && p.bulanMulai &&
      (p.koordinator || []).length && (p.finance || []).length && (p.staf || []).length);
  }
  function progByName(n) { return (S.data || []).filter(function(p) { return p.program === n; })[0]; }

  /* 12 bulan tahun program: mulai bulan "bulanMulai" tahun t, lanjut 12 bulan */
  function bulanTahun(t, m) {
    var out = [], y = t, b = m || 1;
    for (var i = 0; i < 12; i++) {
      out.push(y + '-' + (b < 10 ? '0' : '') + b);
      b++;
      if (b > 12) { b = 1; y++; }
    }
    return out;
  }
  function agregat(jenis, nilai) {
    var isi = nilai.filter(function(v) { return v != null; });
    if (!isi.length) return null;
    if (jenis === 'jumlah') return isi.reduce(function(a, b) { return a + b; }, 0);
    if (jenis === 'rata-rata') return isi.reduce(function(a, b) { return a + b; }, 0) / isi.length;
    return isi[isi.length - 1];
  }
  function hitungBaris(p, r) {
    var bln = bulanTahun(r.tahun, p.bulanMulai);
    var nil = bln.map(function(k) { return angka(r.raw[k]); });
    var q = [0, 1, 2, 3].map(function(i) { return agregat(r.jenis, nil.slice(i * 3, i * 3 + 3)); });
    var th = agregat(r.jenis, nil);
    var persen = (th != null && r.target) ? th / r.target * 100 : null;
    return { bln: bln, nil: nil, q: q, th: th, persen: persen };
  }
  function kelasPersen(x) { return x == null ? 'n' : (x >= 100 ? 'h' : (x >= 50 ? 'k' : 'm')); }
  function htmlPersen(c) {
    return '<span class="itt-p ' + kelasPersen(c.persen) + '">' + (c.persen == null ? '—' : fmt(c.persen, 0) + '%') + '</span>';
  }

  /* ── Filter ── */
  function pilihan(id) { return window.vs ? window.vs(id) : []; }
  function programTampil() {
    var pr = pilihan('itt-f-prog'), st = pilihan('itt-f-staf');
    return (S.data || []).filter(function(p) {
      if (pr.length && pr.indexOf(p.program) < 0) return false;
      if (st.length && !st.some(function(n) { return (p.staf || []).indexOf(n) >= 0; })) return false;
      return true;
    }).sort(function(a, b) { return a.program.localeCompare(b.program, 'id'); });
  }
  function tahunPilih() { return pilihan('itt-f-tahun'); }
  function isiFilter() {
    var data = S.data || [];
    window.populateSel('itt-f-prog', data.map(function(p) { return p.program; }).sort());
    var st = {}, th = {};
    data.forEach(function(p) {
      (p.staf || []).forEach(function(n) { st[n] = 1; });
      p.rows.forEach(function(r) { if (r.tahun) th[r.tahun] = 1; });
    });
    window.populateSel('itt-f-staf', Object.keys(st).sort(function(a, b) { return a.localeCompare(b, 'id'); }));
    window.populateSel('itt-f-tahun', Object.keys(th).sort());
  }

  /* Tab per program (ITT dan Budget) */
  function pilihProgram(list, nama) {
    for (var i = 0; i < list.length; i++) if (list[i].program === nama) return list[i];
    return list[0] || null;
  }
  function htmlProgTabs(list, aktif, kunci) {
    var h = '<div class="itt-ptabs" role="tablist">';
    list.forEach(function(p) {
      h += '<button type="button" role="tab" data-ptab="' + kunci + '" data-p="' + esc(p.program) + '"' + (p.program === aktif ? ' class="on"' : '') + '>' + esc(p.program) + '</button>';
    });
    return h + '</div>';
  }

  /* ── Tab ITT ── */
  function selTabel(p, thFilter) {
    var rows = p.rows.filter(function(r) { return !thFilter.length || thFilter.indexOf(String(r.tahun)) >= 0; });
    var pakaiIO = p.rows.some(function(r) { return r.kodeIO; });
    var total = {};
    p.bud.forEach(function(b) { total[b.kodeOP.toLowerCase()] = (total[b.kodeOP.toLowerCase()] || 0) + b.budget; });
    var edit = !!p.edit;
    var periode = p.tahunMulai ? NAMA_BULAN[(p.bulanMulai || 1) - 1] + ' ' + p.tahunMulai + ' – ' + NAMA_BULAN[(p.bulanAkhir || 1) - 1] + ' ' + p.tahunAkhir : 'Mulai bulan ' + NAMA_BULAN[(p.bulanMulai || 1) - 1];
    var h = '<div class="table-card itt-blok"><div class="table-header"><h3>' + esc(p.program) + '</h3>' +
      '<span class="itt-meta">' + esc(periode) + ' · ' + (edit ? 'bisa diubah' : 'hanya lihat') + '</span>' +
      '<span class="tbl-count">' + rows.length + ' indikator</span></div>' +
      '<div class="tbl-scroll" style="max-height:none"><table class="data-table itt-tbl' + (S.bulan ? ' show-m' : '') + '" data-prog="' + esc(p.program) + '"><thead><tr>' +
      '<th>Outcome</th>' + (pakaiIO ? '<th>IO</th>' : '') + '<th>Output</th><th>Indikator</th><th>Tahun</th><th>Target</th>';
    var contoh = rows.length ? bulanTahun(rows[0].tahun, p.bulanMulai) : bulanTahun(new Date().getFullYear(), p.bulanMulai);
    contoh.forEach(function(k) { h += '<th class="itt-m itt-num">' + NAMA_BULAN[parseInt(k.slice(5), 10) - 1] + '</th>'; });
    h += '<th>K1</th><th>K2</th><th>K3</th><th>K4</th><th>Tahun ini</th><th>%</th><th>Budget</th><th>Komentar kuartal</th></tr></thead><tbody>';
    if (!rows.length) {
      h += '<tr><td colspan="12" class="itt-kosong">Belum ada indikator. Tambahkan lewat tab Form.</td></tr>';
    }
    var kunciOC = '', kunciIO = '', kunciOP = '';
    function span(i, f) {
      var n = 1;
      while (i + n < rows.length && f(rows[i + n]) === f(rows[i])) n++;
      return n;
    }
    rows.forEach(function(r, i) {
      var c = hitungBaris(p, r);
      var kOC = r.kodeOC, kIO = kOC + '|' + r.kodeIO, kOP = kIO + '|' + r.kodeOP;
      h += '<tr data-id="' + esc(r.id) + '">';
      if (kOC !== kunciOC) {
        h += '<td class="grp" rowspan="' + span(i, function(x) { return x.kodeOC; }) + '"><span class="itt-kode">' + esc(r.kodeOC) + '</span>' + esc(r.outcome) + '</td>';
        kunciOC = kOC; kunciIO = ''; kunciOP = '';
      }
      if (pakaiIO && kIO !== kunciIO) {
        h += '<td class="grp" rowspan="' + span(i, function(x) { return x.kodeOC + '|' + x.kodeIO; }) + '">' +
          (r.kodeIO ? '<span class="itt-kode">' + esc(r.kodeIO) + '</span>' + esc(r.io) : '<span class="itt-meta">—</span>') + '</td>';
        kunciIO = kIO; kunciOP = '';
      } else if (!pakaiIO) { kunciIO = kIO; }
      var barisOP = kOP !== kunciOP;
      if (barisOP) {
        h += '<td class="grp" rowspan="' + span(i, function(x) { return x.kodeOC + '|' + x.kodeIO + '|' + x.kodeOP; }) + '">' +
          (r.kodeOP ? '<span class="itt-kode">' + esc(r.kodeOP) + '</span>' + esc(r.output) : '<span class="itt-meta">—</span>') + '</td>';
        kunciOP = kOP;
      }
      h += '<td class="ind">' + (r.kodeInd ? '<span class="itt-kode">' + esc(r.kodeInd) + '</span>' : '') + esc(r.indikator) +
        '<div class="itt-meta">' + (r.kodeOP ? 'Output' : r.kodeIO ? 'IO' : 'Outcome') + ' · ' + esc(r.jenis) + '</div></td>';
      h += '<td>' + esc(r.tahun) + '</td><td class="itt-num">' + fmt(r.target) + '</td>';
      c.bln.forEach(function(k) {
        var v = r.raw[k];
        h += '<td class="itt-m itt-num"><input class="itt-in" type="text" inputmode="decimal" data-id="' + esc(r.id) + '" data-bln="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (edit ? '' : ' disabled') + '></td>';
      });
      c.q.forEach(function(v, j) { h += '<td class="itt-num" data-c="q' + j + '">' + fmt(v) + '</td>'; });
      h += '<td class="itt-num" data-c="th"><b>' + fmt(c.th) + '</b></td>';
      h += '<td class="itt-num" data-c="pct">' + htmlPersen(c) + '</td>';
      if (barisOP) {
        var n = span(i, function(x) { return x.kodeOC + '|' + x.kodeIO + '|' + x.kodeOP; });
        h += '<td class="grp itt-num" rowspan="' + n + '">' + (r.kodeOP ? rp(total[r.kodeOP.toLowerCase()]) : '<span class="itt-meta">—</span>') + '</td>';
      }
      h += '<td>';
      [0, 1, 2, 3].forEach(function(q) {
        h += '<textarea class="itt-kom" rows="1" placeholder="K' + (q + 1) + '" data-id="' + esc(r.id) + '" data-q="' + (q + 1) + '"' + (edit ? '' : ' disabled') + '>' + esc(r.kom[q]) + '</textarea>';
      });
      h += '</td></tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  function gambarITT() {
    var pane = $('itt-pane-itt');
    var list = programTampil(), th = tahunPilih();
    var h = '<div class="tabs-tools" style="margin-bottom:10px"><button type="button" class="tab-tool' + (S.bulan ? ' on' : '') + '" id="itt-bulan">' +
      (S.bulan ? 'Sembunyikan kolom bulan' : 'Tampilkan kolom bulan') + '</button></div>';
    var p = pilihProgram(list, S.progItt);
    if (!p) h += '<div class="itt-kosong">Belum ada program ITT yang bisa Anda lihat.</div>';
    else {
      S.progItt = p.program;
      h += htmlProgTabs(list, p.program, 'itt') + selTabel(p, th);
    }
    pane.innerHTML = h;
  }
  /* Perbarui kuartal, total, dan persen satu baris tanpa menggambar ulang tabel */
  function perbaruiBaris(prog, id) {
    var p = progByName(prog), r = p && p.rows.filter(function(x) { return x.id === id; })[0];
    if (!r) return;
    var tr = document.querySelector('#itt-pane-itt tr[data-id="' + id + '"]');
    if (!tr) return;
    var c = hitungBaris(p, r);
    c.q.forEach(function(v, j) { var td = tr.querySelector('[data-c="q' + j + '"]'); if (td) td.textContent = fmt(v); });
    var th = tr.querySelector('[data-c="th"]'); if (th) th.innerHTML = '<b>' + fmt(c.th) + '</b>';
    var pc = tr.querySelector('[data-c="pct"]'); if (pc) pc.innerHTML = htmlPersen(c);
  }

  /* ── Tab Budget (tabel) ── */
  function gambarBudget() {
    var pane = $('itt-pane-budget');
    var list = programTampil();
    var p = pilihProgram(list, S.progBud);
    if (!p) { pane.innerHTML = '<div class="itt-kosong">Belum ada program yang bisa Anda lihat.</div>'; return; }
    S.progBud = p.program;
    var jml = p.bud.reduce(function(a, b) { return a + b.budget; }, 0);
    var h = htmlProgTabs(list, p.program, 'bud') +
      '<div class="table-card itt-blok"><div class="table-header"><h3>' + esc(p.program) + '</h3>' +
      '<span class="itt-meta">Total ' + rp(jml) + '</span><span class="tbl-count">' + p.bud.length + ' baris</span></div>' +
      '<div class="tbl-scroll" style="max-height:none"><table class="data-table"><thead><tr><th>Output</th><th>Aktivitas</th><th>Budgetline</th><th>Item budget</th><th class="itt-num">Budget</th>' +
      (p.edit ? '<th>Aksi</th>' : '') + '</tr></thead><tbody>';
    if (!p.bud.length) h += '<tr><td colspan="6" class="itt-kosong">Belum ada budget.' + (p.edit ? ' Tambahkan lewat tab Form, sub-tab Budget.' : '') + '</td></tr>';
    p.bud.forEach(function(b) {
      h += '<tr><td><span class="itt-kode">' + esc(b.kodeOP) + '</span></td><td><span class="itt-kode">' + esc(b.kodeAkt) + '</span>' + esc(b.aktivitas) +
        '</td><td>' + esc(b.kodeBL) + '</td><td>' + esc(b.item) + '</td><td class="itt-num">' + rp(b.budget) + '</td>' +
        (p.edit ? '<td class="itt-act"><button type="button" data-bud-ubah="' + esc(b.id) + '" data-prog="' + esc(p.program) + '">Ubah</button><button type="button" class="hapus" data-bud-hapus="' + esc(b.id) + '" data-prog="' + esc(p.program) + '">Hapus</button></td>' : '') + '</tr>';
    });
    pane.innerHTML = h + '</tbody></table></div></div>';
  }

  /* ── Tab Form ── */
  function opsiBulan(sel) {
    return NAMA_BULAN.map(function(n, i) { return '<option value="' + (i + 1) + '"' + (sel === i + 1 ? ' selected' : '') + '>' + n + '</option>'; }).join('');
  }
  function opsiTahun(dari, sampai, sel) {
    var o = '';
    for (var y = dari; y <= sampai; y++) o += '<option value="' + y + '"' + (sel === y ? ' selected' : '') + '>' + y + '</option>';
    return o;
  }
  function programForm() {
    var dft = S.daftar || { program: [], programBaru: [] };
    return dft.program.filter(function(p) { return p.edit; }).map(function(p) { return p.program; }).concat(dft.programBaru)
      .sort(function(a, b) { return a.localeCompare(b, 'id'); });
  }
  function gambarForm() {
    var pane = $('itt-pane-form');
    var bisa = programForm();
    if (!bisa.length) { pane.innerHTML = '<div class="itt-kosong">Anda tidak punya program yang bisa diubah.</div>'; return; }
    if (bisa.indexOf(S.formProg) < 0) S.formProg = bisa[0];
    var h = '<div class="itt-ptabs" role="tablist"><button type="button" data-fsub="itt"' + (S.sub === 'itt' ? ' class="on"' : '') + '>ITT</button>' +
      '<button type="button" data-fsub="budget"' + (S.sub === 'budget' ? ' class="on"' : '') + '>Budget</button></div>';
    pane.innerHTML = h + '<div id="itt-sub-isi"></div>';
    if (S.sub === 'budget') gambarFormBudget(bisa); else gambarFormITT(bisa);
  }
  function opsiProgram(bisa, sel) {
    return bisa.map(function(n) { return '<option' + (n === sel ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('');
  }
  function gambarFormITT(bisa) {
    var dft = S.daftar || { pilihan: { staf: [] } };
    var th = new Date().getFullYear();
    var stafOpt = ((dft.pilihan || {}).staf || []).map(function(n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
    var h = '<div class="chart-card"><div class="itt-form"><div class="fg"><label>Program</label><select id="ff-prog">' + opsiProgram(bisa, S.formProg) + '</select></div></div>' +
      '<div class="chart-title">1. Pengaturan program</div>' +
      '<div class="chart-sub">Lengkapi semuanya lalu simpan. Staf yang dipilih akan melihat ITT dan budget program ini. Bagian 2 terbuka setelah ini tersimpan.</div>' +
      '<div class="itt-form">' +
      '<div class="fg"><label>Tahun mulai</label><select id="ff-thm"></select></div>' +
      '<div class="fg"><label>Bulan mulai</label><select id="ff-bulan">' + opsiBulan(1) + '</select></div>' +
      '<div class="fg"><label>Tahun berakhir</label><select id="ff-tha"></select></div>' +
      '<div class="fg"><label>Bulan berakhir</label><select id="ff-bla">' + opsiBulan(12) + '</select></div>' +
      '<div class="fg"><label>Koordinator</label><select id="ff-koor">' + stafOpt + '</select></div>' +
      '<div class="fg"><label>Finance</label><select id="ff-fin">' + stafOpt + '</select></div>' +
      '<div class="fg"><label>Staf</label><select id="ff-staf">' + stafOpt + '</select></div></div>' +
      '<button class="btn-filter primary" type="button" id="ff-simpan-prog">Simpan pengaturan program</button></div>' +
      '<div class="chart-card" style="margin-top:14px" id="fi-kartu"><div class="chart-title" id="fi-judul">2. Indikator</div>' +
      '<div class="chart-sub">Satu baris = satu indikator untuk satu tahun. Kosongkan kode dan nama IO bila program tidak memakai IO.</div>' +
      '<div id="fi-info"></div><div id="fi-isi">' +
      '<div class="itt-form">' +
      '<div class="pasang"><div class="fg"><label>Kode outcome</label><input id="fi-koc" maxlength="40"></div><div class="fg"><label>Outcome</label><input id="fi-oc" maxlength="600"></div></div>' +
      '<div class="pasang"><div class="fg"><label>Kode IO</label><input id="fi-kio" maxlength="40"></div><div class="fg"><label>IO (opsional)</label><input id="fi-io" maxlength="600"></div></div>' +
      '<div class="pasang"><div class="fg"><label>Kode output</label><input id="fi-kop" maxlength="40"></div><div class="fg"><label>Output</label><input id="fi-op" maxlength="600"></div></div>' +
      '<div class="pasang"><div class="fg"><label>Kode indikator</label><input id="fi-kind" maxlength="40"></div><div class="fg"><label>Indikator</label><input id="fi-ind" maxlength="600"></div></div>' +
      '<div class="fg"><label>Jenis hitungan</label><select id="fi-jenis">' + JENIS.map(function(j) { return '<option value="' + j[0] + '">' + j[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="fg"><label>Tahun</label><select id="fi-tahun"><option>' + th + '</option></select></div>' +
      '<div class="fg"><label>Target</label><input id="fi-target" type="text" inputmode="decimal"></div></div>' +
      '<button class="btn-filter primary" type="button" id="fi-simpan">Simpan indikator</button> ' +
      '<button class="btn-filter secondary" type="button" id="fi-batal" style="display:none">Batal ubah</button>' +
      '<div class="itt-sub">Indikator terdaftar</div><div id="fi-daftar"></div></div></div>';
    $('itt-sub-isi').innerHTML = h;
    ['ff-koor', 'ff-fin', 'ff-staf'].forEach(function(id) { window.msInit(id); });
    $('ff-prog').addEventListener('change', function() { S.formProg = $('ff-prog').value; _ubahItt = null; isiPengaturan(); daftarIndikator(); });
    isiPengaturan();
    daftarIndikator();
  }
  function setMulti(id, arr) {
    var el = $(id);
    for (var i = 0; i < el.options.length; i++) el.options[i].selected = arr.indexOf(el.options[i].value) >= 0;
    window.msSync(id);
  }
  function isiPengaturan() {
    var p = progByName($('ff-prog').value), th = new Date().getFullYear();
    var dari = Math.min(th - 2, p && p.tahunMulai ? p.tahunMulai : th), sampai = Math.max(th + 8, p && p.tahunAkhir ? p.tahunAkhir : th);
    $('ff-thm').innerHTML = opsiTahun(dari, sampai, p && p.tahunMulai ? p.tahunMulai : th);
    $('ff-tha').innerHTML = opsiTahun(dari, sampai, p && p.tahunAkhir ? p.tahunAkhir : th);
    $('ff-bulan').innerHTML = opsiBulan(p ? p.bulanMulai : 1);
    $('ff-bla').innerHTML = opsiBulan(p && p.bulanAkhir ? p.bulanAkhir : 12);
    setMulti('ff-koor', p ? p.koordinator || [] : []);
    setMulti('ff-fin', p ? p.finance || [] : []);
    setMulti('ff-staf', p ? p.staf || [] : []);
  }
  function kunciIndikator(p) {
    var ok = lengkap(p), kartu = $('fi-isi'), info = $('fi-info');
    kartu.classList.toggle('itt-kunci', !ok);
    [].forEach.call(kartu.querySelectorAll('input,select,button'), function(el) { el.disabled = !ok; });
    info.innerHTML = ok ? '' : '<div class="itt-info">Lengkapi dan simpan 1. Pengaturan program (tahun dan bulan mulai, tahun dan bulan berakhir, koordinator, finance, dan staf) agar bagian ini terbuka.</div>';
    if (ok) $('fi-tahun').innerHTML = opsiTahun(p.tahunMulai, p.tahunAkhir, p.tahunMulai);
  }
  function daftarIndikator() {
    var p = progByName($('ff-prog').value), el = $('fi-daftar');
    kunciIndikator(p);
    if (!p || !p.rows.length) { el.innerHTML = '<div class="itt-kosong">Belum ada indikator untuk program ini.</div>'; return; }
    var h = '<div class="tbl-scroll" style="max-height:none"><table class="data-table"><thead><tr><th>Outcome</th><th>IO</th><th>Output</th><th>Indikator</th><th>Tahun</th><th>Target</th><th>Aksi</th></tr></thead><tbody>';
    p.rows.forEach(function(r) {
      h += '<tr><td>' + esc(r.kodeOC) + '</td><td>' + esc(r.kodeIO || '—') + '</td><td>' + esc(r.kodeOP || '—') + '</td><td>' + esc((r.kodeInd ? r.kodeInd + ' ' : '') + r.indikator) + '</td><td>' + esc(r.tahun) + '</td><td class="itt-num">' + fmt(r.target) +
        '</td><td class="itt-act"><button type="button" data-itt-ubah="' + esc(r.id) + '">Ubah</button><button type="button" class="hapus" data-itt-hapus="' + esc(r.id) + '">Hapus</button></td></tr>';
    });
    el.innerHTML = h + '</tbody></table></div>';
  }
  function simpanProgram() {
    kirim({ action: 'dbIttProgramSimpan', program: $('ff-prog').value, tahunMulai: $('ff-thm').value, bulanMulai: $('ff-bulan').value,
            tahunAkhir: $('ff-tha').value, bulanAkhir: $('ff-bla').value,
            koordinator: window.vs('ff-koor'), finance: window.vs('ff-fin'), staf: window.vs('ff-staf') }, 'Pengaturan program disimpan.');
  }
  function simpanIndikator(sinkron) {
    var item = { id: _ubahItt ? _ubahItt.id : '', kodeOC: $('fi-koc').value, outcome: $('fi-oc').value, kodeIO: $('fi-kio').value, io: $('fi-io').value,
                 kodeOP: $('fi-kop').value, output: $('fi-op').value, kodeInd: $('fi-kind').value, indikator: $('fi-ind').value,
                 jenis: $('fi-jenis').value, tahun: $('fi-tahun').value, target: $('fi-target').value };
    var body = { action: 'dbIttSimpan', program: $('ff-prog').value, item: item };
    if (sinkron === true) body.sinkron = true;
    kirim(body, 'Indikator disimpan.', function(res) {
      if (res.perluSinkron && window.confirm(res.error + '\n\nSamakan nama di semua baris dengan kode ini?')) { simpanIndikator(true); return true; }
      return false;
    });
  }
  function ubahItt(id) {
    var p = progByName($('ff-prog').value), r = p && p.rows.filter(function(x) { return x.id === id; })[0];
    if (!r) return;
    _ubahItt = r;
    $('fi-koc').value = r.kodeOC; $('fi-oc').value = r.outcome; $('fi-kio').value = r.kodeIO; $('fi-io').value = r.io;
    $('fi-kop').value = r.kodeOP; $('fi-op').value = r.output; $('fi-kind').value = r.kodeInd; $('fi-ind').value = r.indikator;
    $('fi-jenis').value = r.jenis; $('fi-tahun').value = r.tahun; $('fi-target').value = r.target == null ? '' : r.target;
    $('fi-judul').textContent = '2. Indikator (mengubah ' + r.kodeInd + ')';
    $('fi-batal').style.display = '';
    $('fi-judul').scrollIntoView({ block: 'start' });
  }

  /* Sub-tab Budget pada tab Form */
  function gambarFormBudget(bisa) {
    var h = '<div class="chart-card"><div class="chart-title" id="bf-judul">Tambah budget</div>' +
      '<div class="chart-sub">Budget terhubung ke output yang sudah didaftarkan di sub-tab ITT.</div><div class="itt-form">' +
      '<div class="fg"><label>Program</label><select id="bf-prog">' + opsiProgram(bisa, S.formProg) + '</select></div>' +
      '<div class="fg"><label>Output</label><select id="bf-op"></select></div>' +
      '<div class="pasang"><div class="fg"><label>Kode aktivitas</label><input id="bf-kakt" type="text" maxlength="40"></div><div class="fg"><label>Aktivitas</label><input id="bf-akt" type="text" maxlength="600"></div></div>' +
      '<div class="pasang"><div class="fg"><label>Kode budgetline</label><input id="bf-kbl" type="text" maxlength="60"></div><div class="fg"><label>Item budget</label><input id="bf-item" type="text" maxlength="600"></div></div>' +
      '<div class="fg"><label>Budget (Rp)</label><input id="bf-rp" type="text" inputmode="numeric"></div></div>' +
      '<button class="btn-filter primary" type="button" id="bf-simpan">Simpan budget</button> ' +
      '<button class="btn-filter secondary" type="button" id="bf-batal" style="display:none">Batal ubah</button>' +
      '<div class="itt-sub">Budget terdaftar</div><div id="bf-daftar"></div></div>';
    $('itt-sub-isi').innerHTML = h;
    $('bf-prog').addEventListener('change', function() { S.formProg = $('bf-prog').value; _ubahBud = null; isiOutput(); daftarBudget(); });
    isiOutput();
    daftarBudget();
  }
  function isiOutput(pilih) {
    var p = progByName($('bf-prog').value), sudah = {}, o = '';
    (p ? p.rows : []).forEach(function(r) {
      if (!r.kodeOP || sudah[r.kodeOP.toLowerCase()]) return;
      sudah[r.kodeOP.toLowerCase()] = 1;
      o += '<option value="' + esc(r.kodeOP) + '">' + esc(r.kodeOP + ' — ' + r.output) + '</option>';
    });
    $('bf-op').innerHTML = o || '<option value="">(daftarkan output di sub-tab ITT)</option>';
    if (pilih) $('bf-op').value = pilih;
  }
  function daftarBudget() {
    var p = progByName($('bf-prog').value), el = $('bf-daftar');
    if (!p || !p.bud.length) { el.innerHTML = '<div class="itt-kosong">Belum ada budget untuk program ini.</div>'; return; }
    var h = '<div class="tbl-scroll" style="max-height:none"><table class="data-table"><thead><tr><th>Output</th><th>Aktivitas</th><th>Budgetline</th><th>Item</th><th class="itt-num">Budget</th><th>Aksi</th></tr></thead><tbody>';
    p.bud.forEach(function(b) {
      h += '<tr><td>' + esc(b.kodeOP) + '</td><td>' + esc(b.kodeAkt + ' ' + b.aktivitas) + '</td><td>' + esc(b.kodeBL) + '</td><td>' + esc(b.item) + '</td><td class="itt-num">' + rp(b.budget) +
        '</td><td class="itt-act"><button type="button" data-bud-ubah="' + esc(b.id) + '" data-prog="' + esc(p.program) + '">Ubah</button><button type="button" class="hapus" data-bud-hapus="' + esc(b.id) + '" data-prog="' + esc(p.program) + '">Hapus</button></td></tr>';
    });
    el.innerHTML = h + '</tbody></table></div>';
  }
  function simpanBudget() {
    var b = { id: _ubahBud ? _ubahBud.id : '', kodeOP: $('bf-op').value, kodeAkt: $('bf-kakt').value, aktivitas: $('bf-akt').value, kodeBL: $('bf-kbl').value, item: $('bf-item').value, budget: $('bf-rp').value };
    kirim({ action: 'dbBudgetSimpan', program: $('bf-prog').value, budget: b }, 'Budget disimpan.');
  }
  function ubahBud(prog, id) {
    var p = progByName(prog), b = p && p.bud.filter(function(x) { return x.id === id; })[0];
    if (!b) return;
    S.tab = 'form'; S.sub = 'budget'; S.formProg = prog;
    gambar();
    _ubahBud = b;
    isiOutput(b.kodeOP);
    $('bf-kakt').value = b.kodeAkt; $('bf-akt').value = b.aktivitas; $('bf-kbl').value = b.kodeBL; $('bf-item').value = b.item; $('bf-rp').value = b.budget;
    $('bf-judul').textContent = 'Ubah budget';
    $('bf-batal').style.display = '';
    $('bf-judul').scrollIntoView({ block: 'start' });
  }

  /* ── Kirim, lalu pasang hasilnya langsung ke data di layar (tanpa memuat ulang dari server) ── */
  function int(v) { return parseInt(v, 10); }
  function terapkan(body, res) {
    S.seq++;
    var p = progByName(body.program), it, raw, i;
    if (body.action === 'dbIttProgramSimpan') {
      if (!p) {
        p = { program: body.program, edit: true, rows: [], bud: [] };
        S.data.push(p);
        S.daftar.program.push({ program: body.program, bulanMulai: int(body.bulanMulai), edit: true });
        S.daftar.programBaru = (S.daftar.programBaru || []).filter(function(n) { return n !== body.program; });
      }
      p.bulanMulai = int(body.bulanMulai); p.tahunMulai = int(body.tahunMulai);
      p.bulanAkhir = int(body.bulanAkhir); p.tahunAkhir = int(body.tahunAkhir);
      p.koordinator = body.koordinator || []; p.finance = body.finance || []; p.staf = body.staf || [];
      S.daftar.program.forEach(function(d) { if (d.program === body.program) d.bulanMulai = p.bulanMulai; });
    } else if (!p) { return; }
    else if (body.action === 'dbIttSimpan') {
      it = body.item;
      raw = { ID: res.id, Kode_OC: String(it.kodeOC).trim(), Outcome: String(it.outcome).trim(), Kode_IO: String(it.kodeIO || '').trim(), IO: String(it.io || '').trim(),
              Kode_OP: String(it.kodeOP).trim(), Output: String(it.output).trim(), Kode_Indikator: String(it.kodeInd).trim(), Indikator: String(it.indikator).trim(),
              Jenis_Hitungan: String(it.jenis).toLowerCase(), Target: angka(it.target), Tahun: int(it.tahun) };
      var lama = p.rows.filter(function(r) { return r.id === String(res.id); })[0];
      if (lama) { for (var k in raw) lama.raw[k] = raw[k]; p.rows[p.rows.indexOf(lama)] = bentukItt(lama.raw); }
      else { raw.Komentar_K1 = raw.Komentar_K2 = raw.Komentar_K3 = raw.Komentar_K4 = ''; p.rows.push(bentukItt(raw)); }
      urutkan(p);
    } else if (body.action === 'dbIttHapus') {
      p.rows = p.rows.filter(function(r) { return r.id !== String(body.id); });
    } else if (body.action === 'dbBudgetSimpan') {
      var b = body.budget;
      raw = { ID: res.id, Kode_OP: String(b.kodeOP).trim(), Kode_Aktivitas: String(b.kodeAkt).trim(), Aktivitas: String(b.aktivitas).trim(),
              Kode_Budgetline: String(b.kodeBL).trim(), Item_Budget: String(b.item).trim(), Budget_Rp: angka(b.budget) };
      p.bud = p.bud.filter(function(x) { return x.id !== String(res.id); });
      p.bud.push(bentukBud(raw));
      urutkan(p);
    } else if (body.action === 'dbBudgetHapus') {
      p.bud = p.bud.filter(function(x) { return x.id !== String(body.id); });
    }
    S.at = Date.now();
    simpanCache();
  }
  function kirim(body, ok, tanganiGagal) {
    if (S.sibuk) return;
    S.sibuk = true;
    pesan('Menyimpan…', 'ok');
    panggil(body).then(function(res) {
      S.sibuk = false;
      if (res && res.ok) {
        _ubahItt = null; _ubahBud = null;
        if (body.sinkron === true) { pesan(ok, 'ok'); return muat(); }
        terapkan(body, res);
        isiFilter();
        gambar();
        pesan(ok, 'ok');
        return;
      }
      if (tanganiGagal && res && tanganiGagal(res)) return;
      pesan((res && res.error) || 'Gagal menyimpan.', 'err');
    }).catch(function(e) { S.sibuk = false; gagal(e); });
  }
  /* sunyi = pembaruan di latar belakang: tampilan lama tetap dipakai sampai data baru tiba */
  function muat(sunyi) {
    var seq = S.seq;
    return Promise.all([panggil({ action: 'dbIttDaftar' }), panggil({ action: 'dbIttBaca' })]).then(function(r) {
      if (!r[0] || !r[0].ok || !r[1] || !r[1].ok) {
        if (!sunyi || !S.data) pesan((r[0] && r[0].error) || (r[1] && r[1].error) || 'Gagal memuat data.', 'err');
        return;
      }
      if (seq !== S.seq) return;   /* ada perubahan lokal sejak permintaan ini dikirim */
      S.daftar = r[0];
      S.data = r[1].program.map(olah);
      S.at = Date.now();
      simpanCache();
      if (sunyi && sedangMengetik()) return;
      tampilkan();
    }).catch(function(e) { if (!sunyi || !S.data) gagal(e); });
  }
  function tampilkan() {
    var adaEdit = S.daftar.program.some(function(p) { return p.edit; }) || (S.daftar.programBaru || []).length > 0;
    var tf = document.querySelector('#itt-tabs [data-itt="form"]');
    if (tf) tf.style.display = adaEdit ? '' : 'none';
    if (!adaEdit && S.tab === 'form') S.tab = 'itt';
    isiFilter();
    gambar();
  }

  /* ── Tampilan ── */
  function gambar() {
    ['itt', 'budget', 'form'].forEach(function(k) {
      var p = $('itt-pane-' + k);
      if (p) p.style.display = k === S.tab ? '' : 'none';
      var b = document.querySelector('#itt-tabs [data-itt="' + k + '"]');
      if (b) { b.classList.toggle('active', k === S.tab); b.setAttribute('aria-selected', k === S.tab ? 'true' : 'false'); }
    });
    $('itt-filter').style.display = S.tab === 'form' ? 'none' : '';
    if (S.tab === 'itt') gambarITT();
    else if (S.tab === 'budget') gambarBudget();
    else gambarForm();
  }

  function pasang() {
    if (S.siap) return;
    S.siap = true;
    gaya();
    $('itt-tabs').innerHTML = '<div class="tabs-list" role="tablist">' +
      '<button type="button" role="tab" class="tab-btn" data-itt="itt">ITT</button>' +
      '<button type="button" role="tab" class="tab-btn" data-itt="budget">Budget</button>' +
      '<button type="button" role="tab" class="tab-btn" data-itt="form">Form</button></div>';
    window.msInitAll(['itt-f-prog', 'itt-f-staf', 'itt-f-tahun']);
    $('itt-tabs').addEventListener('click', function(e) {
      var b = e.target.closest ? e.target.closest('button[data-itt]') : null;
      if (b) { S.tab = b.getAttribute('data-itt'); pesan(''); gambar(); }
    });
    ['itt-f-prog', 'itt-f-staf', 'itt-f-tahun'].forEach(function(id) { $(id).addEventListener('change', gambar); });
    $('itt-reset').addEventListener('click', function() { window.clearSel(['itt-f-prog', 'itt-f-staf', 'itt-f-tahun']); gambar(); });
    var halaman = $('page-itt');
    halaman.addEventListener('click', function(e) {
      var t = e.target.closest ? e.target.closest('button,textarea,input') : null;
      if (!t) return;
      if (t.id === 'itt-bulan') { S.bulan = !S.bulan; gambarITT(); }
      else if (t.hasAttribute('data-ptab')) {
        if (t.getAttribute('data-ptab') === 'itt') { S.progItt = t.getAttribute('data-p'); gambarITT(); }
        else { S.progBud = t.getAttribute('data-p'); gambarBudget(); }
      }
      else if (t.hasAttribute('data-fsub')) { S.sub = t.getAttribute('data-fsub'); _ubahItt = null; _ubahBud = null; gambarForm(); }
      else if (t.id === 'ff-simpan-prog') simpanProgram();
      else if (t.id === 'fi-simpan') simpanIndikator(false);
      else if (t.id === 'fi-batal') { _ubahItt = null; gambarForm(); }
      else if (t.id === 'bf-simpan') simpanBudget();
      else if (t.id === 'bf-batal') { _ubahBud = null; gambarForm(); }
      else if (t.hasAttribute('data-itt-ubah')) ubahItt(t.getAttribute('data-itt-ubah'));
      else if (t.hasAttribute('data-itt-hapus')) {
        if (window.confirm('Hapus indikator ini? Capaian dan komentarnya ikut terhapus.')) kirim({ action: 'dbIttHapus', program: $('ff-prog').value, id: t.getAttribute('data-itt-hapus') }, 'Indikator dihapus.');
      }
      else if (t.hasAttribute('data-bud-ubah')) ubahBud(t.getAttribute('data-prog'), t.getAttribute('data-bud-ubah'));
      else if (t.hasAttribute('data-bud-hapus')) {
        if (window.confirm('Hapus baris budget ini?')) kirim({ action: 'dbBudgetHapus', program: t.getAttribute('data-prog'), id: t.getAttribute('data-bud-hapus') }, 'Budget dihapus.');
      }
    });
    halaman.addEventListener('change', function(e) {
      var t = e.target;
      if (t.classList && t.classList.contains('itt-in')) {
        var prog = t.closest('table').getAttribute('data-prog'), id = t.getAttribute('data-id'), bln = t.getAttribute('data-bln');
        var v = t.value.trim();
        if (v !== '' && (angka(v) == null || angka(v) < 0)) { pesan('Capaian harus berupa angka nol atau lebih.', 'err'); return; }
        panggil({ action: 'dbIttCapaian', program: prog, id: id, bulan: bln, nilai: v }).then(function(res) {
          if (res && res.ok) {
            var p = progByName(prog), r = p && p.rows.filter(function(x) { return x.id === id; })[0];
            if (r) { r.raw[bln] = v === '' ? '' : v; S.seq++; S.at = Date.now(); perbaruiBaris(prog, id); simpanCache(); }
            pesan('Capaian disimpan.', 'ok');
          } else pesan((res && res.error) || 'Gagal menyimpan capaian.', 'err');
        }).catch(gagal);
      } else if (t.classList && t.classList.contains('itt-kom')) {
        var prog2 = t.closest('table').getAttribute('data-prog'), id2 = t.getAttribute('data-id'), q = parseInt(t.getAttribute('data-q'), 10);
        panggil({ action: 'dbIttKomentar', program: prog2, id: id2, kuartal: q, komentar: t.value }).then(function(res) {
          if (res && res.ok) {
            var p2 = progByName(prog2), r2 = p2 && p2.rows.filter(function(x) { return x.id === id2; })[0];
            if (r2) { r2.kom[q - 1] = t.value; r2.raw['Komentar_K' + q] = t.value; S.seq++; S.at = Date.now(); simpanCache(); }
            pesan('Komentar disimpan.', 'ok');
          } else pesan((res && res.error) || 'Gagal menyimpan komentar.', 'err');
        }).catch(gagal);
      }
    });
  }

  window.bukaITT = function() {
    pasang();
    if (!S.data) bacaCache();
    if (S.data) {
      tampilkan();
      if (Date.now() - S.at > SEGAR) muat(true);
    } else {
      ['itt', 'budget', 'form'].forEach(function(k) { var el = $('itt-pane-' + k); if (el) el.innerHTML = '<div class="itt-kosong">Memuat data…</div>'; });
      muat();
    }
  };
})();
