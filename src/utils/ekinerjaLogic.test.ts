import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonthsToIsoDate,
  aggregateMonthlyCounts,
  analyzeTabularRows,
  analyzeUnrealizedRhks,
  buildBriefNarrative,
  buildBulkRealisasiPayloads,
  buildConsolidatedRhkReport,
  buildDailyReportHistory,
  buildDatabaseSyncSummary,
  buildEditableScheduleFromRealisasi,
  buildFallbackNarrative,
  buildMergedSettingsDriveLinks,
  buildProgressiveCameraConstraints,
  buildRealisasiPhotoFields,
  buildRhkAiCatalog,
  buildRhkExportRows,
  buildScopedUserBackupPayload,
  calculatePackageInvoicePricing,
  canAccessMenu,
  checkAccountSubscriptionStatus,
  classifySupabaseSchemaColumnError,
  classifySupabaseWriteProbeError,
  computeDailyWorkSummary,
  computeDueDateIso,
  computeEndTime,
  computeRhkProgress,
  determineShift,
  expandBulkTargetDates,
  extractExcelContextForRhk,
  extractGoogleDriveFolderId,
  extractUserScopedSettings,
  formatFinalReportTitle,
  formatGeminiFriendlyError,
  formatPeriodeBulanTahun,
  formatRupiah,
  formatTanggalIndoShort,
  formatTimeRangeDot,
  generateInvoiceNumber,
  getEffectiveUserDriveLinks,
  getEffectiveUserSettings,
  getFirstAllowedTab,
  getLocalTodayIso,
  getPaperDimensionsMm,
  getRealisasiPhotos,
  getShiftDefaultStartTime,
  isSessionIdleExpired,
  maskSupabaseHost,
  matchBestRhk,
  MENU_PERMISSION_OPTIONS,
  mergeImportedRhkList,
  mergeServerUserPreservingPending,
  normalizeGoogleDriveLink,
  parseAiMatchBulkResponse,
  parseAiMatchSingleResponse,
  parseBackupJsonSafely,
  parseDurationMinutesFromRange,
  parseImportedRhkEntries,
  parseTimeAndDurationFromAi,
  prepareSupabaseUserRows,
  resolveMatchedRhkId,
  resolveNextActivitySchedule,
  sanitizeAiPlainText,
  sanitizeAllowedMenus,
  sanitizeUserSettings,
  SESSION_IDLE_TIMEOUT_MS,
  shiftIsoDateDays,
  sortRealisasiSequentially,
  summarizeUserBills,
  SUPABASE_RLS_FIX_SQL,
  SUPABASE_SCHEMA_TABLES,
} from './ekinerjaLogic';
import fs from 'node:fs';
import path from 'node:path';
import {
  ASRAMA_ACTIVITY_RECOMMENDATIONS,
  filterAsramaRecommendations,
  getRecommendationsForRhk,
} from './asramaRecommendations';
import {
  hydrateAuthUsersFromList,
  listAllUsers,
  signSessionToken,
  verifySessionToken,
} from '../db/authServer';
import vercelHandler from '../../api/index';
import { MasterRHK, RealisasiKinerja } from '../types/ekinerja';

const sampleRhk: MasterRHK[] = [
  {
    ID_RHK: 'RHK-001',
    ID_User: 'USR-002',
    Periode_Tahun: 2026,
    Jenis_RHK: 'Utama',
    Rencana_Hasil_Kerja: 'Laporan Penerapan Disiplin dan Tata Tertib Asrama',
    Rencana_Aksi: 'Inspeksi kamar, apel pembinaan, dan serah terima perangkat elektronik',
    Target_Kuantitas: 10,
    Satuan: 'Laporan',
    Analisis_Excel_JSON: '',
  },
  {
    ID_RHK: 'RHK-002',
    ID_User: 'USR-002',
    Periode_Tahun: 2026,
    Jenis_RHK: 'Utama',
    Rencana_Hasil_Kerja: 'Pendampingan Kesehatan dan Layanan UKS Siswa',
    Rencana_Aksi: 'Pemantauan kesehatan harian dan koordinasi pemeriksaan UKS',
    Target_Kuantitas: 20,
    Satuan: 'Laporan',
    Analisis_Excel_JSON: '',
  },
];

test('matchBestRhk selects the most relevant RHK by keyword overlap', () => {
  const matched = matchBestRhk('Pemeriksaan kesehatan siswa di UKS', sampleRhk);
  assert.equal(matched?.ID_RHK, 'RHK-002');

  const matchedDisiplin = matchBestRhk('Apel pembinaan tata tertib kamar asrama', sampleRhk);
  assert.equal(matchedDisiplin?.ID_RHK, 'RHK-001');
});

test('determineShift classifies Pagi (07.00-15.30), Siang (15.00-23.00), and Malam (23.00-07.00)', () => {
  assert.equal(getShiftDefaultStartTime('Pagi'), '07:00');
  assert.equal(getShiftDefaultStartTime('Siang'), '15:00');
  assert.equal(getShiftDefaultStartTime('Malam'), '23:00');
  assert.equal(determineShift('07.00 s/d 08.30'), 'Pagi');
  assert.equal(determineShift('14:45'), 'Pagi');
  assert.equal(determineShift('15:00'), 'Siang');
  assert.equal(determineShift('22:30'), 'Siang');
  assert.equal(determineShift('23:00'), 'Malam');
  assert.equal(determineShift('02:00'), 'Malam');
  assert.equal(determineShift('06:30'), 'Malam');
});

test('resolveNextActivitySchedule continues from last end time on same day and resets at start of shift on new day', () => {
  const realisasi: RealisasiKinerja[] = [
    {
      ID_Laporan: 'L1',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-12-10',
      Judul_Kegiatan: 'Kegiatan 1',
      Deskripsi_AI: 'Deskripsi',
      Kuantitas_Realisasi: 1,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '07.00 s/d 08.30',
      Shift_Kerja: 'Pagi',
      Urutan: 1,
    },
    {
      ID_Laporan: 'L2',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-12-10',
      Judul_Kegiatan: 'Kegiatan 2',
      Deskripsi_AI: 'Deskripsi',
      Kuantitas_Realisasi: 1,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '08.30 s/d 10.15',
      Shift_Kerja: 'Pagi',
      Urutan: 2,
    },
  ];

  // Same day continues from 10:15
  assert.deepEqual(
    resolveNextActivitySchedule({
      realisasiList: realisasi,
      userId: 'USR-002',
      dateIso: '2026-12-10',
    }),
    { startTime: '10:15', shift: 'Pagi', continuedFromPrevious: true },
  );

  // Explicit shift switch to Siang with no Siang entries yet starts at 15:00
  assert.deepEqual(
    resolveNextActivitySchedule({
      realisasiList: realisasi,
      userId: 'USR-002',
      dateIso: '2026-12-10',
      preferredShift: 'Siang',
    }),
    { startTime: '15:00', shift: 'Siang', continuedFromPrevious: false },
  );

  // Next day (empty) resets to beginning of shift (07:00)
  assert.deepEqual(
    resolveNextActivitySchedule({
      realisasiList: realisasi,
      userId: 'USR-002',
      dateIso: '2026-12-11',
    }),
    { startTime: '07:00', shift: 'Pagi', continuedFromPrevious: false },
  );

  // Night shift wrap-around ordering (23.00-01.00 followed by 01.00-03.30)
  const nightItems: RealisasiKinerja[] = [
    { ...realisasi[0], ID_Laporan: 'N1', Tanggal: '2026-12-12', Jam_Kegiatan: '23.00 s/d 01.00', Shift_Kerja: 'Malam' },
    { ...realisasi[1], ID_Laporan: 'N2', Tanggal: '2026-12-12', Jam_Kegiatan: '01.00 s/d 03.30', Shift_Kerja: 'Malam' },
  ];
  assert.deepEqual(
    resolveNextActivitySchedule({
      realisasiList: nightItems,
      userId: 'USR-002',
      dateIso: '2026-12-12',
    }),
    { startTime: '03:30', shift: 'Malam', continuedFromPrevious: true },
  );
});

test('computeEndTime and formatTimeRangeDot compute exact end time from start time and minutes', () => {
  assert.equal(computeEndTime('08:00', 45), '08:45');
  assert.equal(computeEndTime('08:30', 90), '10:00');
  assert.equal(computeEndTime('23:45', 30), '00:15');
  assert.equal(formatTimeRangeDot('08:00', 45), '08.00 s/d 08.45');
  assert.equal(formatTimeRangeDot('13:15', 120), '13.15 s/d 15.15');
});

test('parseTimeAndDurationFromAi and parseDurationMinutesFromRange extract durations accurately', () => {
  assert.deepEqual(parseTimeAndDurationFromAi('08.43 s/d 09.13'), {
    startTime: '08:43',
    durationMinutes: 30,
  });
  assert.equal(parseDurationMinutesFromRange('08.00 s/d 12.00'), 240);
  assert.equal(parseDurationMinutesFromRange('13.00 s/d 17.00'), 240);
});

test('computeDailyWorkSummary aggregates 8-hour work target across multiple RHKs on a day', () => {
  const realisasi: RealisasiKinerja[] = [
    {
      ID_Laporan: 'L1',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-12-10',
      Judul_Kegiatan: 'Pagi',
      Deskripsi_AI: 'Pagi',
      Kuantitas_Realisasi: 1,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '08.00 s/d 12.00',
      Shift_Kerja: 'Pagi',
    },
    {
      ID_Laporan: 'L2',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-002',
      Tanggal: '2026-12-10',
      Judul_Kegiatan: 'Siang',
      Deskripsi_AI: 'Siang',
      Kuantitas_Realisasi: 1,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '13.00 s/d 15.30',
      Shift_Kerja: 'Siang',
    },
  ];
  const summary = computeDailyWorkSummary(realisasi, 'USR-002', '2026-12-10');
  assert.equal(summary.totalMinutes, 390);
  assert.equal(summary.remainingMinutes, 90);
  assert.equal(summary.isComplete, false);
  assert.equal(summary.rhkCount, 2);
  assert.equal(summary.totalHoursText, '6 jam 30 menit');
  assert.equal(summary.remainingHoursText, '1 jam 30 menit');
});

test('sortRealisasiSequentially keeps continuous chronological order', () => {
  const list: RealisasiKinerja[] = [
    {
      ID_Laporan: 'L2',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-12-10',
      Judul_Kegiatan: 'Kedua',
      Deskripsi_AI: 'Kedua',
      Kuantitas_Realisasi: 1,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '10.00 s/d 11.00',
      Shift_Kerja: 'Pagi',
      Urutan: 2,
    },
    {
      ID_Laporan: 'L1',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-12-10',
      Judul_Kegiatan: 'Pertama',
      Deskripsi_AI: 'Pertama',
      Kuantitas_Realisasi: 1,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '08.00 s/d 09.00',
      Shift_Kerja: 'Pagi',
      Urutan: 1,
    },
  ];
  const sorted = sortRealisasiSequentially(list);
  assert.equal(sorted[0].ID_Laporan, 'L1');
  assert.equal(sorted[1].ID_Laporan, 'L2');
});

test('checkAccountSubscriptionStatus enforces expiry and preserves admin exemption', () => {
  assert.deepEqual(
    checkAccountSubscriptionStatus(
      { Role: 'Pegawai', Expires_At: '2026-12-01', Is_Active: true },
      '2026-12-10',
    ),
    { allowed: false, expired: true, disabled: false, daysRemaining: -9 },
  );
  assert.deepEqual(
    checkAccountSubscriptionStatus(
      { Role: 'Pegawai', Expires_At: '2027-01-10', Is_Active: true },
      '2026-12-10',
    ),
    { allowed: true, expired: false, disabled: false, daysRemaining: 31 },
  );
  assert.equal(addMonthsToIsoDate('2026-12-10', 1), '2027-01-10');
});

test('computeRhkProgress sums personal logged realizations', () => {
  const realisasi: RealisasiKinerja[] = [
    {
      ID_Laporan: 'L1',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-01-10',
      Judul_Kegiatan: 'Apel',
      Deskripsi_AI: 'Apel',
      Kuantitas_Realisasi: 4,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '07.00 s/d 07.45',
      Shift_Kerja: 'Pagi',
    },
    {
      ID_Laporan: 'L2',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-02-10',
      Judul_Kegiatan: 'Inspeksi',
      Deskripsi_AI: 'Inspeksi',
      Kuantitas_Realisasi: 2,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '08.00 s/d 08.30',
      Shift_Kerja: 'Pagi',
    },
  ];
  const progress = computeRhkProgress(sampleRhk[0], realisasi);
  assert.equal(progress.realized, 6);
  assert.equal(progress.target, 10);
  assert.equal(progress.percentage, 60);
});

test('aggregateMonthlyCounts totals quantities per month', () => {
  const realisasi: RealisasiKinerja[] = [
    {
      ID_Laporan: 'L1',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-03-15',
      Judul_Kegiatan: 'A',
      Deskripsi_AI: 'A',
      Kuantitas_Realisasi: 3,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '07.00 s/d 07.30',
      Shift_Kerja: 'Pagi',
    },
    {
      ID_Laporan: 'L2',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-03-20',
      Judul_Kegiatan: 'B',
      Deskripsi_AI: 'B',
      Kuantitas_Realisasi: 2,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '09.00 s/d 09.30',
      Shift_Kerja: 'Pagi',
    },
  ];
  const counts = aggregateMonthlyCounts(realisasi, 2026);
  assert.equal(counts[2], 5);
  assert.equal(counts[0], 0);
});

test('analyzeTabularRows computes numeric statistics and categorical distributions', () => {
  const rows = [
    { No: 1, Asrama: 'Putra', Skor_Disiplin: 90 },
    { No: 2, Asrama: 'Putri', Skor_Disiplin: 100 },
    { No: 3, Asrama: 'Putra', Skor_Disiplin: 80 },
  ];
  const result = analyzeTabularRows(rows, 'rekap.xlsx', 'Sheet1');
  assert.equal(result.totalRows, 3);
  assert.equal(result.numericStats.length, 1);
  assert.equal(result.numericStats[0].kolom, 'Skor_Disiplin');
  assert.equal(result.numericStats[0].total, 270);
  assert.equal(result.numericStats[0].rataRata, 90);
  assert.equal(result.categoryStats.length, 1);
  assert.match(result.insight, /rekap\.xlsx/);
});

test('formatTanggalIndoShort, formatPeriodeBulanTahun, formatFinalReportTitle, and getPaperDimensionsMm', () => {
  assert.equal(formatTanggalIndoShort('2026-12-09'), '09-12-2026');
  assert.equal(formatFinalReportTitle('RHK 1', '2026-12-10'), 'RHK 1 - Kamis, 10 Desember 2026');
  assert.equal(
    formatPeriodeBulanTahun('ALL', 2026, [{ Tanggal: '2026-12-02' }]),
    'Periode : Desember 2026',
  );
  assert.deepEqual(getPaperDimensionsMm('F4', 'portrait'), {
    widthMm: 215,
    heightMm: 330,
    cssSize: '215mm 330mm',
  });
  const narasi = buildFallbackNarrative('Apel pagi siswa', sampleRhk[0]);
  assert.match(narasi, /^Melaksanakan Apel pagi siswa/);
});

test('calculatePackageInvoicePricing, generateInvoiceNumber, computeDueDateIso, and summarizeUserBills', () => {
  const pkg3 = calculatePackageInvoicePricing(3, 50000);
  assert.equal(pkg3.subtotal, 150000);
  assert.equal(pkg3.discountPercent, 10);
  assert.equal(pkg3.totalAmount, 135000);
  assert.equal(formatRupiah(pkg3.totalAmount), 'Rp 135.000');

  assert.equal(generateInvoiceNumber('2026-12-09', 7), 'INV-20261209-0007');
  assert.equal(computeDueDateIso('2026-12-09', 3), '2026-12-12');

  const summary = summarizeUserBills([
    { Status_Pembayaran: 'Belum Dibayar', Total_Tagihan: 50000 },
    { Status_Pembayaran: 'Menunggu Verifikasi', Total_Tagihan: 135000 },
    { Status_Pembayaran: 'Lunas', Total_Tagihan: 250000 },
  ]);
  assert.equal(summary.unpaidCount, 1);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.unpaidTotal, 185000);
  assert.equal(summary.paidCount, 1);
  assert.equal(summary.paidTotal, 250000);
});

test('maskSupabaseHost, buildDatabaseSyncSummary, and parseBackupJsonSafely work accurately', () => {
  assert.equal(
    maskSupabaseHost('https://abcdefghijklm.supabase.co'),
    'https://abcdef***.supabase.co',
  );
  assert.equal(
    maskSupabaseHost('https://exampleprojectid123.supabase.co'),
    'https://exampl***.supabase.co',
  );
  assert.equal(maskSupabaseHost(''), '');

  const rows = buildDatabaseSyncSummary(
    {
      users: [{ ID_User: 'U1' }] as never[],
      rhk: sampleRhk,
      realisasi: [],
      attachments: [],
      finalizedReports: [],
      orders: [],
      messages: [],
    },
    {
      ekinerja_users: { exists: true, count: 4 },
      ekinerja_rhk: { exists: false, count: null },
    },
  );
  assert.equal(rows.length, 8);
  assert.equal(rows[0].tableName, 'ekinerja_users');
  assert.equal(rows[0].localCount, 1);
  assert.equal(rows[0].remoteCount, 4);
  assert.equal(rows[0].tableExists, true);
  assert.equal(rows[1].tableName, 'ekinerja_rhk');
  assert.equal(rows[1].localCount, 2);
  assert.equal(rows[1].tableExists, false);

  const parsed = parseBackupJsonSafely(JSON.stringify({ rhk: sampleRhk, realisasi: [] }));
  assert.equal(parsed.rhk?.length, 2);
  assert.throws(() => parseBackupJsonSafely('not json'), /tidak valid/);
  assert.throws(() => parseBackupJsonSafely('{}'), /tidak memuat data E-Kinerja/);

  assert.deepEqual(classifySupabaseWriteProbeError('42501', 'new row violates row-level security policy'), {
    writeAllowed: false,
    rlsBlocked: true,
  });
  assert.deepEqual(classifySupabaseWriteProbeError('23502', 'null value in column "nama_instansi" violates not-null constraint'), {
    writeAllowed: true,
    rlsBlocked: false,
  });
  assert.deepEqual(classifySupabaseWriteProbeError('42P01', 'relation does not exist'), {
    writeAllowed: false,
    rlsBlocked: false,
  });
});

test('buildRhkExportRows, parseImportedRhkEntries, and mergeImportedRhkList handle export/import cleanly', () => {
  const exported = buildRhkExportRows(sampleRhk);
  assert.equal(exported.length, 2);
  assert.equal(exported[0].Rencana_Hasil_Kerja, sampleRhk[0].Rencana_Hasil_Kerja);

  const importedEntries = parseImportedRhkEntries(
    [
      ...exported,
      {
        Periode_Tahun: 2026,
        Jenis_RHK: 'Tambahan',
        Rencana_Hasil_Kerja: 'Koordinasi Ekstrakurikuler Asrama',
        Rencana_Aksi: 'Membina kegiatan pramuka mingguan',
        Target_Kuantitas: 8,
        Satuan: 'Kegiatan',
      },
    ],
    'USR-002',
  );
  assert.equal(importedEntries.length, 3);

  const merged = mergeImportedRhkList(sampleRhk, 'USR-002', importedEntries, 123456);
  assert.equal(merged.updatedCount, 2);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.nextRhk.length, 3);
  assert.equal(merged.nextRhk[2].Jenis_RHK, 'Tambahan');
});

test('formatGeminiFriendlyError converts raw 503/429/403 JSON errors into clean Indonesian messages', () => {
  const err503 = new Error(
    '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}',
  );
  const parsed503 = formatGeminiFriendlyError(err503);
  assert.equal(parsed503.statusCode, 503);
  assert.equal(parsed503.isTransientOverload, true);
  assert.doesNotMatch(parsed503.userMessage, /"code":503/);
  assert.match(parsed503.userMessage, /lonjakan permintaan/i);

  const parsed429 = formatGeminiFriendlyError('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}');
  assert.equal(parsed429.statusCode, 429);
  assert.equal(parsed429.isTransientOverload, true);

  const parsed403 = formatGeminiFriendlyError('API_KEY_INVALID');
  assert.equal(parsed403.statusCode, 403);
  assert.equal(parsed403.isTransientOverload, false);
});

test('analyzeUnrealizedRhks detects zero-realization RHKs and asramaRecommendations matches Sekolah Rakyat activities', () => {
  const realisasi: RealisasiKinerja[] = [
    {
      ID_Laporan: 'L1',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-12-10',
      Judul_Kegiatan: 'Apel Pagi',
      Deskripsi_AI: 'Apel pagi',
      Kuantitas_Realisasi: 2,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '07.00 s/d 08.00',
      Shift_Kerja: 'Pagi',
    },
  ];

  const summary = analyzeUnrealizedRhks(sampleRhk, realisasi, 'USR-002', '2026-12-10');
  assert.equal(summary.totalRhk, 2);
  assert.equal(summary.zeroRealizationCount, 1);
  assert.equal(summary.incompleteCount, 2);
  assert.equal(summary.attentionItems[0].rhk.ID_RHK, 'RHK-002');
  assert.equal(summary.attentionItems[0].status, 'belum_sama_sekali');

  assert.ok(ASRAMA_ACTIVITY_RECOMMENDATIONS.length >= 20);
  const recsForUks = getRecommendationsForRhk(sampleRhk[1], 4);
  assert.equal(recsForUks.length, 4);
  const makanFiltered = filterAsramaRecommendations('ALL', 'makan sore');
  assert.ok(makanFiltered.some((r) => r.judul.toLowerCase().includes('makan')));
});

test('buildDailyReportHistory, buildConsolidatedRhkReport, and normalizeGoogleDriveLink work accurately', () => {
  const realisasi: RealisasiKinerja[] = [
    {
      ID_Laporan: 'L1',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-11-15',
      Judul_Kegiatan: 'Apel Pagi',
      Deskripsi_AI: 'Apel',
      Kuantitas_Realisasi: 3,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '07.00 s/d 11.00',
      Shift_Kerja: 'Pagi',
    },
    {
      ID_Laporan: 'L2',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-002',
      Tanggal: '2026-12-10',
      Judul_Kegiatan: 'Cek UKS',
      Deskripsi_AI: 'UKS',
      Kuantitas_Realisasi: 5,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '08.00 s/d 12.00',
      Shift_Kerja: 'Pagi',
    },
  ];

  const history = buildDailyReportHistory(
    sampleRhk,
    realisasi,
    [
      {
        ID_User: 'USR-002',
        Tanggal: '2026-12-10',
        Title: 'RHK 2 - Kamis, 10 Desember 2026',
        RHK_Label: 'RHK 2',
        Total_Menit_Kerja: 240,
        Drive_Target_Label: 'Drive Asrama Sekolah Rakyat',
        Created_At: '2026-12-10T12:00:00Z',
      },
    ],
    'USR-002',
  );
  assert.equal(history.length, 2);
  assert.equal(history[0].dateIso, '2026-12-10');
  assert.equal(history[0].isFinalized, true);
  assert.equal(history[0].driveTargetLabel, 'Drive Asrama Sekolah Rakyat');
  assert.equal(history[1].dateIso, '2026-11-15');
  assert.equal(history[1].isFinalized, false);

  const annual = buildConsolidatedRhkReport({
    rhkList: sampleRhk,
    realisasiList: realisasi,
    userId: 'USR-002',
    year: 2026,
    monthFilter: 'ALL',
  });
  assert.equal(annual.totalActivities, 2);
  assert.equal(annual.totalMinutes, 480);
  assert.equal(annual.totalHoursText, '8 jam');
  assert.equal(annual.rhkSummaries[0].periodVolume, 3);
  assert.equal(annual.rhkSummaries[1].periodVolume, 5);

  const decOnly = buildConsolidatedRhkReport({
    rhkList: sampleRhk,
    realisasiList: realisasi,
    userId: 'USR-002',
    year: 2026,
    monthFilter: '12',
  });
  assert.equal(decOnly.totalActivities, 1);
  assert.equal(decOnly.periodLabel, 'Periode : Desember 2026');

  assert.equal(
    normalizeGoogleDriveLink('drive.google.com/drive/folders/1AbCdEf'),
    'https://drive.google.com/drive/folders/1AbCdEf',
  );
  assert.throws(() => normalizeGoogleDriveLink('https://example.com/folder'), /Google Drive/);
});

test('buildProgressiveCameraConstraints & classifySupabaseSchemaColumnError work accurately', () => {
  const envChain = buildProgressiveCameraConstraints('environment');
  assert.equal(envChain.length, 3);
  assert.deepEqual(envChain[0], {
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  assert.deepEqual(envChain[2], { video: true, audio: false });

  assert.equal(classifySupabaseSchemaColumnError('PGRST204', "Could not find the 'geotag_label' column"), true);
  assert.equal(classifySupabaseSchemaColumnError('42703', 'column "drive_folder_url" does not exist'), true);
  assert.equal(classifySupabaseSchemaColumnError('42501', 'new row violates row-level security policy'), false);
});

test('SUPABASE_RLS_FIX_SQL and supabase/schema.sql include executable RLS policies and GRANTs for all 8 tables', () => {
  assert.equal(SUPABASE_SCHEMA_TABLES.length, 8);
  assert.match(SUPABASE_RLS_FIX_SQL, /GRANT USAGE ON SCHEMA public TO anon, authenticated/i);
  assert.match(SUPABASE_RLS_FIX_SQL, /CREATE POLICY/i);

  const schemaSql = fs.readFileSync(path.resolve(process.cwd(), 'supabase/schema.sql'), 'utf8');
  assert.match(schemaSql, /GRANT USAGE ON SCHEMA public TO anon, authenticated/i);

  for (const tbl of SUPABASE_SCHEMA_TABLES) {
    assert.ok(
      SUPABASE_RLS_FIX_SQL.includes(tbl.tableName),
      `SUPABASE_RLS_FIX_SQL missing table ${tbl.tableName}`,
    );
    assert.ok(
      schemaSql.includes(`CREATE POLICY`) && schemaSql.includes(`ON public.${tbl.tableName}`),
      `schema.sql missing executable RLS CREATE POLICY for ${tbl.tableName}`,
    );
  }
});

test('prepareSupabaseUserRows emits uniform non-null keys (no omitted password_hash) and resolves username collisions', () => {
  const { rows, validUserIds, idRemap } = prepareSupabaseUserRows({
    serverUsers: [
      {
        ID_User: 'USR-ADMIN-01',
        Username: 'admin',
        Nama_Lengkap: 'Administrator Office',
        NIP: '198001012010011001',
        Jabatan: 'Admin',
        Unit_Kerja: 'Office',
        Role: 'Admin',
        Is_Active: true,
        Paket_Sewa: 'Administrator',
        Nama_Penilai: '',
        NIP_Penilai: '',
        Jabatan_Penilai: '',
      },
      {
        ID_User: 'USR-002',
        Username: 'yudo',
        Nama_Lengkap: 'Yudo',
        NIP: '123',
        Jabatan: 'Wali Asrama',
        Unit_Kerja: 'Asrama',
        Role: 'Pegawai',
        Is_Active: true,
        Paket_Sewa: 'Bulanan',
        Nama_Penilai: '',
        NIP_Penilai: '',
        Jabatan_Penilai: '',
      },
    ],
    clientUsers: [
      {
        ID_User: 'USR-OLD-ADMIN',
        Username: 'Admin',
        Nama_Lengkap: 'Old Admin',
        NIP: undefined as unknown as string,
        Jabatan: undefined as unknown as string,
        Unit_Kerja: undefined as unknown as string,
        Role: 'Admin',
        Nama_Penilai: '',
        NIP_Penilai: '',
        Jabatan_Penilai: '',
      },
    ],
    remoteExisting: [
      { id_user: 'USR-ADMIN-01', username: 'admin', password_hash: 'salt:hashadmin' },
      { id_user: 'USR-002', username: 'yudo', password_hash: '' },
    ],
    getPasswordHash: (id) => (id === 'USR-ADMIN-01' ? 'salt:hashadmin' : ''),
    nowIso: '2026-12-10T00:00:00.000Z',
  });

  assert.equal(rows.length, 2);
  assert.equal(idRemap['USR-OLD-ADMIN'], 'USR-ADMIN-01');
  assert.ok(validUserIds.has('USR-ADMIN-01'));
  assert.ok(validUserIds.has('USR-002'));

  // Every row must explicitly include password_hash as a string (never undefined/omitted)
  for (const row of rows) {
    assert.equal('password_hash' in row, true);
    assert.equal(typeof row.password_hash, 'string');
    assert.equal(typeof row.nip, 'string');
    assert.equal(typeof row.jabatan, 'string');
    assert.equal(typeof row.unit_kerja, 'string');
  }
  assert.equal(rows.find((r) => r.id_user === 'USR-ADMIN-01')?.password_hash, 'salt:hashadmin');
  assert.equal(rows.find((r) => r.id_user === 'USR-002')?.password_hash, '');
});

test('hydrateAuthUsersFromList and listAllUsers deduplicate USR-002 when username changes', () => {
  hydrateAuthUsersFromList([
    {
      ID_User: 'USR-002',
      Username: 'yudo geri',
      Nama_Lengkap: 'Yudo Geri Martikar',
      NIP: '198612152026221001',
      Jabatan: 'Wali Asrama',
      Unit_Kerja: 'Sekolah Rakyat',
      Role: 'Pegawai',
      Is_Active: true,
      Paket_Sewa: 'Bulanan',
      Nama_Penilai: '',
      NIP_Penilai: '',
      Jabatan_Penilai: '',
    },
  ]);

  const users = listAllUsers();
  const usr002Matches = users.filter((u) => u.ID_User === 'USR-002');
  assert.equal(usr002Matches.length, 1);
  assert.equal(usr002Matches[0].Username, 'yudo geri');
});

test('signSessionToken and verifySessionToken issue and validate HMAC tokens across calls', () => {
  const token = signSessionToken({
    ID_User: 'USR-002',
    Username: 'yudo geri',
    Nama_Lengkap: 'Yudo Geri Martikar',
    NIP: '198612152026221001',
    Jabatan: 'Wali Asrama',
    Unit_Kerja: 'Sekolah Rakyat',
    Role: 'Pegawai',
    Is_Active: true,
    Paket_Sewa: 'Bulanan',
    Nama_Penilai: '',
    NIP_Penilai: '',
    Jabatan_Penilai: '',
  });
  const decoded = verifySessionToken(token);
  assert.deepEqual(decoded, { uid: 'USR-002', username: 'yudo geri', role: 'Pegawai' });
  assert.equal(verifySessionToken(`${token}tampered`), null);
});

test('vercel.json configures api/index rewrite, schema.sql includeFiles, and SPA fallback', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8');
  const parsed = JSON.parse(raw) as {
    buildCommand?: string;
    outputDirectory?: string;
    functions?: Record<string, { includeFiles?: string }>;
    rewrites?: Array<{ source: string; destination: string }>;
  };
  assert.equal(parsed.buildCommand, 'npm run build');
  assert.equal(parsed.outputDirectory, 'dist');
  assert.equal(parsed.functions?.['api/index.ts']?.includeFiles, 'supabase/schema.sql');
  assert.ok(
    parsed.rewrites?.some((r) => r.source === '/api/(.*)' && r.destination === '/api/index?__route=$1'),
  );
  assert.ok(parsed.rewrites?.some((r) => r.source === '/(.*)' && r.destination === '/index.html'));
});

test('Vercel api/index handler rewrites __route=health and serves JSON /api/health', async () => {
  const { PassThrough } = await import('node:stream');
  const http = await import('node:http');

  const socket = new PassThrough();
  const req = new http.IncomingMessage(socket as never);
  req.method = 'GET';
  req.url = '/api/index?__route=health';
  req.headers = { host: 'engkin.vercel.app' };

  const res = new http.ServerResponse(req);
  const chunks: Buffer[] = [];
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Vercel handler timed out')), 5000);
    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return origWrite(chunk as never, ...(rest as [never]));
    }) as typeof res.write;
    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const out = origEnd(chunk as never, ...(rest as [never]));
      clearTimeout(timer);
      resolve();
      return out;
    }) as typeof res.end;

    vercelHandler(req, res);
  });

  const bodyText = Buffer.concat(chunks).toString('utf8');
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(bodyText) as { ok?: boolean; supabaseConfigured?: boolean };
  assert.equal(body.ok, true);
  assert.equal(body.supabaseConfigured, true);
});

test('Vercel api/index handler preserves pre-parsed POST req.body for Express routes', async () => {
  const { PassThrough } = await import('node:stream');
  const http = await import('node:http');

  const socket = new PassThrough();
  const req = new http.IncomingMessage(socket as never) as InstanceType<typeof http.IncomingMessage> & {
    body?: unknown;
  };
  req.method = 'POST';
  req.url = '/api/index?__route=auth/login';
  req.headers = { host: 'engkin.vercel.app', 'content-type': 'application/json' };
  req.body = { username: 'yudo geri', password: '' };

  const res = new http.ServerResponse(req);
  const chunks: Buffer[] = [];
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Vercel POST handler timed out')), 5000);
    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return origWrite(chunk as never, ...(rest as [never]));
    }) as typeof res.write;
    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const out = origEnd(chunk as never, ...(rest as [never]));
      clearTimeout(timer);
      resolve();
      return out;
    }) as typeof res.end;

    vercelHandler(req, res);
  });

  const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
    success?: boolean;
    message?: string;
  };
  assert.equal(res.statusCode, 400);
  assert.equal(body.success, false);
  assert.match(body.message || '', /wajib diisi/i);
});

test('canAccessMenu and getFirstAllowedTab restrict Pegawai menus while Admin keeps full access', () => {
  assert.ok(MENU_PERMISSION_OPTIONS.some((m) => m.key === 'drive_config'));

  const restrictedPegawai = {
    Role: 'Pegawai' as const,
    Allowed_Menus: sanitizeAllowedMenus(['input', 'laporan']),
  };
  assert.equal(canAccessMenu(restrictedPegawai, 'input'), true);
  assert.equal(canAccessMenu(restrictedPegawai, 'laporan'), true);
  assert.equal(canAccessMenu(restrictedPegawai, 'dashboard'), false);
  assert.equal(canAccessMenu(restrictedPegawai, 'drive_config'), false);
  assert.equal(canAccessMenu(restrictedPegawai, 'admin'), false);
  assert.equal(getFirstAllowedTab(restrictedPegawai), 'input');

  const adminUser = { Role: 'Admin' as const, Allowed_Menus: [] };
  assert.equal(canAccessMenu(adminUser, 'admin'), true);
  assert.equal(canAccessMenu(adminUser, 'drive_config'), true);
  assert.equal(canAccessMenu(adminUser, 'dashboard'), true);
  assert.equal(getFirstAllowedTab(adminUser), 'admin');
});

test('getEffectiveUserDriveLinks and buildMergedSettingsDriveLinks isolate Drive links per user', () => {
  const userA = {
    ID_User: 'USR-002',
    Role: 'Pegawai' as const,
    Google_Drive_Links: [
      {
        id: 'DRV-TES',
        label: 'TES',
        folderUrl: 'https://drive.google.com/drive/folders/1MTi8U6ALxoviKjdncvMRNH_tes',
        ownerUserId: 'USR-002',
      },
    ],
    Active_Drive_Id: 'DRV-TES',
  };

  const userB = {
    ID_User: 'USR-003',
    Role: 'Pegawai' as const,
  };

  const sharedSettings = {
    GOOGLE_DRIVE_LINKS: [
      {
        id: 'DRV-TES',
        label: 'TES',
        folderUrl: 'https://drive.google.com/drive/folders/1MTi8U6ALxoviKjdncvMRNH_tes',
        ownerUserId: 'USR-002',
      },
    ],
    ACTIVE_DRIVE_ID: 'DRV-TES',
  };

  const linksA = getEffectiveUserDriveLinks(userA, sharedSettings);
  assert.equal(linksA.links.length, 1);
  assert.equal(linksA.links[0].label, 'TES');

  // User B must never see User A's Drive links
  const linksB = getEffectiveUserDriveLinks(userB, sharedSettings);
  assert.equal(linksB.links.length, 0);
  assert.equal(linksB.activeDriveId, '');

  // Saving User B's new Drive preserves User A's link in settings
  const merged = buildMergedSettingsDriveLinks(
    'USR-003',
    [
      {
        id: 'DRV-B1',
        label: 'Drive User B',
        folderUrl: 'https://drive.google.com/drive/folders/folderUserB123',
      },
    ],
    sharedSettings.GOOGLE_DRIVE_LINKS,
    false,
  );
  assert.equal(merged.length, 2);
  assert.ok(merged.some((d) => d.ownerUserId === 'USR-002' && d.label === 'TES'));
  assert.ok(merged.some((d) => d.ownerUserId === 'USR-003' && d.label === 'Drive User B'));
});

test('extractGoogleDriveFolderId parses Drive folder URLs and rejects external domains', () => {
  assert.equal(
    extractGoogleDriveFolderId('https://drive.google.com/drive/folders/1MTi8U6ALxoviKjdncvMRNH_abc?usp=sharing'),
    '1MTi8U6ALxoviKjdncvMRNH_abc',
  );
  assert.equal(
    extractGoogleDriveFolderId('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp'),
    '1AbCdEfGhIjKlMnOp',
  );
  assert.equal(extractGoogleDriveFolderId('https://drive.google.com/drive/my-drive'), 'root');
  assert.equal(extractGoogleDriveFolderId('https://example.com/folders/abc123'), null);
});

test('buildEditableScheduleFromRealisasi extracts startTime and duration from saved report range', () => {
  const sched = buildEditableScheduleFromRealisasi({
    Jam_Kegiatan: '08.00 - 09.30 WIB',
    Shift_Kerja: 'Pagi',
  });
  assert.equal(sched.startTime, '08:00');
  assert.equal(sched.durationMinutes, 90);
  assert.equal(sched.shift, 'Pagi');
});

test('getEffectiveUserSettings isolates Kop Surat, logos, paper, and geotag strictly per user', () => {
  const globalSettings = {
    NAMA_INSTANSI: 'DINAS PENDIDIKAN PUSAT (GLOBAL)',
    ALAMAT_KOP: 'Jl. Global No. 1',
    JUDUL_LAPORAN: 'LAPORAN GLOBAL',
    LOGO_KIRI_BASE64: 'data:image/png;base64,GLOBAL_LOGO_KIRI',
    LOGO_KANAN_BASE64: 'data:image/png;base64,GLOBAL_LOGO_KANAN',
    TEMPAT_TTD: 'Jakarta Pusat',
    PAPER_SIZE: 'A4' as const,
    PAPER_ORIENTATION: 'portrait' as const,
    PAPER_MARGIN_MM: 15,
    GEOTAG_LOGO_BASE64: 'data:image/png;base64,GLOBAL_GEOTAG',
    GEOTAG_LABEL: 'Label Global',
    GEOTAG_POSITION: 'bottom-left' as const,
    GEOTAG_SHOW_LOGO: true,
    GEOTAG_SHOW_COORDS: true,
    GEOTAG_SHOW_TIMESTAMP: true,
    OFFICE_CONTACT_NAME: 'Office Resmi',
    MONTHLY_PRICE_IDR: 50000,
    GOOGLE_DRIVE_LINKS: [],
    ACTIVE_DRIVE_ID: '',
  };

  const userA = {
    ID_User: 'USR-A',
    Role: 'Pegawai' as const,
    Unit_Kerja: 'Sekolah A Bandung',
    User_Settings: extractUserScopedSettings({
      ...globalSettings,
      NAMA_INSTANSI: 'KOP SURAT KHUSUS USER A',
      ALAMAT_KOP: 'Jl. User A No. 99',
      LOGO_KIRI_BASE64: 'data:image/png;base64,LOGO_A',
      PAPER_SIZE: 'F4',
      TEMPAT_TTD: 'Bandung',
    }),
  };

  const userB = {
    ID_User: 'USR-B',
    Role: 'Pegawai' as const,
    Unit_Kerja: 'Sekolah B Garut',
  };

  const effA = getEffectiveUserSettings(userA, globalSettings);
  assert.equal(effA.NAMA_INSTANSI, 'KOP SURAT KHUSUS USER A');
  assert.equal(effA.LOGO_KIRI_BASE64, 'data:image/png;base64,LOGO_A');
  assert.equal(effA.PAPER_SIZE, 'F4');
  assert.equal(effA.OFFICE_CONTACT_NAME, 'Office Resmi');

  // User B must never inherit User A's or Admin's customized Kop Surat / Logos
  const effB = getEffectiveUserSettings(userB, globalSettings);
  assert.equal(effB.NAMA_INSTANSI, 'SEKOLAH B GARUT');
  assert.equal(effB.LOGO_KIRI_BASE64, '');
  assert.equal(effB.LOGO_KANAN_BASE64, '');
  assert.equal(effB.PAPER_SIZE, 'A4');
  assert.equal(effB.GEOTAG_LABEL, 'Sekolah B Garut');
  assert.equal(effB.OFFICE_CONTACT_NAME, 'Office Resmi');

  assert.equal(sanitizeUserSettings('{"NAMA_INSTANSI":"KOP JSON"}')?.NAMA_INSTANSI, 'KOP JSON');
});

test('isSessionIdleExpired triggers after 3 minutes of inactivity and preserves active sessions before 3 minutes', () => {
  assert.equal(SESSION_IDLE_TIMEOUT_MS, 180000);
  const base = 1_700_000_000_000;
  assert.equal(isSessionIdleExpired(base, base + 179_999), false);
  assert.equal(isSessionIdleExpired(base, base + 180_000), true);
  assert.equal(isSessionIdleExpired(base, base + 240_000), true);
  assert.equal(isSessionIdleExpired(0, base + 240_000), false);
});

test('buildScopedUserBackupPayload isolates a single user backup and schema.sql defines user_settings', () => {
  const backup = buildScopedUserBackupPayload(
    {
      users: [
        {
          ID_User: 'USR-002',
          Username: 'pegawai1',
          Nama_Lengkap: 'Pegawai Satu',
          NIP: '111',
          Jabatan: 'Wali Asuh',
          Unit_Kerja: 'Unit Satu',
          Role: 'Pegawai',
          User_Settings: { NAMA_INSTANSI: 'KOP UNIT SATU' },
          Nama_Penilai: '',
          NIP_Penilai: '',
          Jabatan_Penilai: '',
        },
        {
          ID_User: 'USR-003',
          Username: 'pegawai2',
          Nama_Lengkap: 'Pegawai Dua',
          NIP: '222',
          Jabatan: 'Staf',
          Unit_Kerja: 'Unit Dua',
          Role: 'Pegawai',
          Nama_Penilai: '',
          NIP_Penilai: '',
          Jabatan_Penilai: '',
        },
      ],
      rhk: sampleRhk,
      realisasi: [],
      attachments: [
        {
          ID_Lampiran: 'ATT-1',
          ID_User: 'USR-002',
          ID_RHK: 'RHK-001',
          Tanggal: '2026-12-10',
          File_Name: 'bukti.pdf',
          File_Type: 'pdf',
          Mime_Type: 'application/pdf',
          Ringkasan_Akademis: 'Ringkasan',
          Temuan_Utama: [],
          Rekomendasi: '',
          Preview_Data_URL: 'data:application/pdf;base64,AAA',
          Created_At: '2026-12-10T00:00:00Z',
        },
        {
          ID_Lampiran: 'ATT-2',
          ID_User: 'USR-003',
          ID_RHK: 'RHK-999',
          Tanggal: '2026-12-10',
          File_Name: 'rahasia.pdf',
          File_Type: 'pdf',
          Mime_Type: 'application/pdf',
          Ringkasan_Akademis: 'Rahasia',
          Temuan_Utama: [],
          Rekomendasi: '',
          Preview_Data_URL: 'data:application/pdf;base64,BBB',
          Created_At: '2026-12-10T00:00:00Z',
        },
      ],
      finalizedReports: [],
      orders: [],
      messages: [],
      settings: {
        NAMA_INSTANSI: 'GLOBAL',
        ALAMAT_KOP: 'Alamat',
        JUDUL_LAPORAN: 'Judul',
        LOGO_KIRI_BASE64: '',
        LOGO_KANAN_BASE64: '',
        TEMPAT_TTD: 'Bandung',
        PAPER_SIZE: 'A4',
        PAPER_ORIENTATION: 'portrait',
        PAPER_MARGIN_MM: 15,
      },
    },
    'USR-002',
  );

  assert.equal(backup.users.length, 1);
  assert.equal(backup.users[0].ID_User, 'USR-002');
  assert.equal(backup.attachments.length, 1);
  assert.equal(backup.attachments[0].ID_Lampiran, 'ATT-1');
  assert.equal(backup.settings.NAMA_INSTANSI, 'KOP UNIT SATU');

  const schemaText = fs.readFileSync(path.resolve(process.cwd(), 'supabase', 'schema.sql'), 'utf8');
  assert.match(schemaText, /user_settings\s+JSONB\s+NOT NULL\s+DEFAULT/i);
  assert.match(schemaText, /ADD COLUMN IF NOT EXISTS user_settings JSONB/i);
});

test('buildBriefNarrative and buildFallbackNarrative support Deskripsi Singkat and Formal Lengkap styles', () => {
  const brief = buildBriefNarrative('Apel pagi kedisiplinan siswa', sampleRhk[0]);
  const full = buildFallbackNarrative('Apel pagi kedisiplinan siswa', sampleRhk[0], 'lengkap');
  const briefFromFallback = buildFallbackNarrative('Apel pagi kedisiplinan siswa', sampleRhk[0], 'singkat');

  assert.equal(brief, briefFromFallback);
  assert.match(brief, /^Melaksanakan Apel pagi kedisiplinan siswa/);
  assert.match(brief, /secara tertib, tepat waktu, dan terdokumentasi\.$/);
  assert.ok(brief.length < full.length, 'Brief narrative should be shorter than full formal narrative');
});

test('getRealisasiPhotos and buildRealisasiPhotoFields deduplicate and preserve multi-photo lists', () => {
  const fields = buildRealisasiPhotoFields([
    'data:image/jpeg;base64,FOTO_1',
    'data:image/jpeg;base64,FOTO_2',
    'data:image/jpeg;base64,FOTO_1',
    '   ',
    'data:image/jpeg;base64,FOTO_3',
  ]);
  assert.equal(fields.Foto_Base64_Atau_URL, 'data:image/jpeg;base64,FOTO_1');
  assert.deepEqual(fields.Foto_List, [
    'data:image/jpeg;base64,FOTO_1',
    'data:image/jpeg;base64,FOTO_2',
    'data:image/jpeg;base64,FOTO_3',
  ]);

  // Backward compatibility when Foto_List is empty or omitted on legacy rows
  assert.deepEqual(
    getRealisasiPhotos({
      Foto_Base64_Atau_URL: 'data:image/jpeg;base64,LEGACY',
    }),
    ['data:image/jpeg;base64,LEGACY'],
  );

  // Combines primary and list without duplicates
  assert.deepEqual(
    getRealisasiPhotos({
      Foto_Base64_Atau_URL: 'data:image/jpeg;base64,FOTO_1',
      Foto_List: ['data:image/jpeg;base64,FOTO_1', 'data:image/jpeg;base64,FOTO_2'],
    }),
    ['data:image/jpeg;base64,FOTO_1', 'data:image/jpeg;base64,FOTO_2'],
  );
});

test('expandBulkTargetDates supports today, past single date, custom dates, specific month, and future range', () => {
  assert.deepEqual(
    expandBulkTargetDates({ scope: 'today', todayIso: '2026-12-11' }),
    ['2026-12-11'],
  );

  assert.deepEqual(
    expandBulkTargetDates({ scope: 'single', singleDate: '2025-08-17' }),
    ['2025-08-17'],
  );

  assert.deepEqual(
    expandBulkTargetDates({
      scope: 'custom_dates',
      customDates: ['2026-12-20', '2025-11-05', '2026-12-20', 'invalid'],
    }),
    ['2025-11-05', '2026-12-20'],
  );

  // February 2026 has 28 days total and 20 weekdays
  const febFull = expandBulkTargetDates({ scope: 'month', monthYear: '2026-02', includeWeekends: true });
  const febWeekdays = expandBulkTargetDates({ scope: 'month', monthYear: '2026-02', includeWeekends: false });
  assert.equal(febFull.length, 28);
  assert.equal(febWeekdays.length, 20);
  assert.equal(febWeekdays[0], '2026-02-02'); // Monday

  // Future multi-day range excluding Saturday & Sunday
  const futureRange = expandBulkTargetDates({
    scope: 'range',
    startDate: '2027-01-01', // Friday
    endDate: '2027-01-05',   // Tuesday
    includeWeekends: false,
  });
  assert.deepEqual(futureRange, ['2027-01-01', '2027-01-04', '2027-01-05']);
});

test('buildBulkRealisasiPayloads handles inside-shift chaining, Di Luar Shift hours, brief style, and multi-photo attachments', () => {
  const existingOnDec11: RealisasiKinerja[] = [
    {
      ID_Laporan: 'LAP-EXIST',
      ID_User: 'USR-002',
      ID_RHK: 'RHK-001',
      Tanggal: '2026-12-11',
      Judul_Kegiatan: 'Apel Pagi',
      Deskripsi_AI: 'Sudah ada',
      Kuantitas_Realisasi: 1,
      Link_Bukti: '',
      Foto_Base64_Atau_URL: '',
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: '07.00 s/d 08.30',
      Shift_Kerja: 'Pagi',
    },
  ];

  const insideShiftPayloads = buildBulkRealisasiPayloads({
    userId: 'USR-002',
    dates: ['2026-12-11', '2026-12-12'],
    drafts: [
      {
        id: 'D1',
        rhkId: 'RHK-001',
        judul: 'Pembinaan Kamar Asrama',
        deskripsiStyle: 'singkat',
        deskripsi: '',
        startTime: '07:00',
        durationMinutes: 60,
        kuantitas: 1,
        linkBukti: '',
        photos: ['data:image/jpeg;base64,P1', 'data:image/jpeg;base64,P2'],
      },
      {
        id: 'D2',
        rhkId: 'RHK-002',
        judul: 'Pemeriksaan Kesehatan UKS',
        deskripsiStyle: 'lengkap',
        deskripsi: '',
        startTime: '08:00',
        durationMinutes: 45,
        kuantitas: 2,
        linkBukti: '',
        photos: [],
      },
    ],
    scheduleMode: 'shift',
    selectedShift: 'Pagi',
    rhkList: sampleRhk,
    existingRealisasi: existingOnDec11,
    autoSequencePerDate: true,
  });

  assert.equal(insideShiftPayloads.length, 4);
  // Dec 11 continues after 08:30
  assert.equal(insideShiftPayloads[0].Jam_Kegiatan, '08.30 s/d 09.30');
  assert.equal(insideShiftPayloads[0].Shift_Kerja, 'Pagi');
  assert.deepEqual(insideShiftPayloads[0].Foto_List, [
    'data:image/jpeg;base64,P1',
    'data:image/jpeg;base64,P2',
  ]);
  assert.match(insideShiftPayloads[0].Deskripsi_AI, /secara tertib, tepat waktu, dan terdokumentasi\.$/);
  assert.equal(insideShiftPayloads[1].Jam_Kegiatan, '09.30 s/d 10.15');
  assert.match(insideShiftPayloads[1].Deskripsi_AI, /instrumen pertanggungjawaban administrasi kinerja\.$/);

  // Dec 12 starts fresh at Pagi 07:00
  assert.equal(insideShiftPayloads[2].Tanggal, '2026-12-12');
  assert.equal(insideShiftPayloads[2].Jam_Kegiatan, '07.00 s/d 08.00');

  // Outside shift keeps Di Luar Shift label and free hours
  const outsideShiftPayloads = buildBulkRealisasiPayloads({
    userId: 'USR-002',
    dates: ['2026-12-11'],
    drafts: [
      {
        id: 'D3',
        rhkId: 'RHK-001',
        judul: 'Lembur Pendampingan Malam',
        deskripsiStyle: 'singkat',
        deskripsi: '',
        startTime: '19:30',
        durationMinutes: 90,
        kuantitas: 1,
        linkBukti: '',
        photos: ['data:image/jpeg;base64,LEMBUR_1', 'data:image/jpeg;base64,LEMBUR_2'],
      },
    ],
    scheduleMode: 'outside_shift',
    selectedShift: 'Di Luar Shift',
    rhkList: sampleRhk,
    existingRealisasi: existingOnDec11,
    autoSequencePerDate: false,
  });

  assert.equal(outsideShiftPayloads.length, 1);
  assert.equal(outsideShiftPayloads[0].Shift_Kerja, 'Di Luar Shift');
  assert.equal(outsideShiftPayloads[0].Jam_Kegiatan, '19.30 s/d 21.00');
  assert.equal(outsideShiftPayloads[0].Foto_List?.length, 2);

  // Schema SQL check for foto_list column
  const schemaText = fs.readFileSync(path.resolve(process.cwd(), 'supabase', 'schema.sql'), 'utf8');
  assert.match(schemaText, /foto_list\s+JSONB\s+NOT NULL\s+DEFAULT/i);
  assert.match(schemaText, /ADD COLUMN IF NOT EXISTS foto_list JSONB/i);
});

test('getLocalTodayIso and shiftIsoDateDays compute calendar dates safely without UTC midnight drift', () => {
  const sampleLocalDate = new Date(2026, 11, 14, 0, 15, 0); // Dec 14, 2026 00:15 local time
  assert.equal(getLocalTodayIso(sampleLocalDate), '2026-12-14');

  assert.equal(shiftIsoDateDays('2026-12-14', -1), '2026-12-13');
  assert.equal(shiftIsoDateDays('2026-12-14', 1), '2026-12-15');
  assert.equal(shiftIsoDateDays('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftIsoDateDays('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftIsoDateDays('invalid-date', 1), 'invalid-date');
});

test('buildRhkAiCatalog, extractExcelContextForRhk, resolveMatchedRhkId, and AI response parsers work cleanly', () => {
  const rhkWithExcel: MasterRHK[] = [
    sampleRhk[0],
    {
      ...sampleRhk[1],
      Analisis_Excel_JSON: JSON.stringify({
        fileName: 'rekap_uks_desember.xlsx',
        totalRows: 24,
        numericStats: [{ kolom: 'Kunjungan_UKS', total: 48, rataRata: 2, minimum: 1, maksimum: 5 }],
        insight: 'Total 48 layanan kesehatan siswa tercatat selama bulan Desember.',
      }),
    },
  ];

  const catalog = buildRhkAiCatalog(rhkWithExcel);
  assert.equal(catalog.length, 2);
  assert.equal(catalog[0].Nomor_RHK, 1);
  assert.match(catalog[1].Konteks_Data_Excel || '', /rekap_uks_desember\.xlsx/);
  assert.match(extractExcelContextForRhk(rhkWithExcel[1].Analisis_Excel_JSON), /Kunjungan_UKS/);

  // Ordinal IDs like "RHK 2" and case-insensitive IDs resolve cleanly
  assert.equal(resolveMatchedRhkId('RHK 2', rhkWithExcel), 'RHK-002');
  assert.equal(resolveMatchedRhkId('rhk-001', rhkWithExcel), 'RHK-001');
  assert.equal(resolveMatchedRhkId('', rhkWithExcel, 'pemeriksaan kesehatan uks siswa'), 'RHK-002');

  assert.equal(sanitizeAiPlainText('**Judul**\n# Heading\n> Kutipan'), 'Judul\nHeading\nKutipan');

  const singleParsed = parseAiMatchSingleResponse(
    `\`\`\`json
    {
      "id_rhk": "RHK-002",
      "match_score": 96,
      "alasan_pencocokan": "Kegiatan pemeriksaan kesehatan siswa selaras langsung dengan Rencana Aksi layanan UKS.",
      "judul": "**Pemeriksaan Kesehatan Harian Siswa di UKS**",
      "deskripsi": "Melaksanakan pemeriksaan kesehatan harian dan pencatatan kondisi siswa di UKS secara tertib.",
      "tanggal": "2026-12-14",
      "jam": "08.00 s/d 09.30",
      "shift": "Pagi",
      "kuantitas": 3
    }
    \`\`\``,
    rhkWithExcel,
  );
  assert.equal(singleParsed.id_rhk, 'RHK-002');
  assert.equal(singleParsed.match_score, 96);
  assert.equal(singleParsed.judul, 'Pemeriksaan Kesehatan Harian Siswa di UKS');
  assert.equal(singleParsed.tanggal, '2026-12-14');
  assert.equal(singleParsed.jam, '08.00 s/d 09.30');
  assert.equal(singleParsed.shift, 'Pagi');
  assert.equal(singleParsed.kuantitas, 3);

  const bulkParsed = parseAiMatchBulkResponse(
    JSON.stringify({
      items: [
        {
          row_id: 'BLK-2',
          id_rhk: 'RHK-002',
          match_score: 94,
          alasan_pencocokan: 'Relevan dengan pemantauan kesehatan UKS.',
          judul: 'Koordinasi Layanan UKS',
          deskripsi: 'Melaksanakan koordinasi layanan kesehatan UKS bersama petugas medis.',
        },
        {
          row_id: 'BLK-1',
          id_rhk: 'RHK-001',
          match_score: 91,
          alasan_pencocokan: 'Sesuai Rencana Aksi apel pembinaan asrama.',
          judul: 'Apel Pembinaan Kedisiplinan',
          deskripsi: 'Melaksanakan apel pembinaan kedisiplinan kamar asrama secara terstruktur.',
        },
      ],
    }),
    rhkWithExcel,
    [
      { id: 'BLK-1', judul: 'apel pagi' },
      { id: 'BLK-2', judul: 'cek uks' },
    ],
  );
  assert.equal(bulkParsed.length, 2);
  assert.equal(bulkParsed[0].row_id, 'BLK-1');
  assert.equal(bulkParsed[0].id_rhk, 'RHK-001');
  assert.equal(bulkParsed[1].row_id, 'BLK-2');
  assert.equal(bulkParsed[1].id_rhk, 'RHK-002');
});

test('non-admin accounts support zero menus, selective menu removal/addition, and never fall back to pengaturan when disabled', () => {
  const noMenuUser = {
    Role: 'Pegawai' as const,
    Allowed_Menus: sanitizeAllowedMenus([]),
  };
  assert.deepEqual(noMenuUser.Allowed_Menus, []);
  assert.equal(canAccessMenu(noMenuUser, 'pengaturan'), false);
  assert.equal(canAccessMenu(noMenuUser, 'dashboard'), false);
  assert.equal(canAccessMenu(noMenuUser, 'laporan'), false);
  assert.equal(getFirstAllowedTab(noMenuUser), 'dashboard');

  const onlyLaporanUser = {
    Role: 'Pegawai' as const,
    Allowed_Menus: sanitizeAllowedMenus(['laporan', 'drive_config']),
  };
  assert.equal(getFirstAllowedTab(onlyLaporanUser), 'laporan');
  assert.equal(canAccessMenu(onlyLaporanUser, 'laporan'), true);
  assert.equal(canAccessMenu(onlyLaporanUser, 'drive_config'), true);
  assert.equal(canAccessMenu(onlyLaporanUser, 'pengaturan'), false);
  assert.equal(canAccessMenu(onlyLaporanUser, 'input'), false);

  // Re-adding dashboard & input preserves existing menus cleanly
  const expandedUser = {
    Role: 'Pegawai' as const,
    Allowed_Menus: sanitizeAllowedMenus([...(onlyLaporanUser.Allowed_Menus || []), 'dashboard', 'input']),
  };
  assert.equal(getFirstAllowedTab(expandedUser), 'dashboard');
  assert.equal(canAccessMenu(expandedUser, 'input'), true);
  assert.equal(canAccessMenu(expandedUser, 'laporan'), true);
});

test('two admin-registered accounts keep completely independent Kop Surat, Paper, Logos, and Geotag settings', () => {
  const adminGlobalSettings = {
    NAMA_INSTANSI: 'DINAS PENDIDIKAN PUSAT ADMIN',
    ALAMAT_KOP: 'Jl. Admin Pusat No. 1',
    JUDUL_LAPORAN: 'LAPORAN PUSAT',
    LOGO_KIRI_BASE64: 'data:image/png;base64,ADMIN_KIRI',
    LOGO_KANAN_BASE64: 'data:image/png;base64,ADMIN_KANAN',
    TEMPAT_TTD: 'Jakarta',
    PAPER_SIZE: 'A4' as const,
    PAPER_ORIENTATION: 'portrait' as const,
    PAPER_MARGIN_MM: 15,
    GEOTAG_LOGO_BASE64: 'data:image/png;base64,ADMIN_GEOTAG',
    GEOTAG_LABEL: 'Admin Office',
    GEOTAG_POSITION: 'bottom-left' as const,
    GEOTAG_SHOW_LOGO: true,
    GEOTAG_SHOW_COORDS: true,
    GEOTAG_SHOW_TIMESTAMP: true,
    OFFICE_CONTACT_NAME: 'Office Resmi',
    MONTHLY_PRICE_IDR: 50000,
    GOOGLE_DRIVE_LINKS: [],
    ACTIVE_DRIVE_ID: '',
  };

  const instansiA = {
    ID_User: 'USR-REG-A',
    Role: 'Pegawai' as const,
    Unit_Kerja: 'SMA Negeri 1 Bandung',
    User_Settings: extractUserScopedSettings({
      ...adminGlobalSettings,
      NAMA_INSTANSI: 'PEMERINTAH PROVINSI JAWA BARAT\nSMA NEGERI 1 BANDUNG',
      ALAMAT_KOP: 'Jl. Ir. H. Juanda No. 93 Bandung',
      JUDUL_LAPORAN: 'LAPORAN KINERJA GURU',
      LOGO_KIRI_BASE64: 'data:image/png;base64,LOGO_SMAN1_KIRI',
      LOGO_KANAN_BASE64: 'data:image/png;base64,LOGO_SMAN1_KANAN',
      TEMPAT_TTD: 'Bandung',
      PAPER_SIZE: 'F4',
      PAPER_ORIENTATION: 'landscape',
      PAPER_MARGIN_MM: 20,
      GEOTAG_LOGO_BASE64: 'data:image/png;base64,GEO_SMAN1',
      GEOTAG_LABEL: 'SMAN 1 Bandung',
    }),
  };

  const instansiB = {
    ID_User: 'USR-REG-B',
    Role: 'Pegawai' as const,
    Unit_Kerja: 'Puskesmas Sukajadi',
    User_Settings: extractUserScopedSettings({
      ...adminGlobalSettings,
      NAMA_INSTANSI: 'DINAS KESEHATAN KOTA\nPUSKESMAS SUKAJADI',
      ALAMAT_KOP: 'Jl. Sukajadi No. 12',
      JUDUL_LAPORAN: 'LAPORAN KINERJA TENAGA MEDIS',
      LOGO_KIRI_BASE64: 'data:image/png;base64,LOGO_PKM_KIRI',
      LOGO_KANAN_BASE64: '',
      TEMPAT_TTD: 'Cimahi',
      PAPER_SIZE: 'Letter',
      PAPER_ORIENTATION: 'portrait',
      PAPER_MARGIN_MM: 10,
      GEOTAG_LOGO_BASE64: 'data:image/png;base64,GEO_PKM',
      GEOTAG_LABEL: 'Puskesmas Sukajadi',
    }),
  };

  const effA = getEffectiveUserSettings(instansiA, adminGlobalSettings);
  const effB = getEffectiveUserSettings(instansiB, adminGlobalSettings);

  assert.equal(effA.NAMA_INSTANSI, 'PEMERINTAH PROVINSI JAWA BARAT\nSMA NEGERI 1 BANDUNG');
  assert.equal(effA.PAPER_SIZE, 'F4');
  assert.equal(effA.PAPER_ORIENTATION, 'landscape');
  assert.equal(effA.LOGO_KIRI_BASE64, 'data:image/png;base64,LOGO_SMAN1_KIRI');
  assert.equal(effA.LOGO_KANAN_BASE64, 'data:image/png;base64,LOGO_SMAN1_KANAN');
  assert.equal(effA.GEOTAG_LOGO_BASE64, 'data:image/png;base64,GEO_SMAN1');

  assert.equal(effB.NAMA_INSTANSI, 'DINAS KESEHATAN KOTA\nPUSKESMAS SUKAJADI');
  assert.equal(effB.PAPER_SIZE, 'Letter');
  assert.equal(effB.PAPER_ORIENTATION, 'portrait');
  assert.equal(effB.LOGO_KIRI_BASE64, 'data:image/png;base64,LOGO_PKM_KIRI');
  assert.equal(effB.LOGO_KANAN_BASE64, '');
  assert.equal(effB.GEOTAG_LOGO_BASE64, 'data:image/png;base64,GEO_PKM');
});

test('prepareSupabaseUserRows with actorUserId preserves other users authoritative Kop Surat and profile', () => {
  const { rows } = prepareSupabaseUserRows({
    actorUserId: 'USR-ADMIN-01',
    serverUsers: [
      {
        ID_User: 'USR-ADMIN-01',
        Username: 'admin',
        Nama_Lengkap: 'Admin Lama',
        NIP: '100',
        Jabatan: 'Admin',
        Unit_Kerja: 'Kantor Pusat',
        Role: 'Admin',
        Is_Active: true,
        Nama_Penilai: '',
        NIP_Penilai: '',
        Jabatan_Penilai: '',
      },
      {
        ID_User: 'USR-002',
        Username: 'pegawai_a',
        Nama_Lengkap: 'Pegawai Instansi Mandiri',
        NIP: '199001012020011001',
        Jabatan: 'Guru Ahli',
        Unit_Kerja: 'SMA Negeri 2 Cimahi',
        Role: 'Pegawai',
        Is_Active: true,
        Allowed_Menus: ['dashboard', 'laporan'],
        User_Settings: {
          NAMA_INSTANSI: 'SMA NEGERI 2 CIMAHI',
          LOGO_KIRI_BASE64: 'data:image/png;base64,LOGO_SMAN2',
          PAPER_SIZE: 'F4',
        },
        Google_Drive_Links: [
          { id: 'DRV-2', label: 'Drive SMAN 2', folderUrl: 'https://drive.google.com/drive/folders/sman2folder', ownerUserId: 'USR-002' },
        ],
        Active_Drive_Id: 'DRV-2',
        Nama_Penilai: '',
        NIP_Penilai: '',
        Jabatan_Penilai: '',
      },
    ],
    clientUsers: [
      {
        ID_User: 'USR-ADMIN-01',
        Username: 'admin',
        Nama_Lengkap: 'Admin Baru',
        NIP: '100',
        Jabatan: 'Admin',
        Unit_Kerja: 'Kantor Pusat Updated',
        Role: 'Admin',
        User_Settings: { NAMA_INSTANSI: 'PUSAT BARU' },
        Nama_Penilai: '',
        NIP_Penilai: '',
        Jabatan_Penilai: '',
      },
      {
        ID_User: 'USR-002',
        Username: 'pegawai_a',
        Nama_Lengkap: 'Stale Name From Admin Cache',
        NIP: '999',
        Jabatan: 'Stale Jabatan',
        Unit_Kerja: 'Stale Unit',
        Role: 'Pegawai',
        Allowed_Menus: ['dashboard', 'input', 'laporan', 'pengaturan'],
        User_Settings: { NAMA_INSTANSI: 'STALE KOP FROM ADMIN CACHE', LOGO_KIRI_BASE64: '' },
        Google_Drive_Links: [],
        Active_Drive_Id: '',
        Nama_Penilai: '',
        NIP_Penilai: '',
        Jabatan_Penilai: '',
      },
    ],
    getPasswordHash: () => 'salt:hash',
    nowIso: '2026-12-14T00:00:00.000Z',
  });

  const adminRow = rows.find((r) => r.id_user === 'USR-ADMIN-01');
  const pegRow = rows.find((r) => r.id_user === 'USR-002');
  assert.equal(adminRow?.nama_lengkap, 'Admin Baru');
  assert.equal(adminRow?.user_settings.NAMA_INSTANSI, 'PUSAT BARU');

  // Admin's stale clientUsers must NOT overwrite Pegawai's server-authoritative Kop Surat, profile, or Allowed_Menus
  assert.equal(pegRow?.nama_lengkap, 'Pegawai Instansi Mandiri');
  assert.equal(pegRow?.unit_kerja, 'SMA Negeri 2 Cimahi');
  assert.deepEqual(pegRow?.allowed_menus, ['dashboard', 'laporan']);
  assert.equal(pegRow?.user_settings.NAMA_INSTANSI, 'SMA NEGERI 2 CIMAHI');
  assert.equal(pegRow?.user_settings.LOGO_KIRI_BASE64, 'data:image/png;base64,LOGO_SMAN2');
  assert.equal(pegRow?.user_settings.PAPER_SIZE, 'F4');
  assert.equal(pegRow?.google_drive_links.length, 1);
});

test('mergeServerUserPreservingPending keeps offline Kop Surat & Logo edits while applying server Allowed_Menus', () => {
  const serverSnapshot = {
    ID_User: 'USR-002',
    Username: 'yudo',
    Nama_Lengkap: 'Yudo Lama',
    NIP: '111',
    Jabatan: 'Wali Asrama',
    Unit_Kerja: 'Unit Lama',
    Role: 'Pegawai' as const,
    Is_Active: true,
    Allowed_Menus: ['laporan'] as ('laporan')[],
    User_Settings: {
      NAMA_INSTANSI: 'INSTANSI LAMA DI SERVER',
      LOGO_KIRI_BASE64: '',
      PAPER_SIZE: 'A4' as const,
    },
    Nama_Penilai: '',
    NIP_Penilai: '',
    Jabatan_Penilai: '',
  };

  const pendingOffline = {
    ID_User: 'USR-002',
    Nama_Lengkap: 'Yudo Offline Edited',
    NIP: '19861215',
    Jabatan: 'Wali Asrama Senior',
    Unit_Kerja: 'SMA Negeri 3 Offline',
    User_Settings: {
      NAMA_INSTANSI: 'SMA NEGERI 3 OFFLINE',
      LOGO_KIRI_BASE64: 'data:image/png;base64,OFFLINE_LOGO',
      PAPER_SIZE: 'F4' as const,
    },
    queuedAt: '2026-12-14T10:00:00.000Z',
  };

  const merged = mergeServerUserPreservingPending(serverSnapshot, pendingOffline, null);
  assert.equal(merged.Nama_Lengkap, 'Yudo Offline Edited');
  assert.equal(merged.Unit_Kerja, 'SMA Negeri 3 Offline');
  assert.equal(merged.User_Settings?.NAMA_INSTANSI, 'SMA NEGERI 3 OFFLINE');
  assert.equal(merged.User_Settings?.LOGO_KIRI_BASE64, 'data:image/png;base64,OFFLINE_LOGO');
  assert.equal(merged.User_Settings?.PAPER_SIZE, 'F4');
  // Authoritative menu limits from Admin are still enforced!
  assert.deepEqual(merged.Allowed_Menus, ['laporan']);
});

test('offline storage sync queue persists edits across failed network and flushes when online', async () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };

  const origStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const origFetch = globalThis.fetch;
  (globalThis as { localStorage?: unknown }).localStorage = mockLocalStorage;

  try {
    const storageMod = await import('../services/ekinerjaStorage');
    storageMod.setAuthToken('test-token');

    let isOffline = true;
    const calls: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      const target = String(url);
      calls.push(target);
      if (isOffline) {
        throw new Error('Failed to fetch (offline)');
      }
      if (target.includes('/api/profile/me')) {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (target.includes('/api/db/state')) {
        return new Response(
          JSON.stringify({ configured: true, saved: true, syncedAt: '2026-12-14T12:00:00Z' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const offlineUser = {
      ID_User: 'USR-002',
      Username: 'yudo',
      Nama_Lengkap: 'Yudo Offline',
      NIP: '123456',
      Jabatan: 'Wali Asrama',
      Unit_Kerja: 'Unit Offline Mandiri',
      Role: 'Pegawai' as const,
      User_Settings: {
        NAMA_INSTANSI: 'INSTANSI OFFLINE MANDIRI',
        LOGO_KIRI_BASE64: 'data:image/png;base64,OFF_KIRI',
        PAPER_SIZE: 'F4' as const,
      },
      Nama_Penilai: '',
      NIP_Penilai: '',
      Jabatan_Penilai: '',
    };

    storageMod.updateUserProfile(offlineUser);
    storageMod.queueAndSyncProfile(offlineUser);
    await new Promise((r) => setTimeout(r, 30));

    // Offline attempt failed, so pending markers MUST still be queued in localStorage!
    assert.equal(storageMod.hasPendingProfileSync('USR-002'), true);
    assert.equal(storageMod.hasPendingDatabaseSync('USR-002'), true);

    // Simulate reload where server returns stale settings while still offline/before flush
    const staleServerUpdate = {
      ...offlineUser,
      Unit_Kerja: 'STALE SERVER UNIT',
      Allowed_Menus: ['laporan'] as ('laporan')[],
      User_Settings: { NAMA_INSTANSI: 'STALE SERVER KOP', LOGO_KIRI_BASE64: '' },
    };
    const afterReconcile = storageMod.updateUserProfile(staleServerUpdate, true, true);
    const recUser = afterReconcile.users.find((u) => u.ID_User === 'USR-002');
    assert.equal(recUser?.User_Settings?.NAMA_INSTANSI, 'INSTANSI OFFLINE MANDIRI');
    assert.equal(recUser?.User_Settings?.LOGO_KIRI_BASE64, 'data:image/png;base64,OFF_KIRI');
    assert.deepEqual(recUser?.Allowed_Menus, ['laporan']);

    // Network comes back online -> flush clears pending queues and uploads changes
    isOffline = false;
    const pOk = await storageMod.flushPendingProfileSync('USR-002');
    const dbOk = await storageMod.flushPendingDatabaseSync('USR-002');
    assert.equal(pOk, true);
    assert.equal(dbOk, true);
    assert.equal(storageMod.hasPendingProfileSync('USR-002'), false);
    assert.equal(storageMod.hasPendingDatabaseSync('USR-002'), false);
    assert.ok(calls.some((c) => c.includes('/api/profile/me')));
    assert.ok(calls.some((c) => c.includes('/api/db/state')));
  } finally {
    globalThis.fetch = origFetch;
    if (origStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = origStorage;
    }
  }
});

test('updated supabase/schema.sql covers all 8 tables, full ALTER TABLE migrations, legacy foto_list backfill, and PostgREST schema reload', () => {
  const schemaText = fs.readFileSync(path.resolve(process.cwd(), 'supabase', 'schema.sql'), 'utf8');

  for (const tbl of SUPABASE_SCHEMA_TABLES) {
    assert.ok(
      new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl.tableName}\\b`, 'i').test(schemaText),
      `Missing CREATE TABLE IF NOT EXISTS for ${tbl.tableName}`,
    );
    assert.ok(
      new RegExp(`ALTER TABLE public\\.${tbl.tableName}\\b`, 'i').test(schemaText),
      `Missing idempotent ALTER TABLE migration for ${tbl.tableName}`,
    );
  }

  // Critical columns across recent updates
  const requiredFragments = [
    /ADD COLUMN IF NOT EXISTS allowed_menus JSONB/i,
    /ADD COLUMN IF NOT EXISTS google_drive_links JSONB/i,
    /ADD COLUMN IF NOT EXISTS active_drive_id TEXT/i,
    /ADD COLUMN IF NOT EXISTS user_settings JSONB/i,
    /ADD COLUMN IF NOT EXISTS analisis_excel_json TEXT/i,
    /ADD COLUMN IF NOT EXISTS foto_list JSONB/i,
    /ADD COLUMN IF NOT EXISTS id_rhk TEXT/i,
    /ADD COLUMN IF NOT EXISTS drive_target_label TEXT/i,
    /ADD COLUMN IF NOT EXISTS geotag_logo_base64 TEXT/i,
    /ADD COLUMN IF NOT EXISTS metode_bayar TEXT/i,
    /ADD COLUMN IF NOT EXISTS balasan_admin TEXT/i,
    /UPDATE public\.ekinerja_realisasi\s+SET foto_list = jsonb_build_array\(foto_base64_atau_url\)/i,
    /NOTIFY pgrst,\s*'reload schema';/i,
  ];

  for (const pattern of requiredFragments) {
    assert.match(schemaText, pattern);
  }

  assert.match(SUPABASE_RLS_FIX_SQL, /NOTIFY pgrst,\s*'reload schema';/i);
});
