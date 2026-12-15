import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AnalyzedAttachment,
  ExcelAnalysisData,
  InstansiSettings,
  MasterRHK,
  RealisasiKinerja,
  UserProfile,
} from '../types/ekinerja';
import {
  buildConsolidatedRhkReport,
  computeDailyWorkSummary,
  formatPeriodeBulanTahun,
  formatTanggalIndoShort,
  getLocalTodayIso,
  getPaperDimensionsMm,
  getRealisasiPhotos,
  sortRealisasiSequentially,
} from './ekinerjaLogic';

export type ReportDisplayMode = 'per_rhk' | 'daily_combined' | 'periodic_consolidated';

interface PdfExportParams {
  currentUser: UserProfile;
  rhkToRender: MasterRHK[];
  allMyRhk: MasterRHK[];
  myLap: RealisasiKinerja[];
  attachments: AnalyzedAttachment[];
  settings: InstansiSettings;
  filterBulan: string;
  consolidatedYear?: number;
  selectedDate?: string;
  reportMode?: ReportDisplayMode;
  todayStr: string;
  customFileName?: string;
}

function getBase64ImageType(dataUrl: string): 'JPEG' | 'PNG' {
  return dataUrl.includes('image/png') ? 'PNG' : 'JPEG';
}

function addImageFitBox(
  doc: jsPDF,
  dataUrl: string,
  boxX: number,
  boxY: number,
  maxW: number,
  maxH: number,
): void {
  try {
    const props = doc.getImageProperties(dataUrl);
    const imgW = props.width || maxW;
    const imgH = props.height || maxH;
    const ratio = Math.min(maxW / imgW, maxH / imgH);
    const drawW = imgW * ratio;
    const drawH = imgH * ratio;
    const drawX = boxX + (maxW - drawW) / 2;
    const drawY = boxY + (maxH - drawH) / 2;
    doc.addImage(dataUrl, getBase64ImageType(dataUrl), drawX, drawY, drawW, drawH);
  } catch {
    // ignore invalid image
  }
}

function computeMultiPhotoCellHeight(photoCount: number): number {
  if (photoCount <= 0) return 0;
  if (photoCount === 1) return 27;
  if (photoCount === 2) return 47;
  const rows = Math.ceil(photoCount / 2);
  return Math.min(180, rows * 20 + 4);
}

function drawMultiPhotosInCell(
  doc: jsPDF,
  photos: string[],
  cellX: number,
  cellY: number,
  cellWidth: number,
  cellHeight: number,
): void {
  const validPhotos = photos.filter((src) => src.startsWith('data:image/'));
  if (!validPhotos.length) return;

  const pad = 1.4;
  const innerW = Math.max(8, cellWidth - pad * 2);
  const innerH = Math.max(8, cellHeight - pad * 2);

  if (validPhotos.length === 1) {
    addImageFitBox(doc, validPhotos[0], cellX + pad, cellY + pad, innerW, innerH);
    return;
  }

  if (validPhotos.length === 2) {
    const gap = 1.2;
    const boxH = Math.max(6, (innerH - gap) / 2);
    addImageFitBox(doc, validPhotos[0], cellX + pad, cellY + pad, innerW, boxH);
    addImageFitBox(doc, validPhotos[1], cellX + pad, cellY + pad + boxH + gap, innerW, boxH);
    return;
  }

  const cols = 2;
  const rows = Math.ceil(validPhotos.length / cols);
  const gap = 1.2;
  const boxW = Math.max(6, (innerW - gap) / cols);
  const boxH = Math.max(6, (innerH - gap * (rows - 1)) / rows);

  validPhotos.forEach((src, idx) => {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const bx = cellX + pad + col * (boxW + gap);
    const by = cellY + pad + row * (boxH + gap);
    addImageFitBox(doc, src, bx, by, boxW, boxH);
  });
}

function drawKopSurat(
  doc: jsPDF,
  settings: InstansiSettings,
  margin: number,
  widthMm: number,
  contentWidth: number,
): number {
  let y = margin;
  const logoSize = 15;
  if (settings.LOGO_KIRI_BASE64 && settings.LOGO_KIRI_BASE64.startsWith('data:image/')) {
    try {
      doc.addImage(
        settings.LOGO_KIRI_BASE64,
        getBase64ImageType(settings.LOGO_KIRI_BASE64),
        margin,
        y,
        logoSize,
        logoSize,
      );
    } catch {
      // ignore invalid image
    }
  }
  if (settings.LOGO_KANAN_BASE64 && settings.LOGO_KANAN_BASE64.startsWith('data:image/')) {
    try {
      doc.addImage(
        settings.LOGO_KANAN_BASE64,
        getBase64ImageType(settings.LOGO_KANAN_BASE64),
        widthMm - margin - logoSize,
        y,
        logoSize,
        logoSize,
      );
    } catch {
      // ignore invalid image
    }
  }

  const headerCenterX = widthMm / 2;
  const textMaxWidth = Math.max(80, contentWidth - 40);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  const instansiLines = doc.splitTextToSize(
    String(settings.NAMA_INSTANSI || '').toUpperCase(),
    textMaxWidth,
  ) as string[];
  doc.text(instansiLines, headerCenterX, y + 3.5, { align: 'center' });
  let headerTextY = y + 3.5 + instansiLines.length * 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const alamatLines = doc.splitTextToSize(
    String(settings.ALAMAT_KOP || ''),
    textMaxWidth,
  ) as string[];
  doc.text(alamatLines, headerCenterX, headerTextY, { align: 'center' });
  headerTextY += alamatLines.length * 3.6;

  y = Math.max(y + logoSize + 2, headerTextY + 1);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(margin, y, widthMm - margin, y);
  return y + 6;
}

function drawUserSignature(
  doc: jsPDF,
  currentUser: UserProfile,
  settings: InstansiSettings,
  todayStr: string,
  margin: number,
  widthMm: number,
  heightMm: number,
  startY: number,
): void {
  let sigY = startY;
  if (sigY + 36 > heightMm - margin) {
    doc.addPage();
    sigY = margin + 6;
  }

  const sigCenterX = widthMm - margin - 42;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`${settings.TEMPAT_TTD || 'Kabupaten Bandung'}, ${todayStr}`, sigCenterX, sigY, {
    align: 'center',
  });
  doc.setFont('helvetica', 'bold');
  doc.text(currentUser.Jabatan || 'Pegawai', sigCenterX, sigY + 4.5, { align: 'center' });

  const nameY = sigY + 22;
  doc.text(currentUser.Nama_Lengkap, sigCenterX, nameY, { align: 'center' });
  const nameWidth = doc.getTextWidth(currentUser.Nama_Lengkap);
  doc.setLineWidth(0.3);
  doc.line(sigCenterX - nameWidth / 2, nameY + 0.8, sigCenterX + nameWidth / 2, nameY + 0.8);

  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${currentUser.NIP}`, sigCenterX, nameY + 4.8, { align: 'center' });
}

export function buildEkinerjaPdfDoc({
  currentUser,
  rhkToRender,
  allMyRhk,
  myLap,
  attachments,
  settings,
  filterBulan,
  consolidatedYear,
  selectedDate,
  reportMode = 'per_rhk',
  todayStr,
  customFileName,
}: PdfExportParams): { doc: jsPDF; fileName: string } {
  const paperSize = settings.PAPER_SIZE || 'A4';
  const orientation = settings.PAPER_ORIENTATION || 'portrait';
  const margin = Math.max(8, Math.min(30, Number(settings.PAPER_MARGIN_MM ?? 15)));

  const portraitBase =
    paperSize === 'F4'
      ? ([215, 330] as [number, number])
      : paperSize === 'Letter'
        ? ('letter' as const)
        : ('a4' as const);

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: portraitBase,
  });

  const { widthMm, heightMm } = getPaperDimensionsMm(paperSize, orientation);
  const contentWidth = widthMm - margin * 2;
  const headerCenterX = widthMm / 2;
  const sortedMyLap = sortRealisasiSequentially(myLap);

  if (reportMode === 'periodic_consolidated') {
    const targetYear =
      consolidatedYear || allMyRhk[0]?.Periode_Tahun || new Date().getFullYear();
    const consolidated = buildConsolidatedRhkReport({
      rhkList: allMyRhk,
      realisasiList: sortedMyLap,
      userId: currentUser.ID_User,
      year: targetYear,
      monthFilter: filterBulan,
    });

    let y = drawKopSurat(doc, settings, margin, widthMm, contentWidth);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(
      filterBulan === 'ALL'
        ? 'LAPORAN CAPAIAN RHK TAHUNAN TERPADU'
        : 'LAPORAN CAPAIAN RHK BULANAN TERPADU',
      headerCenterX,
      y,
      { align: 'center' },
    );
    y += 4.8;

    doc.setFontSize(9);
    doc.text(
      `GABUNGAN SELURUH RHK HARIAN (${consolidated.rhkSummaries.length} RHK · ${consolidated.totalActivities} KEGIATAN · ${consolidated.totalHoursText.toUpperCase()})`,
      headerCenterX,
      y,
      { align: 'center' },
    );
    y += 4.8;

    doc.setFontSize(8.5);
    doc.text(consolidated.periodLabel, headerCenterX, y, { align: 'center' });
    y += 7;

    doc.setFont('helvetica', 'bold');
    doc.text('Nama', margin, y);
    doc.text(':', margin + 22, y);
    doc.text(currentUser.Nama_Lengkap.toUpperCase(), margin + 26, y);
    y += 4.5;
    doc.text('NIP', margin, y);
    doc.text(':', margin + 22, y);
    doc.text(currentUser.NIP, margin + 26, y);
    y += 4.5;
    doc.text('Jabatan', margin, y);
    doc.text(':', margin + 22, y);
    doc.text(currentUser.Jabatan || '-', margin + 26, y);
    y += 5.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('A. Rekapitulasi Capaian Target Rencana Hasil Kerja (RHK)', margin, y);
    y += 3;

    const matrixBody = consolidated.rhkSummaries.length
      ? consolidated.rhkSummaries.map((s) => [
          `RHK ${s.rhkNumber}`,
          s.rhk.Rencana_Hasil_Kerja,
          `${s.target} ${s.rhk.Satuan}`,
          `${s.periodVolume} ${s.rhk.Satuan}`,
          s.periodHoursText,
          `${s.percentage}%`,
          s.statusLabel,
        ])
      : [['-', 'Belum ada Master RHK terdaftar.', '-', '-', '-', '0%', '-']];

    if (consolidated.rhkSummaries.length) {
      matrixBody.push([
        'TOTAL',
        'Akumulasi / Rata-Rata Capaian Periode',
        String(consolidated.totalTarget),
        String(consolidated.totalVolume),
        consolidated.totalHoursText,
        `${consolidated.averagePercentage}%`,
        `${consolidated.totalActivities} Kegiatan`,
      ]);
    }

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, top: margin, bottom: margin },
      head: [['Kode', 'Rencana Hasil Kerja (RHK)', 'Target', 'Realisasi', 'Jam Kerja', 'Capaian', 'Status']],
      body: matrixBody,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        textColor: [15, 23, 42],
        lineColor: [15, 23, 42],
        lineWidth: 0.25,
        cellPadding: 2,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        0: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 18, halign: 'center' },
        3: { cellWidth: 18, halign: 'center' },
        4: { cellWidth: 22, halign: 'center' },
        5: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 25, halign: 'center' },
      },
    });

    const afterMatrixY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20) +
      7;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('B. Lampiran Kronologis Gabungan Seluruh Kegiatan Harian', margin, afterMatrixY);

    const actRows = consolidated.combinedActivities.length
      ? consolidated.combinedActivities.map((l, idx) => {
          const rIdx = allMyRhk.findIndex((r) => r.ID_RHK === l.ID_RHK);
          const photos = getRealisasiPhotos(l);
          return [
            String(idx + 1),
            formatTanggalIndoShort(l.Tanggal),
            `${l.Jam_Kegiatan || '-'}\n(${l.Shift_Kerja})`,
            rIdx >= 0 ? `RHK ${rIdx + 1}` : '-',
            l.Deskripsi_AI || l.Judul_Kegiatan,
            photos.length ? '' : 'Tidak ada foto',
          ];
        })
      : [['-', '-', '-', '-', 'Belum ada kegiatan harian tercatat pada periode ini.', '-']];

    const colNo = 8;
    const colTgl = 19;
    const colJam = 23;
    const colRhk = 15;
    const colDok = 36;
    const colDesc = Math.max(45, contentWidth - (colNo + colTgl + colJam + colRhk + colDok));

    autoTable(doc, {
      startY: afterMatrixY + 3,
      margin: { left: margin, right: margin, top: margin, bottom: margin },
      head: [['No', 'Tanggal', 'Jam & Shift', 'RHK', 'Deskripsi Kegiatan', 'Dokumentasi']],
      body: actRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        textColor: [15, 23, 42],
        lineColor: [15, 23, 42],
        lineWidth: 0.25,
        cellPadding: 2.2,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        0: { cellWidth: colNo, halign: 'center' },
        1: { cellWidth: colTgl, halign: 'center' },
        2: { cellWidth: colJam, halign: 'center' },
        3: { cellWidth: colRhk, halign: 'center', fontStyle: 'bold' },
        4: { cellWidth: colDesc, halign: 'left' },
        5: { cellWidth: colDok, halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const photos = getRealisasiPhotos(consolidated.combinedActivities[data.row.index]);
          const minH = computeMultiPhotoCellHeight(photos.length);
          if (minH > 0) data.cell.styles.minCellHeight = minH;
        }
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 5) {
          const item = consolidated.combinedActivities[data.row.index];
          const photos = getRealisasiPhotos(item);
          if (photos.length) {
            drawMultiPhotosInCell(
              doc,
              photos,
              data.cell.x,
              data.cell.y,
              data.cell.width,
              data.cell.height,
            );
          }
        }
      },
    });

    const finalY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
        afterMatrixY + 25) + 8;
    drawUserSignature(doc, currentUser, settings, todayStr, margin, widthMm, heightMm, finalY);
  } else if (reportMode === 'daily_combined' && selectedDate) {
    // Combined Daily 8-Hour Report across all RHKs on selectedDate
    const dayActivities = sortedMyLap.filter((l) => l.Tanggal === selectedDate);
    const summary = computeDailyWorkSummary(sortedMyLap, currentUser.ID_User, selectedDate, 480);

    let y = drawKopSurat(doc, settings, margin, widthMm, contentWidth);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(String(settings.JUDUL_LAPORAN || 'LAPORAN HARIAN').toUpperCase(), headerCenterX, y, {
      align: 'center',
    });
    y += 4.8;

    doc.setFontSize(9);
    doc.text(
      `REKAPITULASI HARIAN GABUNGAN (${summary.rhkCount || 1} RHK · TOTAL JAM KERJA: ${summary.totalHoursText.toUpperCase()} / 8 JAM)`,
      headerCenterX,
      y,
      { align: 'center' },
    );
    y += 4.8;

    const periodeLabel = formatPeriodeBulanTahun(
      selectedDate.split('-')[1] || filterBulan,
      Number(selectedDate.split('-')[0] || 2026),
      dayActivities,
    );
    doc.setFontSize(8.5);
    doc.text(periodeLabel, headerCenterX, y, { align: 'center' });
    y += 7;

    doc.setFont('helvetica', 'bold');
    doc.text('Nama', margin, y);
    doc.text(':', margin + 16, y);
    doc.text(currentUser.Nama_Lengkap.toUpperCase(), margin + 20, y);
    y += 4.5;
    doc.text('NIP', margin, y);
    doc.text(':', margin + 16, y);
    doc.text(currentUser.NIP, margin + 20, y);
    y += 5;

    const rows = dayActivities.length
      ? dayActivities.map((l, idx) => {
          const rIdx = allMyRhk.findIndex((r) => r.ID_RHK === l.ID_RHK);
          const rhkCode = rIdx >= 0 ? `RHK ${rIdx + 1}` : '-';
          const photos = getRealisasiPhotos(l);
          return [
            String(idx + 1),
            formatTanggalIndoShort(l.Tanggal),
            l.Jam_Kegiatan || '-',
            rhkCode,
            l.Deskripsi_AI || l.Judul_Kegiatan,
            photos.length ? '' : 'Tidak ada foto',
          ];
        })
      : [['-', formatTanggalIndoShort(selectedDate), '-', '-', 'Belum ada kegiatan tercatat pada tanggal ini.', '-']];

    const colNo = 8;
    const colTgl = 20;
    const colJam = 23;
    const colRhk = 16;
    const colDok = 38;
    const colDesc = Math.max(45, contentWidth - (colNo + colTgl + colJam + colRhk + colDok));

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, top: margin, bottom: margin },
      head: [['No', 'Tanggal', 'Jam', 'RHK', 'Deskripsi Kegiatan', 'Dokumentasi']],
      body: rows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        textColor: [15, 23, 42],
        lineColor: [15, 23, 42],
        lineWidth: 0.25,
        cellPadding: 2.5,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        0: { cellWidth: colNo, halign: 'center' },
        1: { cellWidth: colTgl, halign: 'center' },
        2: { cellWidth: colJam, halign: 'center' },
        3: { cellWidth: colRhk, halign: 'center' },
        4: { cellWidth: colDesc, halign: 'left' },
        5: { cellWidth: colDok, halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const photos = getRealisasiPhotos(dayActivities[data.row.index]);
          const minH = computeMultiPhotoCellHeight(photos.length);
          if (minH > 0) data.cell.styles.minCellHeight = minH;
        }
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 5) {
          const item = dayActivities[data.row.index];
          const photos = getRealisasiPhotos(item);
          if (photos.length) {
            drawMultiPhotosInCell(
              doc,
              photos,
              data.cell.x,
              data.cell.y,
              data.cell.width,
              data.cell.height,
            );
          }
        }
      },
    });

    const finalY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20) +
      4;

    drawUserSignature(doc, currentUser, settings, todayStr, margin, widthMm, heightMm, finalY);
  } else {
    // Separated Page per RHK
    rhkToRender.forEach((rhkObj, loopIdx) => {
      if (loopIdx > 0) {
        doc.addPage();
      }

      const globalIdx = allMyRhk.findIndex((r) => r.ID_RHK === rhkObj.ID_RHK);
      const rhkNumber = globalIdx >= 0 ? globalIdx + 1 : loopIdx + 1;

      const lapRhk = sortedMyLap.filter((l) => {
        const matchRhk = l.ID_RHK === rhkObj.ID_RHK;
        const matchMonth =
          filterBulan === 'ALL' ||
          (l.Tanggal && String(l.Tanggal).split('-')[1] === filterBulan);
        const matchDay = !selectedDate || l.Tanggal === selectedDate;
        return matchRhk && matchMonth && matchDay;
      });

      const [selYearStr, selMonthStr] = selectedDate ? selectedDate.split('-') : [];
      const periodeLabel = formatPeriodeBulanTahun(
        filterBulan,
        (selYearStr ? Number(selYearStr) : undefined) || rhkObj.Periode_Tahun,
        lapRhk,
        selMonthStr,
      );

      let y = drawKopSurat(doc, settings, margin, widthMm, contentWidth);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(String(settings.JUDUL_LAPORAN || 'LAPORAN HARIAN').toUpperCase(), headerCenterX, y, {
        align: 'center',
      });
      y += 4.8;

      doc.text(`RHK ${rhkNumber}`, headerCenterX, y, { align: 'center' });
      y += 4.8;

      doc.setFontSize(9);
      const rhkLines = doc.splitTextToSize(rhkObj.Rencana_Hasil_Kerja, contentWidth - 10) as string[];
      doc.text(rhkLines, headerCenterX, y, { align: 'center' });
      y += rhkLines.length * 4.2 + 1;

      doc.setFontSize(8.5);
      doc.text(periodeLabel, headerCenterX, y, { align: 'center' });
      y += 7;

      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.text('Nama', margin, y);
      doc.text(':', margin + 16, y);
      doc.text(currentUser.Nama_Lengkap.toUpperCase(), margin + 20, y);
      y += 4.5;
      doc.text('NIP', margin, y);
      doc.text(':', margin + 16, y);
      doc.text(currentUser.NIP, margin + 20, y);
      y += 5;

      const rows = lapRhk.length
        ? lapRhk.map((l, idx) => {
            const photos = getRealisasiPhotos(l);
            return [
              String(idx + 1),
              formatTanggalIndoShort(l.Tanggal),
              l.Jam_Kegiatan || '-',
              l.Shift_Kerja,
              l.Deskripsi_AI || l.Judul_Kegiatan,
              photos.length ? '' : 'Tidak ada foto',
            ];
          })
        : [
            [
              '-',
              selectedDate ? formatTanggalIndoShort(selectedDate) : '-',
              '-',
              '-',
              selectedDate
                ? `Belum ada kegiatan tercatat untuk RHK ${rhkNumber} pada tanggal ${formatTanggalIndoShort(selectedDate)}.`
                : `Belum ada kegiatan tercatat untuk RHK ${rhkNumber} pada periode ini.`,
              '-',
            ],
          ];

      const colNo = 9;
      const colTgl = 21;
      const colJam = 24;
      const colShift = 16;
      const colDok = 38;
      const colDesc = Math.max(45, contentWidth - (colNo + colTgl + colJam + colShift + colDok));

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, top: margin, bottom: margin },
        head: [['No', 'Tanggal', 'Jam', 'Shift', 'Deskripsi Kegiatan', 'Dokumentasi']],
        body: rows,
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 8,
          textColor: [15, 23, 42],
          lineColor: [15, 23, 42],
          lineWidth: 0.25,
          cellPadding: 2.5,
          valign: 'middle',
        },
        headStyles: {
          fillColor: [248, 250, 252],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          halign: 'center',
        },
        columnStyles: {
          0: { cellWidth: colNo, halign: 'center' },
          1: { cellWidth: colTgl, halign: 'center' },
          2: { cellWidth: colJam, halign: 'center' },
          3: { cellWidth: colShift, halign: 'center' },
          4: { cellWidth: colDesc, halign: 'left' },
          5: { cellWidth: colDok, halign: 'center' },
        },
        didParseCell: (data) => {
          if (data.section === 'body') {
            const photos = getRealisasiPhotos(lapRhk[data.row.index]);
            const minH = computeMultiPhotoCellHeight(photos.length);
            if (minH > 0) data.cell.styles.minCellHeight = minH;
          }
        },
        didDrawCell: (data) => {
          if (data.section === 'body' && data.column.index === 5) {
            const item = lapRhk[data.row.index];
            const photos = getRealisasiPhotos(item);
            if (photos.length) {
              drawMultiPhotosInCell(
                doc,
                photos,
                data.cell.x,
                data.cell.y,
                data.cell.width,
                data.cell.height,
              );
            }
          }
        },
      });

      const finalY =
        ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20) +
        10;
      drawUserSignature(doc, currentUser, settings, todayStr, margin, widthMm, heightMm, finalY);
    });
  }

  // Dedicated Final Attachment Pages AFTER all daily reports are compiled
  const legacyExcelAttachments: AnalyzedAttachment[] = [];
  rhkToRender.forEach((rhkObj) => {
    if (rhkObj.Analisis_Excel_JSON) {
      try {
        const parsed = JSON.parse(rhkObj.Analisis_Excel_JSON) as ExcelAnalysisData;
        legacyExcelAttachments.push({
          ID_Lampiran: `LEGACY-${rhkObj.ID_RHK}`,
          ID_User: currentUser.ID_User,
          ID_RHK: rhkObj.ID_RHK,
          Tanggal: selectedDate || getLocalTodayIso(),
          File_Name: parsed.fileName,
          File_Type: 'excel',
          Mime_Type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          Ringkasan_Akademis: parsed.insight,
          Temuan_Utama: parsed.numericStats.map(
            (n) =>
              `${n.kolom}: Total ${n.total.toLocaleString('id-ID')}, Rerata ${n.rataRata.toLocaleString('id-ID')} (${n.minimum}-${n.maksimum})`,
          ),
          Rekomendasi: 'Data kuantitatif telah diintegrasikan sebagai bahan evaluasi pencapaian kinerja RHK terkait.',
          Excel_Data: parsed,
          Created_At: new Date().toISOString(),
        });
      } catch {
        // ignore invalid legacy JSON
      }
    }
  });

  const allEndAttachments = [...attachments, ...legacyExcelAttachments];

  if (allEndAttachments.length > 0) {
    doc.addPage();
    let ay = margin;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      'LAMPIRAN ANALISIS DATA DUKUNG & DOKUMEN PENDUKUNG',
      headerCenterX,
      ay,
      { align: 'center' },
    );
    ay += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Disusun sebagai bagian akhir terintegrasi setelah rekapitulasi laporan harian (${allEndAttachments.length} berkas teranalisis)`,
      headerCenterX,
      ay,
      { align: 'center' },
    );
    ay += 5;

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.line(margin, ay, widthMm - margin, ay);
    ay += 7;

    allEndAttachments.forEach((att, attIdx) => {
      if (ay + 55 > heightMm - margin) {
        doc.addPage();
        ay = margin;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${attIdx + 1}. [${att.File_Type.toUpperCase()}] ${att.File_Name}`,
        margin,
        ay,
      );
      ay += 4.5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(`Tanggal Berkas: ${formatTanggalIndoShort(att.Tanggal)}`, margin, ay);
      ay += 5;

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.text('Analisis Deskriptif Akademis:', margin, ay);
      ay += 4;

      doc.setFont('helvetica', 'normal');
      const summaryLines = doc.splitTextToSize(att.Ringkasan_Akademis || '-', contentWidth) as string[];
      doc.text(summaryLines, margin, ay);
      ay += summaryLines.length * 4 + 3;

      if (att.Temuan_Utama?.length) {
        doc.setFont('helvetica', 'bold');
        doc.text('Temuan Utama:', margin, ay);
        ay += 4;
        doc.setFont('helvetica', 'normal');
        att.Temuan_Utama.forEach((point) => {
          const pLines = doc.splitTextToSize(`• ${point}`, contentWidth - 4) as string[];
          if (ay + pLines.length * 4 > heightMm - margin) {
            doc.addPage();
            ay = margin;
          }
          doc.text(pLines, margin + 2, ay);
          ay += pLines.length * 4 + 1;
        });
        ay += 2;
      }

      if (att.Rekomendasi) {
        doc.setFont('helvetica', 'bold');
        doc.text('Kesimpulan & Rekomendasi:', margin, ay);
        ay += 4;
        doc.setFont('helvetica', 'normal');
        const recLines = doc.splitTextToSize(att.Rekomendasi, contentWidth) as string[];
        if (ay + recLines.length * 4 > heightMm - margin) {
          doc.addPage();
          ay = margin;
        }
        doc.text(recLines, margin, ay);
        ay += recLines.length * 4 + 4;
      }

      if (att.File_Type === 'image' && att.Preview_Data_URL?.startsWith('data:image/')) {
        if (ay + 46 > heightMm - margin) {
          doc.addPage();
          ay = margin;
        }
        addImageFitBox(doc, att.Preview_Data_URL, margin, ay, 60, 42);
        ay += 45;
      }

      if (att.Excel_Data?.numericStats?.length) {
        const statBody = att.Excel_Data.numericStats.map((n) => [
          n.kolom,
          n.total.toLocaleString('id-ID'),
          n.rataRata.toLocaleString('id-ID'),
          String(n.minimum),
          String(n.maksimum),
        ]);
        autoTable(doc, {
          startY: ay,
          margin: { left: margin, right: margin, top: margin, bottom: margin },
          head: [['Variabel / Kolom', 'Total Akumulasi', 'Rata-Rata', 'Nilai Min', 'Nilai Maks']],
          body: statBody,
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 8,
            textColor: [15, 23, 42],
            lineColor: [15, 23, 42],
            lineWidth: 0.25,
          },
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [15, 23, 42],
            fontStyle: 'bold',
          },
        });
        ay =
          ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? ay + 18) +
          8;
      } else {
        ay += 4;
      }
    });
  }

  const safeFileBase = (
    customFileName || `Laporan_Lengkap_EKinerja_${currentUser.NIP}`
  )
    .replace(/[^\w\s,-]/g, '')
    .replace(/[.\s]+$/, '')
    .trim();
  const fileName = `${safeFileBase}.pdf`;
  return { doc, fileName };
}

export function buildEkinerjaPdfBlob(params: PdfExportParams): { blob: Blob; fileName: string } {
  const { doc, fileName } = buildEkinerjaPdfDoc(params);
  return {
    blob: doc.output('blob'),
    fileName,
  };
}

export function downloadEkinerjaPdf(params: PdfExportParams): void {
  const { doc, fileName } = buildEkinerjaPdfDoc(params);
  doc.save(fileName);
}
