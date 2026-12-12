/* ═══════════════════════════════════════════════════════════════
   auth.js — Sistem Login YAI-PB v1.1
   Build: 2026-08-05

   Perbaikan v1.1:
   • window.AUTH_READY = false diset SEBELUM app.js jalan,
     sehingga buildAll() tidak membuka app-layout sebelum login selesai
   • Avatar lama (topbar-avatar hardcoded "A/Admin") diganti
     kontennya dengan nama & inisial koordinator yang login —
     tidak ada elemen ganda
   • setDefaultProgramFilter dikosongkan — dropdown tetap "Semua",
     koordinator bebas memilih program miliknya
═══════════════════════════════════════════════════════════════ */

/* ── Blok app-layout SEBELUM apapun berjalan ──
   Diset false dulu agar buildAll() di app.js tidak membuka
   app-layout sebelum login selesai. */
window.AUTH_READY = false;

/* ══════════════════════════════════════════════════
   1. DATA KOORDINATOR & PROGRAM
══════════════════════════════════════════════════ */
var COORD_DATA = {
  yos: {
    display: 'Yos',
    initial: 'Y',
    programs: [
      'Ayo - AOI',
      'Ayo - KEHATI',
      'Ayo - PolishAid',
      'Ayo - Transfair',
      'Ayo - VA',
      'Ayo - VA (Sorgum)'
    ]
  },
  nerdi: {
    display: 'Nerdi',
    initial: 'N',
    programs: [
      'Ayo - IrishAid',
      'Ayo - NLR (BEN)',
      'Ayo - NLR (PADI)',
      'Ayo - NLR',
      'Ayo - SVD (Dis)',
      'Ayo - Swiss Embassy',
      'Ayo - Disabilitas'
    ]
  },
  jeri: {
    display: 'Jeri',
    initial: 'J',
    programs: [
      'Ayo - JPM',
      'Ayo - NLR (KUBIK)',
      'Ayo - Sch/SVD',
      'Ayo - Sch/SVD (Keswa Rahut)',
      'Ayo - SVD (Keswa)'
    ]
  },
  flory: {
    display: 'Flory',
    initial: 'F',
    programs: [
      'Ayo - MPIG',
      'Ayo - BV'
    ]
  },
  eni: {
    display: 'Eni',
    initial: 'E',
    programs: [
      'Ayo - Schmitz (Stunting)',
      'Ayo - SVD (Keswa Matim)',
      'Ayo - VCA',
      'Ayo - Keswa Matim'
    ]
  },
  rich: {
    display: 'Rich',
    initial: 'R',
    programs: [
      'Ayo - PSE',
      'Ayo - SVD/SDW',
      'Ayo - SDW',
      'Ayo - VICRA'
    ]
  },
  admin: {
    display: 'Admin',
    initial: 'A',
    programs: null
  }
};

/* ══════════════════════════════════════════════════
   2. CREDENTIALS
   Format: nama + 2026 (yos2026, nerdi2026, dst)
   Untuk ganti password: ubah nilai di sini.
══════════════════════════════════════════════════ */
var CREDENTIALS = {
  yos:   'yos2026',
  nerdi: 'nerdi2026',
  jeri:  'jeri2026',
  flory: 'flory2026',
  eni:   'eni2026',
  rich:  'rich2026',
  admin: 'admin2026'
};

/* ══════════════════════════════════════════════════
   3. SESSION MANAGEMENT
══════════════════════════════════════════════════ */
var SESSION_KEY = 'yai_auth_v1';

function getSession() {
  try {
    var s = sessionStorage.getItem(SESSION_KEY);
    return s ? JSON.parse(s) : null;
  } catch(e) { return null; }
}

function setSession(username) {
  var coord = COORD_DATA[username];
  if (!coord) return;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({
    username: username,
    display:  coord.display,
    initial:  coord.initial,
    programs: coord.programs,
    isAdmin:  username === 'admin',
    loginAt:  Date.now()
  }));
}

function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
}

window.AUTH = {
  getSession:  getSession,
  clearSession: clearSession,
  isLoggedIn:  function() { return !!getSession(); },
  isAdmin:     function() { var s = getSession(); return s && s.isAdmin; },
  getPrograms: function() { var s = getSession(); return s ? s.programs : null; },
  getDisplay:  function() { var s = getSession(); return s ? s.display : ''; }
};

/* ══════════════════════════════════════════════════
   4. FILTER LOCK
   Cara kerja:
   Wrap window.populateSel sehingga setiap kali
   dropdown proyek diisi ulang oleh cascading filter,
   opsi yang bukan milik koordinator otomatis
   dibuang dari daftar. Filter lain (staf, desa, dll)
   tidak disentuh sama sekali — berjalan normal.
══════════════════════════════════════════════════ */

/* Programs yang diizinkan untuk sesi ini (null = admin/semua) */
var _allowedPrograms = null;

function buildAllowedMap(programs) {
  var map = {};
  programs.forEach(function(p) { map[p.trim().toLowerCase()] = true; });
  return map;
}

/* ID dropdown proyek di semua halaman */
var PROYEK_FILTER_IDS = [
  'dash-proyek',
  'bf-proyek',
  'pf-proyek',
  'wf-proyek',
  'lf-proyek'
];

function lockProgramFilters(programs) {
  if (!programs) return;  /* admin: tidak dikunci */
  _allowedPrograms = buildAllowedMap(programs);

  /* Wrap populateSel — setiap kali dipanggil untuk dropdown proyek,
     filter values-nya dulu sebelum dirender ke DOM.
     Filter lain (staf, kec, dll) tidak disentuh. */
  window._origPopulateSel = window.populateSel;
  window.populateSel = function(id, values, labelFn) {
    if (_allowedPrograms && PROYEK_FILTER_IDS.indexOf(id) > -1) {
      /* Filter hanya program milik koordinator, TAPI biarkan
         opsi "Semua" tetap ada (nilai kosong = semua program koordinator).
         Data tetap aman karena isProgAllowed di app.js membatasi ke
         program koordinator meski "Semua" dipilih. */
      values = values.filter(function(v) {
        return _allowedPrograms[String(v).trim().toLowerCase()];
      });
    }
    /* Panggil fungsi asli — populateSel asli sudah menambahkan "Semua" di depan */
    window._origPopulateSel(id, values, labelFn);
  };

  /* Terapkan ke dropdown proyek yang sudah ada di DOM:
     hapus HANYA opsi yang bukan milik koordinator, biarkan "Semua" */
  PROYEK_FILTER_IDS.forEach(function(id) {
    var sel = document.getElementById(id);
    if (!sel) return;
    Array.from(sel.options).forEach(function(opt) {
      if (!opt.value) return;  /* biarkan "Semua" (value kosong) */
      if (!_allowedPrograms[opt.value.trim().toLowerCase()]) {
        opt.parentNode.removeChild(opt);
      }
    });
  });

  /* Setelah nilai proyek terset, paksa refresh filter halaman aktif
     agar staf dan filter lain langsung menyesuaikan program tersebut.
     Delay 100ms memastikan DOM sudah selesai diupdate sebelum refresh. */
  /* Delay lebih panjang memastikan buildAll() selesai sebelum refresh.
     Setelah itu populate ulang dash-proyek agar wrap aktif menangkapnya. */
  setTimeout(function() {
    /* Rebuild dropdown dash-proyek dengan wrap sudah aktif */
    if (window.refreshDashFilters) refreshDashFilters(null);
    /* Refresh halaman aktif */
    triggerActivePageRefresh();
  }, 300);
}

/* Refresh filter halaman yang sedang aktif agar staf/kec/dll
   langsung menyesuaikan program koordinator yang sudah diset */
function triggerActivePageRefresh() {
  var page = window.APP ? window.APP.currentPage : 'dashboard';
  switch (page) {
    case 'dashboard':
      if (window.refreshDashFilters) { refreshDashFilters(null); applyDashFilter(); }
      break;
    case 'beneficiary':
      if (window.refreshBenefFilters) { refreshBenefFilters(null); applyBenefFilter(); }
      break;
    case 'pjum':
      if (window.refreshPjumFilters) { refreshPjumFilters(null); applyPjumFilter(); }
      break;
    case 'wilayah':
      if (window.refreshWilayahFilters) { refreshWilayahFilters(null); applyWilayahFilter(); }
      break;
    case 'laporan':
      if (window.refreshLaporanFilters) { refreshLaporanFilters(null); }
      break;
  }
}

/* Tidak perlu patch tombol Reset lagi.
   Reset akan mengosongkan proyek ke "Semua", dan itu aman karena
   isProgAllowed di app.js tetap membatasi data ke program koordinator. */
function patchResetButtons(programs) { /* tidak diperlukan */ }

function unlockProgramFilters() {
  _allowedPrograms = null;
  /* Kembalikan populateSel asli jika sudah di-wrap */
  if (window._origPopulateSel) {
    window.populateSel = window._origPopulateSel;
  }
}

/* ══════════════════════════════════════════════════
   5. PLACEHOLDER
══════════════════════════════════════════════════ */
function setDefaultProgramFilter(programs) { /* tidak diperlukan */ }

/* ══════════════════════════════════════════════════
   6. UPDATE AVATAR TOPBAR
   Ganti konten .topbar-avatar yang sudah ada
   (av-circle dan av-name) — bukan tambah elemen baru
══════════════════════════════════════════════════ */
function updateTopbarAvatar(session) {
  var circle = document.querySelector('.topbar-avatar .av-circle');
  var name   = document.querySelector('.topbar-avatar .av-name');
  var avatar = document.querySelector('.topbar-avatar');

  if (circle) circle.textContent = session.initial;
  if (name)   name.textContent   = session.display;

  /* Tambah tombol logout di dalam avatar yang sudah ada */
  if (avatar && !document.getElementById('yai-logout-btn')) {
    /* Style tambahan untuk logout */
    var style = document.createElement('style');
    style.textContent =
      '#yai-logout-btn{background:none;border:none;cursor:pointer;' +
      'font-size:10px;color:var(--text2,#6b7280);padding:0 2px;' +
      'line-height:1;transition:color .15s;}' +
      '#yai-logout-btn:hover{color:var(--orange-text,#c2410c);}' +
      '.coord-role-badge{font-size:9px;background:var(--orange-lt,#FFF7ED);color:var(--orange-text,#c2410c);' +
      'border:1px solid var(--orange-mid,#fed7aa);border-radius:20px;' +
      'padding:1px 6px;white-space:nowrap;margin-left:2px;}';
    document.head.appendChild(style);

    /* Tambah badge role dan tombol logout setelah av-name */
    var roleSpan = document.createElement('span');
    roleSpan.className   = 'coord-role-badge';
    roleSpan.textContent = session.isAdmin ? 'Admin' : 'Koordinator';
    avatar.appendChild(roleSpan);

    var logoutBtn = document.createElement('button');
    logoutBtn.id          = 'yai-logout-btn';
    logoutBtn.title       = 'Keluar';
    logoutBtn.textContent = '✕';
    logoutBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (confirm('Yakin ingin keluar dari dashboard?')) {
        clearSession();
        unlockProgramFilters();
        window.location.reload();
      }
    });
    avatar.appendChild(logoutBtn);
  }
}

/* ══════════════════════════════════════════════════
   7. LOGIN UI
══════════════════════════════════════════════════ */
function injectLoginUI() {
  var style = document.createElement('style');
  style.textContent = [
    '#yai-login-overlay{position:fixed;inset:0;z-index:99999;overflow:hidden;',
    'background:#0a1628;',
    'background-image:radial-gradient(ellipse at 75% 55%,rgba(249,115,22,.28) 0%,transparent 42%),',
    'radial-gradient(ellipse at 15% 25%,rgba(37,99,235,.18) 0%,transparent 45%),',
    'linear-gradient(135deg,#0a1628 0%,#0f2137 55%,#13293f 100%);',
    'display:flex;align-items:center;justify-content:center;font-family:inherit;}',
    /* Network SVG layer */
    '#yai-login-net{position:absolute;inset:0;width:100%;height:100%;',
    'opacity:.55;pointer-events:none;z-index:0;}',
    /* Label pojok kiri atas seperti gambar referensi */
    '#yai-login-tag{position:absolute;top:18px;left:22px;z-index:2;',
    'font-size:11px;font-weight:600;letter-spacing:2px;color:rgba(148,163,184,.7);',
    'display:flex;align-items:center;gap:7px;}',
    '#yai-login-tag .dot{width:6px;height:6px;border-radius:50%;',
    'background:#F97316;box-shadow:0 0 8px #F97316;}',

    '#yai-login-card{background:#fff;border-radius:20px;padding:40px 36px;',
    'width:100%;max-width:380px;box-shadow:0 24px 80px rgba(0,0,0,.45);',
    'position:relative;z-index:1;}',

    '#yai-login-logo{text-align:center;margin-bottom:28px;}',
    '#yai-login-logo .logo-circle{width:64px;height:64px;border-radius:50%;',
    'background:linear-gradient(135deg,#D9480F,#C2410C);',
    'display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px;}',
    '#yai-login-logo .logo-circle svg{width:32px;height:32px;stroke:#fff;fill:none;}',
    '#yai-login-logo h1{font-size:20px;font-weight:700;color:#111;margin:0 0 4px;}',
    '#yai-login-logo p{font-size:13px;color:#6b7280;margin:0;}',

    '#yai-login-card .field{margin-bottom:16px;}',
    '#yai-login-card label{display:block;font-size:12px;font-weight:600;',
    'color:#374151;margin-bottom:6px;letter-spacing:.3px;}',
    '#yai-login-card input{width:100%;box-sizing:border-box;',
    'border:1.5px solid #e5e7eb;border-radius:10px;',
    'padding:11px 14px;font-size:14px;font-family:inherit;',
    'color:#111;background:#fafafa;outline:none;transition:border .15s,background .15s;}',
    '#yai-login-card input:focus{border-color:#F97316;background:#fff;}',

    '#yai-login-btn{width:100%;padding:12px;border-radius:10px;border:none;',
    'background:linear-gradient(135deg,#D9480F,#C2410C);',
    'color:#fff;font-size:15px;font-weight:700;cursor:pointer;',
    'margin-top:8px;transition:opacity .15s;}',
    '#yai-login-btn:hover{opacity:.9;}',
    '#yai-login-btn:disabled{opacity:.6;cursor:not-allowed;}',

    '#yai-login-err{background:#fef2f2;border:1px solid #fecaca;',
    'color:#b91c1c;border-radius:8px;padding:10px 13px;font-size:13px;',
    'margin-top:14px;display:none;}',
    /* Password wrapper + toggle */
    '.pwd-wrap{position:relative;display:flex;align-items:center;}',
    '.pwd-wrap input{padding-right:44px !important;}',
    '#yai-pwd-toggle{position:absolute;right:6px;top:50%;transform:translateY(-50%);',
    'background:none;border:none;cursor:pointer;padding:6px;',
    'display:flex;align-items:center;justify-content:center;border-radius:6px;}',
    '#yai-pwd-toggle:hover{background:#f3f4f6;}',
    '#yai-pwd-toggle svg{width:18px;height:18px;stroke:#6b7280;fill:none;}',
    '#yai-pwd-toggle:hover svg{stroke:#F97316;}',
    /* Kontak WA admin */
    '#yai-login-contact{margin-top:20px;padding-top:16px;',
    'border-top:1px solid #f0f0f0;text-align:center;',
    'font-size:12px;color:#6b7280;line-height:1.7;}',
    '#yai-login-contact a{display:inline-flex;align-items:center;gap:5px;',
    'color:#15803d;font-weight:600;text-decoration:none;margin-top:3px;',
    'transition:color .15s;}',
    '#yai-login-contact a:hover{color:#166534;}',
    '#yai-login-contact a svg{width:15px;height:15px;}',
  ].join('');
  document.head.appendChild(style);

  var overlay = document.createElement('div');
  overlay.id  = 'yai-login-overlay';
  overlay.innerHTML = [
    '<div id="yai-login-tag"><span class="dot"></span>YAI · DATA NETWORK</div>',
    '<svg id="yai-login-net" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice">',
    '  <defs>',
    '    <radialGradient id="netGlow" cx="50%" cy="50%" r="50%">',
    '      <stop offset="0%" stop-color="#F97316" stop-opacity="0.9"/>',
    '      <stop offset="100%" stop-color="#F97316" stop-opacity="0"/>',
    '    </radialGradient>',
    '  </defs>',
    '  <g stroke="#3b82f6" stroke-width="0.6" stroke-opacity="0.35">',
    '    <line x1="120" y1="140" x2="300" y2="220"/>',
    '    <line x1="300" y1="220" x2="240" y2="420"/>',
    '    <line x1="300" y1="220" x2="520" y2="180"/>',
    '    <line x1="520" y1="180" x2="700" y2="300"/>',
    '    <line x1="700" y1="300" x2="900" y2="220"/>',
    '    <line x1="900" y1="220" x2="1050" y2="380"/>',
    '    <line x1="700" y1="300" x2="620" y2="520"/>',
    '    <line x1="620" y1="520" x2="440" y2="600"/>',
    '    <line x1="440" y1="600" x2="240" y2="420"/>',
    '    <line x1="620" y1="520" x2="820" y2="580"/>',
    '    <line x1="820" y1="580" x2="1000" y2="640"/>',
    '    <line x1="900" y1="220" x2="1080" y2="140"/>',
    '    <line x1="240" y1="420" x2="120" y2="600"/>',
    '    <line x1="520" y1="180" x2="480" y2="60"/>',
    '  </g>',
    '  <g fill="#60a5fa">',
    '    <circle cx="120" cy="140" r="2.5"/>',
    '    <circle cx="300" cy="220" r="3"/>',
    '    <circle cx="520" cy="180" r="2.5"/>',
    '    <circle cx="700" cy="300" r="3.5" fill="#F97316"/>',
    '    <circle cx="900" cy="220" r="2.5"/>',
    '    <circle cx="1050" cy="380" r="2.5"/>',
    '    <circle cx="240" cy="420" r="3"/>',
    '    <circle cx="620" cy="520" r="3.5" fill="#F97316"/>',
    '    <circle cx="440" cy="600" r="2.5"/>',
    '    <circle cx="820" cy="580" r="3"/>',
    '    <circle cx="1000" cy="640" r="2.5"/>',
    '    <circle cx="1080" cy="140" r="2.5"/>',
    '    <circle cx="120" cy="600" r="2"/>',
    '    <circle cx="480" cy="60" r="2"/>',
    '  </g>',
    '  <circle cx="700" cy="300" r="90" fill="url(#netGlow)" opacity="0.5"/>',
    '  <circle cx="620" cy="520" r="70" fill="url(#netGlow)" opacity="0.4"/>',
    '</svg>',
    '<div id="yai-login-card">',
    '  <div id="yai-login-logo">',
    '    <div class="logo-circle">',
    '      <svg viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">',
    '        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    '        <polyline points="9 22 9 12 15 12 15 22"/>',
    '      </svg>',
    '    </div>',
    '    <h1>YAI-PB Dashboard</h1>',
    '    <p>Yayasan Ayo Indonesia</p>',
    '  </div>',
    '  <div class="field">',
    '    <label for="yai-username">Username</label>',
    '    <input type="text" id="yai-username" placeholder=""',
    '           autocomplete="username" autocapitalize="none" spellcheck="false">',
    '  </div>',
    '  <div class="field">',
    '    <label for="yai-password">Password</label>',
    '    <div class="pwd-wrap">',
    '      <input type="password" id="yai-password" placeholder=""',
    '             autocomplete="current-password">',
    '      <button type="button" id="yai-pwd-toggle" title="Lihat sandi" tabindex="-1">',
    '        <svg id="yai-eye-open" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">',
    '          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    '        </svg>',
    '        <svg id="yai-eye-off" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:none">',
    '          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
    '        </svg>',
    '      </button>',
    '    </div>',
    '  </div>',
    '  <button id="yai-login-btn">Masuk</button>',
    '  <div id="yai-login-err"></div>',
    '  <div id="yai-login-contact">',
    '    Butuh bantuan akses? Hubungi admin',
    '    <a href="https://wa.me/6285333068814" target="_blank" rel="noopener">',
    '      <svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35zM12 2C6.48 2 2 6.48 2 12c0 1.76.46 3.42 1.27 4.86L2 22l5.27-1.38A9.93 9.93 0 0 0 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2z"/></svg>',
    '      0853-3306-8814',
    '    </a>',
    '  </div>',
    '</div>'
  ].join('\n');
  document.body.appendChild(overlay);
}

/* ══════════════════════════════════════════════════
   8. LOGIN HANDLER
══════════════════════════════════════════════════ */
function handleLogin() {
  var usrEl  = document.getElementById('yai-username');
  var pwdEl  = document.getElementById('yai-password');
  var errEl  = document.getElementById('yai-login-err');
  var btn    = document.getElementById('yai-login-btn');

  var username = (usrEl.value || '').trim().toLowerCase();
  var password = (pwdEl.value || '').trim();

  errEl.style.display = 'none';
  errEl.textContent   = '';

  if (!username || !password) {
    showErr('Username dan password wajib diisi.');
    return;
  }

  if (!COORD_DATA[username]) {
    showErr('Username tidak ditemukan.');
    return;
  }

  if (CREDENTIALS[username] !== password) {
    showErr('Password salah. Silakan coba lagi.');
    pwdEl.value = '';
    pwdEl.focus();
    return;
  }

  /* Login berhasil */
  btn.disabled    = true;
  btn.textContent = 'Masuk…';

  setSession(username);

  /* Izinkan app-layout tampil */
  window.AUTH_READY = true;

  /* Sembunyikan overlay */
  var overlay = document.getElementById('yai-login-overlay');
  overlay.style.transition = 'opacity .35s';
  overlay.style.opacity    = '0';
  setTimeout(function() { overlay.style.display = 'none'; }, 350);

  /* Terapkan auth ke dashboard */
  applyAuthAfterLoad();

  function showErr(msg) {
    errEl.textContent   = msg;
    errEl.style.display = 'block';
  }
}

/* ══════════════════════════════════════════════════
   9. TERAPKAN AUTH SETELAH DASHBOARD LOAD
══════════════════════════════════════════════════ */
function applyAuthAfterLoad() {
  var session = getSession();
  if (!session) return;

  function tryApply() {
    if (window.APP && window.APP.loaded) {

      /* Buka app-layout jika belum terbuka (kasus: session sudah ada saat reload) */
      var lo = document.getElementById('loading-overlay');
      var al = document.getElementById('app-layout');
      if (lo) lo.style.display = 'none';
      if (al) al.style.display = 'flex';

      /* Update avatar di topbar */
      updateTopbarAvatar(session);

      /* Kunci filter jika bukan admin */
      if (!session.isAdmin && session.programs) {
        lockProgramFilters(session.programs);
        patchResetButtons(session.programs);
      }

    } else {
      setTimeout(tryApply, 300);
    }
  }
  tryApply();
}

/* ══════════════════════════════════════════════════
   10. BOOT
══════════════════════════════════════════════════ */
(function bootAuth() {
  var session = getSession();

  if (session) {
    /* Session aktif: izinkan buildAll() membuka app-layout */
    window.AUTH_READY = true;
    /* Tunggu DOM siap lalu terapkan auth */
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function() {
        applyAuthAfterLoad();
      });
    } else {
      applyAuthAfterLoad();
    }
  } else {
    /* Belum login: tampilkan overlay login */
    /* AUTH_READY tetap false → buildAll() tidak buka app-layout */
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function() {
        injectLoginUI();
        attachLoginEvents();
      });
    } else {
      injectLoginUI();
      attachLoginEvents();
    }
  }
})();

function attachLoginEvents() {
  var btn    = document.getElementById('yai-login-btn');
  var pwdEl  = document.getElementById('yai-password');
  var usrEl  = document.getElementById('yai-username');

  if (btn)   btn.addEventListener('click', handleLogin);
  if (pwdEl) pwdEl.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') handleLogin();
  });
  if (usrEl) usrEl.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') { document.getElementById('yai-password').focus(); }
  });

  /* Toggle lihat/sembunyikan sandi */
  var toggle = document.getElementById('yai-pwd-toggle');
  if (toggle && pwdEl) {
    toggle.addEventListener('click', function() {
      var eyeOpen = document.getElementById('yai-eye-open');
      var eyeOff  = document.getElementById('yai-eye-off');
      if (pwdEl.type === 'password') {
        pwdEl.type = 'text';
        if (eyeOpen) eyeOpen.style.display = 'none';
        if (eyeOff)  eyeOff.style.display  = '';
      } else {
        pwdEl.type = 'password';
        if (eyeOpen) eyeOpen.style.display = '';
        if (eyeOff)  eyeOff.style.display  = 'none';
      }
      pwdEl.focus();
    });
  }

  setTimeout(function() { if (usrEl) usrEl.focus(); }, 150);
}

