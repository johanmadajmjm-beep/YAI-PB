/* ═══════════════════════════════════════════════════════════════
   ai-assistant.js — Asisten YAI-PB v3.0 | Gemini Function Calling
   Build: 2026-08-09

   Arsitektur (TIDAK BERUBAH dari desain sebelumnya):
   • Gemini (gemini-flash-latest) = reasoning layer — memahami
     pertanyaan, memilih tool, menyusun jawaban natural
   • Tool functions = data layer — query langsung ke rawBenef / rawPjum
     yang sudah ada di memory browser (sudah bersih & ternormalisasi oleh api.js)
   • Gemini dipanggil lewat GAS proxy (action=aiProxy) sehingga API key
     tidak pernah terekspos di browser dan bebas dari masalah CORS.

   Mengapa tidak kirim seluruh data ke AI:
   • rawBenef bisa puluhan ribu baris → context overflow → halusinasi
   • Tool approach: AI hanya menerima hasil agregasi yang spesifik & akurat

   Alur:
   Kamu → Gemini pilih functionCall → SISTEM hitung dari data lokal
        → hasil (functionResponse) balik ke Gemini → Gemini jawab natural
═══════════════════════════════════════════════════════════════ */

/* ══════════════════════════════════════════════════
   KONFIGURASI
══════════════════════════════════════════════════ */
/* Gemini dipanggil via GAS proxy. API key Gemini disimpan di GAS
   Script Properties (GEMINI_API_KEY), tidak diekspos di browser.
   AI_PROXY_URL me-reuse GAS_URL dari api.js. */
var AI_PROXY_URL  = window.GAS_URL || '';
var AI_MODEL      = 'gemini-flash-latest';
var AI_MAX_TOKENS = 1024;

/* ══════════════════════════════════════════════════
   1. TOOL DEFINITIONS (format Gemini: functionDeclarations)
   Nama tiap tool harus sama persis dengan kunci di TOOL_EXECUTORS.
   Catatan Gemini: tidak ada konsep "null" seperti Anthropic — parameter
   yang tidak disebut user cukup TIDAK dikirim. Executor memperlakukan
   parameter kosong sebagai "semua" (matchStr mengembalikan true).
══════════════════════════════════════════════════ */
var YAI_FUNCTION_DECLARATIONS = [

  /* ── BENEF ──────────────────────────────────────── */
  {
    name: 'getBenefCount',
    description: 'Hitung jumlah benefisiari (penerima manfaat) unik. ' +
      'Gunakan saat user bertanya "berapa jumlah", "berapa total", "berapa banyak" benef. ' +
      'Unik berarti satu orang yang ikut banyak kegiatan tetap dihitung 1. ' +
      'Semua parameter opsional — jangan kirim parameter yang tidak disebutkan user.',
    parameters: {
      type: 'object',
      properties: {
        kecamatan:   { type: 'string', description: 'Nama kecamatan (sebagian nama boleh). Kosongkan = semua.' },
        desa:        { type: 'string', description: 'Nama desa (sebagian nama boleh). Kosongkan = semua.' },
        staf:        { type: 'string', description: 'Nama staf/CBR Worker (sebagian nama boleh). Kosongkan = semua.' },
        proyek:      { type: 'string', description: 'Nama program/proyek. Kosongkan = semua.' },
        bulan:       { type: 'integer', description: 'Bulan 1-12. Kosongkan = semua bulan.' },
        tahun:       { type: 'integer', description: 'Tahun misal 2026. Kosongkan = semua tahun.' },
        gender:      { type: 'string', enum: ['L', 'P'], description: 'Filter gender. Kosongkan = semua.' },
        kategori:    { type: 'string', description: 'Kategori benef (anak/dewasa/dll). Kosongkan = semua.' },
        disabilitas: { type: 'string', description: 'Jenis disabilitas. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getBenefByWilayah',
    description: 'Hitung benef unik dikelompokkan per desa atau per kecamatan. ' +
      'Gunakan saat user bertanya "desa mana yang terbanyak/tertinggi", ' +
      '"ranking wilayah", "perbandingan antar desa/kecamatan", atau meminta daftar wilayah beserta jumlahnya.',
    parameters: {
      type: 'object',
      properties: {
        group_by: { type: 'string', enum: ['desa', 'kecamatan'], description: 'Level pengelompokan.' },
        bulan:    { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun:    { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' },
        staf:     { type: 'string',  description: 'Filter nama staf. Kosongkan = semua.' },
        top_n:    { type: 'integer', description: 'Ambil N teratas saja. Kosongkan = semua wilayah.' }
      },
      required: ['group_by']
    }
  },

  {
    name: 'getBenefTrend',
    description: 'Bandingkan jumlah benef antara dua periode (bulan/tahun). ' +
      'Gunakan saat user minta perbandingan, tren, atau selisih antar waktu. ' +
      'Contoh: "bandingkan bulan ini dengan bulan lalu", "naik atau turun?".',
    parameters: {
      type: 'object',
      properties: {
        bulan_awal:  { type: 'integer' },
        tahun_awal:  { type: 'integer' },
        bulan_akhir: { type: 'integer' },
        tahun_akhir: { type: 'integer' },
        kecamatan:   { type: 'string', description: 'Filter kecamatan. Kosongkan = semua.' },
        staf:        { type: 'string', description: 'Filter staf. Kosongkan = semua.' }
      },
      required: ['bulan_awal', 'tahun_awal', 'bulan_akhir', 'tahun_akhir']
    }
  },

  /* ── PJUM ──────────────────────────────────────── */
  {
    name: 'getPJUMSummary',
    description: 'Ringkasan anggaran PJUM: total realisasi, jumlah transaksi, realisasi per staf. ' +
      'Gunakan untuk pertanyaan umum tentang biaya, anggaran, atau pengeluaran.',
    parameters: {
      type: 'object',
      properties: {
        staf:      { type: 'string',  description: 'Filter nama staf. Kosongkan = semua.' },
        kecamatan: { type: 'string',  description: 'Filter kecamatan. Kosongkan = semua.' },
        proyek:    { type: 'string',  description: 'Filter program. Kosongkan = semua.' },
        bulan:     { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun:     { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getKegiatanByStaf',
    description: 'Daftar kegiatan yang dilakukan oleh staf tertentu, beserta anggaran. ' +
      'Gunakan saat user menyebut nama orang dan bertanya tentang kegiatan, ' +
      'aktivitas, atau anggaran mereka. ' +
      'Contoh: "Johan melakukan kegiatan apa?", "berapa anggaran yang dipakai Eni?".',
    parameters: {
      type: 'object',
      properties: {
        staf:      { type: 'string',  description: 'Nama staf (sebagian nama boleh, wajib diisi).' },
        bulan:     { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun:     { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' },
        kecamatan: { type: 'string',  description: 'Filter kecamatan. Kosongkan = semua.' }
      },
      required: ['staf']
    }
  },

  {
    name: 'getAnggaranByKategori',
    description: 'Rincian penggunaan anggaran PJUM dikelompokkan per kategori biaya ' +
      '(Transport, Konsumsi, ATK, Fee Narasumber, dll). ' +
      'Gunakan untuk pertanyaan tentang komposisi atau rincian pengeluaran.',
    parameters: {
      type: 'object',
      properties: {
        staf:  { type: 'string',  description: 'Filter nama staf. Kosongkan = semua.' },
        bulan: { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun: { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' }
      }
    }
  },

  /* ── META / KELENGKAPAN ──────────────────────────── */
  {
    name: 'checkKelengkapanData',
    description: 'Periksa staf mana yang sudah/belum mengirim data PJUM atau Benef untuk periode tertentu. ' +
      'Gunakan saat user bertanya "siapa yang belum upload?", "data mana yang belum masuk?", ' +
      '"apakah ada laporan yang kurang?".',
    parameters: {
      type: 'object',
      properties: {
        dataset: { type: 'string', enum: ['PJUM', 'Benef', 'semua'], description: 'Dataset yang dicek.' },
        bulan:   { type: 'integer', description: 'Bulan yang dicek. Kosongkan = semua bulan.' },
        tahun:   { type: 'integer', description: 'Tahun yang dicek. Kosongkan = semua tahun.' }
      },
      required: ['dataset']
    }
  },

  {
    name: 'getListStaf',
    description: 'Ambil daftar semua nama staf yang ada dalam sistem. ' +
      'Gunakan saat user bertanya "siapa saja stafnya?", atau saat nama yang disebut user ' +
      'tidak jelas dan perlu dikonfirmasi.',
    parameters: { type: 'object', properties: {} }
  },

  {
    name: 'getBenefProfile',
    description: 'Cari profil atau data satu orang benef berdasarkan nama. ' +
      'Gunakan saat user menyebut nama spesifik dan bertanya tentang data orang tersebut.',
    parameters: {
      type: 'object',
      properties: {
        nama: { type: 'string', description: 'Nama benef (sebagian nama boleh).' }
      },
      required: ['nama']
    }
  },

  /* ══════════ PJUM (ANGGARAN) — RANKING & RINCIAN ══════════ */
  {
    name: 'getAnggaranByProgram',
    description: 'Ranking realisasi anggaran PJUM per PROGRAM/proyek. ' +
      'Gunakan saat user bertanya "program mana yang paling banyak/besar anggarannya", ' +
      '"perbandingan biaya antar program", "program termahal". ' +
      'Mengembalikan daftar program terurut dari anggaran terbesar.',
    parameters: {
      type: 'object',
      properties: {
        bulan: { type: 'integer', description: 'Filter bulan 1-12. Kosongkan = semua.' },
        tahun: { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' },
        top_n: { type: 'integer', description: 'Ambil N teratas. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getAnggaranByKegiatan',
    description: 'Ranking realisasi anggaran PJUM per KEGIATAN. ' +
      'Gunakan saat user bertanya "kegiatan apa yang paling mahal/banyak biayanya", ' +
      '"kegiatan dengan anggaran terbesar".',
    parameters: {
      type: 'object',
      properties: {
        staf:  { type: 'string',  description: 'Filter nama staf. Kosongkan = semua.' },
        bulan: { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun: { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' },
        top_n: { type: 'integer', description: 'Ambil N teratas. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getAnggaranByKode',
    description: 'Realisasi anggaran PJUM per KODE RAB. ' +
      'Gunakan untuk pelaporan berbasis kode anggaran: "realisasi kode X", ' +
      '"rincian per kode RAB", "kode mana yang terbesar".',
    parameters: {
      type: 'object',
      properties: {
        kode:  { type: 'string',  description: 'Filter kode tertentu (sebagian boleh). Kosongkan = semua kode.' },
        bulan: { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun: { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' },
        top_n: { type: 'integer', description: 'Ambil N teratas. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getAnggaranTrend',
    description: 'Bandingkan realisasi anggaran PJUM antara dua periode (bulan/tahun). ' +
      'Gunakan saat user minta tren belanja: "belanja naik atau turun?", ' +
      '"bandingkan anggaran bulan ini vs bulan lalu".',
    parameters: {
      type: 'object',
      properties: {
        bulan_awal:  { type: 'integer' },
        tahun_awal:  { type: 'integer' },
        bulan_akhir: { type: 'integer' },
        tahun_akhir: { type: 'integer' },
        proyek:      { type: 'string', description: 'Filter program. Kosongkan = semua.' }
      },
      required: ['bulan_awal', 'tahun_awal', 'bulan_akhir', 'tahun_akhir']
    }
  },

  /* ══════════ BENEF — FIELD YANG BELUM DIMANFAATKAN ══════════ */
  {
    name: 'getBenefByDisabilitas',
    description: 'Hitung benef unik dikelompokkan per JENIS DISABILITAS. ' +
      'Gunakan saat user bertanya tentang sebaran/jenis disabilitas penerima manfaat: ' +
      '"berapa benef tunanetra", "disabilitas apa yang terbanyak".',
    parameters: {
      type: 'object',
      properties: {
        disabilitas: { type: 'string',  description: 'Filter jenis disabilitas tertentu (sebagian boleh). Kosongkan = tampilkan semua jenis.' },
        bulan:       { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun:       { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getBenefByUsia',
    description: 'Hitung benef unik dikelompokkan per KATEGORI USIA/kelompok umur. ' +
      'Gunakan untuk pertanyaan demografi umur: "berapa anak-anak", ' +
      '"sebaran kelompok usia", "benef dewasa berapa".',
    parameters: {
      type: 'object',
      properties: {
        bulan: { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun: { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getBenefByInstansi',
    description: 'Hitung benef unik dikelompokkan per INSTANSI/LEMBAGA. ' +
      'Gunakan saat user bertanya tentang instansi asal benef: ' +
      '"instansi mana yang terbanyak", "benef dari lembaga X".',
    parameters: {
      type: 'object',
      properties: {
        instansi: { type: 'string',  description: 'Filter instansi tertentu (sebagian boleh). Kosongkan = semua.' },
        top_n:    { type: 'integer', description: 'Ambil N teratas. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getBenefByLembagaMitra',
    description: 'Hitung benef unik dikelompokkan per LEMBAGA MITRA. ' +
      'Gunakan saat user bertanya kontribusi mitra: "mitra mana yang menjangkau paling banyak benef".',
    parameters: {
      type: 'object',
      properties: {
        top_n: { type: 'integer', description: 'Ambil N teratas. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getBenefByParoki',
    description: 'Hitung benef unik dikelompokkan per PAROKI. ' +
      'Gunakan saat user bertanya sebaran benef antar paroki: "paroki mana terbanyak".',
    parameters: {
      type: 'object',
      properties: {
        top_n: { type: 'integer', description: 'Ambil N teratas. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getBenefByBenefit',
    description: 'Hitung benef unik dikelompokkan per JENIS BENEFIT yang diperoleh. ' +
      'Gunakan saat user bertanya jenis manfaat/bantuan: "benefit apa yang paling banyak diberikan".',
    parameters: {
      type: 'object',
      properties: {
        top_n: { type: 'integer', description: 'Ambil N teratas. Kosongkan = semua.' }
      }
    }
  },

  /* ══════════ GABUNGAN / SILANG ══════════ */
  {
    name: 'getBenefByProgram',
    description: 'Ranking jumlah benef unik per PROGRAM/proyek. ' +
      'Gunakan saat user bertanya "program mana yang menjangkau benef terbanyak", ' +
      '"perbandingan jumlah penerima manfaat antar program".',
    parameters: {
      type: 'object',
      properties: {
        bulan: { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun: { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' },
        top_n: { type: 'integer', description: 'Ambil N teratas. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getStafPerformance',
    description: 'Ringkasan kinerja per STAF: jumlah benef unik yang didampingi DAN anggaran yang dipakai. ' +
      'Gunakan untuk pertanyaan MEL/evaluasi staf: "kinerja staf", ' +
      '"staf mana yang paling produktif", "bandingkan pencapaian antar staf".',
    parameters: {
      type: 'object',
      properties: {
        bulan: { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun: { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' },
        top_n: { type: 'integer', description: 'Ambil N teratas berdasar jumlah benef. Kosongkan = semua.' }
      }
    }
  },

  {
    name: 'getBenefByGenderWilayah',
    description: 'Tabel silang jumlah benef unik per WILAYAH dipecah menurut GENDER (L/P). ' +
      'Gunakan saat user minta disagregasi gender per desa/kecamatan: ' +
      '"komposisi laki-laki dan perempuan tiap kecamatan".',
    parameters: {
      type: 'object',
      properties: {
        group_by: { type: 'string', enum: ['desa', 'kecamatan'], description: 'Level pengelompokan wilayah.' },
        bulan:    { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun:    { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' },
        top_n:    { type: 'integer', description: 'Ambil N wilayah teratas. Kosongkan = semua.' }
      },
      required: ['group_by']
    }
  },

  /* ══════════ META / UTILITAS ══════════ */
  {
    name: 'getListProgram',
    description: 'Ambil daftar semua nama PROGRAM/proyek yang ada dalam sistem (dari data Benef & PJUM). ' +
      'Gunakan saat user bertanya "program apa saja yang ada?", atau saat nama program perlu dikonfirmasi.',
    parameters: { type: 'object', properties: {} }
  },

  {
    name: 'getRingkasanUmum',
    description: 'Ringkasan menyeluruh dashboard dalam satu panggilan: total benef unik, komposisi gender, ' +
      'total realisasi anggaran, jumlah program, jumlah staf, jumlah desa. ' +
      'Gunakan untuk pertanyaan pembuka/umum: "ringkas kondisi program", "gambaran umum", "overview".',
    parameters: {
      type: 'object',
      properties: {
        bulan: { type: 'integer', description: 'Filter bulan. Kosongkan = semua.' },
        tahun: { type: 'integer', description: 'Filter tahun. Kosongkan = semua.' }
      }
    }
  }
];

/* Tool yang dikirim ke Gemini: satu objek berisi functionDeclarations */
var YAI_TOOLS = [{ functionDeclarations: YAI_FUNCTION_DECLARATIONS }];

/* ══════════════════════════════════════════════════
   2. TOOL EXECUTORS  (TIDAK BERUBAH — netral terhadap provider)
   Fungsi yang dijalankan di browser menggunakan rawBenef / rawPjum.
   Tidak ada HTTP request — semua kalkulasi lokal.
══════════════════════════════════════════════════ */

/* Helper: filter berdasarkan parameter teks (partial match, case-insensitive) */
function matchStr(rowVal, filter) {
  if (!filter) return true;
  return String(rowVal || '').toLowerCase().indexOf(filter.toLowerCase()) > -1;
}

/* Helper: filter berdasarkan bulan & tahun dari field tgl "yyyy-MM" */
function matchPeriod(row, fieldIndex, bulan, tahun) {
  if (!bulan && !tahun) return true;
  var tgl = window.validTgl(row[fieldIndex]);
  if (!tgl) return false;
  if (tahun && parseInt(tgl.slice(0, 4)) !== tahun) return false;
  if (bulan && parseInt(tgl.slice(5, 7)) !== bulan) return false;
  return true;
}

/* Helper: format rupiah */
function rp(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }

/* ──────────────────────────────────────────────── */
var TOOL_EXECUTORS = {

  getBenefCount: function(p) {
    var B = window.B;
    var filtered = window.rawBenef.filter(function(r) {
      return matchStr(r[B.kec],     p.kecamatan)
          && matchStr(r[B.desa],    p.desa)
          && matchStr(r[B.staf],    p.staf)
          && matchStr(r[B.proyek],  p.proyek)
          && matchStr(r[B.kategori],p.kategori)
          && matchStr(r[B.disab],   p.disabilitas)
          && (!p.gender || r[B.gender] === p.gender)
          && matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var uniq = window.countUniqBenef(filtered);
    var laki = window.countUniqByGender(filtered, 'L');
    var perempuan = window.countUniqByGender(filtered, 'P');
    return {
      total_records: filtered.length,
      benef_unik: uniq,
      laki_laki: laki,
      perempuan: perempuan,
      parameter: p
    };
  },

  getBenefByWilayah: function(p) {
    var B = window.B;
    var filtered = window.rawBenef.filter(function(r) {
      return matchStr(r[B.staf], p.staf)
          && matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var keyFn = p.group_by === 'desa'
      ? function(r) { return String(r[B.desa] || '').trim(); }
      : function(r) { return String(r[B.kec]  || '').trim(); };
    var grouped = window.groupCountUniq(filtered, keyFn);
    var sorted = Object.entries(grouped)
      .filter(function(e) { return e[0] && e[0] !== '—'; })
      .sort(function(a, b) { return b[1] - a[1]; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      group_by: p.group_by,
      total_wilayah: sorted.length,
      data: sorted.map(function(e) { return { wilayah: e[0], benef_unik: e[1] }; }),
      parameter: p
    };
  },

  getBenefTrend: function(p) {
    var B = window.B;
    function countPeriod(bln, thn) {
      var rows = window.rawBenef.filter(function(r) {
        return matchStr(r[B.kec], p.kecamatan)
            && matchStr(r[B.staf], p.staf)
            && matchPeriod(r, B.tgl, bln, thn);
      });
      return { records: rows.length, unik: window.countUniqBenef(rows) };
    }
    var awal  = countPeriod(p.bulan_awal,  p.tahun_awal);
    var akhir = countPeriod(p.bulan_akhir, p.tahun_akhir);
    var selisih = akhir.unik - awal.unik;
    var persen  = awal.unik > 0
      ? ((selisih / awal.unik) * 100).toFixed(1) + '%'
      : 'N/A';
    return {
      periode_awal:  { label: p.tahun_awal  + '-' + String(p.bulan_awal).padStart(2,'0'),  benef_unik: awal.unik },
      periode_akhir: { label: p.tahun_akhir + '-' + String(p.bulan_akhir).padStart(2,'0'), benef_unik: akhir.unik },
      selisih: selisih,
      persentase_perubahan: persen,
      arah: selisih > 0 ? 'naik' : selisih < 0 ? 'turun' : 'sama',
      parameter: p
    };
  },

  getPJUMSummary: function(p) {
    var P = window.P;
    var filtered = window.rawPjum.filter(function(r) {
      return matchStr(r[P.staf],    p.staf)
          && matchStr(r[P.proyek],  p.proyek)
          && matchPeriod(r, P.tgl, p.bulan, p.tahun);
    });
    var totalRealisasi = filtered.reduce(function(s, r) {
      return s + (parseFloat(r[P.jumlah]) || 0);
    }, 0);
    var stafSet = {};
    filtered.forEach(function(r) {
      var s = String(r[P.staf] || '').trim();
      if (s) {
        if (!stafSet[s]) stafSet[s] = { trx: 0, total: 0 };
        stafSet[s].trx++;
        stafSet[s].total += (parseFloat(r[P.jumlah]) || 0);
      }
    });
    var perStaf = Object.entries(stafSet).map(function(e) {
      return { staf: e[0], trx: e[1].trx, total: rp(e[1].total) };
    }).sort(function(a, b) { return b.trx - a.trx; });
    return {
      total_transaksi: filtered.length,
      total_realisasi: rp(totalRealisasi),
      total_realisasi_angka: totalRealisasi,
      jumlah_staf: perStaf.length,
      per_staf: perStaf,
      parameter: p
    };
  },

  getKegiatanByStaf: function(p) {
    var P = window.P;
    var B = window.B;
    var filtered = window.rawPjum.filter(function(r) {
      return matchStr(r[P.staf], p.staf)
          && matchPeriod(r, P.tgl, p.bulan, p.tahun);
    });
    var kegMap = {};
    filtered.forEach(function(r) {
      var k = String(r[P.kegiatan] || 'Tidak tercatat').trim();
      if (!kegMap[k]) kegMap[k] = { trx: 0, total: 0, tanggal_list: [] };
      kegMap[k].trx++;
      kegMap[k].total += (parseFloat(r[P.jumlah]) || 0);
      var tgl = window.validTgl(r[P.tgl]);
      if (tgl && kegMap[k].tanggal_list.indexOf(tgl) < 0)
        kegMap[k].tanggal_list.push(tgl);
    });
    var kegiatan = Object.entries(kegMap).map(function(e) {
      return {
        kegiatan: e[0],
        jumlah_transaksi: e[1].trx,
        total_anggaran: rp(e[1].total),
        periode: e[1].tanggal_list.sort().join(', ')
      };
    }).sort(function(a, b) { return b.jumlah_transaksi - a.jumlah_transaksi; });

    var benefRows = window.rawBenef.filter(function(r) {
      return matchStr(r[B.staf], p.staf)
          && matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var totalAnggaran = filtered.reduce(function(s, r) {
      return s + (parseFloat(r[P.jumlah]) || 0);
    }, 0);

    return {
      staf_query: p.staf,
      total_transaksi_pjum: filtered.length,
      total_anggaran: rp(totalAnggaran),
      jumlah_benef_didampingi: window.countUniqBenef(benefRows),
      daftar_kegiatan: kegiatan,
      parameter: p
    };
  },

  getAnggaranByKategori: function(p) {
    var P = window.P;
    var filtered = window.rawPjum.filter(function(r) {
      return matchStr(r[P.staf], p.staf)
          && matchPeriod(r, P.tgl, p.bulan, p.tahun);
    });
    var byKat = {};
    filtered.forEach(function(r) {
      var kat = window.classifyItem ? window.classifyItem(r[P.item]) : (r[P.item] || 'Lainnya');
      if (!byKat[kat]) byKat[kat] = 0;
      byKat[kat] += (parseFloat(r[P.jumlah]) || 0);
    });
    var total = filtered.reduce(function(s, r) { return s + (parseFloat(r[P.jumlah]) || 0); }, 0);
    var sorted = Object.entries(byKat).sort(function(a, b) { return b[1] - a[1]; });
    return {
      total_realisasi: rp(total),
      per_kategori: sorted.map(function(e) {
        return {
          kategori: e[0],
          jumlah: rp(e[1]),
          persen: total > 0 ? (e[1] / total * 100).toFixed(1) + '%' : '0%'
        };
      }),
      parameter: p
    };
  },

  checkKelengkapanData: function(p) {
    var P = window.P, B = window.B;
    var daftarStaf = window.CANONICAL_STAF || [];

    function cekDataset(dataset) {
      var rows = dataset === 'PJUM' ? window.rawPjum : window.rawBenef;
      var stafField = dataset === 'PJUM' ? P.staf : B.staf;
      var tglField  = dataset === 'PJUM' ? P.tgl  : B.tgl;
      var filtered  = rows.filter(function(r) {
        return matchPeriod(r, tglField, p.bulan, p.tahun);
      });
      var sudahSet = {};
      filtered.forEach(function(r) {
        var s = String(r[stafField] || '').trim();
        if (s) sudahSet[s] = 1;
      });
      var sudah  = Object.keys(sudahSet);
      var belum  = daftarStaf.filter(function(s) { return !sudahSet[s]; });
      return { dataset: dataset, sudah_upload: sudah, belum_upload: belum };
    }

    var hasil = [];
    if (p.dataset === 'PJUM' || p.dataset === 'semua') hasil.push(cekDataset('PJUM'));
    if (p.dataset === 'Benef' || p.dataset === 'semua') hasil.push(cekDataset('Benef'));
    return {
      periode: { bulan: p.bulan || 'semua', tahun: p.tahun || 'semua' },
      total_staf_canonical: daftarStaf.length,
      hasil: hasil,
      parameter: p
    };
  },

  getListStaf: function() {
    var B = window.B;
    var canonical = window.CANONICAL_STAF || [];
    var dariData  = window.uniqArr(window.rawBenef.map(function(r) { return r[B.staf]; }));
    return {
      staf_canonical: canonical,
      staf_dari_data: dariData,
      total: canonical.length
    };
  },

  getBenefProfile: function(p) {
    var B = window.B;
    var matches = window.rawBenef.filter(function(r) {
      return matchStr(r[B.nama], p.nama);
    });
    if (matches.length === 0) return { ditemukan: false, nama_query: p.nama };
    var orangSet = {};
    matches.forEach(function(r) {
      var key = window.benefKey(r);
      if (!orangSet[key]) {
        orangSet[key] = {
          nama:       r[B.nama],
          gender:     r[B.gender],
          kategori:   r[B.kategori],
          usia:       r[B.usia],
          disabilitas:r[B.disab],
          desa:       r[B.desa],
          kecamatan:  r[B.kec],
          staf:       r[B.staf],
          program:    r[B.proyek],
          kegiatan_list: []
        };
      }
      var keg = String(r[B.kegiatan] || '').trim();
      if (keg && orangSet[key].kegiatan_list.indexOf(keg) < 0)
        orangSet[key].kegiatan_list.push(keg);
    });
    var profil = Object.values(orangSet);
    return {
      ditemukan: true,
      nama_query: p.nama,
      jumlah_orang_ditemukan: profil.length,
      profil: profil.slice(0, 5)
    };
  },

  /* ══════════ PJUM (ANGGARAN) — RANKING & RINCIAN ══════════ */

  /* Helper internal: ranking PJUM per suatu field, dengan filter periode/staf */
  getAnggaranByProgram: function(p) {
    var P = window.P;
    var rows = window.rawPjum.filter(function(r) {
      return matchPeriod(r, P.tgl, p.bulan, p.tahun);
    });
    var byProg = {};
    rows.forEach(function(r) {
      var prog = String(r[P.proyek] || '—').trim() || '—';
      if (!byProg[prog]) byProg[prog] = { total: 0, trx: 0 };
      byProg[prog].total += (parseFloat(r[P.jumlah]) || 0);
      byProg[prog].trx++;
    });
    var sorted = Object.entries(byProg).sort(function(a, b) { return b[1].total - a[1].total; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    var grandTotal = rows.reduce(function(s, r) { return s + (parseFloat(r[P.jumlah]) || 0); }, 0);
    return {
      total_program: Object.keys(byProg).length,
      total_realisasi: rp(grandTotal),
      data: sorted.map(function(e) {
        return {
          program: e[0],
          total_anggaran: rp(e[1].total),
          jumlah_transaksi: e[1].trx,
          persen: grandTotal > 0 ? (e[1].total / grandTotal * 100).toFixed(1) + '%' : '0%'
        };
      }),
      parameter: p
    };
  },

  getAnggaranByKegiatan: function(p) {
    var P = window.P;
    var rows = window.rawPjum.filter(function(r) {
      return matchStr(r[P.staf], p.staf)
          && matchPeriod(r, P.tgl, p.bulan, p.tahun);
    });
    var byKeg = {};
    rows.forEach(function(r) {
      var keg = String(r[P.kegiatan] || '—').trim() || '—';
      if (!byKeg[keg]) byKeg[keg] = { total: 0, trx: 0 };
      byKeg[keg].total += (parseFloat(r[P.jumlah]) || 0);
      byKeg[keg].trx++;
    });
    var sorted = Object.entries(byKeg).sort(function(a, b) { return b[1].total - a[1].total; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      total_kegiatan: Object.keys(byKeg).length,
      data: sorted.map(function(e) {
        return { kegiatan: e[0], total_anggaran: rp(e[1].total), jumlah_transaksi: e[1].trx };
      }),
      parameter: p
    };
  },

  getAnggaranByKode: function(p) {
    var P = window.P;
    var rows = window.rawPjum.filter(function(r) {
      return matchStr(r[P.kode], p.kode)
          && matchPeriod(r, P.tgl, p.bulan, p.tahun);
    });
    var byKode = {};
    rows.forEach(function(r) {
      var kode = String(r[P.kode] || '—').trim() || '—';
      if (!byKode[kode]) byKode[kode] = { total: 0, trx: 0, kegiatan: {} };
      byKode[kode].total += (parseFloat(r[P.jumlah]) || 0);
      byKode[kode].trx++;
      var keg = String(r[P.kegiatan] || '').trim();
      if (keg) byKode[kode].kegiatan[keg] = true;
    });
    var sorted = Object.entries(byKode).sort(function(a, b) { return b[1].total - a[1].total; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      total_kode: Object.keys(byKode).length,
      data: sorted.map(function(e) {
        return {
          kode: e[0],
          total_anggaran: rp(e[1].total),
          jumlah_transaksi: e[1].trx,
          contoh_kegiatan: Object.keys(e[1].kegiatan).slice(0, 3)
        };
      }),
      parameter: p
    };
  },

  getAnggaranTrend: function(p) {
    var P = window.P;
    function totalPeriode(bln, thn) {
      var rows = window.rawPjum.filter(function(r) {
        return matchStr(r[P.proyek], p.proyek)
            && matchPeriod(r, P.tgl, bln, thn);
      });
      var total = rows.reduce(function(s, r) { return s + (parseFloat(r[P.jumlah]) || 0); }, 0);
      return { total: total, trx: rows.length };
    }
    var awal  = totalPeriode(p.bulan_awal,  p.tahun_awal);
    var akhir = totalPeriode(p.bulan_akhir, p.tahun_akhir);
    var selisih = akhir.total - awal.total;
    var persen  = awal.total > 0 ? ((selisih / awal.total) * 100).toFixed(1) + '%' : 'N/A';
    return {
      periode_awal:  { label: p.tahun_awal  + '-' + String(p.bulan_awal).padStart(2,'0'),  total_anggaran: rp(awal.total),  transaksi: awal.trx },
      periode_akhir: { label: p.tahun_akhir + '-' + String(p.bulan_akhir).padStart(2,'0'), total_anggaran: rp(akhir.total), transaksi: akhir.trx },
      selisih: rp(selisih),
      selisih_angka: selisih,
      persentase_perubahan: persen,
      arah: selisih > 0 ? 'naik' : selisih < 0 ? 'turun' : 'sama',
      parameter: p
    };
  },

  /* ══════════ BENEF — FIELD YANG BELUM DIMANFAATKAN ══════════ */

  getBenefByDisabilitas: function(p) {
    var B = window.B;
    var filtered = window.rawBenef.filter(function(r) {
      return matchStr(r[B.disab], p.disabilitas)
          && matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var grouped = window.groupCountUniq(filtered, function(r) {
      return String(r[B.disab] || '').trim() || 'Tidak Diisi';
    });
    var sorted = Object.entries(grouped).sort(function(a, b) { return b[1] - a[1]; });
    return {
      total_jenis: sorted.length,
      total_benef_unik: window.countUniqBenef(filtered),
      data: sorted.map(function(e) { return { disabilitas: e[0], benef_unik: e[1] }; }),
      parameter: p
    };
  },

  getBenefByUsia: function(p) {
    var B = window.B;
    var filtered = window.rawBenef.filter(function(r) {
      return matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var grouped = window.groupCountUniq(filtered, function(r) {
      return String(r[B.katUsia] || r[B.usia] || '').trim() || 'Tidak Diisi';
    });
    var sorted = Object.entries(grouped).sort(function(a, b) { return b[1] - a[1]; });
    return {
      total_kelompok: sorted.length,
      total_benef_unik: window.countUniqBenef(filtered),
      data: sorted.map(function(e) { return { kelompok_usia: e[0], benef_unik: e[1] }; }),
      parameter: p
    };
  },

  getBenefByInstansi: function(p) {
    var B = window.B;
    var filtered = window.rawBenef.filter(function(r) {
      return matchStr(r[B.instansi], p.instansi);
    });
    var grouped = window.groupCountUniq(filtered, function(r) {
      return String(r[B.instansi] || '').trim() || 'Tidak Diisi';
    });
    var sorted = Object.entries(grouped)
      .filter(function(e) { return e[0] !== 'Tidak Diisi'; })
      .sort(function(a, b) { return b[1] - a[1]; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      total_instansi: sorted.length,
      data: sorted.map(function(e) { return { instansi: e[0], benef_unik: e[1] }; }),
      parameter: p
    };
  },

  getBenefByLembagaMitra: function(p) {
    var B = window.B;
    var grouped = window.groupCountUniq(window.rawBenef, function(r) {
      return String(r[B.lembaga] || '').trim() || 'Tidak Diisi';
    });
    var sorted = Object.entries(grouped)
      .filter(function(e) { return e[0] !== 'Tidak Diisi'; })
      .sort(function(a, b) { return b[1] - a[1]; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      total_lembaga: sorted.length,
      data: sorted.map(function(e) { return { lembaga_mitra: e[0], benef_unik: e[1] }; }),
      parameter: p
    };
  },

  getBenefByParoki: function(p) {
    var B = window.B;
    var grouped = window.groupCountUniq(window.rawBenef, function(r) {
      return String(r[B.paroki] || '').trim() || 'Tidak Diisi';
    });
    var sorted = Object.entries(grouped)
      .filter(function(e) { return e[0] !== 'Tidak Diisi'; })
      .sort(function(a, b) { return b[1] - a[1]; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      total_paroki: sorted.length,
      data: sorted.map(function(e) { return { paroki: e[0], benef_unik: e[1] }; }),
      parameter: p
    };
  },

  getBenefByBenefit: function(p) {
    var B = window.B;
    var grouped = window.groupCountUniq(window.rawBenef, function(r) {
      return String(r[B.benefit] || '').trim() || 'Tidak Diisi';
    });
    var sorted = Object.entries(grouped)
      .filter(function(e) { return e[0] !== 'Tidak Diisi'; })
      .sort(function(a, b) { return b[1] - a[1]; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      total_jenis_benefit: sorted.length,
      data: sorted.map(function(e) { return { benefit: e[0], benef_unik: e[1] }; }),
      parameter: p
    };
  },

  /* ══════════ GABUNGAN / SILANG ══════════ */

  getBenefByProgram: function(p) {
    var B = window.B;
    var filtered = window.rawBenef.filter(function(r) {
      return matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var grouped = window.groupCountUniq(filtered, function(r) {
      return String(r[B.proyek] || '—').trim() || '—';
    });
    var sorted = Object.entries(grouped).sort(function(a, b) { return b[1] - a[1]; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      total_program: sorted.length,
      total_benef_unik: window.countUniqBenef(filtered),
      data: sorted.map(function(e) { return { program: e[0], benef_unik: e[1] }; }),
      parameter: p
    };
  },

  getStafPerformance: function(p) {
    var B = window.B, P = window.P;
    /* Benef unik per staf */
    var benefRows = window.rawBenef.filter(function(r) {
      return matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var benefPerStaf = window.groupCountUniq(benefRows, function(r) {
      return String(r[B.staf] || '—').trim() || '—';
    });
    /* Anggaran per staf */
    var pjumRows = window.rawPjum.filter(function(r) {
      return matchPeriod(r, P.tgl, p.bulan, p.tahun);
    });
    var anggaranPerStaf = {};
    pjumRows.forEach(function(r) {
      var s = String(r[P.staf] || '—').trim() || '—';
      anggaranPerStaf[s] = (anggaranPerStaf[s] || 0) + (parseFloat(r[P.jumlah]) || 0);
    });
    /* Gabung semua nama staf */
    var semuaStaf = {};
    Object.keys(benefPerStaf).forEach(function(s) { semuaStaf[s] = true; });
    Object.keys(anggaranPerStaf).forEach(function(s) { semuaStaf[s] = true; });
    var gabung = Object.keys(semuaStaf).map(function(s) {
      return {
        staf: s,
        benef_unik: benefPerStaf[s] || 0,
        total_anggaran: rp(anggaranPerStaf[s] || 0),
        total_anggaran_angka: anggaranPerStaf[s] || 0
      };
    }).sort(function(a, b) { return b.benef_unik - a.benef_unik; });
    if (p.top_n) gabung = gabung.slice(0, p.top_n);
    return {
      total_staf: Object.keys(semuaStaf).length,
      data: gabung,
      parameter: p
    };
  },

  getBenefByGenderWilayah: function(p) {
    var B = window.B;
    var filtered = window.rawBenef.filter(function(r) {
      return matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var keyFn = p.group_by === 'desa'
      ? function(r) { return String(r[B.desa] || '').trim(); }
      : function(r) { return String(r[B.kec]  || '').trim(); };
    /* total unik per wilayah untuk pengurutan */
    var totalPerWil = window.groupCountUniq(filtered, keyFn);
    var lakiRows = filtered.filter(function(r) { return r[B.gender] === 'L'; });
    var perempuanRows = filtered.filter(function(r) { return r[B.gender] === 'P'; });
    var lakiPerWil = window.groupCountUniq(lakiRows, keyFn);
    var perempuanPerWil = window.groupCountUniq(perempuanRows, keyFn);
    var sorted = Object.entries(totalPerWil)
      .filter(function(e) { return e[0] && e[0] !== '—'; })
      .sort(function(a, b) { return b[1] - a[1]; });
    if (p.top_n) sorted = sorted.slice(0, p.top_n);
    return {
      group_by: p.group_by,
      total_wilayah: sorted.length,
      data: sorted.map(function(e) {
        return {
          wilayah: e[0],
          total: e[1],
          laki_laki: lakiPerWil[e[0]] || 0,
          perempuan: perempuanPerWil[e[0]] || 0
        };
      }),
      parameter: p
    };
  },

  /* ══════════ META / UTILITAS ══════════ */

  getListProgram: function() {
    var B = window.B, P = window.P;
    var dariBenef = window.uniqArr(window.rawBenef.map(function(r) { return String(r[B.proyek] || '').trim(); }));
    var dariPjum  = window.uniqArr(window.rawPjum.map(function(r)  { return String(r[P.proyek] || '').trim(); }));
    var set = {};
    dariBenef.concat(dariPjum).forEach(function(s) { if (s) set[s] = true; });
    var semua = Object.keys(set).sort();
    return {
      total: semua.length,
      program: semua,
      dari_benef: dariBenef.filter(Boolean),
      dari_pjum: dariPjum.filter(Boolean)
    };
  },

  getRingkasanUmum: function(p) {
    var B = window.B, P = window.P;
    var benefRows = window.rawBenef.filter(function(r) {
      return matchPeriod(r, B.tgl, p.bulan, p.tahun);
    });
    var pjumRows = window.rawPjum.filter(function(r) {
      return matchPeriod(r, P.tgl, p.bulan, p.tahun);
    });
    var totalAnggaran = pjumRows.reduce(function(s, r) { return s + (parseFloat(r[P.jumlah]) || 0); }, 0);
    var desaSet = {}, progSet = {}, stafSet = {};
    benefRows.forEach(function(r) {
      var d = String(r[B.desa] || '').trim(); if (d) desaSet[d] = true;
      var pr = String(r[B.proyek] || '').trim(); if (pr) progSet[pr] = true;
      var st = String(r[B.staf] || '').trim(); if (st) stafSet[st] = true;
    });
    return {
      periode: { bulan: p.bulan || 'semua', tahun: p.tahun || 'semua' },
      total_benef_unik: window.countUniqBenef(benefRows),
      laki_laki: window.countUniqByGender(benefRows, 'L'),
      perempuan: window.countUniqByGender(benefRows, 'P'),
      total_realisasi_anggaran: rp(totalAnggaran),
      jumlah_program: Object.keys(progSet).length,
      jumlah_staf_aktif: Object.keys(stafSet).length,
      jumlah_desa: Object.keys(desaSet).length,
      jumlah_transaksi_pjum: pjumRows.length,
      parameter: p
    };
  }

};

/* ══════════════════════════════════════════════════
   3. TOOL EXECUTOR — jalankan tool yang dipilih Gemini
══════════════════════════════════════════════════ */
function executeTool(toolName, toolInput) {
  var executor = TOOL_EXECUTORS[toolName];
  if (!executor) {
    return { error: 'Tool tidak dikenal: ' + toolName };
  }
  try {
    return executor(toolInput || {});
  } catch (err) {
    return { error: 'Error saat menjalankan ' + toolName + ': ' + err.message };
  }
}

/* ══════════════════════════════════════════════════
   4. GEMINI API CALL — via GAS proxy
   GAS proxy (action=aiProxy) meneruskan request ke Gemini API
   sehingga API key tidak terekspos di browser & bebas CORS.

   GAS menerima body: { model, systemInstruction, contents, tools,
   toolConfig, generationConfig } dan mengembalikan response Gemini
   apa adanya (GenerateContentResponse).
══════════════════════════════════════════════════ */
var AI_SYSTEM_PROMPT = [
  'Kamu adalah Asisten AI untuk Dashboard YAI-PB (Yayasan Ayo Indonesia — Program BEN).',
  'Tugasmu membantu koordinator dan staf memahami data program.',
  '',
  'ATURAN WAJIB:',
  '1. Jangan pernah mengarang atau menebak angka. Semua data HARUS dari hasil function/tool.',
  '2. Jika pertanyaan menyangkut data (jumlah, nama, anggaran, wilayah) — SELALU panggil function dulu.',
  '3. Jika hasil function kosong, sampaikan bahwa data tidak ditemukan untuk filter tersebut.',
  '4. Gunakan Bahasa Indonesia yang ramah, jelas, dan profesional.',
  '5. Format jawaban dengan ringkas. Gunakan poin jika ada banyak item.',
  '6. Untuk pertanyaan umum atau konseptual (bukan data), jawab langsung tanpa function.',
  '',
  'Konteks domain:',
  '- Benef = penerima manfaat (anak/orang muda dengan disabilitas)',
  '- PJUM = laporan pertanggungjawaban keuangan per staf',
  '- CBR Worker = petugas lapangan yang mendampingi benef di desa',
  '- Program aktif: BEN, MPIG, NLR, dan program lain di YAI'
].join('\n');

/* Helper: kirim request ke GAS proxy (format Gemini)
   PENTING — CORS: Google Apps Script tidak bisa menangani preflight OPTIONS.
   Header 'Content-Type: application/json' memicu preflight → diblokir browser.
   Solusi: kirim sebagai text/plain (SIMPLE REQUEST, tanpa preflight).
   GAS tetap membaca e.postData.contents (teks mentah) lalu JSON.parse,
   jadi isi JSON tetap terbaca dengan benar di sisi server.

   PENTING — ACTION: doPost membaca action dari body (body.action), BUKAN
   dari query string URL. Maka 'action' harus disertakan DI DALAM body,
   sama seperti action lain (uploadPJUM, verifSandi, dll). */
async function callProxy(body) {
  /* Lewat server dengan token login (action dbAi); tanpa token ditolak */
  var tok = (window.AUTH && window.AUTH.getToken) ? window.AUTH.getToken() : '';
  var payload = Object.assign({ action: 'dbAi', token: tok }, body);
  var resp = await fetch(AI_PROXY_URL, {
    method:  'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body:    JSON.stringify(payload),
    redirect: 'follow'
  });
  if (!resp.ok) {
    var err = await resp.json().catch(function() { return {}; });
    throw new Error((err && err.error) ? (typeof err.error === 'string' ? err.error : err.error.message) : ('HTTP ' + resp.status));
  }
  var data = await resp.json();
  if (data && data.kode === 'TOKEN') {
    if (window.AUTH && window.AUTH.expire) window.AUTH.expire();
    throw new Error('Sesi berakhir. Silakan masuk lagi.');
  }
  if (data && data.error) {
    throw new Error(typeof data.error === 'string' ? data.error : (data.error.message || 'Gemini error'));
  }
  return data;
}

/* Helper: susun body request Gemini */
function buildGeminiBody(contents) {
  return {
    model: AI_MODEL,
    systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
    contents: contents,
    tools: YAI_TOOLS,
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
    generationConfig: { maxOutputTokens: AI_MAX_TOKENS, temperature: 0 }
  };
}

/* Helper: ambil parts kandidat pertama dari response Gemini */
function firstCandidateParts(resp) {
  if (!resp || !resp.candidates || !resp.candidates.length) return [];
  var c = resp.candidates[0];
  return (c.content && c.content.parts) ? c.content.parts : [];
}

/* Helper: kumpulkan semua functionCall dari parts */
function extractFunctionCalls(parts) {
  return parts.filter(function(p) { return p.functionCall; })
              .map(function(p) { return p.functionCall; });
}

/* Helper: gabungkan semua teks dari parts */
function extractText(parts) {
  return parts.filter(function(p) { return typeof p.text === 'string'; })
              .map(function(p) { return p.text; })
              .join('\n')
              .trim();
}

/* ══════════════════════════════════════════════════
   5. UI — Widget Chat
══════════════════════════════════════════════════ */
function injectAIWidget() {
  var style = document.createElement('style');
  style.textContent = [
    '#ai-fab{position:fixed;bottom:24px;right:24px;z-index:9000;',
    'width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,#D9480F,#C2410C);',
    'border:none;cursor:pointer;box-shadow:0 4px 16px rgba(249,115,22,.45);',
    'display:flex;align-items:center;justify-content:center;transition:transform .2s,box-shadow .2s;}',
    '#ai-fab:hover{transform:scale(1.1);box-shadow:0 6px 24px rgba(249,115,22,.6);}',
    '#ai-fab svg{width:24px;height:24px;stroke:#fff;fill:none;}',
    '#ai-fab-badge{position:absolute;top:-2px;right:-2px;width:14px;height:14px;',
    'background:#ef4444;border-radius:50%;border:2px solid #fff;display:none;}',
    '#ai-panel{position:fixed;bottom:86px;right:24px;z-index:9001;',
    'width:370px;max-height:540px;',
    'background:var(--bg1,#fff);border:1px solid var(--border,#e5e7eb);',
    'border-radius:16px;box-shadow:0 8px 40px rgba(0,0,0,.18);',
    'display:none;flex-direction:column;overflow:hidden;font-family:inherit;}',
    '#ai-panel-head{padding:14px 16px;background:linear-gradient(135deg,#D9480F,#C2410C);',
    'display:flex;align-items:center;gap:10px;flex-shrink:0;}',
    '#ai-panel-head .ai-avatar{width:32px;height:32px;border-radius:50%;',
    'background:rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;}',
    '#ai-panel-head .ai-avatar svg{width:18px;height:18px;stroke:#fff;fill:none;}',
    '#ai-panel-head .ai-title{flex:1;}',
    '#ai-panel-head .ai-title strong{display:block;font-size:13px;font-weight:700;color:#fff;}',
    '#ai-panel-head .ai-title span{font-size:11px;color:rgba(255,255,255,.8);}',
    '#ai-panel-head .ai-head-btn{background:none;border:none;cursor:pointer;',
    'color:rgba(255,255,255,.8);padding:4px;border-radius:6px;display:flex;align-items:center;justify-content:center;}',
    '#ai-panel-head .ai-head-btn:hover{background:rgba(255,255,255,.15);color:#fff;}',
    '#ai-panel-head .ai-head-btn svg{width:16px;height:16px;stroke:currentColor;fill:none;}',
    '#ai-messages{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;min-height:200px;}',
    '.ai-msg{max-width:88%;padding:10px 13px;border-radius:12px;font-size:13px;line-height:1.6;word-break:break-word;}',
    '.ai-msg.user{align-self:flex-end;background:#C2410C;color:#fff;border-bottom-right-radius:4px;}',
    '.ai-msg.bot{align-self:flex-start;background:var(--surface,#f3f4f6);color:var(--text1,#111);border-bottom-left-radius:4px;}',
    '.ai-msg.bot a{color:var(--orange-text,#C2410C);}',
    '.ai-tool-indicator{align-self:flex-start;font-size:11px;color:var(--text3,#6b7280);',
    'padding:4px 10px;background:var(--surface,#f3f4f6);border-radius:20px;display:flex;align-items:center;gap:5px;}',
    '.ai-tool-dot{width:6px;height:6px;border-radius:50%;background:#F97316;animation:ai-pulse 1.2s infinite;}',
    '@keyframes ai-pulse{0%,100%{opacity:1}50%{opacity:.3}}',
    '.ai-typing{align-self:flex-start;padding:10px 14px;background:var(--surface,#f3f4f6);border-radius:12px;border-bottom-left-radius:4px;}',
    '.ai-typing span{display:inline-block;width:6px;height:6px;background:var(--text3,#9ca3af);border-radius:50%;margin:0 2px;animation:ai-bounce .9s infinite;}',
    '.ai-typing span:nth-child(2){animation-delay:.15s;}',
    '.ai-typing span:nth-child(3){animation-delay:.3s;}',
    '@keyframes ai-bounce{0%,60%,100%{transform:translateY(0);}30%{transform:translateY(-6px);}}',
    '#ai-chips{padding:0 14px 10px;display:flex;flex-wrap:wrap;gap:6px;flex-shrink:0;}',
    '.ai-chip{background:none;border:1px solid var(--border,#e5e7eb);border-radius:20px;',
    'padding:5px 11px;font-size:11.5px;cursor:pointer;color:var(--text2,#6b7280);',
    'white-space:nowrap;transition:background .15s,color .15s;}',
    '.ai-chip:hover{background:var(--orange-lt,#FFF7ED);border-color:var(--orange,#F97316);color:var(--orange-text,#C2410C);}',
    '#ai-input-wrap{padding:10px 12px;border-top:1px solid var(--border,#e5e7eb);',
    'display:flex;gap:8px;flex-shrink:0;align-items:flex-end;}',
    '#ai-input{flex:1;border:1px solid var(--border,#e5e7eb);border-radius:10px;',
    'padding:9px 12px;font-size:13px;resize:none;min-height:38px;max-height:100px;',
    'font-family:inherit;background:var(--bg1,#fff);color:var(--text1,#111);',
    'outline:none;transition:border .15s;line-height:1.45;}',
    '#ai-input:focus{border-color:#F97316;}',
    '#ai-send{width:36px;height:36px;border-radius:10px;background:#C2410C;border:none;',
    'cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;',
    'transition:background .15s;margin-bottom:1px;}',
    '#ai-send:hover{background:#A93A0A;}',
    '#ai-send:disabled{background:#fbd5b0;cursor:not-allowed;}',
    '#ai-send svg{width:16px;height:16px;stroke:#fff;fill:none;}'
  ].join('');
  document.head.appendChild(style);

  var container = document.createElement('div');
  container.innerHTML = [
    '<button id="ai-fab" title="Tanya AI Asisten">',
    '  <div id="ai-fab-badge"></div>',
    '  <svg viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">',
    '    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    '    <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/>',
    '    <circle cx="12" cy="10" r="1" fill="currentColor" stroke="none"/>',
    '    <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/>',
    '  </svg>',
    '</button>',
    '<div id="ai-panel">',
    '  <div id="ai-panel-head">',
    '    <div class="ai-avatar">',
    '      <svg viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">',
    '        <rect x="2" y="3" width="20" height="14" rx="2"/>',
    '        <line x1="8" y1="21" x2="16" y2="21"/>',
    '        <line x1="12" y1="17" x2="12" y2="21"/>',
    '      </svg>',
    '    </div>',
    '    <div class="ai-title">',
    '      <strong>Asisten YAI-PB</strong>',
    '      <span id="ai-status-txt">Siap membantu</span>',
    '    </div>',
    '    <button class="ai-head-btn" id="ai-clear-btn" title="Hapus riwayat chat">',
    '      <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">',
    '        <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3.17"/>',
    '      </svg>',
    '    </button>',
    '    <button class="ai-head-btn" id="ai-close-btn" title="Tutup">',
    '      <svg viewBox="0 0 24 24" stroke-width="2.5" stroke-linecap="round">',
    '        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    '      </svg>',
    '    </button>',
    '  </div>',
    '  <div id="ai-messages"></div>',
    '  <div id="ai-chips">',
    '    <button class="ai-chip" data-q="Berapa total beneficiary unik saat ini?">Total benef unik</button>',
    '    <button class="ai-chip" data-q="Desa mana yang paling banyak beneficiary-nya?">Desa terbanyak</button>',
    '    <button class="ai-chip" data-q="Berapa total biaya PJUM yang tercatat?">Total biaya PJUM</button>',
    '    <button class="ai-chip" data-q="Siapa staf yang belum upload data PJUM bulan ini?">Cek kelengkapan</button>',
    '    <button class="ai-chip" data-q="Siapa saja daftar staf yang ada di sistem?">Daftar staf</button>',
    '    <button class="ai-chip" data-q="Bagaimana komposisi gender penerima manfaat?">Komposisi gender</button>',
    '  </div>',
    '  <div id="ai-input-wrap">',
    '    <textarea id="ai-input" rows="1" placeholder="Tanya sesuatu tentang data dashboard…"></textarea>',
    '    <button id="ai-send" title="Kirim">',
    '      <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">',
    '        <line x1="22" y1="2" x2="11" y2="13"/>',
    '        <polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    '      </svg>',
    '    </button>',
    '  </div>',
    '</div>'
  ].join('\n');
  document.body.appendChild(container);
}

/* ══════════════════════════════════════════════════
   6. CONTROLLER — event handling & chat logic
══════════════════════════════════════════════════ */
function initAIAssistant() {
  injectAIWidget();

  var fab       = document.getElementById('ai-fab');
  var panel     = document.getElementById('ai-panel');
  var closeBtn  = document.getElementById('ai-close-btn');
  var clearBtn  = document.getElementById('ai-clear-btn');
  var input     = document.getElementById('ai-input');
  var sendBtn   = document.getElementById('ai-send');
  var msgArea   = document.getElementById('ai-messages');
  var statusTxt = document.getElementById('ai-status-txt');
  var badge     = document.getElementById('ai-fab-badge');

  /* chatHistory format Gemini: [{ role:'user'|'model', parts:[{text}] }] */
  var chatHistory = [];
  var isOpen      = false;
  var isLoading   = false;

  /* Tombol AI bisa digeser ke mana saja; posisinya diingat. Panel chat mengikuti posisi tombol. */
  (function() {
    var KEY = 'yai-ai-fab-pos', M = 8, G = 8;
    var down = false, drag = false, justDragged = false, sx = 0, sy = 0, ox = 0, oy = 0;
    fab.style.touchAction = 'none';
    function size() { return fab.offsetWidth || 52; }
    function clamp(x, y) {
      var s = size();
      return {
        x: Math.min(Math.max(M, x), Math.max(M, window.innerWidth - s - M)),
        y: Math.min(Math.max(M, y), Math.max(M, window.innerHeight - s - M))
      };
    }
    function layoutPanel() {
      var fx = parseFloat(fab.style.left), fy = parseFloat(fab.style.top);
      if (isNaN(fx) || isNaN(fy)) return;
      var s = size(), vw = window.innerWidth, vh = window.innerHeight;
      var w = Math.min(370, vw - 2 * M);
      panel.style.width = w + 'px';
      panel.style.left = Math.min(Math.max(M, fx + s - w), vw - w - M) + 'px';
      panel.style.right = 'auto';
      var above = fy - M - G, below = vh - (fy + s) - M - G;
      if (above >= below) {
        panel.style.top = 'auto';
        panel.style.bottom = (vh - fy + G) + 'px';
        panel.style.maxHeight = Math.min(540, above) + 'px';
      } else {
        panel.style.bottom = 'auto';
        panel.style.top = (fy + s + G) + 'px';
        panel.style.maxHeight = Math.min(540, below) + 'px';
      }
    }
    function place(x, y) {
      var p = clamp(x, y);
      fab.style.left = p.x + 'px';
      fab.style.top = p.y + 'px';
      fab.style.right = 'auto';
      fab.style.bottom = 'auto';
      layoutPanel();
    }
    window._aiLayoutPanel = layoutPanel;
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') place(saved.x, saved.y);
    } catch (e) {}
    window.addEventListener('resize', function() {
      var fx = parseFloat(fab.style.left), fy = parseFloat(fab.style.top);
      if (!isNaN(fx) && !isNaN(fy)) place(fx, fy);
    });
    fab.addEventListener('pointerdown', function(e) {
      if (e.button !== undefined && e.button !== 0) return;
      var r = fab.getBoundingClientRect();
      down = true; drag = false;
      sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
      try { fab.setPointerCapture(e.pointerId); } catch (err) {}
    });
    fab.addEventListener('pointermove', function(e) {
      if (!down) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (!drag && Math.abs(dx) + Math.abs(dy) < 6) return;
      drag = true;
      fab.style.transition = 'none';
      place(ox + dx, oy + dy);
    });
    function end(e) {
      if (!down) return;
      down = false;
      fab.style.transition = '';
      try { fab.releasePointerCapture(e.pointerId); } catch (err) {}
      if (drag) {
        justDragged = true;
        setTimeout(function() { justDragged = false; }, 0);
        try {
          localStorage.setItem(KEY, JSON.stringify({ x: parseFloat(fab.style.left), y: parseFloat(fab.style.top) }));
        } catch (err) {}
      }
    }
    fab.addEventListener('pointerup', end);
    fab.addEventListener('pointercancel', end);
    /* Setelah digeser, jangan ikut membuka/menutup panel */
    fab.addEventListener('click', function(e) {
      if (justDragged) { e.stopImmediatePropagation(); justDragged = false; }
    });
  })();

  function togglePanel() {
    isOpen = !isOpen;
    panel.style.display = isOpen ? 'flex' : 'none';
    if (isOpen && window._aiLayoutPanel) window._aiLayoutPanel();
    badge.style.display = 'none';
    if (isOpen && msgArea.children.length === 0) showWelcome();
    if (isOpen) setTimeout(function() { input.focus(); }, 100);
  }
  fab.addEventListener('click', togglePanel);
  closeBtn.addEventListener('click', togglePanel);

  clearBtn.addEventListener('click', function() {
    chatHistory = [];
    msgArea.innerHTML = '';
    showWelcome();
  });

  function showWelcome() {
    appendBotMsg(
      'Halo! Saya Asisten AI YAI-PB. 👋\n\n' +
      'Saya dapat menjawab pertanyaan tentang data benefisiari, anggaran PJUM, ' +
      'sebaran wilayah, dan kegiatan staf — dengan data yang akurat langsung dari sistem.\n\n' +
      'Silakan ketik pertanyaan atau pilih topik di bawah.'
    );
  }

  function appendUserMsg(text) {
    var div = document.createElement('div');
    div.className = 'ai-msg user';
    div.textContent = text;
    msgArea.appendChild(div);
    scrollBottom();
  }

  function appendBotMsg(text) {
    var div = document.createElement('div');
    div.className = 'ai-msg bot';
    div.innerHTML = markdownToHtml(text);
    msgArea.appendChild(div);
    scrollBottom();
    return div;
  }

  function showToolIndicator(toolName) {
    removeToolIndicator();
    var div = document.createElement('div');
    div.className  = 'ai-tool-indicator';
    div.id         = 'ai-tool-indicator';
    var label = {
      getBenefCount:        'Menghitung benefisiari…',
      getBenefByWilayah:    'Menganalisis wilayah…',
      getBenefTrend:        'Membandingkan periode…',
      getPJUMSummary:       'Merangkum anggaran…',
      getKegiatanByStaf:    'Mencari kegiatan staf…',
      getAnggaranByKategori:'Merinci komponen biaya…',
      checkKelengkapanData: 'Memeriksa kelengkapan data…',
      getListStaf:          'Mengambil daftar staf…',
      getBenefProfile:      'Mencari profil benef…',
      getAnggaranByProgram: 'Menghitung anggaran per program…',
      getAnggaranByKegiatan:'Menghitung anggaran per kegiatan…',
      getAnggaranByKode:    'Merinci anggaran per kode RAB…',
      getAnggaranTrend:     'Membandingkan tren anggaran…',
      getBenefByDisabilitas:'Menganalisis jenis disabilitas…',
      getBenefByUsia:       'Menganalisis kelompok usia…',
      getBenefByInstansi:   'Menganalisis per instansi…',
      getBenefByLembagaMitra:'Menganalisis lembaga mitra…',
      getBenefByParoki:     'Menganalisis per paroki…',
      getBenefByBenefit:    'Menganalisis jenis benefit…',
      getBenefByProgram:    'Menghitung benef per program…',
      getStafPerformance:   'Merangkum kinerja staf…',
      getBenefByGenderWilayah:'Menyilangkan gender & wilayah…',
      getListProgram:       'Mengambil daftar program…',
      getRingkasanUmum:     'Menyusun ringkasan umum…'
    }[toolName] || 'Mengambil data…';
    div.innerHTML = '<div class="ai-tool-dot"></div>' + label;
    msgArea.appendChild(div);
    scrollBottom();
  }

  function removeToolIndicator() {
    var el = document.getElementById('ai-tool-indicator');
    if (el) el.remove();
  }

  function showTyping() {
    var div = document.createElement('div');
    div.className = 'ai-typing';
    div.id = 'ai-typing-indicator';
    div.innerHTML = '<span></span><span></span><span></span>';
    msgArea.appendChild(div);
    scrollBottom();
  }

  function removeTyping() {
    var el = document.getElementById('ai-typing-indicator');
    if (el) el.remove();
  }

  function scrollBottom() { msgArea.scrollTop = msgArea.scrollHeight; }

  function markdownToHtml(text) {
    return text
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/^#{1,3}\s+(.+)$/gm, '<strong>$1</strong>')
      .replace(/^[-•]\s+(.+)$/gm, '• $1')
      .replace(/\n/g, '<br>');
  }

  /* ── sendMessage: inti logika chat ── */
  async function sendMessage(userText) {
    if (!userText.trim() || isLoading) return;

    if (!window.rawBenef || window.rawBenef.length === 0) {
      appendBotMsg('⚠️ Data dashboard belum dimuat. Silakan tunggu hingga data selesai dimuat.');
      return;
    }

    if (!AI_PROXY_URL) {
      appendBotMsg('⚠️ AI Proxy URL belum dikonfigurasi. Pastikan GAS_URL sudah diset dan GAS mendukung action=aiProxy.');
      return;
    }

    isLoading = true;
    sendBtn.disabled = true;
    statusTxt.textContent = 'Memproses…';
    input.value = '';
    input.style.height = '';

    appendUserMsg(userText);
    showTyping();

    try {
      var reply = await runGeminiConversation(userText);

      removeTyping();
      removeToolIndicator();
      appendBotMsg(reply);

      chatHistory.push({ role: 'user',  parts: [{ text: userText }] });
      chatHistory.push({ role: 'model', parts: [{ text: reply }] });
      if (chatHistory.length > 16) chatHistory = chatHistory.slice(-16);

      statusTxt.textContent = 'Siap membantu';

    } catch (err) {
      removeTyping();
      removeToolIndicator();
      appendBotMsg('❌ **Terjadi kesalahan:** ' + err.message + '\n\nPeriksa konfigurasi GAS proxy dan koneksi internet.');
      statusTxt.textContent = 'Error — coba lagi';
    }

    isLoading = false;
    sendBtn.disabled = false;
    input.focus();
  }

  /* ── Inti: percakapan Gemini dengan function calling + UI feedback ──
     LOOP multi-ronde (bukan 2 putaran kaku):
     • Gemini boleh memanggil function berkali-kali secara bergantian
       (mis. cek ranking → cek detail → baru jawab).
     • Tiap ronde: jalankan semua functionCall lokal, kirim hasilnya balik,
       lalu tanya Gemini lagi. Berhenti saat Gemini memberi TEKS (bukan call),
       atau saat mencapai batas aman MAX_RONDE.
     Ini memperbaiki "Tidak ada respons dari AI" pada pertanyaan yang butuh
     lebih dari satu panggilan function. */
  async function runGeminiConversation(userText) {
    var MAX_RONDE = 5;

    var contents = [];
    chatHistory.slice(-8).forEach(function(m) {
      contents.push({ role: m.role, parts: m.parts });
    });
    contents.push({ role: 'user', parts: [{ text: userText }] });

    for (var ronde = 0; ronde < MAX_RONDE; ronde++) {
      var resp  = await callProxy(buildGeminiBody(contents));
      var parts = firstCandidateParts(resp);
      var calls = extractFunctionCalls(parts);

      /* Tidak ada function call → Gemini sudah siap menjawab teks */
      if (calls.length === 0) {
        var teks = extractText(parts);
        return teks || '(Tidak ada respons)';
      }

      /* Ada function call — jalankan semua di ronde ini */
      removeTyping();
      var funcResponseParts = [];
      for (var i = 0; i < calls.length; i++) {
        var call = calls[i];
        showToolIndicator(call.name);
        await new Promise(function(res) { setTimeout(res, 250); });
        var result = executeTool(call.name, call.args || {});
        funcResponseParts.push({
          functionResponse: {
            name: call.name,
            response: { result: result }
          }
        });
      }
      removeToolIndicator();
      showTyping();

      /* Sisipkan giliran model (functionCall) + hasil (functionResponse),
         lalu lanjut ke ronde berikutnya. */
      contents.push({ role: 'model', parts: parts });
      contents.push({ role: 'user',  parts: funcResponseParts });
    }

    /* Batas ronde tercapai — minta Gemini menyimpulkan dari data yang sudah ada,
       tanpa tool, agar tetap ada jawaban (bukan pesan kosong). */
    var bodyFinal = buildGeminiBody(contents);
    delete bodyFinal.tools;
    delete bodyFinal.toolConfig;
    var respAkhir  = await callProxy(bodyFinal);
    var teksAkhir  = extractText(firstCandidateParts(respAkhir));
    return teksAkhir || '(Maaf, pertanyaan ini terlalu kompleks untuk dijawab sekarang. Coba pecah menjadi pertanyaan yang lebih spesifik.)';
  }

  sendBtn.addEventListener('click', function() { sendMessage(input.value); });
  input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(input.value); }
  });
  input.addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 100) + 'px';
  });
  document.querySelectorAll('.ai-chip').forEach(function(chip) {
    chip.addEventListener('click', function() {
      if (!isOpen) togglePanel();
      sendMessage(this.dataset.q);
    });
  });

  window._aiNotifyBadge = function() {
    if (!isOpen) badge.style.display = 'block';
  };
}

/* ══════════════════════════════════════════════════
   7. BOOT
══════════════════════════════════════════════════ */
(function bootAI() {
  function tryInit() {
    if (window.APP && window.APP.loaded) {
      initAIAssistant();
    } else {
      setTimeout(tryInit, 500);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() { setTimeout(tryInit, 1000); });
  } else {
    setTimeout(tryInit, 1000);
  }
})();

