import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { InstansiSettings, OrderInvoice } from '../types/ekinerja';
import { formatRupiah, formatTanggalIndoShort } from './ekinerjaLogic';

export function exportInvoicePdf(order: OrderInvoice, settings: InstansiSettings): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const margin = 16;
  const pageWidth = 210;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  // Header Office / Instansi
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.OFFICE_CONTACT_NAME || 'Office E-Kinerja Digital', margin, y + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Telp/WA: ${settings.OFFICE_CONTACT_PHONE || '0812-3456-7890'} · Email: ${
      settings.OFFICE_CONTACT_EMAIL || 'office@ekinerja-digital.id'
    }`,
    margin,
    y + 10,
  );

  // Invoice Title on Right
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(30, 58, 138);
  doc.text('INVOICE RESMI', pageWidth - margin, y + 4, { align: 'right' });

  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(order.Nomor_Invoice, pageWidth - margin, y + 10, { align: 'right' });

  y += 16;
  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.7);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  // Status Badge Box
  const statusColor: [number, number, number] =
    order.Status_Pembayaran === 'Lunas'
      ? [21, 128, 61]
      : order.Status_Pembayaran === 'Menunggu Verifikasi'
        ? [29, 78, 216]
        : order.Status_Pembayaran === 'Dibatalkan'
          ? [185, 28, 28]
          : [180, 83, 9];

  doc.setDrawColor(...statusColor);
  doc.setLineWidth(0.5);
  doc.roundedRect(pageWidth - margin - 52, y, 52, 10, 2, 2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...statusColor);
  doc.text(order.Status_Pembayaran.toUpperCase(), pageWidth - margin - 26, y + 6.5, {
    align: 'center',
  });

  // Pemesan Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('DITAGIHKAN KEPADA:', margin, y + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Nama Pengguna : ${order.Nama_Pemesan} (@${order.Username})`, margin, y + 10);
  doc.text(`Unit Kerja    : ${order.Unit_Kerja || '-'}`, margin, y + 15);
  doc.text(`Tanggal Order : ${formatTanggalIndoShort(order.Tanggal_Order)}`, margin, y + 20);
  doc.text(`Jatuh Tempo   : ${formatTanggalIndoShort(order.Jatuh_Tempo)}`, margin, y + 25);
  if (order.Tanggal_Bayar) {
    doc.text(`Tanggal Bayar : ${formatTanggalIndoShort(order.Tanggal_Bayar)}`, margin, y + 30);
    y += 5;
  }

  y += 34;

  // Rincian Paket Table
  const bruto = Number(order.Harga_Satuan || 0) * Number(order.Durasi_Bulan || 1);
  const diskon = Math.max(0, bruto - Number(order.Total_Tagihan || 0));

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Deskripsi Layanan', 'Durasi', 'Tarif / Bulan', 'Subtotal', 'Total Tagihan']],
    body: [
      [
        `${order.Paket_Sewa}\nAktivasi & Perpanjangan Akses E-Kinerja Digital`,
        `${order.Durasi_Bulan} Bulan`,
        formatRupiah(order.Harga_Satuan),
        formatRupiah(bruto),
        formatRupiah(order.Total_Tagihan),
      ],
    ],
    foot: [
      ...(diskon > 0
        ? [['', '', '', 'Potongan Paket Hemat', `- ${formatRupiah(diskon)}`]]
        : []),
      ['', '', '', 'TOTAL YANG HARUS DIBAYAR', formatRupiah(order.Total_Tagihan)],
    ],
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, textColor: [15, 23, 42] },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const afterTableY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
  y = (afterTableY || y + 40) + 10;

  // Payment Info Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 42, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('INFORMASI PEMBAYARAN RESMI', margin + 5, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `1. Transfer Bank : ${settings.PAYMENT_BANK_NAME || 'Bank BRI / Bank Mandiri'}`,
    margin + 5,
    y + 14,
  );
  doc.text(
    `   Nomor Rekening: ${settings.PAYMENT_ACCOUNT_NUMBER || '0123-01-004567-50-8'} a.n. ${
      settings.PAYMENT_ACCOUNT_HOLDER || 'Office E-Kinerja Digital'
    }`,
    margin + 5,
    y + 19,
  );
  doc.text(
    `2. QRIS / E-Wallet: ${settings.PAYMENT_EWALLET || 'QRIS / DANA / OVO (0812-3456-7890)'}`,
    margin + 5,
    y + 25,
  );
  const noteLines = doc.splitTextToSize(
    `Catatan: ${
      settings.PAYMENT_NOTES ||
      'Cantumkan Nomor Invoice pada berita transfer dan kirimkan konfirmasi pada menu Tagihan.'
    }`,
    contentWidth - 10,
  );
  doc.text(noteLines, margin + 5, y + 32);

  y += 50;

  if (order.Metode_Bayar || order.Bukti_Catatan) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('CATATAN KONFIRMASI PEMBAYARAN:', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`Metode: ${order.Metode_Bayar || '-'}`, margin, y + 5);
    if (order.Bukti_Catatan) {
      const buktiLines = doc.splitTextToSize(`Keterangan: ${order.Bukti_Catatan}`, contentWidth);
      doc.text(buktiLines, margin, y + 10);
    }
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Dokumen tagihan ini diterbitkan secara otomatis oleh Portal E-Kinerja Digital.',
    margin,
    280,
  );

  doc.save(`${order.Nomor_Invoice}.pdf`);
}
