/* ═══════════════════════════════════════════════════════════════
   itt.js — Halaman ITT (Indicator Tracking Table)
   Tiga tab: ITT, Budget, Form. Hak akses ditentukan server
   (admin, finance, koordinator = lihat+ubah; staf = lihat saja).
   Halaman ini hanya menampilkan dan mengirim data.
═══════════════════════════════════════════════════════════════ */
(function() {
  'use strict';

  var S = { daftar: null, data: null, tab: 'itt', sibuk: false, siap: false, bulan: false };
  var NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var JENIS = [['jumlah', 'Jumlah'], ['kumulatif', 'Kumulatif'], ['persentase', 'Persentase'], ['rata-rata', 'Rata-rata']];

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
      '.itt-tbl{min-width:900px;}',
      '.itt-tbl th,.itt-tbl td{vertical-align:top;font-size:12px;}',
      '.itt-tbl td.grp{background:var(--surface-2);}',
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
      '.itt-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px 12px;margin-bottom:12px;}',
      '.itt-form .fg{min-width:0;}',
      '.itt-form .fg.lebar{grid-column:1/-1;}',
      '.itt-form input,.itt-form select{width:100%;box-sizing:border-box;}',
      '.itt-act button{padding:4px 10px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--text);font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;margin-right:4px;}',
      '.itt-act button.hapus{color:#991B1B;border-color:#FCA5A5;}',
      '.itt-sub{font-size:13px;font-weight:800;margin:18px 0 8px;}'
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
  function olah(p) {
    var itt = objek(p.itt).map(function(o) {
      return {
        id: String(o.ID), kodeOC: String(o.Kode_OC || ''), outcome: o.Outcome || '', kodeIO: String(o.Kode_IO || ''), io: o.IO || '',
        kodeOP: String(o.Kode_OP || ''), output: o.Output || '', kodeInd: String(o.Kode_Indikator || ''), indikator: o.Indikator || '',
        jenis: o.Jenis_Hitungan || 'jumlah', target: angka(o.Target), tahun: parseInt(o.Tahun, 10),
        kom: [o.Komentar_K1 || '', o.Komentar_K2 || '', o.Komentar_K3 || '', o.Komentar_K4 || ''], raw: o
      };
    });
    var bud = objek(p.budget).map(function(o) {
      return { id: String(o.ID), kodeOP: String(o.Kode_OP || ''), kodeAkt: String(o.Kode_Aktivitas || ''), aktivitas: o.Aktivitas || '',
               kodeBL: String(o.Kode_Budgetline || ''), item: o.Item_Budget || '', budget: angka(o.Budget_Rp) || 0 };
    });
    function urut(a, b) { return String(a).localeCompare(String(b), 'id', { numeric: true }); }
    itt.sort(function(a, b) {
      return urut(a.kodeOC, b.kodeOC) || urut(a.kodeIO, b.kodeIO) || urut(a.kodeOP, b.kodeOP) || urut(a.kodeInd, b.kodeInd) || (a.tahun - b.tahun);
    });
    bud.sort(function(a, b) { return urut(a.kodeOP, b.kodeOP) || urut(a.kodeAkt, b.kodeAkt) || urut(a.kodeBL, b.kodeBL); });
    p.rows = itt;
    p.bud = bud;
    return p;
  }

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

  /* ── Filter ── */
  function pilihan(id) { return window.vs ? window.vs(id) : []; }
  function programTampil() {
    var pr = pilihan('itt-f-prog'), st = pilihan('itt-f-staf');
    return (S.data || []).filter(function(p) {
      if (pr.length && pr.indexOf(p.program) < 0) return false;
      if (st.length && !st.some(function(n) { return (p.staf || []).indexOf(n) >= 0; })) return false;
      return true;
    });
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

  /* ── Tab ITT ── */
  function selTabel(p, thFilter) {
    var rows = p.rows.filter(function(r) { return !thFilter.length || thFilter.indexOf(String(r.tahun)) >= 0; });
    var pakaiIO = p.rows.some(function(r) { return r.kodeIO; });
    var total = {};
    p.bud.forEach(function(b) { total[b.kodeOP.toLowerCase()] = (total[b.kodeOP.toLowerCase()] || 0) + b.budget; });
    var edit = !!p.edit;
    var h = '<div class="table-card itt-blok"><div class="table-header"><h3>' + esc(p.program) + '</h3>' +
      '<span class="itt-meta">Mulai bulan ' + esc(NAMA_BULAN[(p.bulanMulai || 1) - 1]) + ' · ' + (edit ? 'bisa diubah' : 'hanya lihat') + '</span>' +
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
      h += '<tr>';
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
        h += '<td class="grp" rowspan="' + span(i, function(x) { return x.kodeOC + '|' + x.kodeIO + '|' + x.kodeOP; }) + '"><span class="itt-kode">' + esc(r.kodeOP) + '</span>' + esc(r.output) + '</td>';
        kunciOP = kOP;
      }
      h += '<td><span class="itt-kode">' + esc(r.kodeInd) + '</span>' + esc(r.indikator) + '<div class="itt-meta">' + esc(r.jenis) + '</div></td>';
      h += '<td>' + esc(r.tahun) + '</td><td class="itt-num">' + fmt(r.target) + '</td>';
      c.bln.forEach(function(k, j) {
        var v = r.raw[k];
        h += '<td class="itt-m itt-num"><input class="itt-in" type="text" inputmode="decimal" data-id="' + esc(r.id) + '" data-bln="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (edit ? '' : ' disabled') + '></td>';
      });
      c.q.forEach(function(v) { h += '<td class="itt-num">' + fmt(v) + '</td>'; });
      h += '<td class="itt-num"><b>' + fmt(c.th) + '</b></td>';
      h += '<td class="itt-num"><span class="itt-p ' + kelasPersen(c.persen) + '">' + (c.persen == null ? '—' : fmt(c.persen, 0) + '%') + '</span></td>';
      if (barisOP) {
        var n = span(i, function(x) { return x.kodeOC + '|' + x.kodeIO + '|' + x.kodeOP; });
        h += '<td class="grp itt-num" rowspan="' + n + '">' + rp(total[r.kodeOP.toLowerCase()]) + '</td>';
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
    if (!list.length) h += '<div class="itt-kosong">Belum ada program ITT yang bisa Anda lihat.</div>';
    list.forEach(function(p) { h += selTabel(p, th); });
    pane.innerHTML = h;
  }

  /* ── Tab Budget ── */
  function gambarBudget() {
    var pane = $('itt-pane-budget');
    var list = programTampil();
    var h = '';
    if (!list.length) h = '<div class="itt-kosong">Belum ada program yang bisa Anda lihat.</div>';
    list.forEach(function(p) {
      var jml = p.bud.reduce(function(a, b) { return a + b.budget; }, 0);
      h += '<div class="table-card itt-blok"><div class="table-header"><h3>' + esc(p.program) + '</h3>' +
        '<span class="itt-meta">Total ' + rp(jml) + '</span><span class="tbl-count">' + p.bud.length + ' baris</span></div>' +
        '<div class="tbl-scroll" style="max-height:none"><table class="data-table"><thead><tr><th>Output</th><th>Aktivitas</th><th>Budgetline</th><th>Item budget</th><th class="itt-num">Budget</th>' +
        (p.edit ? '<th>Aksi</th>' : '') + '</tr></thead><tbody>';
      if (!p.bud.length) h += '<tr><td colspan="6" class="itt-kosong">Belum ada budget.</td></tr>';
      p.bud.forEach(function(b) {
        h += '<tr><td><span class="itt-kode">' + esc(b.kodeOP) + '</span></td><td><span class="itt-kode">' + esc(b.kodeAkt) + '</span>' + esc(b.aktivitas) +
          '</td><td>' + esc(b.kodeBL) + '</td><td>' + esc(b.item) + '</td><td class="itt-num">' + rp(b.budget) + '</td>' +
          (p.edit ? '<td class="itt-act"><button type="button" data-bud-ubah="' + esc(b.id) + '" data-prog="' + esc(p.program) + '">Ubah</button><button type="button" class="hapus" data-bud-hapus="' + esc(b.id) + '" data-prog="' + esc(p.program) + '">Hapus</button></td>' : '') + '</tr>';
      });
      h += '</tbody></table></div></div>';
    });
    var bisa = (S.data || []).filter(function(p) { return p.edit; });
    if (bisa.length) {
      h += '<div class="chart-card"><div class="chart-title" id="bf-judul">Tambah budget</div>' +
        '<div class="itt-form">' +
        '<div class="fg"><label>Program</label><select id="bf-prog">' + bisa.map(function(p) { return '<option>' + esc(p.program) + '</option>'; }).join('') + '</select></div>' +
        '<div class="fg"><label>Output</label><select id="bf-op"></select></div>' +
        '<div class="fg"><label>Kode aktivitas</label><input id="bf-kakt" type="text" maxlength="40"></div>' +
        '<div class="fg lebar"><label>Aktivitas</label><input id="bf-akt" type="text" maxlength="600"></div>' +
        '<div class="fg"><label>Kode budgetline</label><input id="bf-kbl" type="text" maxlength="60"></div>' +
        '<div class="fg"><label>Item budget</label><input id="bf-item" type="text" maxlength="600"></div>' +
        '<div class="fg"><label>Budget (Rp)</label><input id="bf-rp" type="text" inputmode="numeric"></div></div>' +
        '<button class="btn-filter primary" type="button" id="bf-simpan">Simpan budget</button> ' +
        '<button class="btn-filter secondary" type="button" id="bf-batal" style="display:none">Batal ubah</button></div>';
    }
    pane.innerHTML = h;
    if ($('bf-prog')) { isiOutput(); $('bf-prog').addEventListener('change', isiOutput); }
  }
  var _ubahBud = null;
  function progByName(n) { return (S.data || []).filter(function(p) { return p.program === n; })[0]; }
  function isiOutput(pilih) {
    var p = progByName($('bf-prog').value), sudah = {}, o = '';
    (p ? p.rows : []).forEach(function(r) {
      if (sudah[r.kodeOP.toLowerCase()]) return;
      sudah[r.kodeOP.toLowerCase()] = 1;
      o += '<option value="' + esc(r.kodeOP) + '">' + esc(r.kodeOP + ' — ' + r.output) + '</option>';
    });
    $('bf-op').innerHTML = o || '<option value="">(daftarkan output di tab Form)</option>';
    if (pilih) $('bf-op').value = pilih;
  }
  function simpanBudget() {
    var b = { id: _ubahBud ? _ubahBud.id : '', kodeOP: $('bf-op').value, kodeAkt: $('bf-kakt').value, aktivitas: $('bf-akt').value, kodeBL: $('bf-kbl').value, item: $('bf-item').value, budget: $('bf-rp').value };
    kirim({ action: 'dbBudgetSimpan', program: $('bf-prog').value, budget: b }, 'Budget disimpan.');
  }

  /* ── Tab Form ── */
  function opsiBulan(sel) {
    return NAMA_BULAN.map(function(n, i) { return '<option value="' + (i + 1) + '"' + (sel === i + 1 ? ' selected' : '') + '>' + n + '</option>'; }).join('');
  }
  function gambarForm() {
    var pane = $('itt-pane-form'), dft = S.daftar || { program: [], programBaru: [], pilihan: { staf: [] } };
    var bisa = dft.program.filter(function(p) { return p.edit; }).map(function(p) { return p.program; }).concat(dft.programBaru).sort(function(a, b) { return a.localeCompare(b, 'id'); });
    if (!bisa.length) { pane.innerHTML = '<div class="itt-kosong">Anda tidak punya program yang bisa diubah.</div>'; return; }
    var po = bisa.map(function(n) { return '<option>' + esc(n) + '</option>'; }).join('');
    var stafOpt = ((dft.pilihan || {}).staf || []).map(function(n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
    var h = '<div class="chart-card"><div class="chart-title">1. Pengaturan program</div>' +
      '<div class="chart-sub">Bulan mulai menentukan batas kuartal. Staf yang dipilih akan melihat ITT dan budget program ini.</div>' +
      '<div class="itt-form">' +
      '<div class="fg"><label>Program</label><select id="ff-prog">' + po + '</select></div>' +
      '<div class="fg"><label>Bulan mulai</label><select id="ff-bulan">' + opsiBulan(1) + '</select></div>' +
      '<div class="fg"><label>Koordinator</label><select id="ff-koor">' + stafOpt + '</select></div>' +
      '<div class="fg"><label>Finance</label><select id="ff-fin">' + stafOpt + '</select></div>' +
      '<div class="fg"><label>Staf</label><select id="ff-staf">' + stafOpt + '</select></div></div>' +
      '<button class="btn-filter primary" type="button" id="ff-simpan-prog">Simpan pengaturan program</button></div>' +
      '<div class="chart-card" style="margin-top:14px"><div class="chart-title" id="fi-judul">2. Indikator</div>' +
      '<div class="chart-sub">Satu baris = satu indikator untuk satu tahun. Kosongkan kode dan nama IO bila program tidak memakai IO.</div>' +
      '<div class="itt-form">' +
      '<div class="fg"><label>Program</label><select id="fi-prog">' + po + '</select></div>' +
      '<div class="fg"><label>Kode outcome</label><input id="fi-koc" maxlength="40"></div><div class="fg lebar"><label>Outcome</label><input id="fi-oc" maxlength="600"></div>' +
      '<div class="fg"><label>Kode IO</label><input id="fi-kio" maxlength="40"></div><div class="fg lebar"><label>IO (opsional)</label><input id="fi-io" maxlength="600"></div>' +
      '<div class="fg"><label>Kode output</label><input id="fi-kop" maxlength="40"></div><div class="fg lebar"><label>Output</label><input id="fi-op" maxlength="600"></div>' +
      '<div class="fg"><label>Kode indikator</label><input id="fi-kind" maxlength="40"></div><div class="fg lebar"><label>Indikator</label><input id="fi-ind" maxlength="600"></div>' +
      '<div class="fg"><label>Jenis hitungan</label><select id="fi-jenis">' + JENIS.map(function(j) { return '<option value="' + j[0] + '">' + j[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="fg"><label>Tahun</label><input id="fi-tahun" type="text" inputmode="numeric" maxlength="4" value="' + new Date().getFullYear() + '"></div>' +
      '<div class="fg"><label>Target</label><input id="fi-target" type="text" inputmode="decimal"></div></div>' +
      '<button class="btn-filter primary" type="button" id="fi-simpan">Simpan indikator</button> ' +
      '<button class="btn-filter secondary" type="button" id="fi-batal" style="display:none">Batal ubah</button>' +
      '<div class="itt-sub">Indikator terdaftar</div><div id="fi-daftar"></div></div>';
    pane.innerHTML = h;
    ['ff-koor', 'ff-fin', 'ff-staf'].forEach(function(id) { window.msInit(id); });
    $('ff-prog').addEventListener('change', isiPengaturan);
    $('fi-prog').addEventListener('change', daftarIndikator);
    isiPengaturan();
    daftarIndikator();
  }
  function setMulti(id, arr) {
    var el = $(id);
    for (var i = 0; i < el.options.length; i++) el.options[i].selected = arr.indexOf(el.options[i].value) >= 0;
    window.msSync(id);
  }
  function isiPengaturan() {
    var p = progByName($('ff-prog').value);
    $('ff-bulan').innerHTML = opsiBulan(p ? p.bulanMulai : 1);
    setMulti('ff-koor', p ? p.koordinator || [] : []);
    setMulti('ff-fin', p ? p.finance || [] : []);
    setMulti('ff-staf', p ? p.staf || [] : []);
  }
  var _ubahItt = null;
  function daftarIndikator() {
    var p = progByName($('fi-prog').value), el = $('fi-daftar');
    if (!p || !p.rows.length) { el.innerHTML = '<div class="itt-kosong">Belum ada indikator untuk program ini.</div>'; return; }
    var h = '<div class="tbl-scroll" style="max-height:none"><table class="data-table"><thead><tr><th>Outcome</th><th>IO</th><th>Output</th><th>Indikator</th><th>Tahun</th><th>Target</th><th>Aksi</th></tr></thead><tbody>';
    p.rows.forEach(function(r) {
      h += '<tr><td>' + esc(r.kodeOC) + '</td><td>' + esc(r.kodeIO || '—') + '</td><td>' + esc(r.kodeOP) + '</td><td>' + esc(r.kodeInd + ' ' + r.indikator) + '</td><td>' + esc(r.tahun) + '</td><td class="itt-num">' + fmt(r.target) +
        '</td><td class="itt-act"><button type="button" data-itt-ubah="' + esc(r.id) + '">Ubah</button><button type="button" class="hapus" data-itt-hapus="' + esc(r.id) + '">Hapus</button></td></tr>';
    });
    el.innerHTML = h + '</tbody></table></div>';
  }
  function simpanIndikator(sinkron) {
    var item = { id: _ubahItt ? _ubahItt.id : '', kodeOC: $('fi-koc').value, outcome: $('fi-oc').value, kodeIO: $('fi-kio').value, io: $('fi-io').value,
                 kodeOP: $('fi-kop').value, output: $('fi-op').value, kodeInd: $('fi-kind').value, indikator: $('fi-ind').value,
                 jenis: $('fi-jenis').value, tahun: $('fi-tahun').value, target: $('fi-target').value };
    var body = { action: 'dbIttSimpan', program: $('fi-prog').value, item: item };
    if (sinkron === true) body.sinkron = true;
    kirim(body, 'Indikator disimpan.', function(res) {
      if (res.perluSinkron && window.confirm(res.error + '\n\nSamakan nama di semua baris dengan kode ini?')) { simpanIndikator(true); return true; }
      return false;
    });
  }

  /* ── Kirim + muat ulang ── */
  function kirim(body, ok, tanganiGagal) {
    if (S.sibuk) return;
    S.sibuk = true;
    pesan('');
    panggil(body).then(function(res) {
      S.sibuk = false;
      if (res && res.ok) { pesan(ok, 'ok'); _ubahItt = null; _ubahBud = null; return muat(true); }
      if (tanganiGagal && res && tanganiGagal(res)) return;
      pesan((res && res.error) || 'Gagal menyimpan.', 'err');
    }).catch(function(e) { S.sibuk = false; gagal(e); });
  }
  function muat(diam) {
    return Promise.all([panggil({ action: 'dbIttDaftar' }), panggil({ action: 'dbIttBaca' })]).then(function(r) {
      if (!r[0] || !r[0].ok || !r[1] || !r[1].ok) { pesan((r[0] && r[0].error) || (r[1] && r[1].error) || 'Gagal memuat ITT.', 'err'); return; }
      S.daftar = r[0];
      S.data = r[1].program.map(olah);
      var adaEdit = S.daftar.program.some(function(p) { return p.edit; }) || S.daftar.programBaru.length > 0;
      var tf = document.querySelector('#itt-tabs [data-itt="form"]');
      if (tf) tf.style.display = adaEdit ? '' : 'none';
      if (!adaEdit && S.tab === 'form') S.tab = 'itt';
      isiFilter();
      gambar();
    }).catch(gagal);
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
      else if (t.id === 'ff-simpan-prog') {
        kirim({ action: 'dbIttProgramSimpan', program: $('ff-prog').value, bulanMulai: $('ff-bulan').value, koordinator: window.vs('ff-koor'), finance: window.vs('ff-fin'), staf: window.vs('ff-staf') }, 'Pengaturan program disimpan.');
      }
      else if (t.id === 'fi-simpan') simpanIndikator(false);
      else if (t.id === 'fi-batal') { _ubahItt = null; gambarForm(); }
      else if (t.id === 'bf-simpan') simpanBudget();
      else if (t.id === 'bf-batal') { _ubahBud = null; gambarBudget(); }
      else if (t.hasAttribute('data-itt-ubah')) ubahItt(t.getAttribute('data-itt-ubah'));
      else if (t.hasAttribute('data-itt-hapus')) {
        if (window.confirm('Hapus indikator ini? Capaian dan komentarnya ikut terhapus.')) kirim({ action: 'dbIttHapus', program: $('fi-prog').value, id: t.getAttribute('data-itt-hapus') }, 'Indikator dihapus.');
      }
      else if (t.hasAttribute('data-bud-ubah')) ubahBud(t.getAttribute('data-prog'), t.getAttribute('data-bud-ubah'));
      else if (t.hasAttribute('data-bud-hapus')) {
        if (window.confirm('Hapus baris budget ini?')) kirim({ action: 'dbBudgetHapus', program: t.getAttribute('data-prog'), id: t.getAttribute('data-bud-hapus') }, 'Budget dihapus.');
      }
    });
    halaman.addEventListener('change', function(e) {
      var t = e.target;
      if (t.classList && t.classList.contains('itt-in')) {
        var prog = t.closest('table').getAttribute('data-prog');
        var v = t.value.trim();
        if (v !== '' && (angka(v) == null || angka(v) < 0)) { pesan('Capaian harus berupa angka nol atau lebih.', 'err'); return; }
        panggil({ action: 'dbIttCapaian', program: prog, id: t.getAttribute('data-id'), bulan: t.getAttribute('data-bln'), nilai: v }).then(function(res) {
          if (res && res.ok) { pesan('Capaian disimpan.', 'ok'); muat(true); } else pesan((res && res.error) || 'Gagal menyimpan capaian.', 'err');
        }).catch(gagal);
      } else if (t.classList && t.classList.contains('itt-kom')) {
        var prog2 = t.closest('table').getAttribute('data-prog');
        panggil({ action: 'dbIttKomentar', program: prog2, id: t.getAttribute('data-id'), kuartal: t.getAttribute('data-q'), komentar: t.value }).then(function(res) {
          if (res && res.ok) pesan('Komentar disimpan.', 'ok'); else pesan((res && res.error) || 'Gagal menyimpan komentar.', 'err');
        }).catch(gagal);
      }
    });
  }
  function ubahItt(id) {
    var p = progByName($('fi-prog').value), r = p && p.rows.filter(function(x) { return x.id === id; })[0];
    if (!r) return;
    _ubahItt = r;
    $('fi-koc').value = r.kodeOC; $('fi-oc').value = r.outcome; $('fi-kio').value = r.kodeIO; $('fi-io').value = r.io;
    $('fi-kop').value = r.kodeOP; $('fi-op').value = r.output; $('fi-kind').value = r.kodeInd; $('fi-ind').value = r.indikator;
    $('fi-jenis').value = r.jenis; $('fi-tahun').value = r.tahun; $('fi-target').value = r.target == null ? '' : r.target;
    $('fi-judul').textContent = '2. Indikator (mengubah ' + r.kodeInd + ')';
    $('fi-batal').style.display = '';
    $('fi-judul').scrollIntoView({ block: 'start' });
  }
  function ubahBud(prog, id) {
    var p = progByName(prog), b = p && p.bud.filter(function(x) { return x.id === id; })[0];
    if (!b) return;
    _ubahBud = b;
    $('bf-prog').value = prog; isiOutput(b.kodeOP);
    $('bf-kakt').value = b.kodeAkt; $('bf-akt').value = b.aktivitas; $('bf-kbl').value = b.kodeBL; $('bf-item').value = b.item; $('bf-rp').value = b.budget;
    $('bf-judul').textContent = 'Ubah budget';
    $('bf-batal').style.display = '';
    $('bf-judul').scrollIntoView({ block: 'start' });
  }

  window.bukaITT = function() {
    pasang();
    muat(false);
  };
})();
