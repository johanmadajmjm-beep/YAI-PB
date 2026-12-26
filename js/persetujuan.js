/* ═══════════════════════════════════════════════════════════════
   persetujuan.js — Halaman "Persetujuan" (khusus admin)
   Admin menyetujui / menolak pendaftaran staf. Persetujuan berlaku
   sekali: setelah disetujui, staf masuk tanpa konfirmasi ulang.
   Status dikelola server (GAS) — halaman ini hanya menampilkan dan
   mengirim keputusan; server menolak bila sesi bukan admin.
═══════════════════════════════════════════════════════════════ */
(function() {
  'use strict';

  var _daftar = [];
  var _tab    = 'menunggu';
  var _sibuk  = false;
  var _programList = [];

  var STATUS = {
    menunggu: { label: 'Menunggu',   cls: 'pg-wait' },
    ya:       { label: 'Aktif',      cls: 'pg-ok'   },
    ditolak:  { label: 'Ditolak',    cls: 'pg-no'   },
    tidak:    { label: 'Dicabut',    cls: 'pg-off'  }
  };
  var TABS = [
    ['menunggu', 'Menunggu'], ['ya', 'Staf aktif'], ['ditolak', 'Ditolak'], ['tidak', 'Dicabut'], ['semua', 'Semua staf'], ['koordinator', 'Koordinator']
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function gayaHalaman() {
    if (document.getElementById('pg-style')) return;
    var st = document.createElement('style');
    st.id = 'pg-style';
    st.textContent = [
      '#pg-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;}',
      '#pg-tabs button{padding:6px 13px;border-radius:99px;border:1px solid var(--border);background:var(--card);color:var(--text);font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}',
      '#pg-tabs button.on{background:var(--orange-lt);border-color:var(--orange);color:var(--orange-text);}',
      '#pg-tabs .n{margin-left:5px;font-weight:800;opacity:.8;}',
      '.pg-badge{display:inline-block;padding:2px 9px;border-radius:99px;font-size:10.5px;font-weight:800;}',
      '.pg-wait{background:var(--yellow-lt);color:#92400E;}',
      '.pg-ok{background:var(--green-lt);color:var(--green-text);}',
      '.pg-no{background:#FEE2E2;color:#991B1B;}',
      '.pg-off{background:var(--surface-2);color:var(--text3);}',
      '.pg-act button{padding:5px 11px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--text);font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;margin-right:5px;}',
      '.pg-act button.ya{background:var(--green);border-color:transparent;color:#fff;}',
      '.pg-act button.tidak{color:#991B1B;border-color:#FCA5A5;}',
      '.pg-act button:disabled{opacity:.55;cursor:not-allowed;}',
      '#pg-pesan{display:none;margin-bottom:12px;padding:9px 13px;border-radius:9px;font-size:12.5px;}',
      '#pg-pesan.err{display:block;background:#FEE2E2;color:#991B1B;}',
      '#pg-pesan.ok{display:block;background:var(--green-lt);color:var(--green-text);}',
      '#pg-kosong{padding:26px 14px;text-align:center;color:var(--text3);font-size:12.5px;}',
      '#pg-modal{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5);padding:16px;}',
      '#pg-modal .pg-box{width:100%;max-width:380px;box-sizing:border-box;background:var(--card);color:var(--text);border-radius:14px;padding:22px;box-shadow:0 20px 50px rgba(0,0,0,.35);}',
      '#pg-modal h3{margin:0 0 4px;font-size:16px;}',
      '#pg-modal p{margin:0 0 10px;font-size:12.5px;color:var(--text3);line-height:1.5;}',
      '#pg-modal .pg-sandi{font-family:ui-monospace,Consolas,monospace;font-size:20px;font-weight:800;letter-spacing:1px;text-align:center;padding:14px;margin:6px 0 12px;border-radius:10px;background:var(--surface-2);user-select:all;}',
      '#pg-modal .pg-cat{color:#92400E;}',
      '#pg-modal .pg-prog{max-height:260px;overflow:auto;border:1px solid var(--border);border-radius:9px;padding:8px 10px;margin:6px 0 10px;}',
      '#pg-modal .pg-prog label{display:flex;gap:8px;align-items:center;font-size:12.5px;padding:3px 0;cursor:pointer;}',
      '.pg-mact{display:flex;gap:8px;justify-content:flex-end;margin-top:6px;}',
      '.pg-mact button{padding:9px 16px;border-radius:9px;border:1px solid var(--border);background:transparent;color:inherit;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;}',
      '.pg-mact button.pri{background:var(--btn-2);border-color:transparent;color:#fff;}',
      '#nav-persetujuan-n{margin-left:auto;min-width:18px;padding:1px 6px;border-radius:99px;background:var(--orange);color:#fff;font-size:10.5px;font-weight:800;text-align:center;}'
    ].join('');
    document.head.appendChild(st);
  }

  function pesan(teks, jenis) {
    var el = document.getElementById('pg-pesan');
    if (!el) return;
    el.className = teks ? jenis : '';
    el.textContent = teks || '';
  }

  function panggil(body) {
    var s = window.AUTH && window.AUTH.getSession ? window.AUTH.getSession() : null;
    body.token = s ? s.token : '';
    return callServer(body).then(function(res) {
      if (res && res.kode === 'TOKEN') { window.AUTH.expire(); throw new Error('sesi'); }
      return res;
    });
  }

  function sesuaiTab(d, tab) {
    if (tab === 'koordinator') return d.peran === 'koordinator';
    if (d.peran !== 'staf' && d.peran !== 'finance') return false;
    return tab === 'semua' || d.status === tab;
  }
  function hitung(tab) {
    return _daftar.filter(function(d) { return sesuaiTab(d, tab); }).length;
  }

  function perbaruiLencana() {
    var n = hitung('menunggu');
    var el = document.getElementById('nav-persetujuan-n');
    if (!el) return;
    el.textContent = n;
    el.style.display = n > 0 ? '' : 'none';
    var tb = document.getElementById('set-tab-badge');
    if (tb) { tb.textContent = n; tb.style.display = n > 0 ? '' : 'none'; }
  }

  function gambar() {
    var tabs = document.getElementById('pg-tabs');
    var body = document.getElementById('pg-body');
    var count = document.getElementById('pg-count');
    if (!tabs || !body) return;

    tabs.innerHTML = TABS.map(function(t) {
      return '<button type="button" data-tab="' + t[0] + '" class="' + (t[0] === _tab ? 'on' : '') + '">' +
        esc(t[1]) + '<span class="n">' + hitung(t[0]) + '</span></button>';
    }).join('');

    var baris = _daftar.filter(function(d) { return sesuaiTab(d, _tab); });
    if (count) count.textContent = baris.length + ' akun';

    if (!baris.length) {
      body.innerHTML = '<tr><td colspan="6"><div id="pg-kosong">Tidak ada akun pada daftar ini.</div></td></tr>';
      return;
    }
    body.innerHTML = baris.map(function(d) {
      var st = STATUS[d.status] || { label: d.status, cls: 'pg-off' };
      var kor = d.peran === 'koordinator';
      if (kor && d.status === 'ya' && !d.punyaSandi) st = { label: 'Belum buat sandi', cls: 'pg-wait' };
      var aksi = '';
      if (kor) {
        var daftarSendiri = String(d.email).indexOf('@') >= 0;
        if (d.status === 'ya') aksi = '<button data-aksi="reset">Reset sandi</button>' + (daftarSendiri ? '<button data-aksi="setujuKoordinator">Ubah program</button><button class="tidak" data-aksi="cabut">Cabut akses</button>' : '');
        else if (daftarSendiri && d.status === 'menunggu') aksi = '<button class="ya" data-aksi="setuju">Setujui</button><button class="tidak" data-aksi="tolak">Tolak</button>';
        else if (daftarSendiri && (d.status === 'tidak' || d.status === 'ditolak')) aksi = '<button class="ya" data-aksi="setuju">Setujui</button>';
        else aksi = '';
      } else if (d.status === 'menunggu') {
        aksi = '<button class="ya" data-aksi="setuju">Setujui</button><button class="ya" data-aksi="setujuFinance">Setujui sebagai Finance</button><button class="ya" data-aksi="setujuKoordinator">Setujui sebagai Koordinator</button><button class="tidak" data-aksi="tolak">Tolak</button>';
      } else if (d.status === 'ya') {
        aksi = '<button data-aksi="reset">Reset sandi</button>' + (d.peran === 'staf' ? '<button data-aksi="setujuFinance">Jadikan Finance</button><button data-aksi="setujuKoordinator">Jadikan Koordinator</button>' : '') + '<button class="tidak" data-aksi="cabut">Cabut akses</button>';
      } else {
        aksi = '<button class="ya" data-aksi="setuju">Setujui</button>';
      }
      var ket = d.pada ? esc(d.pada) + (d.oleh ? ' oleh ' + esc(d.oleh) : '') : '—';
      return '<tr data-email="' + esc(d.email) + '">' +
        '<td><b>' + esc(d.nama) + '</b>' + (d.peran === 'finance' ? ' <span class="pg-badge pg-ok">Finance</span>' : '') +
        (kor && d.program ? '<div style="font-size:10.5px;color:var(--text3);margin-top:2px;font-weight:400;">' + esc(String(d.program).split('|').join(', ')) + '</div>' : '') + '</td>' +
        '<td>' + esc(d.email) + '</td>' +
        '<td><span class="pg-badge ' + st.cls + '">' + esc(st.label) + '</span></td>' +
        '<td>' + esc(kor ? '—' : (d.dibuat || '—')) + '</td>' +
        '<td>' + (kor ? '—' : ket) + '</td>' +
        '<td class="pg-act">' + aksi + '</td></tr>';
    }).join('');
  }

  function muat(diam) {
    if (_sibuk) return Promise.resolve();
    _sibuk = true;
    if (!diam) pesan('', '');
    return panggil({ action: 'dbStafAntrean' }).then(function(res) {
      if (!res || !res.ok) { if (!diam) pesan((res && res.error) || 'Gagal memuat daftar.', 'err'); return; }
      _daftar = res.daftar || [];
      _programList = res.programList || [];
      /* Urut: menunggu dulu, lalu yang terbaru */
      var urut = { menunggu: 0, ya: 1, ditolak: 2, tidak: 3 };
      _daftar.sort(function(a, b) {
        var x = (urut[a.status] != null ? urut[a.status] : 9) - (urut[b.status] != null ? urut[b.status] : 9);
        return x || String(b.dibuat).localeCompare(String(a.dibuat));
      });
      perbaruiLencana();
      gambar();
    }).catch(function(e) {
      if (e && e.message === 'sesi') return;
      if (!diam) pesan('Tidak dapat terhubung ke server. Coba lagi.', 'err');
    }).then(function() { _sibuk = false; });
  }

  function putuskan(email, aksi) {
    var d = _daftar.filter(function(x) { return x.email === email; })[0];
    var nama = d ? d.nama : email;
    if (aksi === 'reset') { resetSandi(email, nama); return; }
    if (aksi === 'setujuKoordinator') { pilihProgram(email, nama, d); return; }
    var tanya = {
      setuju: 'Setujui pendaftaran ' + nama + ' (' + email + ')?\nPersetujuan ini berlaku sekali; staf berikutnya masuk tanpa konfirmasi ulang.',
      setujuFinance: 'Setujui ' + nama + ' (' + email + ') sebagai FINANCE?\nFinance melihat semua program, hanya data PJUM. Data Benef tidak ditampilkan. Jika akun sedang masuk, ia harus masuk ulang.',
      tolak:  'Tolak pendaftaran ' + nama + ' (' + email + ')?',
      cabut:  'Cabut akses ' + nama + ' (' + email + ')?\nStaf langsung keluar dari dashboard dan tidak bisa masuk lagi sampai disetujui kembali.'
    }[aksi];
    if (!tanya || !confirm(tanya)) return;
    pesan('', '');
    panggil({ action: 'dbStafKeputusan', email: email, keputusan: aksi }).then(function(res) {
      if (!res || !res.ok) { pesan((res && res.error) || 'Gagal menyimpan keputusan.', 'err'); return; }
      pesan({ setuju: 'Akun ' + nama + ' disetujui.', setujuFinance: 'Akun ' + nama + ' disetujui sebagai Finance.', tolak: 'Pendaftaran ' + nama + ' ditolak.', cabut: 'Akses ' + nama + ' dicabut.' }[aksi] + (res.email === 'terkirim' ? ' Email pemberitahuan terkirim.' : (res.email === 'gagal' ? ' Email pemberitahuan gagal terkirim.' : '')), 'ok');
      return muat(true);
    }).catch(function(e) {
      if (e && e.message === 'sesi') return;
      pesan('Tidak dapat terhubung ke server. Coba lagi.', 'err');
    });
  }

  /* Setujui sebagai koordinator: admin memilih satu atau lebih program */
  function pilihProgram(email, nama, d) {
    if (!_programList.length) { pesan('Daftar program belum termuat. Muat ulang halaman lalu coba lagi.', 'err'); return; }
    var terpilih = {};
    String((d && d.program) || '').split('|').forEach(function(p) { if (p.trim()) terpilih[p.trim().toLowerCase()] = true; });
    var lama = document.getElementById('pg-modal');
    if (lama && lama.parentNode) lama.parentNode.removeChild(lama);
    var m = document.createElement('div');
    m.id = 'pg-modal';
    m.innerHTML = '<div class="pg-box" role="dialog" aria-modal="true">' +
      '<h3>Setujui sebagai Koordinator</h3>' +
      '<p>' + esc(nama) + ' (' + esc(email) + ')<br>Pilih program yang dipegang. Koordinator melihat data PJUM dan Benef program tersebut.</p>' +
      '<div class="pg-prog">' + _programList.map(function(p, i) {
        return '<label><input type="checkbox" data-i="' + i + '"' + (terpilih[p.toLowerCase()] ? ' checked' : '') + '> ' + esc(p) + '</label>';
      }).join('') + '</div>' +
      '<div class="pg-mact"><button type="button" id="pg-batal">Batal</button><button type="button" class="pri" id="pg-simpan">Simpan</button></div></div>';
    document.body.appendChild(m);
    function tutup() { if (m.parentNode) m.parentNode.removeChild(m); }
    document.getElementById('pg-batal').addEventListener('click', tutup);
    document.getElementById('pg-simpan').addEventListener('click', function() {
      var pilih = [].slice.call(m.querySelectorAll('input[type=checkbox]:checked')).map(function(c) { return _programList[parseInt(c.getAttribute('data-i'), 10)]; });
      if (!pilih.length) { alert('Pilih minimal satu program.'); return; }
      tutup();
      pesan('', '');
      panggil({ action: 'dbStafKeputusan', email: email, keputusan: 'setujuKoordinator', programs: pilih }).then(function(res) {
        if (!res || !res.ok) { pesan((res && res.error) || 'Gagal menyimpan keputusan.', 'err'); return; }
        pesan('Akun ' + nama + ' disetujui sebagai Koordinator (' + pilih.length + ' program).' + (res.email === 'terkirim' ? ' Email pemberitahuan terkirim.' : (res.email === 'gagal' ? ' Email pemberitahuan gagal terkirim.' : '')), 'ok');
        return muat(true);
      }).catch(function(e) {
        if (e && e.message === 'sesi') return;
        pesan('Tidak dapat terhubung ke server. Coba lagi.', 'err');
      });
    });
  }

  /* Reset sandi (staf / koordinator): sandi sementara tampil sekali untuk admin */
  function resetSandi(email, nama) {
    if (!confirm('Reset sandi ' + nama + ' (' + email + ')?\nSandi lama tidak berlaku lagi dan perangkat yang sedang masuk akan keluar. Sandi sementara akan tampil sekali.')) return;
    pesan('', '');
    panggil({ action: 'dbAkunReset', email: email }).then(function(res) {
      if (!res || !res.ok || !res.sandi) { pesan((res && res.error) || 'Gagal mereset sandi.', 'err'); return; }
      tampilSandi(nama, email, res.sandi);
    }).catch(function(e) {
      if (e && e.message === 'sesi') return;
      pesan('Tidak dapat terhubung ke server. Coba lagi.', 'err');
    });
  }

  function tampilSandi(nama, email, sandi) {
    var lama = document.getElementById('pg-modal');
    if (lama && lama.parentNode) lama.parentNode.removeChild(lama);
    var m = document.createElement('div');
    m.id = 'pg-modal';
    m.innerHTML = '<div class="pg-box" role="dialog" aria-modal="true">' +
      '<h3>Sandi sementara</h3>' +
      '<p>' + esc(nama) + ' (' + esc(email) + ')</p>' +
      '<div class="pg-sandi" id="pg-sandi">' + esc(sandi) + '</div>' +
      '<p class="pg-cat">Sandi ini hanya tampil sekali dan tidak tersimpan. Sampaikan lewat jalur pribadi (misalnya WhatsApp). Minta pemiliknya masuk lalu menggantinya lewat menu Pengaturan, tab Pengaturan Sandi.</p>' +
      '<div class="pg-mact"><button type="button" id="pg-salin">Salin</button><button type="button" class="pri" id="pg-tutup">Selesai</button></div></div>';
    document.body.appendChild(m);
    function tutup() {
      var s = document.getElementById('pg-sandi'); if (s) s.textContent = '';
      if (m.parentNode) m.parentNode.removeChild(m);
    }
    document.getElementById('pg-tutup').addEventListener('click', tutup);
    document.getElementById('pg-salin').addEventListener('click', function() {
      var b = this;
      try {
        navigator.clipboard.writeText(sandi).then(function() { b.textContent = 'Tersalin'; }, function() { b.textContent = 'Salin manual'; });
      } catch (e) { b.textContent = 'Salin manual'; }
    });
  }

  function pasang() {
    var halaman = document.getElementById('page-pengaturan');
    if (!halaman || halaman.dataset.siap) return;
    halaman.dataset.siap = '1';
    gayaHalaman();
    halaman.addEventListener('click', function(e) {
      var t = e.target.closest ? e.target.closest('button') : null;
      if (!t) return;
      if (t.dataset.tab) { _tab = t.dataset.tab; gambar(); return; }
      if (t.id === 'pg-muat') { muat(false); return; }
      if (t.dataset.aksi) {
        var tr = t.closest('tr');
        if (tr) putuskan(tr.getAttribute('data-email'), t.dataset.aksi);
      }
    });
  }

  /* Dipanggil navigate() saat halaman dibuka */
  window.muatPersetujuan = function() { pasang(); return muat(false); };
  /* Dipanggil setelah login admin: isi lencana jumlah yang menunggu */
  window.siapkanPersetujuan = function() { pasang(); return muat(true); };

  /* ── Halaman Pengaturan: tab Persetujuan (admin) dan Pengaturan Sandi ── */
  var _setTab = null;
  function adalahAdmin() { return !!(window.AUTH && window.AUTH.isAdmin && window.AUTH.isAdmin()); }

  function gayaSandi() {
    if (document.getElementById('set-style')) return;
    var st = document.createElement('style');
    st.id = 'set-style';
    st.textContent = [
      '#set-tabs .tab-btn .n{margin-left:6px;min-width:18px;padding:1px 6px;border-radius:99px;background:var(--orange);color:#fff;font-size:10.5px;font-weight:800;display:inline-block;text-align:center;}',
      '#set-sandi .set-form{max-width:460px;}',
      '#set-sandi label{display:block;font-size:11.5px;font-weight:700;margin:14px 0 5px;color:var(--text2);}',
      '#set-sandi input{width:100%;box-sizing:border-box;padding:10px 12px;font-size:14px;border:1.5px solid var(--border);border-radius:9px;background:var(--surface-2,transparent);color:var(--text);font-family:inherit;}',
      '#set-sandi input:focus{outline:none;border-color:var(--orange);}',
      '#set-pw-msg{display:none;margin-top:14px;padding:9px 12px;border-radius:9px;font-size:12.5px;line-height:1.45;}',
      '#set-pw-msg.err{display:block;background:#FEE2E2;color:#991B1B;}',
      '#set-pw-msg.ok{display:block;background:var(--green-lt);color:var(--green-text);}',
      '#set-pw-save{margin-top:16px;padding:10px 20px;border-radius:9px;border:none;background:var(--btn-2,#C2410C);color:#fff;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;}',
      '#set-pw-save:disabled{opacity:.6;cursor:not-allowed;}',
      '.set-pw-wrap{position:relative;}',
      '.set-pw-wrap input{padding-right:44px;}',
      '.set-pw-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:flex;align-items:center;justify-content:center;padding:6px;border:none;border-radius:8px;background:none;color:var(--text3);cursor:pointer;}',
      '.set-pw-eye:hover{color:var(--orange-text);background:var(--surface-2);}'
    ].join('');
    document.head.appendChild(st);
  }

  function pesanSandi(teks, jenis) {
    var el = document.getElementById('set-pw-msg');
    if (!el) return;
    el.className = teks ? jenis : '';
    el.textContent = teks || '';
  }

  function simpanSandi() {
    var o = document.getElementById('set-pw-old'), n1 = document.getElementById('set-pw-new'), n2 = document.getElementById('set-pw-new2');
    var btn = document.getElementById('set-pw-save');
    var s = window.AUTH && window.AUTH.getSession ? window.AUTH.getSession() : null;
    if (!o || !n1 || !n2 || !s) return;
    var lama = o.value, baru = n1.value, ulang = n2.value;
    if (!lama || !baru || !ulang) { pesanSandi('Semua kolom wajib diisi.', 'err'); return; }
    if (baru !== ulang) { pesanSandi('Ulangi sandi baru tidak sama.', 'err'); return; }
    if (baru.length < 8) { pesanSandi('Sandi baru minimal 8 karakter.', 'err'); return; }
    if (s.username && baru.toLowerCase().indexOf(String(s.username).toLowerCase()) >= 0) { pesanSandi('Sandi baru tidak boleh memuat nama pengguna.', 'err'); return; }
    if (baru === lama) { pesanSandi('Sandi baru harus berbeda dari sandi lama.', 'err'); return; }
    btn.disabled = true;
    pesanSandi('', '');
    window.AUTH.ubahSandi(lama, baru).then(function(r) {
      btn.disabled = false;
      if (r && r.ok) { o.value = ''; n1.value = ''; n2.value = ''; }
      pesanSandi(r ? r.pesan : 'Gagal mengubah sandi. Coba lagi.', r && r.ok ? 'ok' : 'err');
    });
  }

  /* ── Tab "Daftar Resmi" (admin): staf dan program yang sah untuk Uploader ── */
  function gayaResmi() {
    if (document.getElementById('rs-style')) return;
    var st = document.createElement('style');
    st.id = 'rs-style';
    st.textContent = [
      '#set-resmi .rs-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;}',
      '#set-resmi .rs-card{border:1px solid var(--border);border-radius:12px;padding:14px 16px;background:var(--card);}',
      '#set-resmi h3{margin:0 0 4px;font-size:14px;}',
      '#set-resmi p.rs-h{margin:0 0 10px;font-size:11.5px;color:var(--text3);line-height:1.5;}',
      '#set-resmi label{display:block;font-size:11.5px;font-weight:700;margin:10px 0 4px;color:var(--text2);}',
      '#set-resmi input,#set-resmi select{width:100%;box-sizing:border-box;padding:9px 11px;font-size:13px;border:1.5px solid var(--border);border-radius:9px;background:var(--surface-2,transparent);color:var(--text);font-family:inherit;}',
      '#set-resmi button.rs-btn{margin-top:12px;padding:8px 16px;border-radius:9px;border:0;background:var(--orange);color:#fff;font-weight:800;font-size:12.5px;cursor:pointer;font-family:inherit;}',
      '#set-resmi button.rs-btn:disabled{opacity:.55;cursor:not-allowed;}',
      '#rs-pesan{display:none;margin-bottom:12px;padding:9px 13px;border-radius:9px;font-size:12.5px;}',
      '#rs-pesan.err{display:block;background:#FEE2E2;color:#991B1B;}',
      '#rs-pesan.ok{display:block;background:var(--green-lt);color:var(--green-text);}',
      '#set-resmi .rs-chips{margin-top:12px;max-height:340px;overflow:auto;border-top:1px solid var(--border);}',
      '#set-resmi .rs-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 2px;border-bottom:1px solid var(--border);font-size:12.5px;font-weight:600;}',
      '#set-resmi button.rs-hapus{padding:3px 11px;border-radius:8px;border:1px solid #FCA5A5;background:transparent;color:#F87171;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;}',
      '#set-resmi button.rs-hapus:disabled{opacity:.5;cursor:not-allowed;}',
      '#set-resmi .rs-chip{padding:3px 10px;border-radius:99px;background:var(--surface-2);font-size:11.5px;font-weight:600;}'
    ].join('');
    document.head.appendChild(st);
  }
  function pesanResmi(t, k) {
    var e = document.getElementById('rs-pesan');
    if (!e) return;
    e.className = k || '';
    e.textContent = t || '';
  }
  function panelResmi() {
    var p = document.getElementById('set-resmi');
    if (p) return p;
    var ref = document.getElementById('set-sandi');
    if (!ref || !ref.parentNode) return null;
    gayaResmi();
    p = document.createElement('div');
    p.id = 'set-resmi';
    p.style.display = 'none';
    p.innerHTML =
      '<div id="rs-pesan"></div>' +
      '<div class="rs-grid">' +
        '<div class="rs-card"><h3>Staf baru</h3>' +
          '<p class="rs-h">Staf yang ada di daftar ini boleh mengunggah di Uploader dan mendaftar akun dashboard. Selain nama di daftar, berkas ditolak.</p>' +
          '<label for="rs-sapaan">Nama sapaan (dipakai di login Uploader)</label><input id="rs-sapaan" maxlength="30" autocomplete="off">' +
          '<label for="rs-lengkap">Nama lengkap (opsional)</label><input id="rs-lengkap" maxlength="80" autocomplete="off">' +
          '<button type="button" class="rs-btn" id="rs-staf-simpan">Tambah staf</button>' +
          '<div class="rs-chips" id="rs-staf-daftar"></div></div>' +
        '<div class="rs-card"><h3>Proyek / program baru</h3>' +
          '<p class="rs-h">Awalan "Ayo - " ditambahkan otomatis. Pilih koordinator pemegang agar program muncul di akunnya.</p>' +
          '<label for="rs-prog">Nama program</label><input id="rs-prog" maxlength="50" autocomplete="off">' +
          '<label for="rs-kor">Koordinator pemegang (opsional)</label><select id="rs-kor"><option value="">— tanpa koordinator —</option></select>' +
          '<button type="button" class="rs-btn" id="rs-prog-simpan">Tambah program</button>' +
          '<div class="rs-chips" id="rs-prog-daftar"></div></div>' +
      '</div>' +
      '<p class="rs-h" style="margin-top:14px">Untuk menghapus atau mengubah nama, edit langsung sheet Daftar_Valid. Pilihan program pada template Excel tetap diperbarui manual.</p>';
    ref.parentNode.insertBefore(p, ref);
    document.getElementById('rs-staf-simpan').addEventListener('click', tambahStafResmi);
    document.getElementById('rs-prog-simpan').addEventListener('click', tambahProgramResmi);
    p.addEventListener('click', function(e) {
      var b = e.target.closest ? e.target.closest('button.rs-hapus') : null;
      if (b) hapusResmi(b);
    });
    return p;
  }
  function muatResmi() {
    if (!panelResmi()) return;
    panggil({ action: 'dbResmiDaftar' }).then(function(r) {
      if (!r || !r.ok) { pesanResmi((r && r.error) || 'Gagal memuat Daftar Resmi.', 'err'); return; }
      var c = function(a, jenis) { return a.map(function(x) { return '<div class="rs-row"><span>' + esc(x) + '</span><button type="button" class="rs-hapus" data-jenis="' + jenis + '" data-nama="' + esc(x) + '" title="Hapus">Hapus</button></div>'; }).join(''); };
      document.getElementById('rs-staf-daftar').innerHTML = c(r.staf || [], 'staf');
      document.getElementById('rs-prog-daftar').innerHTML = c(r.program || [], 'program');
      var sel = document.getElementById('rs-kor');
      var nilai = sel.value;
      sel.innerHTML = '<option value="">— tanpa koordinator —</option>' + (r.koordinator || []).map(function(k) {
        return '<option value="' + esc(k.u) + '">' + esc(k.nama) + '</option>';
      }).join('');
      sel.value = nilai;
    }).catch(function(e) {
      if (e && e.message === 'sesi') return;
      pesanResmi('Tidak dapat terhubung ke server. Coba lagi.', 'err');
    });
  }
  function kirimResmi(btn, data, sukses) {
    btn.disabled = true;
    pesanResmi('', '');
    panggil(data).then(function(r) {
      btn.disabled = false;
      if (!r || !r.ok) { pesanResmi((r && r.error) || 'Gagal menyimpan.', 'err'); return; }
      pesanResmi(sukses(r), 'ok');
      muatResmi();
    }).catch(function(e) {
      btn.disabled = false;
      if (e && e.message === 'sesi') return;
      pesanResmi('Tidak dapat terhubung ke server. Coba lagi.', 'err');
    });
  }
  function hapusResmi(btn) {
    var jenis = btn.getAttribute('data-jenis'), nama = btn.getAttribute('data-nama');
    var tanya = jenis === 'staf'
      ? 'Hapus staf "' + nama + '" dari Daftar Resmi?\nNamanya hilang dari pilihan daftar akun dan login Uploader, dan berkasnya ditolak. Akun dashboard dan data lama tidak dihapus.'
      : 'Hapus program "' + nama + '" dari Daftar Resmi?\nProgram juga dilepas dari daftar program koordinator, dan berkas baru dengan program ini ditolak. Data lama tidak dihapus.';
    if (!confirm(tanya)) return;
    kirimResmi(btn, jenis === 'staf' ? { action: 'dbResmiHapusStaf', sapaan: nama } : { action: 'dbResmiHapusProgram', nama: nama }, function(r) {
      return (jenis === 'staf' ? 'Staf ' + r.sapaan : 'Program ' + r.program) + ' dihapus dari Daftar Resmi.';
    });
  }
  function tambahStafResmi() {
    var s = document.getElementById('rs-sapaan'), l = document.getElementById('rs-lengkap');
    var btn = document.getElementById('rs-staf-simpan');
    if (!s.value.trim()) { pesanResmi('Nama sapaan wajib diisi.', 'err'); return; }
    if (!confirm('Tambahkan staf "' + s.value.trim() + '" ke Daftar Resmi?')) return;
    kirimResmi(btn, { action: 'dbResmiTambahStaf', sapaan: s.value, lengkap: l.value }, function(r) {
      s.value = ''; l.value = '';
      return 'Staf ' + r.sapaan + ' ditambahkan. Ia kini bisa mendaftar akun di dashboard dan mengunggah berkas.';
    });
  }
  function tambahProgramResmi() {
    var p = document.getElementById('rs-prog'), k = document.getElementById('rs-kor');
    var btn = document.getElementById('rs-prog-simpan');
    if (!p.value.trim()) { pesanResmi('Nama program wajib diisi.', 'err'); return; }
    if (!confirm('Tambahkan program "' + p.value.trim() + '" ke Daftar Resmi?')) return;
    kirimResmi(btn, { action: 'dbResmiTambahProgram', nama: p.value, koordinator: k.value }, function(r) {
      p.value = '';
      return 'Program ' + r.program + ' ditambahkan. Ingat memperbarui pilihan program di template Excel.';
    });
  }

  function tampilTabPengaturan(nama) {
    if ((nama === 'persetujuan' || nama === 'resmi') && !adalahAdmin()) nama = 'sandi';
    if (nama === 'resmi') panelResmi();
    _setTab = nama;
    ['persetujuan', 'resmi', 'sandi'].forEach(function(k) {
      var p = document.getElementById('set-' + k);
      if (p) p.style.display = (k === nama) ? '' : 'none';
      var b = document.querySelector('#set-tabs [data-set="' + k + '"]');
      if (b) { b.classList.toggle('active', k === nama); b.setAttribute('aria-selected', k === nama ? 'true' : 'false'); }
    });
    if (nama === 'persetujuan') muat(false);
    if (nama === 'resmi') muatResmi();
  }

  function pasangPengaturan() {
    var bar = document.getElementById('set-tabs');
    if (!bar || bar.dataset.siap) return;
    bar.dataset.siap = '1';
    gayaSandi();
    var h = '<div class="tabs-list" role="tablist">';
    if (adalahAdmin()) h += '<button type="button" role="tab" class="tab-btn" data-set="persetujuan">Persetujuan<span class="n" id="set-tab-badge" style="display:none">0</span></button>';
    if (adalahAdmin()) h += '<button type="button" role="tab" class="tab-btn" data-set="resmi">Daftar Resmi</button>';
    h += '<button type="button" role="tab" class="tab-btn" data-set="sandi">Pengaturan Sandi</button></div>';
    bar.innerHTML = h;
    bar.addEventListener('click', function(e) {
      var b = e.target.closest ? e.target.closest('button[data-set]') : null;
      if (b) tampilTabPengaturan(b.getAttribute('data-set'));
    });
    var EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    var EYE_OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    ['set-pw-old', 'set-pw-new', 'set-pw-new2'].forEach(function(id) {
      var inp = document.getElementById(id);
      if (!inp || inp.parentNode.classList.contains('set-pw-wrap')) return;
      var w = document.createElement('div');
      w.className = 'set-pw-wrap';
      inp.parentNode.insertBefore(w, inp);
      w.appendChild(inp);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'set-pw-eye';
      b.tabIndex = -1;
      b.title = 'Lihat sandi';
      b.setAttribute('aria-label', 'Lihat sandi');
      b.innerHTML = EYE;
      b.addEventListener('click', function() {
        var tampil = inp.type === 'password';
        inp.type = tampil ? 'text' : 'password';
        b.innerHTML = tampil ? EYE_OFF : EYE;
        b.title = tampil ? 'Sembunyikan sandi' : 'Lihat sandi';
        b.setAttribute('aria-label', b.title);
      });
      w.appendChild(b);
    });
    var simpan = document.getElementById('set-pw-save');
    if (simpan) simpan.addEventListener('click', simpanSandi);
    var f = document.getElementById('set-sandi');
    if (f) f.addEventListener('keydown', function(e) { if (e.key === 'Enter') simpanSandi(); });
    perbaruiLencana();
  }

  /* Dipanggil navigate() saat halaman Pengaturan dibuka */
  window.bukaPengaturan = function() {
    pasang();
    pasangPengaturan();
    tampilTabPengaturan(_setTab || (adalahAdmin() ? 'persetujuan' : 'sandi'));
  };
})();
