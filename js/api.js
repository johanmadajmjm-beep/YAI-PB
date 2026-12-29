/* ═══════════════════════════════════════════════
   api.js — Data layer YAI Dashboard v5
═══════════════════════════════════════════════ */

var GAS_URL       = 'https://script.google.com/macros/s/AKfycbz7fjIFALDAbVo2TGEUi0j-RwLqZk7KxcUyU2rdNAiTHcEsAMD2i0O0g4-biV41Nw-hew/exec';
var CACHE_KEY     = 'yai_raw_v8';
var CACHE_KEY_TTL = 'yai_raw_ttl_v8';
var CACHE_TTL_MS  = 10 * 60 * 1000;

window.P = { tgl:0, staf:1, proyek:2, kode:3, kegiatan:4, item:5, jumlah:6, file:7, komponen:8 };
window.B = {
  nama:0, gender:1, kategori:2, usia:3, desa:4, kec:5,
  kegiatan:6, staf:7, tgl:8, proyek:9, kab:10,
  instansi:11,  /* v4.7 TERVERIFIKASI: kolom 11 = "Instansi/Lembaga" (benar).
                   Data kabupaten yang dulu tampak di sini berasal dari fallback
                   ||g('kab') di GAS getRawRows — sudah dicabut (Code_Uploader.gs PATCH v2).
                   Catatan: B.lembaga (20) = kolom "Lembaga Mitra", bukan instansi. */
  file:12, disab:13, noHp:14, katUsia:15, paroki:16,
  jabatan:17, benefit:18, kode:19, lembaga:20, stafPengupload:21,
  lainnya:22, jikaBenda:23
};

window.rawPjum  = [];
window.rawBenef = [];

/* ─── Role: batasi data mentah sesuai program koordinator ───
   Data lengkap disimpan di _rawPjumAll/_rawBenefAll. rawPjum/rawBenef berisi
   hanya program yang boleh dilihat user yang login (admin: semua).
   Semua halaman, Asisten AI, dan notifikasi membaca rawPjum/rawBenef,
   jadi mengikuti role otomatis. Mengembalikan true jika isi berubah. */
window._rawPjumAll  = [];
window._rawBenefAll = [];
window.applyRoleToRaw = function() {
  var P = window.P, B = window.B;
  if (!P || !B || typeof isProgAllowed !== 'function') return false;
  var prevP = window.rawPjum.length, prevB = window.rawBenef.length;
  window.rawPjum  = window._rawPjumAll.filter(function(r) { return isProgAllowed(r[P.proyek]); });
  window.rawBenef = window._rawBenefAll.filter(function(r) { return isProgAllowed(r[B.proyek]); });
  return prevP !== window.rawPjum.length || prevB !== window.rawBenef.length;
};

/* ─── sanitize: buang Date object / timestamp ─── */
function sanitizeStr(val) {
  if (!val) return '';
  if (typeof val === 'object') return '';
  var s = String(val).trim();
  if (s.match(/^\w{3}\s+\w{3}\s+\d{2}\s+\d{4}/) || s.match(/^\d{4}-\d{2}-\d{2}T/)) return '';
  return s;
}

/* ─── normText: Title Case + collapse whitespace ───
   "dewasa" → "Dewasa"  |  "ANAK anak" → "Anak Anak"
   Dipakai untuk kategori, usia, disabilitas, kegiatan, benefit, program
─── */
function normText(val) {
  var s = sanitizeStr(val);
  if (!s) return '';
  return s.replace(/\s+/g, ' ')
    .replace(/\S+/g, function(w) {
      // Pertahankan singkatan ALL-CAPS pendek: NLR, JPM, VCA, dll
      if (w.length <= 4 && w === w.toUpperCase() && /^[A-Z]+$/.test(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    });
}

/* ─── normPlace: sama seperti normText, untuk kab/kec/desa ─── */
function normPlace(val) { return normText(val); }

/* ─── normProgram: preserve format tapi lowercase-konsisten untuk matching
   "AYO - JPM" dan "Ayo - JPM" keduanya → "Ayo - JPM"
   Aturan: token setelah "-" tetap uppercase jika semua kapital (singkatan)
─── */
function normProgram(val) {
  var r = _normProgramRaw(val);
  /* Pakai nama resmi dari CANONICAL_PROGRAMS bila ada (mis. 'Schmitz (STUNTING)', 'Sch/svd (KESWA RAHUT)') */
  if (r && window.PROG_CANONICAL_MAP) {
    var k = r.toLowerCase().replace(/\s*-\s*/g, '-').replace(/\s*\(\s*/g, '(').replace(/\s*\)\s*/g, ')').replace(/\s+/g, ' ').trim();
    if (window.PROG_CANONICAL_MAP[k]) return window.PROG_CANONICAL_MAP[k];
  }
  return r;
}
function _normProgramRaw(val) {
  var s = sanitizeStr(val);
  if (!s) return '';
  s = s.replace(/\s+/g, ' ').trim();
  var parts = s.split(/\s*-\s*/);
  return parts.map(function(part) {
    return part.trim().split(/\s+/).map(function(w) {
      if (!w) return w;
      /* proses per token huruf/angka, supaya "(BEN)" dan "SVD/SDW" tetap singkatan */
      return w.replace(/[A-Za-z0-9]+/g, function(t) {
        if (t.toUpperCase() === 'AYO') return 'Ayo';                              /* "AYO" dan "Ayo" jadi satu */
        if (t.length <= 6 && t === t.toUpperCase() && /^[A-Z0-9]+$/.test(t)) return t; /* singkatan: NLR, BEN, KUBIK, JPM */
        if (/\d/.test(t)) return t;
        if (/[a-z]/.test(t) && /[A-Z]/.test(t.slice(1))) return t;                /* campuran huruf: IrishAid, PolishAid */
        return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
      });
    }).join(' ');
  }).join(' - ');
}

/* ─── ALIAS STAF: DINONAKTIFKAN (v4.5) ───
   Nama staf & program sudah dibersihkan langsung di GSheet oleh admin,
   sehingga penggabungan nama di sisi dashboard tidak diperlukan lagi.
   normStaf kini murni Title Case (pengaman format saja). ─── */
var STAF_ALIAS_API = {};

/* ─── normStaf: Title Case + alias resolution ─── */
function normStaf(val) {
  var s = sanitizeStr(val);
  if (!s) return '';
  // Title Case dulu
  var titled = s.replace(/\s+/g, ' ').trim()
    .replace(/\S+/g, function(w) {
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    });
  // Cek alias berdasarkan lowercase
  var key = titled.trim().toLowerCase();
  return STAF_ALIAS_API[key] || titled;
}

/* ─── parseJumlah: parser angka rupiah yang tahan format (v4.5) ───
   Menangani: angka murni, "1500000", "1.500.000" (ID), "1,500,000" (EN),
   "Rp 500.000", "500.000,50". Nilai tak terbaca → 0.
─── */
window.parseJumlah = function(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (v == null) return 0;
  var s = String(v).trim();
  if (!s || !/\d/.test(s)) return 0;
  s = s.replace(/rp/gi, '').replace(/\s+/g, '').replace(/[^0-9.,-]/g, '');
  var neg = s.charAt(0) === '-';
  s = s.replace(/-/g, '');
  var hasDot = s.indexOf('.') > -1, hasComma = s.indexOf(',') > -1;
  if (hasDot && hasComma) {
    /* pemisah paling kanan dianggap desimal */
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    var pc = s.split(',');
    if (pc.length === 2 && pc[1].length <= 2) s = pc[0] + '.' + pc[1]; /* desimal ID: 1500,50 */
    else s = s.replace(/,/g, '');                                       /* ribuan EN: 1,500,000 */
  } else if (hasDot) {
    var pd = s.split('.');
    var polaRibuan = pd.every(function(p, i) { return i === 0 ? (p.length >= 1 && p.length <= 3) : p.length === 3; });
    if (pd.length === 2 && pd[1].length <= 2 && pd[0].length <= 3 && pd[1].length !== 3) {
      /* 1.5 / 12.75 → desimal */
    } else if (polaRibuan) {
      s = s.replace(/\./g, '');   /* 1.500.000 / 500.000 → ribuan ID */
    } else if (pd.length === 2) {
      /* 1234.56 → desimal EN, biarkan */
    } else {
      s = s.replace(/\./g, '');
    }
  }
  var n = parseFloat(s);
  return isFinite(n) ? (neg ? -n : n) : 0;
};

/* ─── cache terkompres ───
   Data mentah ±10–15 MB melebihi batas sessionStorage (±5 MB), sehingga cache lama gagal diam-diam.
   Disimpan gzip+base64 (±1,5 MB). Tetap di sessionStorage: hilang saat tab ditutup, dan dihapus saat logout. */
async function gzToB64(str) {
  var cs = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'));
  var bytes = new Uint8Array(await new Response(cs).arrayBuffer());
  var bin = '', CH = 0x8000;
  for (var i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(bin);
}
async function b64ToGunzipText(b64) {
  var bin = atob(b64), n = bin.length, bytes = new Uint8Array(n);
  for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
  var ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(ds).text();
}

/* ─── cache permanen IndexedDB (stale-while-revalidate) ───
   Dipakai hanya setelah login. Isi: data mentah (sudah dinormalisasi) milik SATU pengguna,
   dikompres gzip. Ditampilkan langsung saat dashboard dibuka, lalu diperbarui dari server di
   latar belakang. Dihapus saat logout / sesi kedaluwarsa (lihat clearRawCache di auth.js),
   bila pengguna berbeda, bila lewat IDB_MAX_UMUR, atau bila IDB_VERSI berubah.
   Jika IndexedDB tidak tersedia, semua fungsi diam dan dashboard memakai alur lama. */
var IDB_NAMA     = 'yai_cache';
var IDB_STORE    = 'raw';
var IDB_VERSI    = 1;                      /* naikkan bila aturan normalisasi data berubah */
var IDB_MAX_UMUR = 24 * 60 * 60 * 1000;    /* 24 jam */

function idbBuka() {
  return new Promise(function(resolve, reject) {
    if (!window.indexedDB) { reject(new Error('no-idb')); return; }
    var rq = indexedDB.open(IDB_NAMA, 1);
    rq.onupgradeneeded = function() { rq.result.createObjectStore(IDB_STORE); };
    rq.onsuccess = function() { resolve(rq.result); };
    rq.onerror   = function() { reject(rq.error); };
  });
}
function idbOp(mode, fn) {
  return idbBuka().then(function(db) {
    return new Promise(function(resolve, reject) {
      var tx = db.transaction(IDB_STORE, mode), out = fn(tx.objectStore(IDB_STORE));
      tx.oncomplete = function() { db.close(); resolve(out && out.result); };
      tx.onerror = tx.onabort = function() { db.close(); reject(tx.error); };
    });
  });
}
function idbPengguna() {
  var s = window.AUTH && window.AUTH.getSession ? window.AUTH.getSession() : null;
  return s ? String(s.username || '') : '';
}
/* Tanda tangan ringkas untuk mendeteksi data berubah (jumlah baris + total rupiah) */
function tandaData(pjum, benef) {
  var t = 0;
  for (var i = 0; i < pjum.length; i++) t += Number(pjum[i][window.P.jumlah]) || 0;
  return pjum.length + '|' + benef.length + '|' + Math.round(t);
}
window.tandaData = tandaData;

async function idbSimpan(pjum, benef) {
  try {
    var user = idbPengguna();
    if (!user || typeof CompressionStream !== 'function') return;
    var z = await gzToB64(JSON.stringify({ pjum: pjum, benef: benef }));
    await idbOp('readwrite', function(st) {
      return st.put({ user: user, v: IDB_VERSI, at: Date.now(), z: z }, 'raw');
    });
  } catch(e) {}
}
/* Mengisi rawPjum/rawBenef dari IndexedDB. Mengembalikan tanda data, atau null bila tidak ada/tidak valid. */
window.muatDariIDB = async function() {
  try {
    var user = idbPengguna();
    if (!user) return null;
    var rec = await idbOp('readonly', function(st) { return st.get('raw'); });
    if (!rec || rec.user !== user || rec.v !== IDB_VERSI || (Date.now() - rec.at) > IDB_MAX_UMUR) {
      if (rec) await window.hapusIDB();
      return null;
    }
    var dc = JSON.parse(await b64ToGunzipText(rec.z));
    window.rawPjum  = dc.pjum  || [];
    window.rawBenef = dc.benef || [];
    window._rawPjumAll = window.rawPjum; window._rawBenefAll = window.rawBenef;
    window.applyRoleToRaw();
    return tandaData(window._rawPjumAll, window._rawBenefAll);
  } catch(e) { return null; }
};
window.hapusIDB = function() {
  try { return idbOp('readwrite', function(st) { return st.clear(); }).catch(function() {}); }
  catch(e) { return Promise.resolve(); }
};

/* ─── fetch ─── */
async function fetchRawData(force) {
  force = force || false;
  if (!force) {
    try {
      var ttl = parseInt(sessionStorage.getItem(CACHE_KEY_TTL) || '0');
      if (Date.now() < ttl) {
        var cached = sessionStorage.getItem(CACHE_KEY);
        if (cached) {
          var dc = JSON.parse(cached.indexOf('gz:') === 0 ? await b64ToGunzipText(cached.slice(3)) : cached);
          window.rawPjum  = dc.pjum  || [];
          window.rawBenef = dc.benef || [];
          window._rawPjumAll = window.rawPjum; window._rawBenefAll = window.rawBenef;
          window.applyRoleToRaw();
          return { fromCache: true };
        }
      }
    } catch(e) {}
  }

  /* Data diambil dari server dengan token login (action dbData).
     Server hanya mengirim baris sesuai program milik pengguna. */
  var tok = (window.AUTH && window.AUTH.getToken) ? window.AUTH.getToken() : '';
  var r = await fetch(GAS_URL, {
    method:   'POST',
    headers:  { 'Content-Type': 'text/plain;charset=utf-8' },
    body:     JSON.stringify({ action: 'dbData', token: tok }),
    redirect: 'follow'
  });
  var d = await r.json();
  if (d && d.kode === 'TOKEN') {
    if (window.AUTH && window.AUTH.expire) window.AUTH.expire();
    throw new Error('Sesi berakhir');
  }
  if (d && d.error) throw new Error(d.error);

  /* ITT + Budget ikut dalam respons dbData (hak akses per program sudah diterapkan server); dipakai halaman Monitoring Program */
  window._ittAwal = (d && d.itt && d.itt.ok && d.ittDaftar && d.ittDaftar.ok) ? { daftar: d.ittDaftar, baca: d.itt, at: Date.now() } : null;

  /* ── Sanitize & normalize PJUM ── */
  /* buang baris judul kolom yang nyasar di tengah data (Proyek = "Proyek") */
  var pjum = (d.pjum || []).filter(function(row) {
    return String(row[window.P.proyek] || '').trim().toLowerCase() !== 'proyek';
  });
  pjum.forEach(function(row) {
    row[window.P.kode]     = sanitizeStr(row[window.P.kode]);
    row[window.P.proyek]   = normProgram(row[window.P.proyek]);
    row[window.P.staf]     = normStaf(row[window.P.staf]);
    row[window.P.kegiatan] = normText(row[window.P.kegiatan]);
    row[window.P.item]     = sanitizeStr(row[window.P.item]);
    row[window.P.file]     = sanitizeStr(row[window.P.file]);
    row[window.P.komponen] = sanitizeStr(row[window.P.komponen]);
    row[window.P.jumlah]   = window.parseJumlah(row[window.P.jumlah]);
    if (row[window.P.tgl] && typeof row[window.P.tgl] === 'object') row[window.P.tgl] = '';
  });

  /* ── Sanitize & normalize BENEF ── */
  var benef = (d.benef || []).filter(function(row) {
    return row[window.B.nama] && String(row[window.B.nama]).trim() !== '';
  });
  benef.forEach(function(row) {
    // Normalize categorical / geographic fields (Title Case → deduplicate)
    row[window.B.desa]     = normPlace(row[window.B.desa]);
    row[window.B.kec]      = normPlace(row[window.B.kec]);
    row[window.B.kab]      = normPlace(row[window.B.kab]);
    row[window.B.kategori] = normText(row[window.B.kategori]);
    row[window.B.katUsia]  = normText(row[window.B.katUsia]);
    row[window.B.usia]     = normText(row[window.B.usia]);
    row[window.B.disab]    = normText(row[window.B.disab]);
    row[window.B.kegiatan] = normText(row[window.B.kegiatan]);
    row[window.B.benefit]  = normText(row[window.B.benefit]);
    row[window.B.proyek]   = normProgram(row[window.B.proyek]);
    row[window.B.staf]     = normStaf(row[window.B.staf]);
    row[window.B.kode]     = sanitizeStr(row[window.B.kode]);
    row[window.B.instansi] = normText(row[window.B.instansi]);
    row[window.B.lembaga]  = normText(row[window.B.lembaga]);
    row[window.B.paroki]   = normText(row[window.B.paroki]);
    row[window.B.nama]     = normStaf(row[window.B.nama]);
    if (row[window.B.tgl] && typeof row[window.B.tgl] === 'object') row[window.B.tgl] = '';
    // Gender
    var g = String(row[window.B.gender] || '').trim().toLowerCase();
    if (g === 'l' || g.startsWith('lak')) row[window.B.gender] = 'L';
    else if (g === 'p' || g.startsWith('per')) row[window.B.gender] = 'P';
    else row[window.B.gender] = '—';
  });

  /* Keamanan: netralkan karakter HTML pada semua sel teks sebelum dipakai halaman */
  var _bersihkanSel = function(rows) {
    var peta = { '<': '\u2039', '>': '\u203a', '"': '\u201d', "'": '\u2019' };
    rows.forEach(function(row) {
      for (var i = 0; i < row.length; i++) {
        if (typeof row[i] === 'string') row[i] = row[i].replace(/[<>"']/g, function(c) { return peta[c]; });
      }
    });
  };
  _bersihkanSel(pjum); _bersihkanSel(benef);

  window.rawPjum  = pjum;
  window.rawBenef = benef;
  window._rawPjumAll = window.rawPjum; window._rawBenefAll = window.rawBenef;
  window.applyRoleToRaw();

  var tulisCache = function(str) {
    try {
      sessionStorage.setItem(CACHE_KEY, str);
      sessionStorage.setItem(CACHE_KEY_TTL, String(Date.now() + CACHE_TTL_MS));
    } catch(e) {
      try { sessionStorage.removeItem(CACHE_KEY); sessionStorage.removeItem(CACHE_KEY_TTL); } catch(e2) {}
    }
  };
  idbSimpan(pjum, benef);
  try {
    var jsonStr = JSON.stringify({ pjum: pjum, benef: benef });
    if (typeof CompressionStream === 'function') {
      gzToB64(jsonStr).then(function(z) { tulisCache('gz:' + z); }).catch(function() {});
    } else {
      tulisCache(jsonStr);
    }
  } catch(e) {}

  return { fromCache: false };
}

/* ── helpers ── */
window.fmt = function(n) { return 'Rp ' + Math.round(Number(n)||0).toLocaleString('id-ID'); };
window.fmtShort = function(n) {
  n = Number(n) || 0;
  if (n >= 1e9) return 'Rp ' + (n/1e9).toFixed(2).replace('.', ',') + ' M';
  if (n >= 1e6) return 'Rp ' + (n/1e6).toFixed(1).replace('.', ',') + ' jt';
  return 'Rp ' + Math.round(n).toLocaleString('id-ID');
};
window.bulanName = function(m) {
  return ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'][parseInt(m)-1] || m;
};
window.bulanFull = function(m) {
  return ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'][parseInt(m)-1] || m;
};
/* validTgl: kembalikan yyyy-MM atau null */
window.validTgl = function(tgl) {
  if (!tgl) return null;
  var s = String(tgl).trim();
  // Format valid: "2023-04" atau "2023-04-15"
  if (!s.match(/^\d{4}-\d{2}/)) return null;
  var parts = s.slice(0,7).split('-');
  var y = parseInt(parts[0]);
  var m = parseInt(parts[1]);
  if (y < 2015 || y > 2030) return null;
  if (m < 1 || m > 12) return null;
  return s.slice(0,7);
};

window.groupSum = function(arr, keyFn, valFn) {
  var m = {};
  arr.forEach(function(r) {
    var k = keyFn(r);
    if (!k || k === '—' || k === '') return;
    m[k] = (m[k] || 0) + (valFn ? (parseFloat(valFn(r)) || 0) : 1);
  });
  return m;
};
window.groupCount = function(arr, keyFn) { return window.groupSum(arr, keyFn, null); };
window.topN = function(obj, n) {
  n = n || 10;
  return Object.entries(obj).sort(function(a,b){ return b[1]-a[1]; }).slice(0, n);
};
window.sortedBulan = function(obj) {
  return Object.entries(obj).sort(function(a,b){ return a[0].localeCompare(b[0]); });
};
window.uniqArr = function(arr) {
  return Array.from(new Set(
    arr.filter(function(x){ return x && String(x).trim() && x !== '—'; })
       .map(function(s){ return String(s).trim(); })
  )).sort();
};
/* ═══════════════════════════════════════════════
   KLASIFIKASI KOMPONEN BIAYA PJUM (v2, 25/12/2026)
   3 kelompok, 21 komponen. Dibaca per kalimat (Item) + nama Kegiatan.
   Lapisan aturan berjalan berurutan: tiap lapisan memanggil lapisan sebelumnya.
   API: classifyItem(item, kegiatan)     -> komponen
        classifyKelompok(item, kegiatan) -> kelompok
        klasifikasiBiaya(item, kegiatan) -> {kel, kom, conf, rule}
═══════════════════════════════════════════════ */
(function(){
var W = {};
var MON = 'januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember';
var ROLE = 'koordinator|coordinator|fieldworker|finance|keuangan|supervisor|officer|staf|staff|pegawai|direktur|manajer|manager|cbr|mel|pendamping|admin|ppl|petugas lapangan';
W.classify0 = function(item,keg){
 let s=(item||'').toLowerCase().replace(/\s+/g,' ').trim();let K=(keg||'').toLowerCase();
 s=s.replace(/trasnport|trasport|transpor\b|transortasi|transpotrasi|tranportasi|tranpor\b|transpotr?asi|transprot/g,'transport').replace(/narasuimber|nara sumber|narasuber/g,'narasumber').replace(/fasilitaor|facilitator/g,'fasilitator').replace(/komsumsi|kosumsi/g,'konsumsi').replace(/^sisa refund |^refund /,'');
 const has=re=>re.test(s);const hasM=new RegExp('\\b('+MON+')\\b').test(s)||/\bbulan\b|\bbln\b/.test(s);
 const R=(k,c,rule)=>({kel:k,kom:c,conf:c.conf||'tinggi',rule});
 const out=(kel,kom,conf,rule)=>({kel,kom,conf:conf||'tinggi',rule});
 const roleStaff=new RegExp(ROLE).test(s);
 // kantor & umum
 if(has(/kontribusi (pembayaran|biaya)? ?(telp|telepon|air|listrik|internet|pdam|pln)|pembayaran (listrik|air|telepon|telpon|internet|pdam)|biaya (listrik|air bulan)|sewa kantor/))return out('Biaya Kantor & Umum','Utilitas & Kontribusi Kantor',null,'utilitas');
 if(has(/overhead|notaris|pengajuan bh|badan hukum|\bpajak\b|biaya bank|administrasi bank|audit|asuransi|legalisir|akta/))return out('Biaya Kantor & Umum','Administrasi, Legal & Overhead',null,'admin');
 // staf bulanan
 if(has(/social security|jaminan sosial|bpjs|\bthr\b|tunjangan hari raya|\bgaji\b|salary|\bhono[r]?\b.*(bulan|petugas|koordinator|finance|direktur|directur|direktus|officer|manager|manajer|field|fieldwork|supervisor|pegawai|staf|staff|keuangan|cbr|admin)|\bhonor (bulan|petugas|koordinator|staf|staff|finance|direktur|directur|direktus|district|program manager|field|pegawai)/)&&!has(/narasumber|fasilitator|trainer|enumerator|moderator|juru bicara|notul|kader|relawan|sopir/))return out('Biaya Staf Bulanan','Gaji & Honor Staf',null,'gaji');
 if(has(/pemondokan|\bkos\b|\bkost\b|tempat tinggal|kontrak rumah/))return out('Biaya Staf Bulanan','Pemondokan Staf',null,'pemondokan');
 if(has(/^(biaya )?(pulsa|komunikasi|kuota|internet)/)&&has(/staf|staff|cbr|tim kerja/)&&hasM||has(/biaya komunikasi \d+ staf/))return out('Biaya Staf Bulanan','Komunikasi Staf',null,'komunikasi staf');
 // narasumber / jasa
 if(has(/narasumber|fasilitator|trainer|pemateri|moderator|instruktur|pembicara|speaker|fee .*(dosen|dokter|psikolog)/))return out('Biaya Kegiatan','Narasumber/Fasilitator (honor & perjalanan)',null,'narasumber');
 if(has(/notulen|notulensi|juru bicara isyarat|\bjbi\b|media publikasi|\bkordik\b|jasa (desain|dokumentasi|penerjemah|translator|mc|foto|video)|fee (mc|notul|media|desain|penerjemah|juru|sopir|tukang|tenaga|team|tim|krealogi)|jasa pendukung|jasa tukang|upah/))return has(/sopir/)?out('Biaya Kegiatan','Operasional Kendaraan',null,'sopir'):out('Biaya Kegiatan','Jasa Pendukung',null,'jasa');
 // insentif
 if(has(/insentif|subsidi|dukungan.*(relawan|kader)|honor.*(enumerator|surveyor|petugas pendata|kader|relawan)|uang saku/)&&!has(/modal usaha|stimulan/))return out('Biaya Kegiatan','Insentif Kader/Relawan/Enumerator',null,'insentif');
 // transport
 if(has(/transport|ojek|angkot|ongkos/)&&!has(/sewa|bensin|bbm|pertalite|mobil operasional|operasional mobil|jasa sopir/)){
  if(has(/dan pulsa/)&&hasM)return out('Biaya Staf Bulanan','Transport Bulanan Staf',null,'transport+pulsa bulanan');
  if(hasM&&!has(/peserta|petani|kader|warga|masyarakat|perwakilan|a\/n|atas nama|kegiatan|pelatihan|workshop|pertemuan/))return out('Biaya Staf Bulanan','Transport Bulanan Staf',null,'transport bulanan');
  if(hasM&&roleStaff&&!has(/peserta|petani|kader/))return out('Biaya Staf Bulanan','Transport Bulanan Staf','sedang','transport bulanan (kegiatan di kalimat)');
  if(has(/peserta|petani|kader|warga|masyarakat|perwakilan|anggota|nakes|pokja|a\/n|atas nama|calon petani|pengurus|orang tua|caregiver|dosen|tokoh|ketua|pengganti transportasi/)&&!has(/\bstaf\b|\btim\b|team|fasilitator/))return out('Biaya Kegiatan','Transport Peserta',has(/peserta|petani|kader/)?null:'sedang','transport peserta');
  if(has(/^(biaya )?(pengganti )?transport(asi)?( lokal)?( untuk)? [a-z.\' ]{3,40}$/)&&!has(/staf|tim|team|monitoring|koordinator|enumerator/))return out('Biaya Kegiatan','Transport Peserta','rendah','transport nama saja');
  if(has(/staf|tim\b|team|monitoring|koordinator|enumerator|fasilitator|lapangan|ke desa|ke lapangan/))return out('Biaya Kegiatan','Transport Tim Kegiatan',null,'transport tim');
  return out('Biaya Kegiatan','Transport Tim Kegiatan','rendah','transport tanpa konteks');
 }
 if(has(/sewa|bensin|bbm|pertalite|solar|mobil operasional|operasional mobil|operasional kendaraan|ganti oli|kampas|servis|service|sing plat|plat nomor|parkir|jasa sopir|sopir/)&&has(/mobil|kendaraan|pickup|bus\b|motor|truk|bensin|bbm|pertalite|solar|oli|kampas|plat|sopir|perahu|kapal|operasional/)&&!has(/gedung|aula|ruang|tenda|sound|proyektor|peralatan|kursi|lokasi|tempat/))return out('Biaya Kegiatan','Operasional Kendaraan',null,'kendaraan');
 if(has(/sewa .*(angkut|tanam)/))return out('Biaya Kegiatan','Bahan & Perlengkapan Kegiatan','sedang','sewa angkut tanam');
 if(has(/sewa|menyewa/))return out('Biaya Kegiatan','Sewa Tempat/Alat',null,'sewa');
 if(has(/penginapan|hotel|akomodasi|menginap|overnight|per ?diem|uang harian|meeting package|homestay|losmen|wisma|ret-?ret/))return out('Biaya Kegiatan','Akomodasi & Perdiem',null,'akomodasi');
 if(has(/konsumsi|makan|minum|snack|kopi|coffee|aqua|air mineral|kue|kompiang|nasi|catering|roti|teh\b|gula/)&&!has(/beras|gabah|kedele|susu|bibit|benih/))return out('Biaya Kegiatan','Konsumsi',null,'konsumsi');
 if(has(/obat|cek up|check up|terapi|fisioterapi|pemeriksaan|medis|periksa|rujukan|vaksin|\bgip\b|kacamata|alat bantu|kursi roda/)&&!has(/pelatihan|workshop|pertemuan/))return out('Biaya Kegiatan','Layanan Kesehatan & Terapi',null,'kesehatan');
 if(has(/modal usaha|stimulan|ternak|babi|ayam|kambing|renovasi|rehab|bedah|hibah|hadiah|lomba|juara|santunan|bantuan|pemberian|pengurusan dokumen|dokumen kependudukan|akta kelahiran|\bpmt\b.*(anak|balita)|dana (stimulan|usaha)/)&&!has(/pelatihan|workshop/))return out('Biaya Kegiatan','Bantuan untuk Penerima Manfaat',has(/pmt/)?'sedang':null,'bantuan');
 if(has(/\batk\b|alat tulis|kertas|buku tulis|\bmap\b|materai|spidol|pulpen|pensil|manila|stationery|stationary|foto ?copy|fotokopi|print|blinder|ordner|stapler|lakban|isolasi|buku \d|binder/))return out('Biaya Kegiatan','ATK',null,'atk');
 if(has(/banner|baner|spanduk|cetak|dokumentasi|publikasi|video|booklet|leaflet|brosur|poster|siaran|youtube|desain|rekaman|baliho|stiker|kaos/))return out('Biaya Kegiatan','Dokumentasi, Cetak & Publikasi',null,'cetak');
 if(has(/pulsa|kuota|internet|telepon|telpon|komunikasi|wifi/))return out('Biaya Kegiatan','Komunikasi Kegiatan',null,'komunikasi kegiatan');
 if(has(/pembelian|beli|belanja|bahan|peralatan|alat |bibit|benih|pmt|\bkit\b|beras|gabah|kedele|kedelai|susu|terpal|semen|paku|plastik|kresek|benang|tas |tisu|baterai|batrey|pasir|batu|kayu|seng|mesin|pupuk|stek|koker|sorgum|sayur|pembibitan|pengadaan|penyedia|perlengkapan|supplies|office supplies|angkut|pengangkutan|pengiriman|ongkir|penanaman/))return out('Biaya Kegiatan','Bahan & Perlengkapan Kegiatan',null,'bahan');
 return out('(Perlu Ditinjau)','(Perlu Ditinjau)','rendah','tidak dikenali')};
W.classify1 = function(item,keg){
 const r=W.classify0(item,keg);let s=(item||'').toLowerCase().replace(/\s+/g,' ').trim();const has=re=>re.test(s);
 const o=(kel,kom,conf,rule)=>({kel,kom,conf:conf||'tinggi',rule});
 if(r.kom==='Transport Peserta'&&r.conf!=='tinggi'&&has(/pengganti trans|a\/n|atas nama|transportasi untuk|transport(asi)? (lokal )?(perwakilan|anggota|opd)/))return {...r,conf:'tinggi'};
 if(r.kel!=='(Perlu Ditinjau)')return r;
 if(has(/tiket|airfare|penerbangan|pesawat/)){if(has(/operasi|orangtua|orang tua|pasien|berobat|rujuk/))return o('Biaya Kegiatan','Layanan Kesehatan & Terapi','sedang','tiket medis');if(has(/peserta/))return o('Biaya Kegiatan','Transport Peserta',null,'tiket peserta');return o('Biaya Kegiatan','Transport Tim Kegiatan','sedang','tiket tim')}
 if(has(/oprasional|rental|kendaraan|mobil|bensin|oli\b/))return o('Biaya Kegiatan','Operasional Kendaraan',null,'kendaraan (ejaan)');
 if(has(/enumerator|responden|surveyor|pendata/))return o('Biaya Kegiatan','Insentif Kader/Relawan/Enumerator',null,'enumerator/responden');
 if(has(/fee .*(team|tim|vendor)|honor (tim|tenaga)|jasa/))return o('Biaya Kegiatan','Jasa Pendukung','sedang','fee tim/jasa');
 if(has(/persiapan lahan|bangunan|rumah produksi|toilet|renovasi|standing table|dukungan .*(anak|keluarga)|kebun/))return o('Biaya Kegiatan','Bantuan untuk Penerima Manfaat','sedang','infrastruktur/bantuan');
 if(has(/foto ?cop|fotokop/))return o('Biaya Kegiatan','ATK',null,'fotokopi');
 if(has(/sablon|baju|kaos/))return o('Biaya Kegiatan','Dokumentasi, Cetak & Publikasi',null,'sablon');
 if(has(/booth|pameran|kursi|material|edukasi|sawi|wortel|sayur|benih|sachet|booklet/))return o('Biaya Kegiatan','Bahan & Perlengkapan Kegiatan','sedang','bahan/booth');
 if(has(/pelatihan|training|pertemuan|penyuluhan|pembentukan|kegiatan|monitoring|verifikasi|identifikasi|asesmen|asesment|workshop|sosialisasi|partisipasi|lokakarya|diskusi|annual meeting|um kunjungan|kontribusi peserta|pemetaan|geo ?tagging|survey|survei|baseline|transfer|lumpsum|lump sum|pjum/))return o('Biaya Kegiatan','Paket Kegiatan (tanpa rincian)','rendah','nama kegiatan sebagai item');
 return r};
W.classify2 = function(item,keg){
 const r=W.classify1(item,keg);
 if(!(r.kel==='(Perlu Ditinjau)'||r.kom.startsWith('Paket')))return r;
 let s=(item||'').toLowerCase().replace(/\s+/g,' ').trim(), k=(keg||'').toLowerCase();
 s=s.replace(/trans?p?o?r?t?a?s?i/g,m=>/^tran/.test(m)&&m.length>6?'transportasi':m).replace(/nrasumber|naraumber|narsum\b|narsumber/g,'narasumber').replace(/fasil[a-z]*tor|faslitator/g,'fasilitator').replace(/bener\b|benner|baneer|bener(?=\w)/g,'banner').replace(/coffe|cofee|cofe/g,'coffee');
 const h=re=>re.test(s), hk=re=>re.test(k);
 const o=(kel,kom,conf,rule)=>({kel,kom,conf:conf||'tinggi',rule});
 const KG='Biaya Kegiatan';
 if(hk(/^(gaji|honor staf|honor dan transport staf)/)&&h(/meal|mel\b|support|pengeluaran|project/))return o('Biaya Staf Bulanan','Gaji & Honor Staf','sedang','konteks gaji');
 if(h(/claude|chatgpt|langganan|laptop|up ram|ganti lcd|admin bank|adm bank|pajak? bank|pajan bank|bunga bank|stempel|meterai|menterai|kuitansi|uang saldo|pengembalian biaya|draf mou/))return o('Biaya Kantor & Umum','Administrasi, Legal & Overhead',null,'admin');
 if(h(/stnk|motor|sepeda|ban depan|ban motor|shock|busi\b|gear set|kopling|spion|pertamax|premium|radiator|sarung jok|karet master|handle rem|baut|mur \d|servis|service|oli|bensin|operasional kedaraan|kendaraan/))return o(KG,'Operasional Kendaraan',null,'motor/BBM');
 if(h(/lumpsum|lamsam|lump sum|perdiem|akomodi/))return o(KG,'Akomodasi & Perdiem',null,'lumpsum');
 if(h(/stipendi|narasumber|fasilitator|trainner|trainer|fee pelatih|fee trening|honor fas|honor coach|fee (untuk|bagi) (bapak|2 poktan|kelompok|lembaga|sekda)|fee kunjungan belajar|fee kelompok|fee bagi (sekda|lembaga|kelompok)|honor untuk pemilik|honor (untuk )?bapak/))return o(KG,'Narasumber/Fasilitator (honor & perjalanan)',null,'fee/honor');
 if(h(/honor media|media massa|fee wartawan|biaya media|pembayaran media|honor penerjemah|honor penangap|honor pendamping peserta|hok\b|honor pembersih|acara adat/))return o(KG,'Jasa Pendukung','sedang','jasa');
 if(h(/uang terimah kasih|uang terima kasih|verifikasi tanaman bambu|kontribusi (peserta|penyusunan)/))return o(KG,'Insentif Kader/Relawan/Enumerator','sedang','insentif');
 if(h(/kontribusi (konsumsi|konumsi)|coffee break|sarapan|snack|snakc|jus\b|konsumsi|konsusmsi|konsumi|dukungan nutrisi|pertemuan (team|staff|staf|internal|rabu)|^air\b|air ruteng|air\+|kegiatan pertemuan staff|pertemuan nutk|pertemuan persiapan kunjungan|kontribusi (persiapan|kegiatan kunjungan)/)||(s==='meal'))return o(KG,'Konsumsi',h(/kontribusi (persiapan|kegiatan)|pertemuan (nutk|persiapan)/)?'sedang':'tinggi','konsumsi');
 if(h(/aula|gedung|meeting room|lcd|sekertariat|sekretariat|kebersihan|bersih ruangan|bersih aula|kebersiahan|kebesihan|equipment/))return o(KG,'Sewa Tempat/Alat',null,'tempat');
 if(h(/doorprize|doorprise|dooprize|souvenir|giveaway|kuis/))return o(KG,'Bantuan untuk Penerima Manfaat','sedang','hadiah');
 if(h(/asses|asesm|assess|asessmen|gips|gibs|kruk|evaluasi kaki|operasi|terapi|trapi|check ?up|chek up|pemeriksaan ke dokter|obat|salep|minyak nona|curcuma|^ee$|pendaftaran untuk operasi/)||hk(/check up kesehatan/))return o(KG,'Layanan Kesehatan & Terapi',null,'kesehatan');
 if(h(/sepatu|seragam|\btas\b|uang komite|uang sekolah|uang asrama|kaus kaki|sampul|pramuka|pakaian olah|perlengkapan sekolah|sikat|sabun mandi|handuk|ember|gayung|sampo|energen|indomilk|nutrisi|kloset|sink|besi beton|pipa|keranjang sabun|homeschooling|telur|kacang ijo|minyak goreng|tepung|santan|mika simpan|bayar uang|dukungan uang sekolah/)||hk(/perlengkapan sekolah|homescooling|homeschooling|renovasi|nutrisi|check up/))return o(KG,'Bantuan untuk Penerima Manfaat','sedang','individu/anak');
 if(h(/banner|sertifikat|laminating|^fc\b|fc |foto ?kopy|fhoto|fotocoi|photocopy|jilid|spiral|art paper|stick|sticky|amplop|tissu|sabun cair|buku agenda|belpoint|bolpoint|hvs/))return o(KG,/banner|sertifikat|laminating/.test(s)?'Dokumentasi, Cetak & Publikasi':'ATK',null,'cetak/atk');
 if(h(/sule|kedele|benih|bibit|ragi|plastik|pelastik|kabel|bolam|cok listrik|minyak tanah|tali rafia|pakan|pepaya|terung|kol\b|buncis|pakcoi|pakcoy|tomat|mentimun|kacang panjang|kestela|vanbo|van boks|meji com|kuali|training kits|bendera|supremo|besi|kopi/)||hk(/benih|sorgum/)&&s.split(' ').length<4)return o(KG,'Bahan & Perlengkapan Kegiatan','sedang','bahan');
 if(h(/transportasi|travel|bagasi|pendamping selama/))return o(KG,h(/peserta|perwakilan|pendamping/)?'Transport Peserta':'Transport Tim Kegiatan','sedang','transport');
 if(h(/monitoring|um kunjungan|kunjungan monitoring|kunjungan ke peserta|persiapan tim|\(johan\)|\(rikar|\(nerdi|\(stef|\(roden|\(jopang|pjum |pembentukan kdd|penyuluhan|perbaikan motor/)||hk(/lapangan, honor|monitoring/))return o(KG,'Transport Tim Kegiatan','sedang','kegiatan tim');
 return r};
W.classify3 = function(item,keg){
 const r=W.classify2(item,keg);
 if(!(r.kel==='(Perlu Ditinjau)'||r.kom.startsWith('Paket')))return r;
 const s=(item||'').toLowerCase();const h=re=>re.test(s);const KG='Biaya Kegiatan';
 const o=(kom,rule)=>({kel:KG,kom,conf:'sedang',rule});
 if(h(/pertamaks/))return {kel:KG,kom:'Operasional Kendaraan',conf:'tinggi',rule:'BBM'};
 if(h(/kelompok tujuan|fasiitator/))return o('Narasumber/Fasilitator (honor & perjalanan)','fee tujuan');
 if(h(/honor 2 orang media|notule|pembuatan laporan/))return o('Jasa Pendukung','jasa');
 if(h(/pertemuan bulanan tim/))return o('Konsumsi','pertemuan tim');
 if(h(/persiapan|penyusunan program kerja kdd|pelatihan organik karbon|literasi keuangan|dukungan untuk omk/))return o('Transport Tim Kegiatan','persiapan kegiatan');
 return r};
W.classify4 = W.classify3;
W.classify5 = function(item,keg){
 const r=W.classify4(item,keg);
 if(r.conf==='tinggi')return r;
 let s=(item||'').toLowerCase().replace(/\s+/g,' ').trim();
 s=s.replace(/trasport|transpor\b|transprot\w*|tranport\w*|transortasi|transpotrasi/g,'transport');
 let k=(keg||'').toLowerCase();
 if(!/transport|travel|grab|bandara|ongkos|ongkir|spakbor|solar|tiket|airfare/.test(s))return r;
 const h=re=>re.test(s);const KG='Biaya Kegiatan';
 const o=(kom,conf,rule)=>({kel:KG,kom,conf:conf||'tinggi',rule});
 if(h(/fieldworker/)&&/gaji|transport project/.test(k))return {kel:'Biaya Staf Bulanan',kom:'Transport Bulanan Staf',conf:'tinggi',rule:'transport staf bulanan'};
 if(h(/spakbor|ongkos (pasang|kerja|service)|solar/))return o('Operasional Kendaraan');
 if(h(/masuk perguruan tinggi/))return o('Bantuan untuk Penerima Manfaat');
 if(h(/pembelian .*bahan|pengadaan bahan/))return o('Bahan & Perlengkapan Kegiatan');
 if(h(/pengangkutan|angkut|expedisi|ekspedisi|ongkos kirim|ongkir|distribusi anak|gabah|bibit pohon|bahan pmt|\(mobil\)|mobil transportasi|rental mobil/))return o('Operasional Kendaraan',h(/rental|mobil/)?'sedang':'tinggi','angkutan/mobil');
 if(h(/check up|operasi|trapi|pemeriksaan kesehatan|fisioterapi|gip\b|gips|klinik|rs\./)||/fisioterapi|pemeriksaan kesehatan|check up|terapi fransiskus|gip anak/.test(k)&&!/aktivitas|shg/.test(s))if(!/aktivitas|tak\b|kpkj|shg/.test(s))return o('Layanan Kesehatan & Terapi');
 if(h(/media|jurnalis|wartawan|peliputan|floressmart|ekora|meliput/))return o('Jasa Pendukung');
 if(h(/fasiliator|fasilitator|coach|manajer uph/))return o('Narasumber/Fasilitator (honor & perjalanan)');
 if(h(/bandara|hotel|grab|cgk|cengkareng|mercure|travel|tiket|airfare/))return o('Transport Tim Kegiatan');
 if(h(/penganti|pengganti|\blc\b|kepala desa|kades|kadis|kabid|sekda|camat|distan|stakeholder|orang tua|orangtua|orantua|guru|peserta|pesrta|imam|kursi roda|difabel|\bfst\b|family support|shg|kpkj|tpkjmd|kunjungan belajar|kunjungan kepala|\d+ orang|antar jemput|anak-anak|lokal an\.|an\.\s*[a-z]+|untuk [a-z.]+( [a-z.]+){0,3} pada|audiensi|rana kolong|ruteng-ende|dinkes|kepala dinas|rembuk|etika berinteraksi|mobilization|panen dan seleksi|kalender tanam kabupaten|pelatihan|workshop|lokakarya|kegiatan perayaan|pertemuan rutin|well come/)&&!/persiapan|panitia|pendamping|koordinasi mitra|pembentukan asosiasi/.test(s))return o('Transport Peserta');
 if(h(/panitia|persiapan|koordinasi|pendamping|mitra ayo|\bstef\b|gusto|delfi|monitoring|pendokumentasian|mulai dari persiapan|pra dan pasca|dampek|desa-ruteng|lokal|^transportasi$|logistik/))return o('Transport Tim Kegiatan','tinggi','transport tim/persiapan');
 if(h(/penganti|pengganti|peserta|kunjungan/))return o('Transport Peserta');
 return o('Transport Tim Kegiatan','sedang','transport umum');};
W.classify6 = function(item,keg){const r=W.classify5(item,keg);if(r.kom==='Operasional Kendaraan'&&r.conf!=='tinggi'&&/mobil|rental/i.test(item))return {...r,conf:'tinggi'};if(/terapi untuk anak/i.test(item)&&r.conf!=='tinggi')return {kel:'Biaya Kegiatan',kom:'Layanan Kesehatan & Terapi',conf:'tinggi',rule:'transport medis'};return r};
W.classify7 = function(item,keg){
 let s=(item||'').toLowerCase().replace(/\s+/g,' ').trim().replace(/tras?n?p?r?o?t?[a-z]*asi\b|transp?o?r?t?sasi|transprtasi|transpotrasi|transoportasi|trasnportasi|trasportasi|transpotasi/g,'transportasi').replace(/trasport|transpor\b|transprot/g,'transport').replace(/naraseumber|naraumber|nrasumber|narsum\b/g,'narasumber');
 const k=(keg||'').toLowerCase();const h=re=>re.test(s);const KG='Biaya Kegiatan';
 const o=(kom,rule,kel)=>({kel:kel||KG,kom,conf:'tinggi',rule});
 const base=W.classify6(item,keg);
 if(base.conf==='tinggi'&&!(base.kom==='Bahan & Perlengkapan Kegiatan'&&base.rule==='sewa angkut tanam'))return base;
 if(h(/^project support mel/))return o('Gaji & Honor Staf','project support MEL','Biaya Staf Bulanan');
 if(h(/pertemuan bulanan tim/))return o('Konsumsi','pertemuan tim');
 if(h(/sewa angkut dan tanam/))return o('Insentif Kader/Relawan/Enumerator','upah angkut-tanam');
 if(h(/sewa (mobil|pengangkutan|angkut)|jasa sopir/))return o('Operasional Kendaraan','sewa/sopir');
 if(h(/transportasi (mobil|\(mobil\))|mobil transportasi|rental mobil/))return o('Operasional Kendaraan','mobil');
 if(h(/transport|transportasi/)&&h(/antar benih|pengantaran benih|benih sorgum|transport sorgum|belanja|pembeliaan barang|pembelian perabot|dari desa$/))return o('Operasional Kendaraan','angkutan barang');
 if(h(/asesmen|assesment|asessmen/)&&h(/transport/))return o('Layanan Kesehatan & Terapi','transport medis');
 if(h(/aula|sewa ruangan|sewa gedung|terop|kursi|booth|perlengkapan pameran/))return o('Sewa Tempat/Alat','venue/perlengkapan acara');
 if(h(/fee tahap|trainner|trainer|penanggap|penangap|naraseumber|narasumber/))return o('Narasumber/Fasilitator (honor & perjalanan)','fee/honor');
 if(h(/jasa verifikasi|verifikasi tanaman bambu|verifikasi bambu/))return o('Insentif Kader/Relawan/Enumerator','verifikator');
 if(h(/identifikasi|indetifikasi/))return o('Jasa Pendukung','identifikasi (survei)');
 if(h(/persiapan.*(partisipasi)/))return o('Transport Peserta','persiapan partisipasi');
 if(h(/dana persiapan|persiapan|monitoring|monev|biaya transportasi dan konsumsi/)&&base.kom!=='Layanan Kesehatan & Terapi')return o('Transport Tim Kegiatan','monitoring/persiapan');
 if(h(/transport for participants|utusan|kepala puskesmas|tenaga kesehatan hewan|pengawas benih|nakes|perwakilan|opd|pengganti transportasi/))return o('Transport Peserta','peserta/undangan');
 if(h(/surveyor/))return o('Transport Tim Kegiatan','transport surveyor');
 if(h(/^biaya transportasi [a-z.\s]{3,35}$/)&&!/persiapan|kegiatan/.test(s))return o('Transport Peserta','transport nama saja (kegiatan)');
 if(base.kom==='Bantuan untuk Penerima Manfaat'||base.kom==='Bahan & Perlengkapan Kegiatan'||base.kom==='Jasa Pendukung'||base.kom==='Konsumsi')return {...base,conf:'tinggi'};
 if(/Transport (Peserta|Tim)|Insentif|Operasional/.test(base.kom)&&!/umum/.test(base.rule||''))return {...base,conf:'tinggi'};
 return base};
W.classify8 = function(item,keg){
 const s=(item||'').toLowerCase().replace(/\s+/g,' ');const h=re=>re.test(s);const KG='Biaya Kegiatan';const o=(kom,rule)=>({kel:KG,kom,conf:'tinggi',rule});
 if(h(/sopir/))return o('Operasional Kendaraan','sopir');
 if(h(/sewa transport tim|sewa .*\(car\)/))return o('Operasional Kendaraan','sewa mobil');
 if(h(/^grab|grab hotel|bandara/)&&!h(/penginapan|akomodasi/))return o('Transport Tim Kegiatan','perjalanan tim');
 if(h(/tiket/)&&h(/orangtua|orang tua|anak /)&&/tiket bagi anak|operasi|berobat/.test((keg||'').toLowerCase()+s))return o('Layanan Kesehatan & Terapi','tiket medis');
 if(h(/penganti|pengganti/)&&h(/\blc\b|orang/)&&!h(/media/))return o('Transport Peserta','pengganti transport');
 if(h(/(cetak|banner|standing banner)/)&&h(/banner|cetak/)&&!h(/spanduk modal/))return o('Dokumentasi, Cetak & Publikasi','cetak');
 return W.classify7(item,keg)};
W.classify9 = function(item,keg){
 if(/^\s*biaya cadangan\s*$/i.test(item||''))return {kel:'Biaya Kegiatan',kom:'Paket Kegiatan (tanpa rincian)',conf:'tinggi',rule:'biaya cadangan = item kegiatan'};
 return W.classify8(item,keg)};
W.classify10 = function(item,keg){
 const s=(item||'').toLowerCase();
 if(/transport dan pulsa staf/.test(s))return {kel:'Biaya Staf Bulanan',kom:'Transport Bulanan Staf',conf:'tinggi',rule:'transport+pulsa staf bulanan'};
 if(/pulsa|komunikasi/.test(s)&&!/staf|transport|atk|pembentukan asosiasi|koperasi/.test(s)&&!/telpon|telepon|internet/.test(s))return {kel:'Biaya Kegiatan',kom:'Komunikasi Kegiatan',conf:'tinggi',rule:'pulsa kegiatan'};
 return W.classify9(item,keg)};
// Gabungan: transport bulanan staf + pulsa/komunikasi staf = satu komponen
W.classify = function(item,keg){const r=W.classify10(item,keg);if(r.kom==='Transport Bulanan Staf'||r.kom==='Komunikasi Staf')return {...r,kom:'Transport & Komunikasi Staf'};return r};
var _memo = Object.create(null);
window.klasifikasiBiaya = function(item, keg){
  var key = (item || '') + '\u0001' + (keg || '');
  var h = _memo[key];
  if (!h) { h = W.classify(item || '', keg || ''); _memo[key] = h; }
  return h;
};
window.classifyItem = function(item, keg){ return window.klasifikasiBiaya(item, keg).kom; };
window.classifyKelompok = function(item, keg){ return window.klasifikasiBiaya(item, keg).kel; };
/* Komponen & kelompok per baris PJUM: utamakan kolom Komponen_Kegiatan dari sheet, fallback ke klasifikasi dari teks item */
window.KOMP_KEL = {
  'Gaji & Honor Staf':'Biaya Staf Bulanan','Pemondokan Staf':'Biaya Staf Bulanan','Transport & Komunikasi Staf':'Biaya Staf Bulanan',
  'Utilitas & Kontribusi Kantor':'Biaya Kantor & Umum','Administrasi, Legal & Overhead':'Biaya Kantor & Umum'
};
window.komponenRow = function(r){
  var k = r && r[window.P.komponen];
  if (k && String(k).trim()) return String(k).trim();
  return window.classifyItem(r[window.P.item], r[window.P.kegiatan]);
};
window.kelompokRow = function(r){
  var k = r && r[window.P.komponen];
  if (k && String(k).trim()) {
    k = String(k).trim();
    return window.KOMP_KEL[k] || 'Biaya Kegiatan';
  }
  return window.classifyKelompok(r[window.P.item], r[window.P.kegiatan]);
};
})();


/* ═══════════════════════════════════════════════
   debugMapping() — verifikasi mapping kolom vs isi sheet (v4.6)
   Cara pakai: buka dashboard → F12 → Console → ketik: debugMapping()
   Cocokkan kolom "contoh" dengan header GSheet. Jika ada label yang
   tidak sesuai isinya, index di window.B / window.P perlu dikoreksi.
═══════════════════════════════════════════════ */
window.debugMapping = function() {
  function sample(rows, idx) {
    var out = [];
    for (var i = 0; i < rows.length && out.length < 3; i++) {
      var v = rows[i][idx];
      if (v !== undefined && v !== null && String(v).trim() !== '') out.push(String(v).slice(0, 40));
    }
    return out.join(' | ') || '(kosong di semua baris)';
  }
  console.log('%c=== MAPPING BENEF (window.B) — ' + window.rawBenef.length + ' baris ===', 'font-weight:bold;color:#F97316');
  console.table(Object.keys(window.B).map(function(k) {
    return { field: k, index: window.B[k], contoh: sample(window.rawBenef, window.B[k]) };
  }));
  console.log('%c=== MAPPING PJUM (window.P) — ' + window.rawPjum.length + ' baris ===', 'font-weight:bold;color:#4F8EF7');
  console.table(Object.keys(window.P).map(function(k) {
    return { field: k, index: window.P[k], contoh: sample(window.rawPjum, window.P[k]) };
  }));
  console.log('Cocokkan setiap baris "contoh" dengan header kolom di GSheet. Terverifikasi 23/07/2026: paroki (16) OK, instansi (11) OK setelah PATCH v2 GAS. lembaga (20) = Lembaga Mitra.');
};
