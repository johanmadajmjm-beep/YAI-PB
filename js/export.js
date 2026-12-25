/* ═══════════════════════════════════════════════
   export.js — Narrative PDF & Excel export
═══════════════════════════════════════════════ */

window.getFilterSummary = function(filters) {
  var parts = [];
  filters.forEach(function(f) {
    if (f.val && f.val !== '' && f.val !== '__blank__') parts.push(f.label + ': ' + f.val);
    else if (f.val === '__blank__') parts.push(f.label + ': (Tanggal Kosong)');
  });
  return parts.length ? parts.join(' | ') : 'Semua Data (Tanpa Filter)';
};

window.getChartImage = function(canvasId) {
  var el = document.getElementById(canvasId);
  if (!el || el.style.display === 'none') return null;
  try { return el.toDataURL('image/png'); } catch(e) { return null; }
};

/* ══════════════════════════════════════════════════
   buildPDF — Multi-section narrative report
   config: {
     title, subtitle, filterText, filename,
     meta: {periode, sumber, catatan},
     body: [
       {section:'I. Judul Bagian'},        ← heading besar bernomor
       {heading:'Sub-judul'},              ← sub-heading
       {text:'paragraf...'},
       {bullet:'poin...'},
       {kv:[['Label','Nilai'],...]},       ← tabel key-value ringkas
       {table:{head:[],body:[],title:''}}, ← tabel inline
       {chart:{canvasId:'',height:55,title:''}},
       {callout:'teks penting'},           ← box highlight
       {pagebreak:true}
     ],
     lampiran: [ ...sama seperti body... ]
   }
══════════════════════════════════════════════════ */
window.buildPDF = function(config) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    alert('Library jsPDF belum dimuat. Pastikan koneksi internet aktif lalu refresh halaman.');
    return;
  }
  try {
  var jsPDF = window.jspdf.jsPDF;
  var doc = new jsPDF({ orientation:'portrait', unit:'mm', format:'a4' });
  var W=210, H=297, M=15, pageNum=1, y=M;
  var C = {
    orange:[249,115,22], dark:[26,31,54], text2:[74,85,128],
    text3:[138,150,184], border:[232,236,244], bg:[247,248,252],
    white:[255,255,255], accent:[255,243,232]
  };

  function footer() {
    doc.setFontSize(7.5); doc.setTextColor.apply(doc,C.text3);
    doc.text(config.title||'Laporan', M, H-8);
    doc.text('Hal. '+pageNum, W-M, H-8, {align:'right'});
    doc.setDrawColor.apply(doc,C.border); doc.setLineWidth(0.2);
    doc.line(M,H-12,W-M,H-12);
  }
  function newPage() { footer(); doc.addPage(); pageNum++; y=M; }
  function need(h) { if (y+h > H-18) newPage(); }

  /* ── COVER ── */
  doc.setFillColor.apply(doc,C.orange);
  doc.rect(0,0,W,52,'F');
  doc.setFontSize(9); doc.setTextColor.apply(doc,C.white); doc.setFont(undefined,'normal');
  doc.text((config.subtitle||'Yayasan Ayo Indonesia').toUpperCase(), M, 16);
  doc.setFontSize(22); doc.setFont(undefined,'bold');
  var tl = doc.splitTextToSize(config.title||'Laporan', W-2*M);
  doc.text(tl, M, 27);
  doc.setFontSize(9); doc.setFont(undefined,'normal');
  doc.text('Dibuat: '+new Date().toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'})+
    ' pukul '+new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}), M, 27+tl.length*8+4);
  y = 60;

  /* ── META BOX ── */
  if (config.meta || config.filterText) {
    var rows = [];
    if (config.filterText) rows.push(['Cakupan Data', config.filterText]);
    if (config.meta) {
      if (config.meta.periode) rows.push(['Periode Data', config.meta.periode]);
      if (config.meta.sumber)  rows.push(['Sumber Data', config.meta.sumber]);
    }
    var bh = rows.length*5.5 + 5;
    doc.setFillColor.apply(doc,C.bg);
    doc.setDrawColor.apply(doc,C.border);
    doc.roundedRect(M,y,W-2*M,bh,2,2,'FD');
    doc.setFontSize(8);
    rows.forEach(function(r,i) {
      doc.setTextColor.apply(doc,C.text3); doc.setFont(undefined,'bold');
      doc.text(r[0], M+4, y+6.5+i*5.5);
      doc.setTextColor.apply(doc,C.text2); doc.setFont(undefined,'normal');
      var vl = doc.splitTextToSize(String(r[1]), W-2*M-42);
      doc.text(vl[0], M+38, y+6.5+i*5.5);
    });
    y += bh + 10;
  }

  /* ── RENDERER ── */
  function render(items) {
    (items||[]).forEach(function(it) {
      if (it.pagebreak) { newPage(); return; }

      if (it.section) {
        need(18);
        doc.setFillColor.apply(doc,C.accent);
        doc.rect(M, y, W-2*M, 9, 'F');
        doc.setFillColor.apply(doc,C.orange);
        doc.rect(M, y, 2.5, 9, 'F');
        doc.setFontSize(11.5); doc.setTextColor.apply(doc,C.dark); doc.setFont(undefined,'bold');
        doc.text(it.section, M+6, y+6.2);
        doc.setFont(undefined,'normal');
        y += 14;
      }
      else if (it.heading) {
        need(11);
        doc.setFontSize(10); doc.setTextColor.apply(doc,C.dark); doc.setFont(undefined,'bold');
        doc.text(it.heading, M, y+3.5);
        doc.setFont(undefined,'normal');
        y += 8;
      }
      else if (it.text) {
        doc.setFontSize(9); doc.setTextColor.apply(doc,C.text2);
        doc.splitTextToSize(it.text, W-2*M).forEach(function(ln) {
          need(5); doc.text(ln, M, y); y += 4.6;
        });
        y += 3.5;
      }
      else if (it.bullet) {
        doc.setFontSize(9);
        var bl = doc.splitTextToSize(it.bullet, W-2*M-7);
        bl.forEach(function(ln,i) {
          need(5);
          if (i===0) { doc.setTextColor.apply(doc,C.orange); doc.text('•', M+1.5, y); }
          doc.setTextColor.apply(doc,C.text2);
          doc.text(ln, M+6, y); y += 4.6;
        });
        y += 1.5;
      }
      else if (it.callout) {
        var cl = doc.splitTextToSize(it.callout, W-2*M-10);
        var chh = cl.length*4.6 + 7;
        need(chh+3);
        doc.setFillColor.apply(doc,C.accent);
        doc.roundedRect(M, y-3, W-2*M, chh, 2, 2, 'F');
        doc.setFillColor.apply(doc,C.orange);
        doc.rect(M, y-3, 2.5, chh, 'F');
        doc.setFontSize(9); doc.setTextColor.apply(doc,C.dark);
        cl.forEach(function(ln,i) { doc.text(ln, M+7, y+2.5+i*4.6); });
        y += chh + 4;
      }
      else if (it.kv) {
        need(it.kv.length*5.5 + 4);
        doc.setFontSize(8.5);
        it.kv.forEach(function(r) {
          need(5.5);
          doc.setDrawColor.apply(doc,C.border);
          doc.line(M, y+1.5, W-M, y+1.5);
          doc.setTextColor.apply(doc,C.text2); doc.setFont(undefined,'normal');
          doc.text(String(r[0]), M+1, y);
          doc.setTextColor.apply(doc,C.dark); doc.setFont(undefined,'bold');
          doc.text(String(r[1]), W-M-1, y, {align:'right'});
          doc.setFont(undefined,'normal');
          y += 5.5;
        });
        y += 4;
      }
      else if (it.table) {
        if (it.table.title) {
          need(8);
          doc.setFontSize(8.5); doc.setTextColor.apply(doc,C.text3); doc.setFont(undefined,'bold');
          doc.text(it.table.title, M, y+2);
          doc.setFont(undefined,'normal');
          y += 6;
        }
        need(22);
        doc.autoTable({
          startY: y,
          head: [it.table.head],
          body: it.table.body,
          margin: {left:M, right:M},
          styles: {fontSize:7.2, cellPadding:1.8, lineColor:C.border, lineWidth:0.15, textColor:C.dark},
          headStyles: {fillColor:C.orange, textColor:C.white, fontStyle:'bold', fontSize:7.2},
          alternateRowStyles: {fillColor:[251,252,254]},
          columnStyles: it.table.colStyles||{},
          didDrawPage: function() { pageNum = doc.internal.getNumberOfPages(); }
        });
        y = doc.lastAutoTable.finalY + 8;
      }
      else if (it.chart) {
        var img = getChartImage(it.chart.canvasId);
        if (img) {
          var cw = it.chart.width||(W-2*M), ch = it.chart.height||55;
          if (it.chart.title) {
            need(ch+12);
            doc.setFontSize(8.5); doc.setTextColor.apply(doc,C.text3); doc.setFont(undefined,'bold');
            doc.text(it.chart.title, M, y+2);
            doc.setFont(undefined,'normal');
            y += 6;
          } else need(ch+5);
          try { doc.addImage(img,'PNG',M,y,cw,ch); } catch(e) {}
          y += ch + 8;
        }
      }
      else if (it.spacer) { y += it.spacer; }
    });
  }

  render(config.body);

  /* ── LAMPIRAN ── */
  if (config.lampiran && config.lampiran.length) {
    newPage();
    doc.setFillColor.apply(doc,C.dark);
    doc.rect(M, y, W-2*M, 12, 'F');
    doc.setFontSize(13); doc.setTextColor.apply(doc,C.white); doc.setFont(undefined,'bold');
    doc.text('LAMPIRAN', M+5, y+8.2);
    doc.setFont(undefined,'normal');
    y += 18;
    render(config.lampiran);
  }

  /* ── CATATAN METODOLOGI ── */
  if (config.metodologi && config.metodologi.length) {
    need(40);
    doc.setDrawColor.apply(doc,C.border); doc.setLineWidth(0.3);
    doc.line(M, y, W-M, y); y += 7;
    doc.setFontSize(10); doc.setTextColor.apply(doc,C.dark); doc.setFont(undefined,'bold');
    doc.text('Catatan Metodologi', M, y+3);
    doc.setFont(undefined,'normal');
    y += 9;
    doc.setFontSize(8); doc.setTextColor.apply(doc,C.text3);
    config.metodologi.forEach(function(t) {
      doc.splitTextToSize('— '+t, W-2*M).forEach(function(ln) {
        need(4.4); doc.text(ln, M, y); y += 4.2;
      });
      y += 1.5;
    });
  }

  /* renumber footers */
  var totalPages = doc.internal.getNumberOfPages();
  for (var i=1;i<=totalPages;i++) {
    doc.setPage(i);
    doc.setFontSize(7.5); doc.setTextColor.apply(doc,C.text3);
    doc.setDrawColor.apply(doc,C.border); doc.setLineWidth(0.2);
    doc.line(M,H-12,W-M,H-12);
    doc.text(config.title||'Laporan', M, H-8);
    doc.text('Halaman '+i+' dari '+totalPages, W-M, H-8, {align:'right'});
  }

  doc.save(config.filename||'Laporan.pdf');
  } catch(err) {
    console.error('PDF export error:', err);
    alert('Gagal membuat PDF: '+err.message);
  }
};

/* ══════════════════════════════════════════════════
   Standard metodologi notes
══════════════════════════════════════════════════ */
window.stdMetodologi = function(extra) {
  var base = [
    'Beneficiary unik dihitung berdasarkan kombinasi nama dan desa. Satu orang yang mengikuti beberapa kegiatan tetap dihitung satu kali.',
    'Total records adalah jumlah baris catatan partisipasi, bukan jumlah orang.',
    'Data dengan tanggal kosong tidak masuk dalam analisis temporal (tren bulanan dan tahunan), namun tetap dihitung dalam total keseluruhan.',
    'Jika satu orang tercatat dengan gender berbeda pada baris berbeda, sistem mengambil gender yang paling sering muncul untuk orang tersebut.',
    'Nilai rupiah dibulatkan ke satuan terdekat. Notasi "jt" = juta, "M" = miliar.',
    'Data bersumber dari Google Sheets YAI dan diperbarui secara berkala. Angka dalam laporan ini mencerminkan kondisi pada saat laporan dibuat.'
  ];
  return extra ? base.concat(extra) : base;
};

/* ══════════════════════════════════════════════════
   exportExcel — 2-sheet XLSX
══════════════════════════════════════════════════ */
window.exportExcelLaporan = function(benefRows, pjumRows) {
  if (!window.XLSX) { alert('Library SheetJS belum dimuat. Refresh halaman.'); return; }
  var B=window.B, P=window.P;
  var wb = XLSX.utils.book_new();
  var bHead=['Nama Benef','Jenis Kelamin','Usia','Kategori Usia','Disabiltas','Kategori Benef','Jika lainnya, sebutkan','Desa/Kelurahan','Kecamatan','Kabupaten','Paroki','Instansi/Lembaga','Jabatan','Alamat Instansi','Benefit yang Diperoleh','Jika benda, sebutkan','Kegiatan terkait Benef','Kode kegiatan (*lihat RAB)','Nomor HP Benef','Tanggal Kegiatan','Program Pendukung','Lembaga Mitra','Nama Staf'];
  var bData=benefRows.map(function(r){return [r[B.nama],r[B.gender],r[B.usia],r[B.katUsia],r[B.disab],r[B.kategori],r[B.lainnya],r[B.desa],r[B.kec],r[B.kab],r[B.paroki],r[B.instansi],r[B.jabatan],'',r[B.benefit],r[B.jikaBenda],r[B.kegiatan],r[B.kode],r[B.noHp],r[B.tgl],r[B.proyek],r[B.lembaga],r[B.staf]];});
  var ws1=XLSX.utils.aoa_to_sheet([bHead].concat(bData));
  ws1['!cols']=bHead.map(function(){return{wch:16};});
  XLSX.utils.book_append_sheet(wb,ws1,'Beneficiary');
  var pHead=['Tanggal','Staf','Program','Kode','Kegiatan','Item','Komponen','Jumlah (Rp)','File'];
  var pData=pjumRows.map(function(r){return [r[P.tgl],r[P.staf],r[P.proyek],r[P.kode],r[P.kegiatan],r[P.item],komponenRow(r),parseFloat(r[P.jumlah])||0,r[P.file]];});
  var ws2=XLSX.utils.aoa_to_sheet([pHead].concat(pData));
  ws2['!cols']=pHead.map(function(){return{wch:18};});
  XLSX.utils.book_append_sheet(wb,ws2,'PJUM');
  XLSX.writeFile(wb,'YAI_Export_'+new Date().toISOString().slice(0,10)+'.xlsx');
};

/* ══════════════════════════════════════════════════
   Export 3 format: PDF, Word, Excel
   Semua halaman memakai isi laporan yang sama (config buildPDF),
   jadi PDF, Word, dan Excel selalu konsisten.
══════════════════════════════════════════════════ */
(function() {
  var _pdf = window.buildPDF;
  var DOCX_URL = 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js';

  function nameOf(config, ext) {
    return String(config.filename || 'Laporan').replace(/\.(pdf|docx|xlsx)$/i, '') + '.' + ext;
  }
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function() { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function loadScript(src) {
    return new Promise(function(res, rej) {
      var s = document.createElement('script');
      s.src = src;
      if (src === DOCX_URL) { s.integrity = 'sha384-4xaIisuLEy2lo2HkB2C4rEf7v8jbTb2kuogX6TkuEt9feTWKBSFSOzsqNNbV+sKh'; s.crossOrigin = 'anonymous'; }
      s.onload = res;
      s.onerror = function() { rej(new Error('Gagal memuat pustaka Word. Periksa koneksi internet.')); };
      document.head.appendChild(s);
    });
  }
  function hd(h) { return String(h && h.t !== undefined ? h.t : (h == null ? '' : h)); }
  function numify(v) {
    if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) return parseFloat(v);
    return v == null ? '' : v;
  }

  /* ── Excel ── */
  function buildXLSX(config) {
    if (!window.XLSX) { alert('Library SheetJS belum dimuat. Refresh halaman.'); return; }
    try {
      var wb = XLSX.utils.book_new();
      var used = { 'ringkasan': 1 };
      var sheetName = function(t, fb) {
        var base = String(t || fb).replace(/[\\\/\?\*\[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 26) || fb;
        var n = base, i = 2;
        while (used[n.toLowerCase()]) { n = base + ' ' + i; i++; }
        used[n.toLowerCase()] = 1;
        return n;
      };
      var sum = [[config.title || 'Laporan'], [config.subtitle || 'Yayasan Ayo Indonesia'],
        ['Dibuat', new Date().toLocaleString('id-ID')]];
      if (config.filterText) sum.push(['Cakupan Data', config.filterText]);
      if (config.meta) {
        if (config.meta.periode) sum.push(['Periode Data', config.meta.periode]);
        if (config.meta.sumber) sum.push(['Sumber Data', config.meta.sumber]);
      }
      var tables = [];
      var walk = function(items) {
        (items || []).forEach(function(it) {
          if (it.section) { sum.push([]); sum.push([it.section]); }
          else if (it.heading) sum.push([it.heading]);
          else if (it.text) sum.push([it.text]);
          else if (it.bullet) sum.push(['• ' + it.bullet]);
          else if (it.callout) sum.push([it.callout]);
          else if (it.kv) it.kv.forEach(function(r) { sum.push([String(r[0]), numify(r[1])]); });
          else if (it.table) tables.push(it.table);
        });
      };
      walk(config.body); walk(config.lampiran);
      if (config.metodologi && config.metodologi.length) {
        sum.push([]); sum.push(['Catatan Metodologi']);
        config.metodologi.forEach(function(t) { sum.push(['— ' + t]); });
      }
      var ws = XLSX.utils.aoa_to_sheet(sum);
      ws['!cols'] = [{ wch: 44 }, { wch: 30 }];
      XLSX.utils.book_append_sheet(wb, ws, 'Ringkasan');
      tables.forEach(function(t, i) {
        var head = (t.head || []).map(hd);
        var rows = (t.body || []).map(function(r) { return r.map(numify); });
        var w = XLSX.utils.aoa_to_sheet([head].concat(rows));
        w['!cols'] = head.map(function(h, ci) {
          var m = h.length;
          rows.slice(0, 200).forEach(function(r) { var l = String(r[ci] == null ? '' : r[ci]).length; if (l > m) m = l; });
          return { wch: Math.min(Math.max(m + 2, 8), 50) };
        });
        XLSX.utils.book_append_sheet(wb, w, sheetName(t.title, 'Tabel ' + (i + 1)));
      });
      XLSX.writeFile(wb, nameOf(config, 'xlsx'));
    } catch (err) {
      console.error('Excel export error:', err);
      alert('Gagal membuat Excel: ' + err.message);
    }
  }

  /* ── Word ── */
  function buildDOCXNow(config) {
    var D = window.docx, ORANGE = 'F97316', DARK = '1A1F36', MUTED = '4A5580', LIGHT = '8A96B8';
    var kids = [];
    var run = function(text, o) {
      o = o || {};
      return new D.TextRun({ text: String(text == null ? '' : text), size: o.size || 19, bold: !!o.bold, color: o.color || MUTED });
    };
    var para = function(text, o) {
      o = o || {};
      return new D.Paragraph({ children: [run(text, o)], spacing: { before: o.before || 0, after: o.after == null ? 100 : o.after },
        shading: o.fill ? { type: D.ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
        border: o.bar ? { left: { style: D.BorderStyle.SINGLE, size: 24, color: ORANGE, space: 6 } } : undefined,
        keepNext: !!o.keepNext });
    };
    var line = { style: D.BorderStyle.SINGLE, size: 4, color: 'E8ECF4' };
    var borders = { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line };
    var cell = function(text, o) {
      o = o || {};
      return new D.TableCell({
        shading: o.fill ? { type: D.ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
        margins: { top: 40, bottom: 40, left: 80, right: 80 },
        width: o.w ? { size: o.w, type: D.WidthType.PERCENTAGE } : undefined,
        children: [new D.Paragraph({ alignment: o.right ? D.AlignmentType.RIGHT : undefined,
          children: [run(text, { size: o.size || 16, bold: o.bold, color: o.color || DARK })] })]
      });
    };
    var tbl = function(head, rows) {
      var hr = new D.TableRow({ tableHeader: true, children: head.map(function(h) { return cell(h, { fill: ORANGE, bold: true, color: 'FFFFFF' }); }) });
      var br = rows.map(function(r, ri) {
        return new D.TableRow({ cantSplit: true, children: head.map(function(_, ci) {
          return cell(r[ci], { fill: ri % 2 ? 'F7F8FC' : undefined });
        }) });
      });
      return new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, borders: borders, rows: [hr].concat(br) });
    };
    var kvTable = function(rows) {
      return new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, borders: borders,
        rows: rows.map(function(r) {
          return new D.TableRow({ cantSplit: true, children: [cell(r[0], { w: 60, size: 17, color: MUTED }), cell(r[1], { w: 40, size: 17, bold: true, right: true })] });
        }) });
    };
    var gap = function(n) { return new D.Paragraph({ children: [], spacing: { after: n || 120 } }); };

    /* Sampul */
    kids.push(para(String(config.subtitle || 'Yayasan Ayo Indonesia').toUpperCase(), { size: 17, bold: true, color: ORANGE, after: 60 }));
    kids.push(para(config.title || 'Laporan', { size: 40, bold: true, color: DARK, after: 60 }));
    kids.push(para('Dibuat: ' + new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) +
      ' pukul ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }), { size: 17, color: LIGHT, after: 160 }));
    var meta = [];
    if (config.filterText) meta.push(['Cakupan Data', config.filterText]);
    if (config.meta) {
      if (config.meta.periode) meta.push(['Periode Data', config.meta.periode]);
      if (config.meta.sumber) meta.push(['Sumber Data', config.meta.sumber]);
    }
    if (meta.length) {
      kids.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, borders: borders,
        rows: meta.map(function(r) { return new D.TableRow({ children: [cell(r[0], { w: 25, fill: 'F7F8FC', bold: true, size: 16, color: LIGHT }), cell(r[1], { w: 75, size: 16, color: MUTED })] }); }) }));
      kids.push(gap(200));
    }

    var render = function(items) {
      (items || []).forEach(function(it) {
        if (it.pagebreak) { kids.push(new D.Paragraph({ children: [new D.PageBreak()] })); }
        else if (it.section) { kids.push(para(it.section, { size: 23, bold: true, color: DARK, fill: 'FFF3E8', bar: true, before: 240, after: 120, keepNext: true })); }
        else if (it.heading) { kids.push(para(it.heading, { size: 20, bold: true, color: DARK, before: 120, after: 80, keepNext: true })); }
        else if (it.text) { kids.push(para(it.text, { after: 120 })); }
        else if (it.bullet) { kids.push(para('•  ' + it.bullet, { after: 60 })); }
        else if (it.callout) { kids.push(para(it.callout, { color: DARK, fill: 'FFF3E8', bar: true, before: 60, after: 140 })); }
        else if (it.kv) { kids.push(kvTable(it.kv.map(function(r) { return [String(r[0]), String(r[1])]; }))); kids.push(gap()); }
        else if (it.table) {
          if (it.table.title) kids.push(para(it.table.title, { size: 17, bold: true, color: LIGHT, before: 60, after: 60, keepNext: true }));
          kids.push(tbl((it.table.head || []).map(hd), it.table.body || []));
          kids.push(gap(160));
        }
        else if (it.chart) {
          var img = getChartImage(it.chart.canvasId);
          var cv = document.getElementById(it.chart.canvasId);
          if (img && cv && cv.width) {
            if (it.chart.title) kids.push(para(it.chart.title, { size: 17, bold: true, color: LIGHT, before: 60, after: 60, keepNext: true }));
            var w = 600, h = Math.round(w * cv.height / cv.width);
            if (h > 320) { h = 320; w = Math.round(h * cv.width / cv.height); }
            var bin = atob(img.split(',')[1]), u8 = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            kids.push(new D.Paragraph({ children: [new D.ImageRun({ data: u8, type: 'png', transformation: { width: w, height: h } })], spacing: { after: 160 } }));
          }
        }
        else if (it.spacer) { kids.push(gap(120)); }
      });
    };
    render(config.body);
    if (config.lampiran && config.lampiran.length) {
      kids.push(new D.Paragraph({ children: [new D.PageBreak()] }));
      kids.push(para('LAMPIRAN', { size: 26, bold: true, color: DARK, after: 160 }));
      render(config.lampiran);
    }
    if (config.metodologi && config.metodologi.length) {
      kids.push(para('Catatan Metodologi', { size: 21, bold: true, color: DARK, before: 240, after: 80, keepNext: true }));
      config.metodologi.forEach(function(t) { kids.push(para('— ' + t, { size: 16, color: LIGHT, after: 60 })); });
    }

    var doc = new D.Document({
      creator: 'Dashboard YAI', title: config.title || 'Laporan',
      styles: { default: { document: { run: { font: 'Calibri', size: 19 } } } },
      sections: [{
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 850, bottom: 850, left: 850, right: 850 } } },
        footers: { default: new D.Footer({ children: [new D.Paragraph({ alignment: D.AlignmentType.RIGHT,
          children: [new D.TextRun({ children: [(config.title || 'Laporan') + '     Halaman ', D.PageNumber.CURRENT, ' dari ', D.PageNumber.TOTAL_PAGES], size: 15, color: LIGHT })] })] }) },
        children: kids
      }]
    });
    return D.Packer.toBlob(doc).then(function(blob) { download(blob, nameOf(config, 'docx')); });
  }
  function buildDOCX(config) {
    var go = function() {
      try {
        var p = buildDOCXNow(config);
        if (p && p.catch) p.catch(function(err) { console.error(err); alert('Gagal membuat Word: ' + err.message); });
      } catch (err) { console.error('Word export error:', err); alert('Gagal membuat Word: ' + err.message); }
    };
    if (window.docx) go();
    else loadScript(DOCX_URL).then(go).catch(function(err) { alert(err.message); });
  }

  /* ── Pengarah format: semua halaman tetap memanggil buildPDF ── */
  window.buildPDF = function(config) {
    var f = window._exportFmt;
    window._exportFmt = null;
    if (f === 'docx') return buildDOCX(config);
    if (f === 'xlsx') return buildXLSX(config);
    return _pdf(config);
  };
  window.runExport = function(fmt, fn) {
    if (typeof fn !== 'function') return;
    window._exportFmt = fmt === 'pdf' ? null : fmt;
    setTimeout(function() { window._exportFmt = null; }, 30000);
    try { fn(); } catch (e) { window._exportFmt = null; throw e; }
  };

  /* ── Menu Export seragam: PDF, Word, Excel ── */
  var menu = null;
  function closeMenu() {
    if (menu) { menu.remove(); menu = null; }
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', closeMenu, true);
    window.removeEventListener('resize', closeMenu);
  }
  function outside(e) {
    if (menu && !menu.contains(e.target) && !(menu._anchor && menu._anchor.contains(e.target))) closeMenu();
  }
  function onKey(e) { if (e.key === 'Escape') closeMenu(); }
  window.openExportMenu = function(anchor, opts) {
    var same = menu && menu._anchor === anchor;
    closeMenu();
    if (same) return;
    opts = opts || {};
    menu = document.createElement('div');
    menu.className = 'exp-menu';
    menu._anchor = anchor;
    [['pdf', 'PDF', '.pdf'], ['word', 'Word', '.docx'], ['excel', 'Excel', '.xlsx']].forEach(function(it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'exp-item';
      b.innerHTML = '<span>' + it[1] + '</span><small>' + it[2] + '</small>';
      b.addEventListener('click', function() {
        closeMenu();
        if (it[0] === 'pdf') window.runExport('pdf', opts.pdf);
        else if (it[0] === 'word') window.runExport('docx', opts.pdf);
        else if (typeof opts.excel === 'function') opts.excel();
        else window.runExport('xlsx', opts.pdf);
      });
      menu.appendChild(b);
    });
    document.body.appendChild(menu);
    var r = anchor.getBoundingClientRect();
    menu.style.top = (r.bottom + 6) + 'px';
    menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
  };
})();
