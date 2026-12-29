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
   1. SESI LOGIN
   Login diperiksa oleh server (GAS action dbLogin). File ini tidak
   menyimpan sandi maupun daftar program: server mengembalikan token
   sesi + data pengguna (nama, peran, program). Token disimpan di
   sessionStorage tab ini dan dikirim setiap kali meminta data.
══════════════════════════════════════════════════ */
var SESSION_KEY    = 'yai_auth_v2';
var RAW_CACHE_KEYS = ['yai_raw_v8', 'yai_raw_ttl_v8', 'yai_itt_v1'];
var _loginWaiters  = [];

/* Sesi format lama (tanpa token) tidak berlaku lagi */
try { sessionStorage.removeItem('yai_auth_v1'); } catch(e) {}

function getSession() {
  try {
    var s = sessionStorage.getItem(SESSION_KEY);
    s = s ? JSON.parse(s) : null;
    return (s && s.token) ? s : null;
  } catch(e) { return null; }
}

function setSession(token, user) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({
    token:    token,
    username: user.username,
    display:  user.display,
    initial:  user.initial,
    programs: user.programs || null,
    isAdmin:  !!user.isAdmin,
    isStaf:   !!user.isStaf,
    isFinance: !!user.isFinance,
    loginAt:  Date.now()
  }));
}

function clearRawCache() {
  RAW_CACHE_KEYS.forEach(function(k) {
    try { sessionStorage.removeItem(k); } catch(e) {}
  });
  try { if (typeof window.hapusIDB === 'function') window.hapusIDB(); } catch(e) {}
}

function clearSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch(e) {}
  clearRawCache();
}

function callServer(body) {
  return fetch(window.GAS_URL, {
    method:   'POST',
    headers:  { 'Content-Type': 'text/plain;charset=utf-8' },
    body:     JSON.stringify(body),
    redirect: 'follow'
  }).then(function(r) { return r.json(); });
}

/* Sesi ditolak server (kedaluwarsa / dicabut): bersihkan lalu tampilkan login */
function expireSession() {
  clearSession();
  try { unlockProgramFilters(); } catch(e) {}
  window.location.reload();
}

function doLogout() {
  var s = getSession();
  var selesai = function() {
    clearSession();
    try { unlockProgramFilters(); } catch(e) {}
    window.location.reload();
  };
  if (!s) { selesai(); return; }
  var jeda = new Promise(function(res) { setTimeout(res, 1500); });
  Promise.race([ callServer({ action: 'dbLogout', token: s.token }).catch(function() {}), jeda ]).then(selesai);
}

window.AUTH = {
  getSession:   getSession,
  clearSession: clearSession,
  isLoggedIn:   function() { return !!getSession(); },
  isAdmin:      function() { var s = getSession(); return s && s.isAdmin; },
  isFinance:    function() { var s = getSession(); return !!(s && s.isFinance); },
  getPrograms:  function() { var s = getSession(); return s ? s.programs : null; },
  getDisplay:   function() { var s = getSession(); return s ? s.display : ''; },
  getToken:     function() { var s = getSession(); return s ? s.token : ''; },
  expire:       expireSession,
  logout:       doLogout,
  ubahSandi:    ubahSandiServer,
  waitLogin:    function() {
    return new Promise(function(res) {
      if (getSession()) res(); else _loginWaiters.push(res);
    });
  }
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

  /* Batasi data mentah sesuai role. Jika isi berubah (login baru setelah
     data termuat), bangun ulang semua halaman agar Analisis Data,
     Asisten AI, dan notifikasi memakai data yang sudah dibatasi. */
  var _roleChanged = window.applyRoleToRaw ? window.applyRoleToRaw() : false;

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
    if (window.msSync) window.msSync(id);
  });

  /* Setelah nilai proyek terset, paksa refresh filter halaman aktif
     agar staf dan filter lain langsung menyesuaikan program tersebut.
     Delay 100ms memastikan DOM sudah selesai diupdate sebelum refresh. */
  /* Delay lebih panjang memastikan buildAll() selesai sebelum refresh.
     Setelah itu populate ulang dash-proyek agar wrap aktif menangkapnya. */
  setTimeout(function() {
    /* Rebuild dropdown dash-proyek dengan wrap sudah aktif */
    if (_roleChanged && typeof buildAll === 'function') { try { buildAll(); } catch(e) { console.error(e); } }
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
      '#yai-logout-btn{display:inline-flex;align-items:center;gap:5px;background:transparent;' +
      'border:1px solid var(--border,#EAE5DB);border-radius:20px;cursor:pointer;' +
      'font-family:inherit;font-size:12px;font-weight:700;line-height:1;color:var(--text2,#6b7280);' +
      'padding:6px 11px;transition:color .15s,border-color .15s;}' +
      '#yai-logout-btn:hover{color:var(--orange-text,#c2410c);border-color:var(--orange,#F97316);}' +
      '@media(max-width:700px){#yai-logout-btn span{display:none}#yai-logout-btn{padding:6px 8px}}' +
      '.coord-role-badge{font-size:9px;background:var(--orange-lt,#FFF7ED);color:var(--orange-text,#c2410c);' +
      'border:1px solid var(--orange-mid,#fed7aa);border-radius:20px;' +
      'padding:1px 6px;white-space:nowrap;margin-left:2px;}';
    document.head.appendChild(style);

    /* Tambah badge role dan tombol logout setelah av-name */
    var roleSpan = document.createElement('span');
    roleSpan.className   = 'coord-role-badge';
    roleSpan.textContent = session.isAdmin ? 'Admin' : (session.isFinance ? 'Finance' : (session.isStaf ? 'Staf' : 'Koordinator'));
    avatar.appendChild(roleSpan);

    var logoutBtn = document.createElement('button');
    logoutBtn.id          = 'yai-logout-btn';
    logoutBtn.title       = 'Keluar (logout)';
    logoutBtn.setAttribute('aria-label', 'Logout');
    logoutBtn.innerHTML   = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg><span>Logout</span>';
    logoutBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (confirm('Yakin ingin keluar dari dashboard?')) {
        doLogout();
      }
    });
    ensureAuthExtraStyles();
    avatar.appendChild(logoutBtn);
  }
}

/* ══════════════════════════════════════════════════
   7. LOGIN UI
══════════════════════════════════════════════════ */
function injectLoginUI() {
  var style = document.createElement('style');
  style.textContent = [
    '#yai-login-overlay{position:fixed;inset:0;z-index:99999;overflow:hidden;overflow-y:auto;',
    'background:radial-gradient(800px 520px at 6% 0%,rgba(132,36,36,.32),transparent 62%),',
    'radial-gradient(900px 600px at 100% 100%,rgba(36,108,132,.42),transparent 60%),',
    'linear-gradient(165deg,#061A25 0%,#0A2D3F 55%,#0C3C54 100%);',
    'display:grid;grid-template-columns:minmax(0,580px) minmax(0,420px);justify-content:center;column-gap:clamp(28px,6vw,96px);align-items:center;padding:0 24px;font-family:inherit;}',
    '#yai-login-bg{position:absolute;inset:0;overflow:hidden;pointer-events:none;}',
    '#yai-login-bg .lgb{position:absolute;border-radius:50%;filter:blur(70px);will-change:transform;}',
    '#yai-login-bg .lgb1{width:420px;height:420px;background:#246C84;opacity:.32;top:-120px;right:-80px;animation:yaiD1 18s ease-in-out infinite;}',
    '#yai-login-bg .lgb2{width:380px;height:380px;background:#3C8484;opacity:.2;left:30%;bottom:-170px;animation:yaiD2 21s ease-in-out infinite;}',
    '#yai-login-bg .lgb3{width:320px;height:320px;background:#842424;opacity:.22;left:-110px;top:42%;animation:yaiD3 24s ease-in-out infinite;}',
    '@keyframes yaiD1{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-60px,50px) scale(1.15)}}',
    '@keyframes yaiD2{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(50px,-40px) scale(1.12)}}',
    '@keyframes yaiD3{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(60px,-50px) scale(1.2)}}',
    '#yai-login-bg .lgw{position:absolute;left:0;bottom:0;width:200%;animation:yaiWave 16s linear infinite;}',
    '#yai-login-bg .lgw path{fill:currentColor;}',
    '#yai-login-bg .lgw1{height:150px;color:rgba(36,108,132,.38);}',
    '#yai-login-bg .lgw2{height:115px;color:rgba(60,132,132,.26);animation-duration:23s;animation-direction:reverse;}',
    '#yai-login-bg .lgw3{height:90px;color:rgba(132,36,36,.30);animation-duration:30s;}',
    '@keyframes yaiWave{from{transform:translateX(0)}to{transform:translateX(-50%)}}',
    '#yai-login-tag{position:absolute;top:18px;left:22px;z-index:2;',
    'font-size:11px;font-weight:700;letter-spacing:2px;color:rgba(160,200,212,.8);',
    'display:flex;align-items:center;gap:7px;}',
    '#yai-login-tag .dot{width:6px;height:6px;border-radius:50%;background:#842424;box-shadow:0 0 8px #d04a4a;}',

    '#yai-login-hero{position:relative;z-index:1;display:flex;flex-direction:column;justify-content:center;padding:48px 0;color:#fff;}',
    '#yai-login-hero .lgh-in{max-width:580px;display:flex;flex-direction:column;gap:20px;}',
    '#yai-login-hero .lgh-in>*{animation:yaiRise .6s cubic-bezier(.22,.9,.35,1) both;}',
    '#yai-login-hero .lgh-in>*:nth-child(1){animation-delay:.05s}#yai-login-hero .lgh-in>*:nth-child(2){animation-delay:.12s}#yai-login-hero .lgh-in>*:nth-child(3){animation-delay:.19s}#yai-login-hero .lgh-in>*:nth-child(4){animation-delay:.26s}#yai-login-hero .lgh-in>*:nth-child(5){animation-delay:.33s}',
    '.lgh-badge{align-self:flex-start;font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;padding:7px 15px;border-radius:99px;background:#842424;border:1px solid rgba(255,255,255,.18);color:#fff;box-shadow:0 6px 18px rgba(132,36,36,.38);}',
    '.lgh-h{margin:0;font-size:clamp(32px,3.8vw,48px);line-height:1.06;font-weight:800;letter-spacing:-1px;color:#fff;}',
    '.lgh-h em{font-style:normal;background:linear-gradient(90deg,#7FD0DC,#fff 75%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;}',
    '.lgh-lead{margin:0;font-size:14.5px;line-height:1.65;color:rgba(255,255,255,.86);max-width:500px;}',
    '.lgh-tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px;}',
    '.lgt{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);transition:transform .2s,border-color .2s,background .2s;}',
    '.lgt:hover{transform:translateY(-2px);border-color:rgba(127,208,220,.5);background:rgba(255,255,255,.09);}',
    '.lgti{flex:none;width:38px;height:38px;border-radius:11px;background:linear-gradient(135deg,#246C84,#3C8484);display:flex;align-items:center;justify-content:center;box-shadow:0 6px 14px rgba(0,0,0,.25);}',
    '.lgti svg{width:18px;height:18px;stroke:#fff;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}',
    '.lgt b{display:block;font-size:13px;font-weight:800;}',
    '.lgt small{display:block;margin-top:1px;font-size:11.5px;line-height:1.35;color:rgba(255,255,255,.66);}',
    '.lgh-box{border-left:3px solid #842424;background:rgba(255,255,255,.05);border-radius:4px 14px 14px 4px;padding:14px 18px 14px 16px;}',
    '.lgh-box h3{margin:0 0 10px;font-size:12px;font-weight:800;letter-spacing:1.1px;text-transform:uppercase;color:#7FD0DC;}',
    '.lgh-box ol{list-style:none;counter-reset:lgh;margin:0;padding:0;display:flex;flex-direction:column;gap:9px;}',
    '.lgh-box li{counter-increment:lgh;display:flex;gap:10px;font-size:13px;line-height:1.5;color:rgba(255,255,255,.93);}',
    '.lgh-box li::before{content:counter(lgh);flex:none;width:22px;height:22px;border-radius:7px;background:#842424;display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:800;}',
    '#yai-login-card{position:relative;z-index:1;width:100%;max-width:420px;box-sizing:border-box;justify-self:stretch;margin:32px 0;',
    'background:rgba(7,34,47,.74);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);',
    'border:1px solid rgba(127,208,220,.22);border-radius:20px;padding:38px 34px;',
    'box-shadow:0 30px 70px rgba(0,0,0,.45),0 0 60px rgba(36,108,132,.2);',
    'animation:yaiCard .65s cubic-bezier(.22,.9,.35,1) both;}',
    '#yai-login-card::before{content:"";position:absolute;left:28px;right:28px;top:-1px;height:4px;',
    'border-radius:0 0 6px 6px;background:linear-gradient(90deg,#246C84,#3C8484,#842424,#246C84);',
    'background-size:300% 100%;animation:yaiBar 6s linear infinite;}',
    '@keyframes yaiCard{from{opacity:0;transform:translateY(24px) scale(.97)}to{opacity:1;transform:none}}',
    '@keyframes yaiBar{to{background-position:300% 0}}',
    '@keyframes yaiRise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}',
    '#yai-login-card>*{animation:yaiRise .55s cubic-bezier(.22,.9,.35,1) both;}',
    '#yai-login-card>*:nth-child(1){animation-delay:.10s}#yai-login-card>*:nth-child(2){animation-delay:.17s}',
    '#yai-login-card>*:nth-child(3){animation-delay:.24s}#yai-login-card>*:nth-child(4){animation-delay:.30s}',
    '#yai-login-card>*:nth-child(5){animation-delay:.36s}#yai-login-card>*:nth-child(6){animation-delay:.42s}',

    '#yai-login-logo{text-align:center;margin-bottom:26px;}',
    '#yai-login-logo .logo-circle{width:64px;height:64px;border-radius:18px;',
    'background:linear-gradient(135deg,#246C84,#3C8484);',
    'display:inline-flex;align-items:center;justify-content:center;margin-bottom:14px;',
    'animation:yaiGlow 2.8s ease-out infinite;}',
    '@keyframes yaiGlow{0%{box-shadow:0 6px 18px rgba(36,108,132,.5),0 0 0 0 rgba(79,179,196,.45)}70%,100%{box-shadow:0 6px 18px rgba(36,108,132,.5),0 0 0 18px rgba(79,179,196,0)}}',
    '#yai-login-logo .logo-circle svg{width:32px;height:32px;stroke:#fff;fill:none;animation:yaiBob 3.4s ease-in-out infinite;}',
    '@keyframes yaiBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2.5px)}}',
    '#yai-login-logo h1{font-size:22px;font-weight:800;color:#fff;margin:0 0 4px;letter-spacing:-.3px;}',
    '#yai-login-logo p{font-size:13px;color:#8FB4BF;margin:0;}',

    '#yai-login-form{display:contents;}',
'#yai-login-card .field{margin-bottom:16px;}',
    '#yai-login-card label{display:block;font-size:11.5px;font-weight:700;',
    'color:#8FB4BF;margin-bottom:6px;letter-spacing:.8px;text-transform:uppercase;transition:color .18s;}',
    '#yai-login-card .field:focus-within label{color:#7FD0DC;}',
    '#yai-login-card input{width:100%;box-sizing:border-box;',
    'border:1.5px solid #28586A;border-radius:12px;',
    'padding:12px 14px;font-size:14px;font-family:inherit;',
    'color:#fff;background:rgba(3,20,29,.7);outline:none;transition:border .15s,background .15s,box-shadow .15s;}',
    '#yai-login-card input:hover{border-color:#3F7F93;}',
    '#yai-login-card input:focus{border-color:#5CC3D2;background:rgba(3,20,29,.85);box-shadow:0 0 0 3px rgba(92,195,210,.22);}',

    '#yai-login-btn{position:relative;overflow:hidden;width:100%;padding:14px;border-radius:12px;border:none;',
    'background:linear-gradient(135deg,#3C8484,#246C84);',
    'color:#fff;font-size:15px;font-weight:700;cursor:pointer;',
    'margin-top:8px;transition:transform .15s,opacity .15s;box-shadow:0 10px 24px rgba(36,108,132,.4);}',
    '#yai-login-btn::after{content:"";position:absolute;top:0;bottom:0;width:60px;left:-90px;',
    'background:linear-gradient(100deg,transparent,rgba(255,255,255,.4),transparent);',
    'transform:skewX(-20deg);animation:yaiShine 3.6s ease-in-out infinite;}',
    '@keyframes yaiShine{0%,55%{left:-90px}100%{left:130%}}',
    '#yai-login-btn:hover{transform:translateY(-1px);}',
    '#yai-login-btn:active{transform:scale(.985);}',
    '#yai-login-btn:disabled{opacity:.6;cursor:not-allowed;}',

    '#yai-login-err{background:rgba(185,28,28,.18);border:1px solid rgba(255,155,155,.4);',
    'color:#FFB3B3;border-radius:10px;padding:10px 13px;font-size:13px;',
    'margin-top:14px;display:none;}',
    '.pwd-wrap{position:relative;display:flex;align-items:center;}',
    '.pwd-wrap input{padding-right:44px !important;}',
    '#yai-pwd-toggle{position:absolute;right:6px;top:50%;transform:translateY(-50%);',
    'background:none;border:none;cursor:pointer;padding:6px;',
    'display:flex;align-items:center;justify-content:center;border-radius:6px;}',
    '#yai-pwd-toggle:hover{background:rgba(255,255,255,.08);}',
    '#yai-pwd-toggle svg{width:18px;height:18px;stroke:#8FB4BF;fill:none;}',
    '#yai-pwd-toggle:hover svg{stroke:#7FD0DC;}',

    '#yai-login-contact{margin-top:20px;padding-top:16px;',
    'border-top:1px dashed #28586A;text-align:center;',
    'font-size:12.5px;font-weight:700;color:#fff;line-height:1.7;}',
    '#yai-login-contact a{display:flex;align-items:center;justify-content:center;gap:8px;',
    'padding:10px 12px;margin-top:8px;border:1px solid #28586A;border-radius:12px;',
    'background:rgba(3,20,29,.6);color:#fff;font-size:12.5px;font-weight:700;text-decoration:none;',
    'transition:border-color .18s,transform .18s;}',
    '#yai-login-contact a:hover{border-color:#5CC3D2;transform:translateY(-1px);}',
    '#yai-login-contact a svg{width:16px;height:16px;flex:none;}',
    '#yai-login-contact a.wa svg{fill:#5CC3D2;}',
    '#yai-login-contact a.ml svg{fill:none;stroke:#5CC3D2;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}',
    '@media (max-width:900px){#yai-login-overlay{display:block;padding:0;}#yai-login-hero{padding:56px 22px 8px;}#yai-login-card{margin:22px auto 90px;width:calc(100% - 32px);}}',
    '.lgh-more>summary{cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:12px;border:1px solid rgba(127,208,220,.3);background:rgba(255,255,255,.05);font-size:12px;font-weight:800;letter-spacing:1.1px;text-transform:uppercase;color:#7FD0DC;}',
    '.lgh-more>summary::-webkit-details-marker{display:none;}',
    '.lgh-more>summary::after{content:"\\25BE";font-size:14px;transition:transform .2s;}',
    '.lgh-more[open]>summary::after{transform:rotate(180deg);}',
    '.lgh-more[open]>summary{margin-bottom:12px;}',
    '@media (max-width:900px){.lgh-tiles{display:none;}}',
    '@media (max-width:560px){.lgh-tiles{grid-template-columns:1fr;}}',
    '@media (max-width:480px){#yai-login-card{padding:30px 22px;}#yai-login-bg .lgw1{height:100px}#yai-login-bg .lgw2{height:80px}#yai-login-bg .lgw3{height:60px}}',
    '@media (prefers-reduced-motion:reduce){#yai-login-hero .lgh-in>*,#yai-login-bg *,#yai-login-card,#yai-login-card::before,#yai-login-card>*,#yai-login-logo .logo-circle,#yai-login-logo .logo-circle svg,#yai-login-btn::after{animation:none!important}}',
  ].join('');
  document.head.appendChild(style);

  var wv = '<path d="M0 60 C150 10 450 110 600 60 C750 10 1050 110 1200 60 V120 H0 Z"/>';
  var overlay = document.createElement('div');
  overlay.id  = 'yai-login-overlay';
  overlay.innerHTML = [
    '<div id="yai-login-bg" aria-hidden="true">',
    '  <span class="lgb lgb1"></span><span class="lgb lgb2"></span><span class="lgb lgb3"></span>',
    '  <svg class="lgw lgw3" viewBox="0 0 1200 120" preserveAspectRatio="none">' + wv + '</svg>',
    '  <svg class="lgw lgw2" viewBox="0 0 1200 120" preserveAspectRatio="none">' + wv + '</svg>',
    '  <svg class="lgw lgw1" viewBox="0 0 1200 120" preserveAspectRatio="none">' + wv + '</svg>',
    '</div>',
    '<div id="yai-login-tag"><span class="dot"></span>YAI · DATA NETWORK</div>',
    '<section id="yai-login-hero">',
    '  <div class="lgh-in">',
    '    <span class="lgh-badge">Yayasan Ayo Indonesia</span>',
    '    <h2 class="lgh-h">Dashboard <em>YAI-PB</em></h2>',
    '    <p class="lgh-lead">Pusat pemantauan data program Yayasan Ayo Indonesia. Penerima manfaat, biaya kegiatan (PJUM), sebaran wilayah, serta target dan capaian program dirangkum dalam satu tempat.</p>',
    '    <div class="lgh-tiles">',
    '<div class="lgt"><span class="lgti"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span><div><b>Beneficiary</b><small>Data penerima manfaat program</small></div></div>',
    '<div class="lgt"><span class="lgti"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></span><div><b>PJUM</b><small>Biaya dan transaksi kegiatan</small></div></div>',
    '<div class="lgt"><span class="lgti"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg></span><div><b>Cakupan Wilayah</b><small>Sebaran dari kabupaten sampai desa</small></div></div>',
    '<div class="lgt"><span class="lgti"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span><div><b>Pusat Laporan</b><small>Rekap yang siap diunduh</small></div></div>',
    '    </div>',
    '    <details class="lgh-more" id="lghMore"><summary>Tentang data</summary>',
    '    <div class="lgh-box">',
    '      <ol>',
    '        <li><span>Data berasal dari berkas PJUM dan Benef yang diunggah staf lewat aplikasi Uploader, lalu dirangkum otomatis di dashboard.</span></li>',
    '        <li><span>Halaman Monitoring Program menampilkan target, capaian, dan budget tiap program. Pengeluaran dan saldo dihitung dari laporan PJUM selama masa program.</span></li>',
    '        <li><span>Setiap pengguna hanya melihat program sesuai haknya.</span></li>',
    '        <li><span>Data ini bersifat internal. Jaga kerahasiaan akun dan jangan bagikan sandi.</span></li>',
    '      </ol>',
    '    </div>',
    '    </details>',
    '  </div>',
    '</section>',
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
    '  <form id="yai-login-form" autocomplete="on" novalidate>',
    '  <div class="field">',
    '    <label for="yai-username" id="yai-lbl-user">Username / Email</label>',
    '    <input type="text" id="yai-username" name="username" placeholder=""',
    '           autocomplete="username" autocapitalize="none" spellcheck="false">',
    '  </div>',
    '  <div class="field" id="yai-field-nama" style="display:none">',
    '    <label for="yai-nama">Nama</label>',
    '    <select id="yai-nama"><option value="">Memuat daftar nama…</option></select>',
    '  </div>',
    '  <div class="field">',
    '    <label for="yai-password">Password</label>',
    '    <div class="pwd-wrap">',
    '      <input type="password" id="yai-password" name="password" placeholder=""',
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
    '  <div class="field" id="yai-field-pwd2" style="display:none">',
    '    <label for="yai-password2">Ulangi password</label>',
    '    <input type="password" id="yai-password2" name="password2" autocomplete="new-password">',
    '  </div>',
    '  <button type="submit" id="yai-login-btn">Masuk</button>',
    '  </form>',
    '  <div id="yai-login-err"></div>',
    '  <div id="yai-login-info"></div>',
    '  <div id="yai-login-links"><a href="#" id="yai-link-staf">Daftar akun baru</a><span aria-hidden="true">·</span><a href="#" id="yai-link-lupa">Lupa sandi?</a></div>',
    '  <div id="yai-login-contact">',
    '    Butuh akun atau bantuan akses? Hubungi admin',
    '    <a class="wa" href="https://wa.me/6285333068814" target="_blank" rel="noopener">',
    '      <svg viewBox="0 0 24 24"><path d="M17.5 14.4c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35zM12 2C6.48 2 2 6.48 2 12c0 1.76.46 3.42 1.27 4.86L2 22l5.27-1.38A9.93 9.93 0 0 0 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2z"/></svg>',
    '      WhatsApp 0853-3306-8814',
    '    </a>',
    '    <a class="ml" href="mailto:johanmada.jm.jm@gmail.com">',
    '      <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/></svg>',
    '      johanmada.jm.jm@gmail.com',
    '    </a>',
    '  </div>',
    '</div>'
  ].join('\n');
  document.body.appendChild(overlay);
  var lghMore = document.getElementById('lghMore');
  if (lghMore && window.matchMedia && window.matchMedia('(min-width:901px)').matches) lghMore.open = true;
  ensureAuthExtraStyles();
}

/* ══════════════════════════════════════════════════
   8. LOGIN HANDLER
══════════════════════════════════════════════════ */
/* Mode halaman login: 'login' atau 'daftar' (koordinator yang belum punya sandi) */
var _mode = 'login';

function ensureAuthExtraStyles() {
  if (document.getElementById('yai-auth-extra-style')) return;
  var st = document.createElement('style');
  st.id = 'yai-auth-extra-style';
  st.textContent = [
    '#yai-login-card select{width:100%;box-sizing:border-box;border:1.5px solid #28586A;border-radius:12px;padding:12px 14px;font-size:14px;font-family:inherit;color:#fff;background:rgba(3,20,29,.7);outline:none;cursor:pointer;}',
    '#yai-login-card select:focus{border-color:#5CC3D2;box-shadow:0 0 0 3px rgba(92,195,210,.22);}',
    '#yai-login-card select option{background:#0A2D3F;color:#fff;}',
    '#yai-login-links{margin-top:16px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:10px;font-size:12.5px;color:#8FB4BF;}',
      '#yai-login-links span{display:none;}',
    '#yai-login-links a{color:#7FD0DC;text-decoration:none;font-weight:700;}',
    '#yai-login-links a:hover{text-decoration:underline;}',
    '#yai-login-info{display:none;margin-top:14px;padding:10px 13px;border-radius:10px;font-size:13px;line-height:1.5;color:#CFEAF0;background:rgba(36,108,132,.22);border:1px solid rgba(127,208,220,.35);}',
    '#yai-chpwd-btn{background:none;border:none;cursor:pointer;font-size:11px;padding:0 2px;line-height:1;opacity:.75;transition:opacity .15s;}',
    '#yai-chpwd-btn:hover{opacity:1;}',
    '#yai-pw-modal{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5);padding:16px;}',
    '#yai-pw-box{width:100%;max-width:380px;max-height:100%;overflow-y:auto;box-sizing:border-box;background:var(--card,#fff);color:var(--text1,#1C2237);border-radius:14px;padding:22px 22px 18px;box-shadow:0 20px 50px rgba(0,0,0,.35);font-family:inherit;}',
    '#yai-pw-box h3{margin:0 0 4px;font-size:16px;}',
    '#yai-pw-box p{margin:0 0 6px;font-size:12.5px;color:var(--text2,#4C5470);line-height:1.5;}',
    '#yai-pw-box label{display:block;font-size:11.5px;font-weight:700;margin:10px 0 5px;color:var(--text2,#4C5470);}',
    '#yai-pw-box input{width:100%;box-sizing:border-box;padding:10px 12px;font-size:14px;border:1.5px solid var(--border,#EAE5DB);border-radius:10px;background:var(--bg1,#fff);color:var(--text1,#1C2237);font-family:inherit;}',
    '#yai-pw-msg{display:none;margin-top:12px;padding:9px 12px;border-radius:9px;font-size:12.5px;line-height:1.45;}',
    '#yai-pw-msg.err{background:#FEE2E2;color:#991B1B;}',
    '#yai-pw-msg.ok{background:#DCFCE7;color:#166534;}',
    '#yai-pw-act{display:flex;gap:8px;justify-content:flex-end;margin-top:16px;}',
    '#yai-pw-act button{padding:9px 16px;border-radius:9px;border:1px solid var(--border,#EAE5DB);background:transparent;color:inherit;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;}',
    '#yai-pw-act button.pri{background:var(--btn-2,#C2410C);border-color:transparent;color:#fff;}',
    '#yai-pw-act button:disabled{opacity:.6;cursor:not-allowed;}'
  ].join('');
  document.head.appendChild(st);
}

/* Tombol kembali browser: dari Daftar akun baru kembali ke halaman masuk, bukan keluar situs */
var _popMode = false;
window.addEventListener('popstate', function() {
  if (_mode !== 'login' && document.getElementById('yai-login-card')) {
    _popMode = true;
    try { setMode('login'); } finally { _popMode = false; }
  }
});

function setMode(mode) {
  if (!_popMode && _mode === 'login' && mode !== 'login') {
    try { history.pushState({ yaiMode: mode }, ''); } catch (e) {}
  }
  _mode = mode;
  var daftar = (mode === 'daftar'), staf = (mode === 'staf');
  var f2    = document.getElementById('yai-field-pwd2');
  var fNama = document.getElementById('yai-field-nama');
  var btn   = document.getElementById('yai-login-btn');
  var link  = document.getElementById('yai-link-daftar');
  var linkS = document.getElementById('yai-link-staf');
  var usr   = document.getElementById('yai-username');
  var lblU  = document.getElementById('yai-lbl-user');
  var pwd   = document.getElementById('yai-password');
  var pwd2  = document.getElementById('yai-password2');
  var lbl   = document.querySelector('label[for="yai-password"]');
  var errEl = document.getElementById('yai-login-err');
  var info  = document.getElementById('yai-login-info');
  if (f2)    f2.style.display    = (daftar || staf) ? '' : 'none';
  if (fNama) fNama.style.display = (staf || daftar) ? '' : 'none';
  var lblN = document.querySelector('label[for="yai-nama"]');
  if (lblN) lblN.textContent = daftar ? 'Nama koordinator' : 'Nama';
  /* Pendaftaran staf: Nama dulu, baru Email. Mode lain: urutan semula. */
  if (fNama && usr && usr.closest) {
    var fUsr = usr.closest('.field');
    if (fUsr && fUsr.parentNode) {
      if (staf || daftar) fUsr.parentNode.insertBefore(fNama, fUsr);
      else fUsr.parentNode.insertBefore(fNama, fUsr.nextSibling);
    }
  }
  if (btn)   btn.textContent  = staf ? 'Kirim pendaftaran' : (daftar ? 'Daftar' : 'Masuk');
  if (link)  link.textContent  = daftar ? 'Sudah punya akun? Masuk' : 'Koordinator lama: buat sandi';
  if (linkS) linkS.textContent = staf ? 'Sudah punya akun? Masuk' : 'Daftar akun baru';
  if (lblU)  lblU.textContent  = (staf || daftar) ? 'Email' : 'Username / Email';
  if (usr)   { usr.type = (staf || daftar) ? 'email' : 'text'; usr.autocomplete = (staf || daftar) ? 'email' : 'username'; }
  if (lbl)   lbl.textContent  = (daftar || staf) ? 'Password baru' : 'Password';
  if (pwd)   { pwd.autocomplete = (daftar || staf) ? 'new-password' : 'current-password'; pwd.value = ''; }
  if (pwd2)  pwd2.value = '';
  if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
  if (info) {
    if (daftar) {
      info.textContent = 'Pilih nama koordinator dari daftar (hanya akun yang belum memiliki sandi), isi email, lalu buat sandi minimal 8 karakter dan jangan memuat nama pengguna.';
      info.style.display = 'block';
    } else if (staf) {
      info.textContent = 'Pilih nama Anda dari daftar, isi email, lalu buat sandi (minimal 8 karakter). Berlaku untuk staf, koordinator, dan finance: admin menetapkan peran (dan program untuk koordinator) saat menyetujui. Akun baru bisa dipakai setelah disetujui admin. Persetujuan hanya sekali.';
      info.style.display = 'none';
    } else {
      info.style.display = 'none';
    }
  }
  if (staf) muatNamaStaf();
  else if (daftar) muatNamaKoordinator();
  cekLinkKoordinator();
}

/* Daftar nama staf untuk dropdown pendaftaran (dari server, sama dengan filter Staf) */
var _namaStaf = null;
function isiDropdownNama(daftar) {
  var sel = document.getElementById('yai-nama');
  if (!sel) return;
  sel.innerHTML = '';
  var o0 = document.createElement('option');
  o0.value = ''; o0.textContent = '— Pilih nama —';
  sel.appendChild(o0);
  daftar.forEach(function(n) {
    var o = document.createElement('option');
    o.value = n; o.textContent = n;
    sel.appendChild(o);
  });
}
function muatNamaStaf() {
  if (_namaStaf) { isiDropdownNama(_namaStaf); return; }
  var sel = document.getElementById('yai-nama');
  if (sel) sel.innerHTML = '<option value="">Memuat daftar nama…</option>';
  callServer({ action: 'dbStafList' }).then(function(res) {
    if (!res || !res.ok || !res.nama || !res.nama.length) {
      if (sel) sel.innerHTML = '<option value="">Daftar nama tidak tersedia</option>';
      tampilErrLogin((res && res.error) || 'Daftar nama belum dapat dimuat. Coba lagi sebentar.');
      return;
    }
    _namaStaf = res.nama;
    isiDropdownNama(_namaStaf);
  }).catch(function() {
    if (sel) sel.innerHTML = '<option value="">Daftar nama tidak tersedia</option>';
    tampilErrLogin('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
  });
}

/* Dropdown pendaftaran koordinator lama: hanya akun koordinator yang belum punya sandi */
var _namaKor = null;
function muatNamaKoordinator() {
  var sel = document.getElementById('yai-nama');
  if (_namaKor) { isiDropdownNama(_namaKor); return; }
  if (sel) sel.innerHTML = '<option value="">Memuat daftar nama…</option>';
  callServer({ action: 'dbKoordinatorList' }).then(function(res) {
    _namaKor = (res && res.ok && res.nama) ? res.nama : [];
    isiDropdownNama(_namaKor);
    if (!_namaKor.length) tampilErrLogin('Semua koordinator sudah punya sandi. Silakan masuk, atau gunakan Daftar akun baru.');
  }).catch(function() {
    if (sel) sel.innerHTML = '<option value="">Daftar nama tidak tersedia</option>';
    tampilErrLogin('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
  });
}
/* Link koordinator lama hanya tampil bila masih ada koordinator yang belum punya sandi */
function cekLinkKoordinator() {
  var l = document.getElementById('yai-link-daftar');
  if (!l) return;
  /* Satu jalur pendaftaran: link koordinator lama disembunyikan */
  l.style.display = 'none';
  var t0 = l.nextSibling; if (t0 && t0.style) t0.style.display = 'none';
  return;
  var titik = l.nextSibling;
  var tampil = function(ya) {
    l.style.display = ya ? '' : 'none';
    if (titik && titik.style) titik.style.display = ya ? '' : 'none';
  };
  if (_mode === 'daftar') { tampil(true); return; }
  if (_namaKor === null) {
    tampil(false);
    callServer({ action: 'dbKoordinatorList' }).then(function(res) {
      _namaKor = (res && res.ok && res.nama) ? res.nama : [];
      tampil(_namaKor.length > 0);
    }).catch(function() {});
    return;
  }
  tampil(_namaKor.length > 0);
}

function tampilLupa() {
  var info = document.getElementById('yai-login-info');
  if (!info) return;
  info.textContent = 'Untuk reset sandi, hubungi admin lewat kontak di bawah. Admin akan membuatkan sandi sementara; masuk dengan sandi itu lalu ganti lewat ikon kunci di pojok atas.';
  info.style.display = 'block';
}

function tampilErrLogin(msg) {
  var errEl = document.getElementById('yai-login-err');
  if (!errEl) return;
  errEl.textContent   = msg;
  errEl.style.display = 'block';
}

/* Sukses login/daftar: simpan sesi, buka dashboard, lepaskan boot yang menunggu */
function masukKeDashboard(res) {
  clearRawCache();
  setSession(res.token, res.user);
  window.AUTH_READY = true;
  if (typeof window.isiSambutan === 'function') window.isiSambutan();

  var overlay = document.getElementById('yai-login-overlay');
  overlay.style.transition = 'opacity .35s';
  overlay.style.opacity    = '0';
  setTimeout(function() { overlay.style.display = 'none'; }, 350);

  applyAuthAfterLoad();
  _loginWaiters.splice(0).forEach(function(fn) { fn(); });
}

function kirimAuth(body, labelProses) {
  var pwdEl  = document.getElementById('yai-password');
  var pwd2El = document.getElementById('yai-password2');
  var btn    = document.getElementById('yai-login-btn');
  var btnHtml = btn.innerHTML;
  btn.disabled    = true;
  btn.textContent = labelProses;

  function pulihkanTombol() {
    btn.disabled  = false;
    btn.innerHTML = btnHtml;
  }

  callServer(body).then(function(res) {
    if (!res || !res.ok || !res.token || !res.user) {
      pulihkanTombol();
      tampilErrLogin((res && res.error) ? res.error : 'Permintaan gagal. Silakan coba lagi.');
      pwdEl.value = '';
      if (pwd2El) pwd2El.value = '';
      pwdEl.focus();
      return;
    }
    btn.textContent = 'Masuk…';
    /* Tawarkan simpan sandi ke pengelola sandi peramban (hanya untuk login; tidak dikirim ke mana pun) */
    if (body.action === 'dbLogin') {
      try {
        if (window.PasswordCredential && navigator.credentials && navigator.credentials.store) {
          navigator.credentials.store(new window.PasswordCredential({ id: body.username, password: body.sandi, name: (res.user && res.user.display) || body.username }));
        }
      } catch (e) {}
    }
    masukKeDashboard(res);
  }).catch(function() {
    pulihkanTombol();
    tampilErrLogin('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
  });
}

function handleLogin() {
  if (_mode === 'daftar') { handleDaftar(); return; }
  if (_mode === 'staf')   { handleDaftarStaf(); return; }

  var usrEl  = document.getElementById('yai-username');
  var pwdEl  = document.getElementById('yai-password');
  var errEl  = document.getElementById('yai-login-err');

  var username = (usrEl.value || '').trim().toLowerCase();
  var password = (pwdEl.value || '').trim();

  errEl.style.display = 'none';
  errEl.textContent   = '';

  if (!username || !password) {
    tampilErrLogin('Username dan password wajib diisi.');
    return;
  }
  kirimAuth({ action: 'dbLogin', username: username, sandi: password }, 'Memeriksa…');
}

function handleDaftar() {
  var usrEl  = document.getElementById('yai-username');
  var pwdEl  = document.getElementById('yai-password');
  var pwd2El = document.getElementById('yai-password2');
  var errEl  = document.getElementById('yai-login-err');

  var namaKorEl = document.getElementById('yai-nama');
  var username = ((namaKorEl && namaKorEl.value) || '').trim().toLowerCase();
  var password = (pwdEl.value || '').trim();
  var ulang    = (pwd2El.value || '').trim();

  errEl.style.display = 'none';
  errEl.textContent   = '';

  if (!username || !password || !ulang) {
    tampilErrLogin('Pilih nama, lalu isi password dan ulangi password.');
    return;
  }
  if (password !== ulang) {
    tampilErrLogin('Ulangi password tidak sama.');
    return;
  }
  if (password.length < 8) {
    tampilErrLogin('Password minimal 8 karakter.');
    return;
  }
  if (password.toLowerCase().indexOf(username) >= 0) {
    tampilErrLogin('Password tidak boleh memuat nama pengguna.');
    return;
  }
  var emailKor = ((usrEl && usrEl.value) || '').trim().toLowerCase();
  if (!emailKor || !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(emailKor)) {
    tampilErrLogin('Isi email yang valid.');
    return;
  }
  kirimAuth({ action: 'dbDaftar', username: username, email: emailKor, sandi: password }, 'Mendaftar…');
}

/* Pendaftaran staf: akun dibuat berstatus "menunggu"; admin menyetujui sekali */
function handleDaftarStaf() {
  var usrEl  = document.getElementById('yai-username');
  var namaEl = document.getElementById('yai-nama');
  var pwdEl  = document.getElementById('yai-password');
  var pwd2El = document.getElementById('yai-password2');
  var errEl  = document.getElementById('yai-login-err');
  var btn    = document.getElementById('yai-login-btn');

  var email    = (usrEl.value || '').trim().toLowerCase();
  var nama     = namaEl ? namaEl.value : '';
  var password = (pwdEl.value || '').trim();
  var ulang    = (pwd2El.value || '').trim();

  errEl.style.display = 'none';
  errEl.textContent   = '';

  if (!email || !nama || !password || !ulang) {
    tampilErrLogin('Email, nama, password, dan ulangi password wajib diisi.');
    return;
  }
  if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) {
    tampilErrLogin('Format email tidak valid.');
    return;
  }
  if (password !== ulang) { tampilErrLogin('Ulangi password tidak sama.'); return; }
  if (password.length < 8) { tampilErrLogin('Password minimal 8 karakter.'); return; }
  if (password.toLowerCase().indexOf(email) >= 0) {
    tampilErrLogin('Password tidak boleh memuat email.');
    return;
  }

  var teksAwal = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Mengirim…';
  callServer({ action: 'dbStafDaftar', email: email, nama: nama, sandi: password }).then(function(res) {
    btn.disabled = false;
    btn.textContent = teksAwal;
    if (!res || !res.ok) {
      tampilErrLogin((res && res.error) ? res.error : 'Permintaan gagal. Silakan coba lagi.');
      return;
    }
    setMode('login');
    usrEl.value = email;
    var info = document.getElementById('yai-login-info');
    if (info) {
      info.textContent = res.pesan || 'Pendaftaran terkirim. Tunggu persetujuan admin.';
      info.style.display = 'block';
    }
  }).catch(function() {
    btn.disabled = false;
    btn.textContent = teksAwal;
    tampilErrLogin('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
  });
}

/* Ubah sandi lewat halaman Pengaturan: server mencabut sesi lama dan memberi token baru */
function ubahSandiServer(lama, baru) {
  var s = getSession();
  if (!s) return Promise.resolve({ ok: false, pesan: 'Sesi tidak ditemukan. Silakan masuk lagi.' });
  return callServer({ action: 'dbUbahSandi', token: s.token, sandiLama: lama, sandiBaru: baru }).then(function(res) {
    if (res && res.kode === 'TOKEN') { expireSession(); return { ok: false, pesan: 'Sesi berakhir. Silakan masuk lagi.' }; }
    if (!res || !res.ok || !res.token || !res.user) {
      return { ok: false, pesan: (res && res.error) ? res.error : 'Gagal mengubah sandi. Coba lagi.' };
    }
    setSession(res.token, res.user);
    return { ok: true, pesan: 'Sandi berhasil diubah.' };
  }).catch(function() {
    return { ok: false, pesan: 'Tidak dapat terhubung ke server. Coba lagi.' };
  });
}

/* Dialog ubah sandi (setelah login): wajib sandi lama */
function bukaDialogUbahSandi() {
  if (document.getElementById('yai-pw-modal')) return;
  var s = getSession();
  if (!s) return;
  ensureAuthExtraStyles();

  var m = document.createElement('div');
  m.id = 'yai-pw-modal';
  m.innerHTML = [
    '<div id="yai-pw-box" role="dialog" aria-modal="true" aria-labelledby="yai-pw-title">',
    '  <h3 id="yai-pw-title">Ubah sandi</h3>',
    '  <p>Masukkan sandi lama, lalu sandi baru (minimal 8 karakter, tidak memuat nama pengguna). Lupa sandi lama? Hubungi admin untuk reset.</p>',
    '  <label for="yai-pw-old">Sandi lama</label>',
    '  <input type="password" id="yai-pw-old" autocomplete="current-password">',
    '  <label for="yai-pw-new">Sandi baru</label>',
    '  <input type="password" id="yai-pw-new" autocomplete="new-password">',
    '  <label for="yai-pw-new2">Ulangi sandi baru</label>',
    '  <input type="password" id="yai-pw-new2" autocomplete="new-password">',
    '  <div id="yai-pw-msg"></div>',
    '  <div id="yai-pw-act"><button type="button" id="yai-pw-cancel">Batal</button><button type="button" class="pri" id="yai-pw-save">Simpan</button></div>',
    '</div>'
  ].join('');
  document.body.appendChild(m);

  var oldEl = document.getElementById('yai-pw-old');
  var newEl = document.getElementById('yai-pw-new');
  var new2El = document.getElementById('yai-pw-new2');
  var msgEl = document.getElementById('yai-pw-msg');
  var saveBtn = document.getElementById('yai-pw-save');

  function tutup() { if (m.parentNode) m.parentNode.removeChild(m); }
  function pesan(teks, jenis) {
    msgEl.className = jenis;
    msgEl.textContent = teks;
    msgEl.style.display = 'block';
  }

  function simpan() {
    var lama = oldEl.value, baru = newEl.value, ulang = new2El.value;
    if (!lama || !baru || !ulang) { pesan('Semua kolom wajib diisi.', 'err'); return; }
    if (baru !== ulang) { pesan('Ulangi sandi baru tidak sama.', 'err'); return; }
    if (baru.length < 8) { pesan('Sandi baru minimal 8 karakter.', 'err'); return; }
    if (baru.toLowerCase().indexOf(s.username) >= 0) { pesan('Sandi baru tidak boleh memuat nama pengguna.', 'err'); return; }
    if (baru === lama) { pesan('Sandi baru harus berbeda dari sandi lama.', 'err'); return; }

    saveBtn.disabled = true;
    callServer({ action: 'dbUbahSandi', token: s.token, sandiLama: lama, sandiBaru: baru }).then(function(res) {
      if (res && res.kode === 'TOKEN') { expireSession(); return; }
      if (!res || !res.ok || !res.token || !res.user) {
        saveBtn.disabled = false;
        pesan((res && res.error) ? res.error : 'Gagal mengubah sandi. Coba lagi.', 'err');
        return;
      }
      /* Server mencabut sesi lama dan memberi token baru untuk perangkat ini */
      setSession(res.token, res.user);
      pesan('Sandi berhasil diubah.', 'ok');
      setTimeout(tutup, 1500);
    }).catch(function() {
      saveBtn.disabled = false;
      pesan('Tidak dapat terhubung ke server. Coba lagi.', 'err');
    });
  }

  saveBtn.addEventListener('click', simpan);
  document.getElementById('yai-pw-cancel').addEventListener('click', tutup);
  m.addEventListener('click', function(e) { if (e.target === m) tutup(); });
  m.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') tutup();
    else if (e.key === 'Enter') simpan();
  });
  setTimeout(function() { oldEl.focus(); }, 50);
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

      /* Role finance: hanya PJUM. Menu Beneficiary dan Cakupan Wilayah disembunyikan. */
      if (session.isFinance) {
        ['beneficiary', 'wilayah'].forEach(function(p) {
          var el = document.querySelector('.nav-item[data-page="' + p + '"]');
          if (el) el.style.display = 'none';
        });
        if (!window.__navFinance && typeof window.navigate === 'function') {
          var _navAsli = window.navigate;
          window.__navFinance = true;
          window.navigate = function(p) {
            if (p === 'beneficiary' || p === 'wilayah') p = 'dashboard';
            return _navAsli(p);
          };
        }
        if (window.APP && (APP.currentPage === 'beneficiary' || APP.currentPage === 'wilayah')) window.navigate('dashboard');
      }

      /* Tab Persetujuan (di halaman Pengaturan) hanya untuk admin: isi lencana jumlah yang menunggu */
      if (session.isAdmin && typeof window.siapkanPersetujuan === 'function') window.siapkanPersetujuan();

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

  /* Form sungguhan (type=submit) agar pengelola sandi peramban bisa menyimpan dan mengisi otomatis */
  var form = document.getElementById('yai-login-form');
  if (form) form.addEventListener('submit', function(e) { e.preventDefault(); handleLogin(); });
  else if (btn) btn.addEventListener('click', handleLogin);
  if (usrEl) usrEl.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !pwdEl.value) { e.preventDefault(); pwdEl.focus(); }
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

  var linkDaftar = document.getElementById('yai-link-daftar');
  if (linkDaftar) linkDaftar.addEventListener('click', function(e) {
    e.preventDefault();
    setMode(_mode === 'daftar' ? 'login' : 'daftar');
  });
  var linkStaf = document.getElementById('yai-link-staf');
  if (linkStaf) linkStaf.addEventListener('click', function(e) {
    e.preventDefault();
    setMode(_mode === 'staf' ? 'login' : 'staf');
  });
  var linkLupa = document.getElementById('yai-link-lupa');
  if (linkLupa) linkLupa.addEventListener('click', function(e) {
    e.preventDefault();
    tampilLupa();
  });

  setTimeout(function() { if (usrEl) usrEl.focus(); }, 150);
}

