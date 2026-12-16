import {
  AppMenuKey,
  AppTab,
  EkinerjaDatabase,
  ExcelAnalysisData,
  ExcelCategoryStat,
  ExcelNumericStat,
  GoogleDriveTarget,
  InstansiSettings,
  MasterRHK,
  PaperOrientation,
  PaperSize,
  RealisasiKinerja,
  ShiftKerja,
  SupabaseTableSummary,
  UserInstansiSettings,
  UserProfile,
} from '../types/ekinerja';

export function matchBestRhk(keyword: string, rhkList: MasterRHK[]): MasterRHK | null {
  if (!rhkList.length) return null;
  const words = String(keyword || '')
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 3);

  if (!words.length) return rhkList[0];

  let best: MasterRHK = rhkList[0];
  let maxScore = -1;

  for (const r of rhkList) {
    const haystack = `${r.Rencana_Hasil_Kerja} ${r.Rencana_Aksi || ''}`.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (haystack.includes(w)) score += 1;
    }
    if (score > maxScore) {
      maxScore = score;
      best = r;
    }
  }

  return best;
}

export interface ShiftDefinition {
  id: ShiftKerja;
  label: string;
  startTime: string;
  endTime: string;
}

export const SHIFT_DEFINITIONS: ShiftDefinition[] = [
  { id: 'Pagi', label: 'Pagi (07.00 - 15.30)', startTime: '07:00', endTime: '15:30' },
  { id: 'Siang', label: 'Siang (15.00 - 23.00)', startTime: '15:00', endTime: '23:00' },
  { id: 'Malam', label: 'Malam (23.00 - 07.00)', startTime: '23:00', endTime: '07:00' },
  { id: 'Di Luar Shift', label: 'Di Luar Shift (Lembur / Jam Bebas)', startTime: '16:00', endTime: '18:00' },
];

export function getShiftDefaultStartTime(shift: ShiftKerja): string {
  const found = SHIFT_DEFINITIONS.find((s) => s.id === shift);
  return found ? found.startTime : '07:00';
}

export function determineShift(jamStr: string): ShiftKerja {
  const match = String(jamStr || '').match(/(\d{1,2})[.:](\d{2})/);
  if (!match) return 'Pagi';
  const hour = parseInt(match[1], 10);
  const min = parseInt(match[2], 10);
  if (Number.isNaN(hour) || Number.isNaN(min)) return 'Pagi';
  const mins = hour * 60 + min;
  if (mins >= 7 * 60 && mins < 15 * 60) return 'Pagi';
  if (mins >= 15 * 60 && mins < 23 * 60) return 'Siang';
  return 'Malam';
}

export function computeEndTime(startTime: string, durationMinutes: number): string {
  const match = String(startTime || '').match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return '08:30';
  const startHour = parseInt(match[1], 10);
  const startMin = parseInt(match[2], 10);
  if (
    Number.isNaN(startHour) ||
    Number.isNaN(startMin) ||
    startHour < 0 ||
    startHour > 23 ||
    startMin < 0 ||
    startMin > 59
  ) {
    return '08:30';
  }
  const safeDuration = Math.max(1, Math.round(Number(durationMinutes) || 0));
  const totalMinutes = (startHour * 60 + startMin + safeDuration) % (24 * 60);
  const endHour = Math.floor(totalMinutes / 60);
  const endMin = totalMinutes % 60;
  return `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`;
}

export function formatTimeRangeDot(startTime: string, durationMinutes: number): string {
  const normalizedStart = String(startTime || '08:00').replace(':', '.');
  const endTime = computeEndTime(startTime, durationMinutes).replace(':', '.');
  const [sh = '08', sm = '00'] = normalizedStart.split('.');
  const cleanStart = `${sh.padStart(2, '0')}.${sm.padStart(2, '0')}`;
  return `${cleanStart} s/d ${endTime}`;
}

export function parseTimeAndDurationFromAi(
  jamStr: string,
): { startTime: string; durationMinutes: number } | null {
  const matches = [...String(jamStr || '').matchAll(/(\d{1,2})[.:](\d{2})/g)];
  if (!matches.length) return null;

  const startHour = Math.min(23, Math.max(0, parseInt(matches[0][1], 10)));
  const startMin = Math.min(59, Math.max(0, parseInt(matches[0][2], 10)));
  const startTime = `${String(startHour).padStart(2, '0')}:${String(startMin).padStart(2, '0')}`;

  if (matches.length >= 2) {
    const endHour = Math.min(23, Math.max(0, parseInt(matches[1][1], 10)));
    const endMin = Math.min(59, Math.max(0, parseInt(matches[1][2], 10)));
    let diff = endHour * 60 + endMin - (startHour * 60 + startMin);
    if (diff <= 0) diff += 24 * 60;
    return {
      startTime,
      durationMinutes: Math.max(5, Math.min(720, diff)),
    };
  }

  return { startTime, durationMinutes: 30 };
}

export function parseDurationMinutesFromRange(jamStr: string): number {
  const matches = [...String(jamStr || '').matchAll(/(\d{1,2})[.:](\d{2})/g)];
  if (matches.length < 2) return 0;
  const startHour = Math.min(23, Math.max(0, parseInt(matches[0][1], 10)));
  const startMin = Math.min(59, Math.max(0, parseInt(matches[0][2], 10)));
  const endHour = Math.min(23, Math.max(0, parseInt(matches[1][1], 10)));
  const endMin = Math.min(59, Math.max(0, parseInt(matches[1][2], 10)));
  let diff = endHour * 60 + endMin - (startHour * 60 + startMin);
  if (diff <= 0) diff += 24 * 60;
  return Math.max(1, Math.min(1440, diff));
}

export function extractStartMinutesOfDay(jamStr: string): number {
  const match = String(jamStr || '').match(/(\d{1,2})[.:](\d{2})/);
  if (!match) return 0;
  const h = Math.min(23, Math.max(0, parseInt(match[1], 10)));
  const m = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  return h * 60 + m;
}

export function formatMinutesToHoursText(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} menit`;
  if (mins === 0) return `${hours} jam`;
  return `${hours} jam ${mins} menit`;
}

export interface DailyWorkSummary {
  dateIso: string;
  totalMinutes: number;
  targetMinutes: number;
  remainingMinutes: number;
  progressPercent: number;
  isComplete: boolean;
  activitiesCount: number;
  rhkCount: number;
  totalHoursText: string;
  remainingHoursText: string;
}

export function computeDailyWorkSummary(
  realisasiList: RealisasiKinerja[],
  userId: string,
  dateIso: string,
  targetMinutes = 480,
): DailyWorkSummary {
  const dayItems = realisasiList.filter(
    (item) => item.ID_User === userId && item.Tanggal === dateIso,
  );

  const totalMinutes = dayItems.reduce(
    (sum, item) => sum + parseDurationMinutesFromRange(item.Jam_Kegiatan),
    0,
  );
  const rhkCount = new Set(dayItems.map((i) => i.ID_RHK)).size;
  const remainingMinutes = Math.max(0, targetMinutes - totalMinutes);
  const progressPercent = Math.min(100, Math.round((totalMinutes / Math.max(1, targetMinutes)) * 100));

  return {
    dateIso,
    totalMinutes,
    targetMinutes,
    remainingMinutes,
    progressPercent,
    isComplete: totalMinutes >= targetMinutes,
    activitiesCount: dayItems.length,
    rhkCount,
    totalHoursText: formatMinutesToHoursText(totalMinutes),
    remainingHoursText: formatMinutesToHoursText(remainingMinutes),
  };
}

function extractChronologicalMinutes(item: Pick<RealisasiKinerja, 'Jam_Kegiatan' | 'Shift_Kerja'>): number {
  const mins = extractStartMinutesOfDay(item.Jam_Kegiatan);
  if (item.Shift_Kerja === 'Malam' && mins < 7 * 60) {
    return mins + 24 * 60;
  }
  return mins;
}

export function sortRealisasiSequentially(list: RealisasiKinerja[]): RealisasiKinerja[] {
  return [...list].sort((a, b) => {
    const dateCmp = String(a.Tanggal || '').localeCompare(String(b.Tanggal || ''));
    if (dateCmp !== 0) return dateCmp;

    const startA = extractChronologicalMinutes(a);
    const startB = extractChronologicalMinutes(b);
    if (startA !== startB) return startA - startB;

    const orderA = Number(a.Urutan ?? Number.MAX_SAFE_INTEGER);
    const orderB = Number(b.Urutan ?? Number.MAX_SAFE_INTEGER);
    if (orderA !== orderB) return orderA - orderB;

    const createdCmp = String(a.Created_At || '').localeCompare(String(b.Created_At || ''));
    if (createdCmp !== 0) return createdCmp;

    return String(a.ID_Laporan || '').localeCompare(String(b.ID_Laporan || ''));
  });
}

export function getLastEndTimeForDate(
  realisasiList: RealisasiKinerja[],
  userId: string,
  dateIso: string,
  shiftFilter?: ShiftKerja,
): string | null {
  const dayItems = sortRealisasiSequentially(
    realisasiList.filter(
      (item) =>
        item.ID_User === userId &&
        item.Tanggal === dateIso &&
        (!shiftFilter || item.Shift_Kerja === shiftFilter),
    ),
  );
  if (!dayItems.length) return null;
  const last = dayItems[dayItems.length - 1];
  const matches = [...String(last.Jam_Kegiatan || '').matchAll(/(\d{1,2})[.:](\d{2})/g)];
  if (matches.length >= 2) {
    const h = String(parseInt(matches[1][1], 10)).padStart(2, '0');
    const m = String(parseInt(matches[1][2], 10)).padStart(2, '0');
    return `${h}:${m}`;
  }
  return null;
}

export function resolveNextActivitySchedule(params: {
  realisasiList: RealisasiKinerja[];
  userId: string;
  dateIso: string;
  preferredShift?: ShiftKerja;
  fallbackShift?: ShiftKerja;
}): { startTime: string; shift: ShiftKerja; continuedFromPrevious: boolean } {
  const { realisasiList, userId, dateIso, preferredShift, fallbackShift = 'Pagi' } = params;

  if (preferredShift) {
    const shiftEnd = getLastEndTimeForDate(realisasiList, userId, dateIso, preferredShift);
    if (shiftEnd) {
      return { startTime: shiftEnd, shift: preferredShift, continuedFromPrevious: true };
    }
    return {
      startTime: getShiftDefaultStartTime(preferredShift),
      shift: preferredShift,
      continuedFromPrevious: false,
    };
  }

  const dayItems = sortRealisasiSequentially(
    realisasiList.filter((item) => item.ID_User === userId && item.Tanggal === dateIso),
  );
  if (dayItems.length > 0) {
    const last = dayItems[dayItems.length - 1];
    const lastEnd = getLastEndTimeForDate(realisasiList, userId, dateIso);
    if (lastEnd) {
      const [hStr = '7', mStr = '0'] = lastEnd.split(':');
      const endMins = parseInt(hStr, 10) * 60 + parseInt(mStr, 10);
      let nextShift = determineShift(lastEnd);
      if (last.Shift_Kerja === 'Pagi' && endMins >= 7 * 60 && endMins < 15 * 60 + 30) {
        nextShift = 'Pagi';
      } else if (last.Shift_Kerja === 'Siang' && endMins >= 15 * 60 && endMins < 23 * 60) {
        nextShift = 'Siang';
      } else if (last.Shift_Kerja === 'Malam' && (endMins >= 23 * 60 || endMins < 7 * 60)) {
        nextShift = 'Malam';
      }
      return { startTime: lastEnd, shift: nextShift, continuedFromPrevious: true };
    }
  }

  return {
    startTime: getShiftDefaultStartTime(fallbackShift),
    shift: fallbackShift,
    continuedFromPrevious: false,
  };
}

export function checkAccountSubscriptionStatus(
  user: Pick<UserProfile, 'Expires_At' | 'Is_Active' | 'Role'>,
  referenceDateIso = new Date().toISOString().slice(0, 10),
): { allowed: boolean; expired: boolean; disabled: boolean; daysRemaining: number | null } {
  if (user.Role === 'Admin') {
    return { allowed: true, expired: false, disabled: false, daysRemaining: null };
  }
  const disabled = user.Is_Active === false;
  if (!user.Expires_At) {
    return { allowed: !disabled, expired: false, disabled, daysRemaining: null };
  }
  const refMs = new Date(`${referenceDateIso}T00:00:00Z`).getTime();
  const expMs = new Date(`${user.Expires_At}T00:00:00Z`).getTime();
  if (Number.isNaN(refMs) || Number.isNaN(expMs)) {
    return { allowed: !disabled, expired: false, disabled, daysRemaining: null };
  }
  const diffDays = Math.floor((expMs - refMs) / (24 * 60 * 60 * 1000));
  const expired = diffDays < 0;
  return {
    allowed: !disabled && !expired,
    expired,
    disabled,
    daysRemaining: diffDays,
  };
}

export function addMonthsToIsoDate(baseIso: string, months: number): string {
  const parts = String(baseIso || '').split('-').map((n) => parseInt(n, 10));
  const baseDate =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
      : new Date();
  const target = new Date(
    Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + months, baseDate.getUTCDate()),
  );
  return target.toISOString().slice(0, 10);
}

export function computeRhkProgress(
  rhk: MasterRHK,
  realisasiList: RealisasiKinerja[],
): { realized: number; target: number; percentage: number } {
  const realized = realisasiList
    .filter((l) => l.ID_RHK === rhk.ID_RHK)
    .reduce((acc, cur) => acc + Number(cur.Kuantitas_Realisasi || 0), 0);

  const target = Math.max(1, Number(rhk.Target_Kuantitas || 1));
  const percentage = Math.min(100, Math.round((realized / target) * 100));

  return { realized, target, percentage };
}

export function aggregateMonthlyCounts(
  realisasiList: RealisasiKinerja[],
  yearFilter?: number,
): number[] {
  const counts = new Array<number>(12).fill(0);
  for (const item of realisasiList) {
    if (!item.Tanggal) continue;
    const parts = String(item.Tanggal).split('-');
    if (parts.length < 2) continue;
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    if (yearFilter && y !== yearFilter) continue;
    if (m >= 0 && m < 12) {
      counts[m] += Number(item.Kuantitas_Realisasi || 1);
    }
  }
  return counts;
}

export function formatTanggalIndoShort(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

const INDO_MONTH_NAMES: Record<string, string> = {
  '01': 'Januari',
  '02': 'Februari',
  '03': 'Maret',
  '04': 'April',
  '05': 'Mei',
  '06': 'Juni',
  '07': 'Juli',
  '08': 'Agustus',
  '09': 'September',
  '10': 'Oktober',
  '11': 'November',
  '12': 'Desember',
};

const INDO_WEEKDAYS = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export function formatFinalReportTitle(rhkLabel: string, isoDate: string): string {
  const parts = String(isoDate || '').split('-').map((p) => parseInt(p, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return `${rhkLabel} - ${isoDate}`;
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const weekday = INDO_WEEKDAYS[dt.getUTCDay()] || 'Hari';
  const monthKey = String(parts[1]).padStart(2, '0');
  const monthName = INDO_MONTH_NAMES[monthKey] || monthKey;
  return `${rhkLabel} - ${weekday}, ${parts[2]} ${monthName} ${parts[0]}`;
}

export function formatPeriodeBulanTahun(
  filterBulan: string,
  periodeTahun: number,
  lapRhk: Pick<RealisasiKinerja, 'Tanggal'>[],
  fallbackMonth?: string,
): string {
  if (filterBulan !== 'ALL') {
    const label = INDO_MONTH_NAMES[filterBulan] || filterBulan;
    return `Periode : ${label} ${periodeTahun}`;
  }

  const months = Array.from(
    new Set(
      lapRhk
        .map((item) => String(item.Tanggal || '').split('-')[1])
        .filter((m): m is string => Boolean(m && INDO_MONTH_NAMES[m])),
    ),
  ).sort();

  if (months.length === 1) {
    return `Periode : ${INDO_MONTH_NAMES[months[0]]} ${periodeTahun}`;
  }

  if (months.length > 1) {
    const first = INDO_MONTH_NAMES[months[0]];
    const last = INDO_MONTH_NAMES[months[months.length - 1]];
    return `Periode : ${first} - ${last} ${periodeTahun}`;
  }

  const currentMonthKey =
    fallbackMonth && INDO_MONTH_NAMES[fallbackMonth]
      ? fallbackMonth
      : String(new Date().getMonth() + 1).padStart(2, '0');
  return `Periode : ${INDO_MONTH_NAMES[currentMonthKey]} ${periodeTahun}`;
}

export function getPaperDimensionsMm(
  size: PaperSize = 'A4',
  orientation: PaperOrientation = 'portrait',
): { widthMm: number; heightMm: number; cssSize: string } {
  const base =
    size === 'F4'
      ? { w: 215, h: 330, label: '215mm 330mm' }
      : size === 'Letter'
        ? { w: 215.9, h: 279.4, label: 'letter' }
        : { w: 210, h: 297, label: 'A4' };

  if (orientation === 'landscape') {
    return {
      widthMm: base.h,
      heightMm: base.w,
      cssSize: size === 'F4' ? '330mm 215mm' : `${base.label} landscape`,
    };
  }

  return {
    widthMm: base.w,
    heightMm: base.h,
    cssSize: size === 'F4' ? '215mm 330mm' : `${base.label} portrait`,
  };
}

export type DescriptionStyle = 'singkat' | 'lengkap';

export function buildBriefNarrative(
  keyword: string,
  matchedRhk?: MasterRHK | null,
): string {
  const cleanKeyword = String(keyword || '').trim() || 'kegiatan kedinasan';
  const cleanAction = matchedRhk?.Rencana_Aksi
    ? matchedRhk.Rencana_Aksi.trim().replace(/\.$/, '')
    : '';
  const suffix = cleanAction
    ? ` (${cleanAction.charAt(0).toLowerCase()}${cleanAction.slice(1)})`
    : '';
  return `Melaksanakan ${cleanKeyword}${suffix} secara tertib, tepat waktu, dan terdokumentasi.`;
}

export function buildFallbackNarrative(
  keyword: string,
  matchedRhk: MasterRHK | null,
  style: DescriptionStyle = 'lengkap',
): string {
  if (style === 'singkat') {
    return buildBriefNarrative(keyword, matchedRhk);
  }
  const cleanKeyword = String(keyword || '').trim() || 'kegiatan kedinasan';
  const aksiInfo =
    matchedRhk && matchedRhk.Rencana_Aksi
      ? ` dengan mengacu pada rencana aksi ${matchedRhk.Rencana_Aksi.toLowerCase()}`
      : '';
  return `Melaksanakan ${cleanKeyword}${aksiInfo} secara sistematis, terukur, dan akuntabel sesuai standar operasional prosedur serta mendokumentasikan capaian pelaksanaannya sebagai instrumen pertanggungjawaban administrasi kinerja.`;
}

export function analyzeTabularRows(
  jsonRows: Record<string, unknown>[],
  fileName: string,
  sheetName: string,
): ExcelAnalysisData {
  if (!jsonRows.length) {
    throw new Error('Berkas Excel kosong atau tidak memiliki baris data.');
  }

  const headers = Object.keys(jsonRows[0]);
  const totalRows = jsonRows.length;
  const numericStats: ExcelNumericStat[] = [];
  const categoryStats: ExcelCategoryStat[] = [];

  for (const col of headers) {
    const isIdOrNo = /^(no|nomor|id|nip|nik|tahun)$/i.test(col.trim());
    if (isIdOrNo) continue;

    const values = jsonRows
      .map((r) => r[col])
      .filter((v) => v !== '' && v !== null && v !== undefined);

    const nums = values
      .map((v) => Number(String(v).replace(/,/g, '')))
      .filter((n) => !Number.isNaN(n));

    if (nums.length >= Math.max(1, Math.floor(values.length * 0.6))) {
      const sum = nums.reduce((a, b) => a + b, 0);
      const avg = sum / nums.length;
      const max = Math.max(...nums);
      const min = Math.min(...nums);
      numericStats.push({
        kolom: col,
        total: Number(sum.toFixed(2)),
        rataRata: Number(avg.toFixed(2)),
        maksimum: max,
        minimum: min,
      });
    } else if (values.length > 0 && values.length <= 500) {
      const freq: Record<string, number> = {};
      for (const v of values) {
        const key = String(v).trim();
        freq[key] = (freq[key] || 0) + 1;
      }
      const uniqueKeys = Object.keys(freq);
      if (uniqueKeys.length >= 2 && uniqueKeys.length <= 15) {
        const breakdown = uniqueKeys
          .sort((a, b) => freq[b] - freq[a])
          .slice(0, 5)
          .map((k) => `${k}: ${freq[k]} (${Math.round((freq[k] / values.length) * 100)}%)`)
          .join(', ');
        categoryStats.push({ kolom: col, ringkasan: breakdown });
      }
    }
  }

  const insightParts: string[] = [
    `Berdasarkan analisis data pada berkas "${fileName}" (Sheet: ${sheetName}), teridentifikasi sebanyak ${totalRows} entri data dengan ${headers.length} variabel indikator (${headers.join(', ')}).`,
  ];

  if (numericStats.length) {
    const topNum = numericStats
      .map(
        (n) =>
          `variabel "${n.kolom}" mencatatkan akumulasi sebesar ${n.total.toLocaleString('id-ID')} dengan rerata ${n.rataRata.toLocaleString('id-ID')} (rentang ${n.minimum} s/d ${n.maksimum})`,
      )
      .join('; ');
    insightParts.push(`Evaluasi kuantitatif menunjukkan bahwa ${topNum}.`);
  }

  if (categoryStats.length) {
    const topCat = categoryStats
      .slice(0, 2)
      .map((c) => `distribusi kategori "${c.kolom}" mencakup ${c.ringkasan}`)
      .join('; ');
    insightParts.push(`Secara deskriptif-kategorikal, ${topCat}.`);
  }

  const sanitizedSamples = jsonRows.slice(0, 15).map((row) => {
    const out: Record<string, string | number> = {};
    for (const h of headers) {
      const val = row[h];
      out[h] = typeof val === 'number' ? val : String(val ?? '');
    }
    return out;
  });

  return {
    fileName,
    sheetName,
    analyzedAt: new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    totalRows,
    headers,
    numericStats,
    categoryStats,
    insight: insightParts.join(' '),
    sampleRows: sanitizedSamples,
  };
}

export interface RentalPackageOption {
  months: number;
  label: string;
  discountPercent: number;
}

export const RENTAL_PACKAGES: RentalPackageOption[] = [
  { months: 1, label: 'Paket Bulanan (1 Bulan)', discountPercent: 0 },
  { months: 3, label: 'Paket Triwulan (3 Bulan)', discountPercent: 10 },
  { months: 6, label: 'Paket Semester (6 Bulan)', discountPercent: 15 },
  { months: 12, label: 'Paket Tahunan (12 Bulan)', discountPercent: 25 },
];

export function calculatePackageInvoicePricing(
  durationMonths: number,
  monthlyPriceIdr = 50000,
): {
  durationMonths: number;
  packageLabel: string;
  monthlyRate: number;
  discountPercent: number;
  subtotal: number;
  totalAmount: number;
} {
  const safeMonthly = Math.max(1000, Math.round(Number(monthlyPriceIdr) || 50000));
  const pkg = RENTAL_PACKAGES.find((p) => p.months === durationMonths);
  const safeMonths = pkg ? pkg.months : Math.max(1, Math.min(24, Math.round(durationMonths || 1)));
  const discountPercent = pkg ? pkg.discountPercent : 0;
  const subtotal = safeMonthly * safeMonths;
  const totalAmount = Math.round(subtotal * ((100 - discountPercent) / 100));
  return {
    durationMonths: safeMonths,
    packageLabel: pkg ? pkg.label : `Paket Sewa (${safeMonths} Bulan)`,
    monthlyRate: safeMonthly,
    discountPercent,
    subtotal,
    totalAmount,
  };
}

export function formatRupiah(amount: number): string {
  const safe = Math.round(Number(amount) || 0);
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function generateInvoiceNumber(dateIso: string, sequenceSeed: number): string {
  const compactDate = String(dateIso || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  const seq = String(Math.max(1, sequenceSeed)).padStart(4, '0');
  return `INV-${compactDate}-${seq}`;
}

export function computeDueDateIso(orderDateIso: string, days = 3): string {
  const parts = String(orderDateIso || '').split('-').map((p) => parseInt(p, 10));
  const base =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
      : new Date();
  base.setUTCDate(base.getUTCDate() + Math.max(1, days));
  return base.toISOString().slice(0, 10);
}

export function summarizeUserBills(
  orders: { Status_Pembayaran: string; Total_Tagihan: number }[],
): {
  unpaidCount: number;
  unpaidTotal: number;
  pendingCount: number;
  paidCount: number;
  paidTotal: number;
} {
  let unpaidCount = 0;
  let unpaidTotal = 0;
  let pendingCount = 0;
  let paidCount = 0;
  let paidTotal = 0;

  for (const o of orders) {
    if (o.Status_Pembayaran === 'Belum Dibayar') {
      unpaidCount += 1;
      unpaidTotal += Number(o.Total_Tagihan || 0);
    } else if (o.Status_Pembayaran === 'Menunggu Verifikasi') {
      pendingCount += 1;
      unpaidTotal += Number(o.Total_Tagihan || 0);
    } else if (o.Status_Pembayaran === 'Lunas') {
      paidCount += 1;
      paidTotal += Number(o.Total_Tagihan || 0);
    }
  }
  return { unpaidCount, unpaidTotal, pendingCount, paidCount, paidTotal };
}

export const SUPABASE_SCHEMA_TABLES: { tableName: string; label: string }[] = [
  { tableName: 'ekinerja_users', label: 'Akun & Masa Sewa Pengguna' },
  { tableName: 'ekinerja_rhk', label: 'Master RHK & Target' },
  { tableName: 'ekinerja_realisasi', label: 'Realisasi Kinerja Harian' },
  { tableName: 'ekinerja_attachments', label: 'Lampiran Analisis Dokumen' },
  { tableName: 'ekinerja_finalized_reports', label: 'Arsip Laporan Harian Final' },
  { tableName: 'ekinerja_orders', label: 'Pemesanan & Invoice Sewa' },
  { tableName: 'ekinerja_messages', label: 'Kotak Pesan Admin' },
  { tableName: 'ekinerja_settings', label: 'Pengaturan Kop, Geotag, Drive & Bayar' },
];

export function maskSupabaseHost(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname;
    if (host.length <= 12) return `${parsed.protocol}//${host}`;
    return `${parsed.protocol}//${host.slice(0, 6)}***${host.slice(-12)}`;
  } catch {
    return clean.slice(0, 18) + '...';
  }
}

export function buildDatabaseSyncSummary(
  db: Pick<
    EkinerjaDatabase,
    'users' | 'rhk' | 'realisasi' | 'attachments' | 'finalizedReports' | 'orders' | 'messages'
  >,
  remoteStatusByTable?: Record<string, { exists: boolean; count: number | null }>,
): SupabaseTableSummary[] {
  const counts: Record<string, number> = {
    ekinerja_users: db.users?.length || 0,
    ekinerja_rhk: db.rhk?.length || 0,
    ekinerja_realisasi: db.realisasi?.length || 0,
    ekinerja_attachments: db.attachments?.length || 0,
    ekinerja_finalized_reports: db.finalizedReports?.length || 0,
    ekinerja_orders: db.orders?.length || 0,
    ekinerja_messages: db.messages?.length || 0,
    ekinerja_settings: 1,
  };

  return SUPABASE_SCHEMA_TABLES.map((tbl) => {
    const remote = remoteStatusByTable?.[tbl.tableName];
    return {
      tableName: tbl.tableName,
      label: tbl.label,
      localCount: counts[tbl.tableName] ?? 0,
      remoteCount: remote ? remote.count : null,
      tableExists: remote ? remote.exists : null,
    };
  });
}

export function parseBackupJsonSafely(jsonText: string): Partial<EkinerjaDatabase> {
  const trimmed = String(jsonText || '').trim();
  if (!trimmed) {
    throw new Error('Berkas cadangan JSON kosong.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('Format berkas JSON tidak valid.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Struktur objek cadangan E-Kinerja tidak dikenali.');
  }
  const obj = parsed as Partial<EkinerjaDatabase>;
  if (!Array.isArray(obj.rhk) && !Array.isArray(obj.realisasi) && !obj.settings) {
    throw new Error('Berkas JSON tidak memuat data E-Kinerja (rhk/realisasi/settings).');
  }
  return obj;
}

export function classifySupabaseWriteProbeError(
  code?: string | null,
  message?: string | null,
): { writeAllowed: boolean; rlsBlocked: boolean } {
  const cleanCode = String(code || '').trim();
  const cleanMsg = String(message || '').toLowerCase();
  if (cleanCode === '42501' || cleanMsg.includes('row-level security') || cleanMsg.includes('permission denied')) {
    return { writeAllowed: false, rlsBlocked: true };
  }
  // 23502 = not_null_violation (RLS passed, NOT NULL rejected dummy probe without inserting)
  if (!cleanCode || cleanCode === '23502') {
    return { writeAllowed: true, rlsBlocked: false };
  }
  return { writeAllowed: false, rlsBlocked: false };
}

export interface RhkSpreadsheetRow {
  Periode_Tahun: number;
  Jenis_RHK: 'Utama' | 'Tambahan';
  Rencana_Hasil_Kerja: string;
  Rencana_Aksi: string;
  Target_Kuantitas: number;
  Satuan: string;
}

export function buildRhkExportRows(rhkList: MasterRHK[]): RhkSpreadsheetRow[] {
  return rhkList.map((r) => ({
    Periode_Tahun: Number(r.Periode_Tahun || 2026),
    Jenis_RHK: r.Jenis_RHK === 'Tambahan' ? 'Tambahan' : 'Utama',
    Rencana_Hasil_Kerja: r.Rencana_Hasil_Kerja,
    Rencana_Aksi: r.Rencana_Aksi || '',
    Target_Kuantitas: Math.max(1, Number(r.Target_Kuantitas || 1)),
    Satuan: r.Satuan || 'Laporan',
  }));
}

function readRowField(row: Record<string, unknown>, candidates: string[]): unknown {
  const normalizedMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    normalizedMap.set(k.trim().toLowerCase().replace(/[\s_-]+/g, ''), v);
  }
  for (const candidate of candidates) {
    const normKey = candidate.toLowerCase().replace(/[\s_-]+/g, '');
    if (normalizedMap.has(normKey)) {
      return normalizedMap.get(normKey);
    }
  }
  return undefined;
}

export function parseImportedRhkEntries(
  rawInput: unknown,
  userId: string,
): Omit<MasterRHK, 'ID_RHK'>[] {
  let rows: unknown[] = [];
  if (Array.isArray(rawInput)) {
    rows = rawInput;
  } else if (rawInput && typeof rawInput === 'object') {
    const obj = rawInput as { rhk?: unknown; items?: unknown; data?: unknown };
    if (Array.isArray(obj.rhk)) rows = obj.rhk;
    else if (Array.isArray(obj.items)) rows = obj.items;
    else if (Array.isArray(obj.data)) rows = obj.data;
  }

  const parsed: Omit<MasterRHK, 'ID_RHK'>[] = [];
  for (const rawRow of rows) {
    if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) continue;
    const row = rawRow as Record<string, unknown>;
    const rawRhkText = readRowField(row, [
      'Rencana_Hasil_Kerja',
      'Rencana Hasil Kerja',
      'Rencana Hasil Kerja (RHK)',
      'RHK',
      'rencana',
    ]);
    const rencanaHasilKerja = String(rawRhkText ?? '').trim();
    if (!rencanaHasilKerja) continue;

    const rawAksi = readRowField(row, [
      'Rencana_Aksi',
      'Rencana Aksi',
      'Rencana Aksi Tiap RHK',
      'Aksi',
    ]);
    const rencanaAksi = String(rawAksi ?? '').trim();

    const rawTahun = readRowField(row, ['Periode_Tahun', 'Tahun Periode', 'Tahun', 'Periode']);
    const parsedTahun = parseInt(String(rawTahun ?? '2026'), 10);
    const periodeTahun =
      !Number.isNaN(parsedTahun) && parsedTahun >= 2020 && parsedTahun <= 2100 ? parsedTahun : 2026;

    const rawJenis = String(readRowField(row, ['Jenis_RHK', 'Jenis RHK', 'Jenis']) ?? 'Utama')
      .trim()
      .toLowerCase();
    const jenisRhk: 'Utama' | 'Tambahan' = rawJenis.includes('tambahan') ? 'Tambahan' : 'Utama';

    const rawTarget = readRowField(row, ['Target_Kuantitas', 'Target Kuantitas', 'Target']);
    const parsedTarget = Number(rawTarget);
    const targetKuantitas =
      !Number.isNaN(parsedTarget) && parsedTarget >= 1 ? Math.round(parsedTarget) : 12;

    const rawSatuan = String(readRowField(row, ['Satuan', 'Unit']) ?? '').trim();
    const satuan = rawSatuan || 'Laporan';

    const rawExcelJson = String(readRowField(row, ['Analisis_Excel_JSON']) ?? '').trim();

    parsed.push({
      ID_User: userId,
      Periode_Tahun: periodeTahun,
      Jenis_RHK: jenisRhk,
      Rencana_Hasil_Kerja: rencanaHasilKerja,
      Rencana_Aksi: rencanaAksi || 'Melaksanakan target rencana hasil kerja secara terukur dan akuntabel',
      Target_Kuantitas: targetKuantitas,
      Satuan: satuan,
      Analisis_Excel_JSON: rawExcelJson,
    });
  }

  if (!parsed.length) {
    throw new Error(
      'Tidak ada baris RHK valid yang ditemukan. Pastikan kolom "Rencana_Hasil_Kerja" terisi.',
    );
  }
  return parsed;
}

export function mergeImportedRhkList(
  existingRhk: MasterRHK[],
  userId: string,
  entries: Omit<MasterRHK, 'ID_RHK'>[],
  idSeed = Date.now(),
): { nextRhk: MasterRHK[]; addedCount: number; updatedCount: number } {
  const nextRhk = existingRhk.map((item) => ({ ...item }));
  let addedCount = 0;
  let updatedCount = 0;

  entries.forEach((entry, index) => {
    const normText = entry.Rencana_Hasil_Kerja.trim().toLowerCase();
    const existingIdx = nextRhk.findIndex(
      (r) =>
        r.ID_User === userId &&
        Number(r.Periode_Tahun) === Number(entry.Periode_Tahun) &&
        r.Rencana_Hasil_Kerja.trim().toLowerCase() === normText,
    );

    if (existingIdx >= 0) {
      nextRhk[existingIdx] = {
        ...nextRhk[existingIdx],
        Jenis_RHK: entry.Jenis_RHK,
        Rencana_Aksi: entry.Rencana_Aksi,
        Target_Kuantitas: entry.Target_Kuantitas,
        Satuan: entry.Satuan,
        Analisis_Excel_JSON: entry.Analisis_Excel_JSON || nextRhk[existingIdx].Analisis_Excel_JSON,
      };
      updatedCount += 1;
    } else {
      nextRhk.push({
        ...entry,
        ID_User: userId,
        ID_RHK: `RHK-${String(idSeed).slice(-6)}-${index + 1}`,
      });
      addedCount += 1;
    }
  });

  return { nextRhk, addedCount, updatedCount };
}

export function formatGeminiFriendlyError(errInput: unknown): {
  userMessage: string;
  isTransientOverload: boolean;
  statusCode: number;
} {
  let rawMsg = '';
  if (errInput instanceof Error) {
    rawMsg = errInput.message || '';
  } else if (typeof errInput === 'string') {
    rawMsg = errInput;
  } else if (errInput && typeof errInput === 'object') {
    try {
      rawMsg = JSON.stringify(errInput);
    } catch {
      rawMsg = String(errInput);
    }
  }

  let parsedCode = 0;
  let parsedStatus = '';
  let parsedInnerMsg = '';

  const jsonStart = rawMsg.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const obj = JSON.parse(rawMsg.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
        code?: number;
        message?: string;
        status?: string;
      };
      const target = obj.error || obj;
      parsedCode = Number(target.code || 0);
      parsedStatus = String(target.status || '');
      parsedInnerMsg = String(target.message || '');
    } catch {
      // ignore non-JSON tail
    }
  }

  const combined = `${rawMsg} ${parsedStatus} ${parsedInnerMsg}`.toLowerCase();

  if (
    parsedCode === 503 ||
    parsedStatus === 'UNAVAILABLE' ||
    combined.includes('high demand') ||
    combined.includes('overloaded') ||
    combined.includes('unavailable')
  ) {
    return {
      userMessage:
        'Server AI Gemini sedang mengalami lonjakan permintaan sementara (503). Sistem telah mencoba ulang otomatis — silakan klik "Coba Lagi AI" beberapa detik lagi atau gunakan "Templat Formal" agar pekerjaan Anda langsung tersimpan.',
      isTransientOverload: true,
      statusCode: 503,
    };
  }

  if (parsedCode === 429 || combined.includes('resource_exhausted') || combined.includes('quota')) {
    return {
      userMessage:
        'Kuota permintaan AI sementara mencapai batas (429). Silakan tunggu sejenak lalu coba lagi, atau klik "Templat Formal" untuk menyusun narasi akademis secara instan.',
      isTransientOverload: true,
      statusCode: 429,
    };
  }

  if (
    parsedCode === 401 ||
    parsedCode === 403 ||
    combined.includes('api_key_invalid') ||
    combined.includes('permission_denied') ||
    combined.includes('gemini_api_key')
  ) {
    return {
      userMessage:
        'Kunci API AI server belum dikonfigurasi atau tidak memiliki izin akses. Silakan periksa Settings > Secrets atau gunakan "Templat Formal".',
      isTransientOverload: false,
      statusCode: 403,
    };
  }

  if (parsedCode === 404 || combined.includes('not_found')) {
    return {
      userMessage:
        'Model AI yang diminta tidak tersedia (404). Silakan hubungi pengelola atau gunakan "Templat Formal".',
      isTransientOverload: false,
      statusCode: 404,
    };
  }

  const cleanFallback = parsedInnerMsg || rawMsg || 'Gagal memproses layanan AI.';
  return {
    userMessage: `${cleanFallback} Anda tetap dapat menggunakan "Templat Formal" tanpa menunggu layanan AI.`,
    isTransientOverload: parsedCode >= 500,
    statusCode: parsedCode || 500,
  };
}

export type RhkRealizationStatus =
  | 'belum_sama_sekali'
  | 'belum_bulan_ini'
  | 'kurang_target'
  | 'tercapai';

export interface UnrealizedRhkItem {
  rhk: MasterRHK;
  rhkNumber: number;
  realized: number;
  target: number;
  remaining: number;
  percentage: number;
  monthActivitiesCount: number;
  status: RhkRealizationStatus;
  statusLabel: string;
}

export interface UnrealizedRhkSummary {
  totalRhk: number;
  zeroRealizationCount: number;
  noMonthlyActivityCount: number;
  incompleteCount: number;
  items: UnrealizedRhkItem[];
  attentionItems: UnrealizedRhkItem[];
}

export function analyzeUnrealizedRhks(
  rhkList: MasterRHK[],
  realisasiList: RealisasiKinerja[],
  userId: string,
  referenceDateIso = new Date().toISOString().slice(0, 10),
): UnrealizedRhkSummary {
  const userRhk = rhkList.filter((r) => r.ID_User === userId);
  const userLap = realisasiList.filter((l) => l.ID_User === userId);
  const monthPrefix = String(referenceDateIso || '').slice(0, 7);

  const items: UnrealizedRhkItem[] = userRhk.map((rhk, idx) => {
    const progress = computeRhkProgress(rhk, userLap);
    const remaining = Math.max(0, progress.target - progress.realized);
    const monthActivitiesCount = monthPrefix
      ? userLap.filter((l) => l.ID_RHK === rhk.ID_RHK && String(l.Tanggal || '').startsWith(monthPrefix))
          .length
      : 0;

    let status: RhkRealizationStatus = 'tercapai';
    let statusLabel = 'Target Tercapai';
    if (progress.realized === 0) {
      status = 'belum_sama_sekali';
      statusLabel = 'Belum Terealisasi (0 Kegiatan)';
    } else if (monthPrefix && monthActivitiesCount === 0 && remaining > 0) {
      status = 'belum_bulan_ini';
      statusLabel = `Belum Ada Laporan Bulan Ini (Kurang ${remaining} ${rhk.Satuan})`;
    } else if (remaining > 0) {
      status = 'kurang_target';
      statusLabel = `Kurang ${remaining} ${rhk.Satuan} dari Target`;
    }

    return {
      rhk,
      rhkNumber: idx + 1,
      realized: progress.realized,
      target: progress.target,
      remaining,
      percentage: progress.percentage,
      monthActivitiesCount,
      status,
      statusLabel,
    };
  });

  const priorityOrder: Record<RhkRealizationStatus, number> = {
    belum_sama_sekali: 0,
    belum_bulan_ini: 1,
    kurang_target: 2,
    tercapai: 3,
  };

  const attentionItems = items
    .filter((i) => i.status !== 'tercapai')
    .sort((a, b) => priorityOrder[a.status] - priorityOrder[b.status] || a.percentage - b.percentage);

  return {
    totalRhk: items.length,
    zeroRealizationCount: items.filter((i) => i.status === 'belum_sama_sekali').length,
    noMonthlyActivityCount: items.filter((i) => i.status === 'belum_bulan_ini').length,
    incompleteCount: attentionItems.length,
    items,
    attentionItems,
  };
}

export interface DailyReportHistoryEntry {
  dateIso: string;
  formattedDate: string;
  title: string;
  rhkLabel: string;
  activitiesCount: number;
  rhkCount: number;
  totalMinutes: number;
  totalHoursText: string;
  isComplete: boolean;
  isFinalized: boolean;
  driveTargetLabel?: string;
  lastSavedAt?: string;
}

export function buildDailyReportHistory(
  rhkList: MasterRHK[],
  realisasiList: RealisasiKinerja[],
  finalizedReports: {
    ID_User: string;
    Tanggal: string;
    Title: string;
    RHK_Label: string;
    Total_Menit_Kerja: number;
    Drive_Target_Label?: string;
    Created_At: string;
  }[],
  userId: string,
): DailyReportHistoryEntry[] {
  const userRhk = rhkList.filter((r) => r.ID_User === userId);
  const userLap = realisasiList.filter((l) => l.ID_User === userId);
  const userFin = finalizedReports.filter((f) => f.ID_User === userId);

  const dateSet = new Set<string>();
  userLap.forEach((l) => {
    if (l.Tanggal) dateSet.add(l.Tanggal);
  });
  userFin.forEach((f) => {
    if (f.Tanggal) dateSet.add(f.Tanggal);
  });

  const sortedDates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));

  return sortedDates.map((dateIso) => {
    const dayItems = userLap.filter((l) => l.Tanggal === dateIso);
    const summary = computeDailyWorkSummary(userLap, userId, dateIso, 480);
    const uniqueRhks = Array.from(new Set(dayItems.map((i) => i.ID_RHK)));
    let rhkLabel = 'RHK Gabungan';
    if (uniqueRhks.length === 1) {
      const idx = userRhk.findIndex((r) => r.ID_RHK === uniqueRhks[0]);
      rhkLabel = idx >= 0 ? `RHK ${idx + 1}` : 'RHK 1';
    }
    const latestFin = userFin.find((f) => f.Tanggal === dateIso);
    return {
      dateIso,
      formattedDate: formatTanggalIndoShort(dateIso),
      title: latestFin?.Title || formatFinalReportTitle(rhkLabel, dateIso),
      rhkLabel: latestFin?.RHK_Label || rhkLabel,
      activitiesCount: summary.activitiesCount,
      rhkCount: summary.rhkCount,
      totalMinutes: summary.totalMinutes || latestFin?.Total_Menit_Kerja || 0,
      totalHoursText: summary.activitiesCount
        ? summary.totalHoursText
        : formatMinutesToHoursText(latestFin?.Total_Menit_Kerja || 0),
      isComplete: summary.isComplete,
      isFinalized: Boolean(latestFin),
      driveTargetLabel: latestFin?.Drive_Target_Label,
      lastSavedAt: latestFin?.Created_At,
    };
  });
}

export interface ConsolidatedRhkRowSummary {
  rhk: MasterRHK;
  rhkNumber: number;
  periodActivitiesCount: number;
  periodVolume: number;
  periodMinutes: number;
  periodHoursText: string;
  target: number;
  percentage: number;
  statusLabel: string;
}

export interface ConsolidatedRhkReportData {
  year: number;
  monthFilter: string; // 'ALL' for full year, or '01'..'12'
  periodLabel: string;
  rhkSummaries: ConsolidatedRhkRowSummary[];
  combinedActivities: RealisasiKinerja[];
  totalActivities: number;
  totalVolume: number;
  totalTarget: number;
  totalMinutes: number;
  totalHoursText: string;
  averagePercentage: number;
}

export function buildConsolidatedRhkReport(params: {
  rhkList: MasterRHK[];
  realisasiList: RealisasiKinerja[];
  userId: string;
  year: number;
  monthFilter?: string;
}): ConsolidatedRhkReportData {
  const { rhkList, realisasiList, userId, year, monthFilter = 'ALL' } = params;
  const userRhk = rhkList.filter((r) => r.ID_User === userId);
  const yearPrefix = `${year}-`;

  const periodActivities = sortRealisasiSequentially(
    realisasiList.filter((l) => {
      if (l.ID_User !== userId || !l.Tanggal) return false;
      if (!String(l.Tanggal).startsWith(yearPrefix)) return false;
      if (monthFilter !== 'ALL') {
        const m = String(l.Tanggal).split('-')[1];
        if (m !== monthFilter) return false;
      }
      return true;
    }),
  );

  const rhkSummaries: ConsolidatedRhkRowSummary[] = userRhk.map((rhk, idx) => {
    const matching = periodActivities.filter((l) => l.ID_RHK === rhk.ID_RHK);
    const periodVolume = matching.reduce((sum, l) => sum + Number(l.Kuantitas_Realisasi || 0), 0);
    const periodMinutes = matching.reduce(
      (sum, l) => sum + parseDurationMinutesFromRange(l.Jam_Kegiatan),
      0,
    );
    const target = Math.max(1, Number(rhk.Target_Kuantitas || 1));
    const percentage = Math.min(100, Math.round((periodVolume / target) * 100));
    const statusLabel =
      periodVolume === 0
        ? 'Belum Terealisasi'
        : percentage >= 100
          ? 'Target Tercapai'
          : 'Dalam Progres';

    return {
      rhk,
      rhkNumber: idx + 1,
      periodActivitiesCount: matching.length,
      periodVolume,
      periodMinutes,
      periodHoursText: formatMinutesToHoursText(periodMinutes),
      target,
      percentage,
      statusLabel,
    };
  });

  const totalActivities = periodActivities.length;
  const totalVolume = rhkSummaries.reduce((sum, s) => sum + s.periodVolume, 0);
  const totalTarget = rhkSummaries.reduce((sum, s) => sum + s.target, 0);
  const totalMinutes = periodActivities.reduce(
    (sum, l) => sum + parseDurationMinutesFromRange(l.Jam_Kegiatan),
    0,
  );
  const averagePercentage = rhkSummaries.length
    ? Math.round(rhkSummaries.reduce((sum, s) => sum + s.percentage, 0) / rhkSummaries.length)
    : 0;

  const monthName = monthFilter !== 'ALL' ? INDO_MONTH_NAMES[monthFilter] || monthFilter : '';
  const periodLabel =
    monthFilter === 'ALL'
      ? `Periode : Tahun ${year} (Januari - Desember ${year})`
      : `Periode : ${monthName} ${year}`;

  return {
    year,
    monthFilter,
    periodLabel,
    rhkSummaries,
    combinedActivities: periodActivities,
    totalActivities,
    totalVolume,
    totalTarget,
    totalMinutes,
    totalHoursText: formatMinutesToHoursText(totalMinutes),
    averagePercentage,
  };
}

export function normalizeGoogleDriveLink(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) {
    throw new Error('Link folder Google Drive wajib diisi.');
  }
  const withScheme = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Format link Google Drive tidak valid.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Link Google Drive harus menggunakan protokol http atau https.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!host.includes('google.com')) {
    throw new Error('Masukkan tautan Google Drive yang valid (misal: https://drive.google.com/drive/folders/...).');
  }
  return parsed.toString();
}

export interface CameraMediaConstraintOption {
  video:
    | boolean
    | {
        facingMode?: { ideal: 'environment' | 'user' };
        width?: { ideal: number };
        height?: { ideal: number };
      };
  audio: false;
}

export function buildProgressiveCameraConstraints(
  facingMode: 'environment' | 'user',
): CameraMediaConstraintOption[] {
  return [
    {
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    },
    {
      video: {
        facingMode: { ideal: facingMode },
      },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];
}

export function classifySupabaseSchemaColumnError(
  code?: string | null,
  message?: string | null,
): boolean {
  const cleanCode = String(code || '').trim().toUpperCase();
  const cleanMsg = String(message || '').toLowerCase();
  if (cleanCode === '42703' || cleanCode === 'PGRST204') {
    return true;
  }
  return (
    cleanMsg.includes('could not find the') ||
    (cleanMsg.includes('column') && cleanMsg.includes('does not exist')) ||
    cleanMsg.includes('schema cache')
  );
}

export const SUPABASE_RLS_FIX_SQL = `-- Buka izin baca & tulis RLS untuk 8 tabel E-Kinerja Digital
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;

DO $$
DECLARE
  tbl text;
  pol text;
BEGIN
  FOR tbl, pol IN VALUES
    ('ekinerja_users', 'ekinerja_app_access_users'),
    ('ekinerja_rhk', 'ekinerja_app_access_rhk'),
    ('ekinerja_realisasi', 'ekinerja_app_access_realisasi'),
    ('ekinerja_attachments', 'ekinerja_app_access_attachments'),
    ('ekinerja_finalized_reports', 'ekinerja_app_access_finalized'),
    ('ekinerja_orders', 'ekinerja_app_access_orders'),
    ('ekinerja_messages', 'ekinerja_app_access_messages'),
    ('ekinerja_settings', 'ekinerja_app_access_settings')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol, tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);',
      pol,
      tbl
    );
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';`;

export interface SupabaseUserUpsertRow {
  id_user: string;
  username: string;
  password_hash: string;
  nama_lengkap: string;
  nip: string;
  jabatan: string;
  unit_kerja: string;
  role: 'Admin' | 'Pegawai';
  email: string;
  expires_at: string;
  is_active: boolean;
  paket_sewa: string;
  allowed_menus: AppMenuKey[] | null;
  google_drive_links: GoogleDriveTarget[];
  active_drive_id: string;
  user_settings: UserInstansiSettings;
  updated_at: string;
}

export interface PendingProfileSyncPayload {
  ID_User: string;
  Nama_Lengkap: string;
  NIP: string;
  Jabatan: string;
  Unit_Kerja: string;
  Email?: string;
  User_Settings?: UserInstansiSettings;
  Google_Drive_Links?: GoogleDriveTarget[];
  Active_Drive_Id?: string;
  queuedAt: string;
}

export function mergeServerUserPreservingPending(
  serverUser: UserProfile,
  pending?: PendingProfileSyncPayload | null,
  localFallback?: UserProfile | null,
): UserProfile {
  const hasServerSettings = Boolean(
    serverUser.User_Settings && Object.keys(serverUser.User_Settings).length > 0,
  );
  const hasLocalSettings = Boolean(
    localFallback?.User_Settings && Object.keys(localFallback.User_Settings).length > 0,
  );
  const hasServerDrive =
    Array.isArray(serverUser.Google_Drive_Links) && serverUser.Google_Drive_Links.length > 0;
  const hasLocalDrive =
    Array.isArray(localFallback?.Google_Drive_Links) && localFallback.Google_Drive_Links.length > 0;

  if (pending && pending.ID_User === serverUser.ID_User) {
    return {
      ...serverUser,
      Nama_Lengkap: pending.Nama_Lengkap,
      NIP: pending.NIP,
      Jabatan: pending.Jabatan,
      Unit_Kerja: pending.Unit_Kerja,
      Email: pending.Email !== undefined ? pending.Email : serverUser.Email,
      User_Settings:
        pending.User_Settings !== undefined
          ? pending.User_Settings
          : hasServerSettings
            ? serverUser.User_Settings
            : hasLocalSettings
              ? localFallback?.User_Settings
              : serverUser.User_Settings,
      Google_Drive_Links: Array.isArray(pending.Google_Drive_Links)
        ? pending.Google_Drive_Links
        : hasServerDrive
          ? serverUser.Google_Drive_Links
          : hasLocalDrive
            ? localFallback?.Google_Drive_Links
            : serverUser.Google_Drive_Links,
      Active_Drive_Id:
        pending.Active_Drive_Id !== undefined
          ? pending.Active_Drive_Id
          : serverUser.Active_Drive_Id || localFallback?.Active_Drive_Id || '',
    };
  }

  return {
    ...serverUser,
    User_Settings: hasServerSettings
      ? serverUser.User_Settings
      : hasLocalSettings
        ? localFallback?.User_Settings
        : serverUser.User_Settings,
    Google_Drive_Links: hasServerDrive
      ? serverUser.Google_Drive_Links
      : hasLocalDrive
        ? localFallback?.Google_Drive_Links
        : serverUser.Google_Drive_Links,
    Active_Drive_Id: serverUser.Active_Drive_Id || localFallback?.Active_Drive_Id || '',
  };
}

export function prepareSupabaseUserRows(params: {
  serverUsers: UserProfile[];
  clientUsers: UserProfile[];
  actorUserId?: string;
  remoteExisting?: Array<{
    id_user: string;
    username?: string | null;
    password_hash?: string | null;
  }>;
  getPasswordHash: (idUser: string) => string;
  nowIso?: string;
}): {
  rows: SupabaseUserUpsertRow[];
  validUserIds: Set<string>;
  idRemap: Record<string, string>;
} {
  const nowIso = params.nowIso || new Date().toISOString();
  const remoteHashById = new Map<string, string>();
  const remoteIdByUsername = new Map<string, string>();

  for (const r of params.remoteExisting || []) {
    if (!r?.id_user) continue;
    if (r.password_hash) remoteHashById.set(r.id_user, String(r.password_hash));
    const cleanUname = String(r.username || '')
      .trim()
      .toLowerCase();
    if (cleanUname && !remoteIdByUsername.has(cleanUname)) {
      remoteIdByUsername.set(cleanUname, r.id_user);
    }
  }

  const serverById = new Map<string, UserProfile>();
  for (const u of params.serverUsers) {
    if (u?.ID_User) serverById.set(u.ID_User, u);
  }

  const mergedById = new Map<string, UserProfile>();
  for (const u of params.serverUsers) {
    if (u?.ID_User) mergedById.set(u.ID_User, { ...u });
  }
  for (const cu of params.clientUsers) {
    if (!cu?.ID_User) continue;
    const sv = serverById.get(cu.ID_User);
    if (sv) {
      const isOtherExistingUser = Boolean(params.actorUserId && cu.ID_User !== params.actorUserId);
      if (isOtherExistingUser) {
        const hasServerSettings = Boolean(
          sv.User_Settings && Object.keys(sv.User_Settings).length > 0,
        );
        const hasServerDrive =
          Array.isArray(sv.Google_Drive_Links) && sv.Google_Drive_Links.length > 0;
        mergedById.set(cu.ID_User, {
          ...sv,
          User_Settings: hasServerSettings
            ? sv.User_Settings
            : cu.User_Settings !== undefined
              ? cu.User_Settings
              : sv.User_Settings,
          Google_Drive_Links: hasServerDrive
            ? sv.Google_Drive_Links
            : Array.isArray(cu.Google_Drive_Links)
              ? cu.Google_Drive_Links
              : sv.Google_Drive_Links,
          Active_Drive_Id: sv.Active_Drive_Id || cu.Active_Drive_Id || '',
        });
      } else {
        mergedById.set(cu.ID_User, {
          ...cu,
          Role: sv.Role,
          Expires_At: sv.Expires_At,
          Is_Active: sv.Is_Active,
          Paket_Sewa: sv.Paket_Sewa,
          Allowed_Menus: sv.Allowed_Menus !== undefined ? sv.Allowed_Menus : cu.Allowed_Menus,
          Google_Drive_Links: Array.isArray(cu.Google_Drive_Links)
            ? cu.Google_Drive_Links
            : sv.Google_Drive_Links,
          Active_Drive_Id:
            cu.Active_Drive_Id !== undefined ? cu.Active_Drive_Id : sv.Active_Drive_Id,
          User_Settings:
            cu.User_Settings !== undefined ? cu.User_Settings : sv.User_Settings,
        });
      }
    } else {
      mergedById.set(cu.ID_User, { ...cu });
    }
  }

  const rowsByUsername = new Map<string, SupabaseUserUpsertRow>();
  const idRemap: Record<string, string> = {};

  for (const user of mergedById.values()) {
    const rawId = String(user.ID_User || '').trim();
    if (!rawId) continue;
    const cleanUsername =
      String(user.Username || rawId)
        .trim()
        .toLowerCase() || rawId.toLowerCase();

    const remoteOwnerId = remoteIdByUsername.get(cleanUsername);
    const targetId = remoteOwnerId && remoteOwnerId !== rawId ? remoteOwnerId : rawId;
    if (targetId !== rawId) {
      idRemap[rawId] = targetId;
    }

    const memHash = params.getPasswordHash(targetId) || params.getPasswordHash(rawId) || '';
    const existingRemoteHash = remoteHashById.get(targetId) || '';
    const cleanAllowedMenus = sanitizeAllowedMenus(user.Allowed_Menus);
    const cleanUserSettings = sanitizeUserSettings(user.User_Settings) || {};
    const candidateRow: SupabaseUserUpsertRow = {
      id_user: targetId,
      username: cleanUsername,
      password_hash: memHash || existingRemoteHash || '',
      nama_lengkap: String(user.Nama_Lengkap || cleanUsername).trim() || cleanUsername,
      nip: String(user.NIP ?? ''),
      jabatan: String(user.Jabatan ?? ''),
      unit_kerja: String(user.Unit_Kerja ?? ''),
      role: user.Role === 'Admin' ? 'Admin' : 'Pegawai',
      email: String(user.Email ?? ''),
      expires_at: String(user.Expires_At || '2027-01-10'),
      is_active: user.Is_Active ?? true,
      paket_sewa: String(user.Paket_Sewa || 'Bulanan'),
      allowed_menus: cleanAllowedMenus ?? null,
      google_drive_links: Array.isArray(user.Google_Drive_Links) ? user.Google_Drive_Links : [],
      active_drive_id: String(user.Active_Drive_Id || ''),
      user_settings: cleanUserSettings,
      updated_at: nowIso,
    };

    const existingPicked = rowsByUsername.get(cleanUsername);
    if (!existingPicked) {
      rowsByUsername.set(cleanUsername, candidateRow);
    } else {
      if (existingPicked.id_user !== targetId) {
        idRemap[targetId] = existingPicked.id_user;
      }
      if (!existingPicked.password_hash && candidateRow.password_hash) {
        existingPicked.password_hash = candidateRow.password_hash;
      }
    }
  }

  const rows = Array.from(rowsByUsername.values());
  const validUserIds = new Set(rows.map((r) => r.id_user));
  return { rows, validUserIds, idRemap };
}

export interface MenuPermissionOption {
  key: AppMenuKey;
  label: string;
  description: string;
}

export const MENU_PERMISSION_OPTIONS: MenuPermissionOption[] = [
  { key: 'dashboard', label: 'Dashboard Ringkasan', description: 'Beranda statistik & rekap berurutan' },
  { key: 'rhk', label: 'Master RHK & Target', description: 'Daftar RHK & target capaian SKP' },
  { key: 'input', label: 'Input Kinerja', description: 'Formulir catat kegiatan harian & kamera geotag' },
  { key: 'laporan', label: 'Pusat Laporan & PDF', description: 'Cetak, unduh PDF/Word/Excel & edit laporan' },
  {
    key: 'drive_config',
    label: 'Konfigurasi Link Google Drive',
    description: 'Panel kirim harian Multi-Drive milik masing-masing akun',
  },
  { key: 'layanan', label: 'Pesan & Tagihan', description: 'Tagihan sewa & pesan admin' },
  { key: 'supabase', label: 'Database Supabase', description: 'Sinkronisasi cadangan cloud' },
  { key: 'pengaturan', label: 'Profil & Kop Surat', description: 'Biodata pegawai, penilai & kop surat' },
];

export const DEFAULT_PEGAWAI_MENUS: AppMenuKey[] = MENU_PERMISSION_OPTIONS.map((m) => m.key);

const VALID_MENU_KEY_SET = new Set<string>(DEFAULT_PEGAWAI_MENUS);

export function sanitizeAllowedMenus(raw: unknown): AppMenuKey[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (!Array.isArray(parsed)) return undefined;
  const unique = new Set<AppMenuKey>();
  for (const item of parsed) {
    if (typeof item === 'string' && VALID_MENU_KEY_SET.has(item)) {
      unique.add(item as AppMenuKey);
    }
  }
  return Array.from(unique);
}

export function getAllowedMenusForUser(
  user?: Pick<UserProfile, 'Role' | 'Allowed_Menus'> | null,
): AppMenuKey[] {
  if (!user) return [];
  if (user.Role === 'Admin') {
    return [...DEFAULT_PEGAWAI_MENUS];
  }
  const clean = sanitizeAllowedMenus(user.Allowed_Menus);
  if (clean !== undefined) {
    return clean;
  }
  return [...DEFAULT_PEGAWAI_MENUS];
}

export function canAccessMenu(
  user: Pick<UserProfile, 'Role' | 'Allowed_Menus'> | null | undefined,
  menuKey: AppMenuKey | 'admin',
): boolean {
  if (!user) return false;
  if (user.Role === 'Admin') return true;
  if (menuKey === 'admin') return false;
  return getAllowedMenusForUser(user).includes(menuKey);
}

const ORDERED_SIDEBAR_TABS: Exclude<AppTab, 'admin'>[] = [
  'dashboard',
  'rhk',
  'input',
  'laporan',
  'layanan',
  'supabase',
  'pengaturan',
];

export function getFirstAllowedTab(
  user?: Pick<UserProfile, 'Role' | 'Allowed_Menus'> | null,
): AppTab {
  if (!user) return 'dashboard';
  if (user.Role === 'Admin') return 'admin';
  const allowed = new Set(getAllowedMenusForUser(user));
  for (const tab of ORDERED_SIDEBAR_TABS) {
    if (allowed.has(tab)) return tab;
  }
  return 'dashboard';
}

export function extractGoogleDriveFolderId(rawUrlOrId: string): string | null {
  const clean = String(rawUrlOrId || '').trim();
  if (!clean) return null;

  if (/^[a-zA-Z0-9_-]{10,}$/.test(clean)) {
    return clean;
  }

  const withScheme = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  try {
    const parsed = new URL(withScheme);
    if (!parsed.hostname.toLowerCase().includes('google.com')) {
      return null;
    }
    const foldersMatch = parsed.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (foldersMatch?.[1]) return foldersMatch[1];

    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{5,}$/.test(idParam)) {
      return idParam;
    }

    if (
      parsed.pathname.includes('/drive/my-drive') ||
      parsed.pathname === '/drive' ||
      parsed.pathname === '/drive/' ||
      parsed.pathname === '/'
    ) {
      return 'root';
    }
    return null;
  } catch {
    return null;
  }
}

export function getEffectiveUserDriveLinks(
  user: Pick<UserProfile, 'ID_User' | 'Role' | 'Google_Drive_Links' | 'Active_Drive_Id'> | null | undefined,
  settings?: Pick<InstansiSettings, 'GOOGLE_DRIVE_LINKS' | 'ACTIVE_DRIVE_ID'> | null,
): { links: GoogleDriveTarget[]; activeDriveId: string } {
  if (!user) return { links: [], activeDriveId: '' };

  const settingsLinks = Array.isArray(settings?.GOOGLE_DRIVE_LINKS)
    ? settings.GOOGLE_DRIVE_LINKS
    : [];

  let links: GoogleDriveTarget[] = [];

  if (user.Role === 'Admin') {
    if (Array.isArray(user.Google_Drive_Links)) {
      links = user.Google_Drive_Links;
    } else {
      links = settingsLinks;
    }
  } else if (Array.isArray(user.Google_Drive_Links)) {
    links = user.Google_Drive_Links.filter(
      (d) => !d.ownerUserId || d.ownerUserId === user.ID_User,
    );
  } else {
    // Fallback strictly to links explicitly owned by this user — never expose other users' or unowned links
    links = settingsLinks.filter((d) => d.ownerUserId === user.ID_User);
  }

  const candidateActive = user.Active_Drive_Id || settings?.ACTIVE_DRIVE_ID || '';
  const activeExists = links.some((d) => d.id === candidateActive);
  return {
    links,
    activeDriveId: activeExists ? candidateActive : links[0]?.id || '',
  };
}

export function buildMergedSettingsDriveLinks(
  userId: string,
  nextUserLinks: GoogleDriveTarget[],
  existingSettingsLinks: GoogleDriveTarget[] = [],
  isAdmin = false,
): GoogleDriveTarget[] {
  const stampedUserLinks = nextUserLinks.map((link) => ({
    ...link,
    ownerUserId: link.ownerUserId || userId,
  }));

  if (isAdmin) {
    const nonAdminOwned = (existingSettingsLinks || []).filter(
      (link) => link.ownerUserId && link.ownerUserId !== userId,
    );
    const byId = new Map<string, GoogleDriveTarget>();
    for (const item of stampedUserLinks) byId.set(item.id, item);
    for (const item of nonAdminOwned) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
    return Array.from(byId.values());
  }

  const otherUsersLinks = (existingSettingsLinks || []).filter(
    (link) => link.ownerUserId !== userId,
  );
  return [...otherUsersLinks, ...stampedUserLinks];
}

export function buildEditableScheduleFromRealisasi(
  item: Pick<RealisasiKinerja, 'Jam_Kegiatan' | 'Shift_Kerja'>,
): { startTime: string; durationMinutes: number; shift: ShiftKerja } {
  const parsed = parseTimeAndDurationFromAi(item.Jam_Kegiatan || '');
  if (parsed) {
    return {
      startTime: parsed.startTime,
      durationMinutes: parsed.durationMinutes,
      shift: item.Shift_Kerja || determineShift(parsed.startTime),
    };
  }
  const shift: ShiftKerja = item.Shift_Kerja || 'Pagi';
  return {
    startTime: getShiftDefaultStartTime(shift),
    durationMinutes: 60,
    shift,
  };
}

export const SESSION_IDLE_TIMEOUT_MS = 3 * 60 * 1000;

export function isSessionIdleExpired(
  lastActivityMs: number,
  nowMs = Date.now(),
  timeoutMs = SESSION_IDLE_TIMEOUT_MS,
): boolean {
  if (!Number.isFinite(lastActivityMs) || lastActivityMs <= 0) return false;
  return nowMs - lastActivityMs >= timeoutMs;
}

export function buildBaselineUserInstansiSettings(
  unitKerja?: string,
): Required<UserInstansiSettings> {
  const cleanUnit = String(unitKerja || '').trim() || 'Instansi / Unit Kerja Pengguna';
  return {
    NAMA_INSTANSI: cleanUnit.toUpperCase(),
    ALAMAT_KOP: 'Alamat Instansi / Email / Telepon',
    JUDUL_LAPORAN: 'LAPORAN KINERJA HARIAN',
    LOGO_KIRI_BASE64: '',
    LOGO_KANAN_BASE64: '',
    TEMPAT_TTD: 'Kabupaten Bandung',
    PAPER_SIZE: 'A4',
    PAPER_ORIENTATION: 'portrait',
    PAPER_MARGIN_MM: 15,
    GEOTAG_LOGO_BASE64: '',
    GEOTAG_LABEL: cleanUnit,
    GEOTAG_POSITION: 'bottom-left',
    GEOTAG_SHOW_LOGO: true,
    GEOTAG_SHOW_COORDS: true,
    GEOTAG_SHOW_TIMESTAMP: true,
  };
}

export function sanitizeUserSettings(raw: unknown): UserInstansiSettings | undefined {
  if (raw === undefined || raw === null) return undefined;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  const rec = obj as Record<string, unknown>;
  const out: UserInstansiSettings = {};

  if (typeof rec.NAMA_INSTANSI === 'string') out.NAMA_INSTANSI = rec.NAMA_INSTANSI;
  if (typeof rec.ALAMAT_KOP === 'string') out.ALAMAT_KOP = rec.ALAMAT_KOP;
  if (typeof rec.JUDUL_LAPORAN === 'string') out.JUDUL_LAPORAN = rec.JUDUL_LAPORAN;
  if (typeof rec.LOGO_KIRI_BASE64 === 'string') out.LOGO_KIRI_BASE64 = rec.LOGO_KIRI_BASE64;
  if (typeof rec.LOGO_KANAN_BASE64 === 'string') out.LOGO_KANAN_BASE64 = rec.LOGO_KANAN_BASE64;
  if (typeof rec.TEMPAT_TTD === 'string') out.TEMPAT_TTD = rec.TEMPAT_TTD;
  if (rec.PAPER_SIZE === 'A4' || rec.PAPER_SIZE === 'F4' || rec.PAPER_SIZE === 'Letter') {
    out.PAPER_SIZE = rec.PAPER_SIZE;
  }
  if (rec.PAPER_ORIENTATION === 'portrait' || rec.PAPER_ORIENTATION === 'landscape') {
    out.PAPER_ORIENTATION = rec.PAPER_ORIENTATION;
  }
  if (typeof rec.PAPER_MARGIN_MM === 'number' && Number.isFinite(rec.PAPER_MARGIN_MM)) {
    out.PAPER_MARGIN_MM = rec.PAPER_MARGIN_MM;
  }
  if (typeof rec.GEOTAG_LOGO_BASE64 === 'string') out.GEOTAG_LOGO_BASE64 = rec.GEOTAG_LOGO_BASE64;
  if (typeof rec.GEOTAG_LABEL === 'string') out.GEOTAG_LABEL = rec.GEOTAG_LABEL;
  if (
    rec.GEOTAG_POSITION === 'bottom-left' ||
    rec.GEOTAG_POSITION === 'bottom-right' ||
    rec.GEOTAG_POSITION === 'top-left' ||
    rec.GEOTAG_POSITION === 'top-right'
  ) {
    out.GEOTAG_POSITION = rec.GEOTAG_POSITION;
  }
  if (typeof rec.GEOTAG_SHOW_LOGO === 'boolean') out.GEOTAG_SHOW_LOGO = rec.GEOTAG_SHOW_LOGO;
  if (typeof rec.GEOTAG_SHOW_COORDS === 'boolean') out.GEOTAG_SHOW_COORDS = rec.GEOTAG_SHOW_COORDS;
  if (typeof rec.GEOTAG_SHOW_TIMESTAMP === 'boolean') {
    out.GEOTAG_SHOW_TIMESTAMP = rec.GEOTAG_SHOW_TIMESTAMP;
  }

  return Object.keys(out).length ? out : undefined;
}

export function extractUserScopedSettings(settings: InstansiSettings): UserInstansiSettings {
  return {
    NAMA_INSTANSI: settings.NAMA_INSTANSI,
    ALAMAT_KOP: settings.ALAMAT_KOP,
    JUDUL_LAPORAN: settings.JUDUL_LAPORAN,
    LOGO_KIRI_BASE64: settings.LOGO_KIRI_BASE64 || '',
    LOGO_KANAN_BASE64: settings.LOGO_KANAN_BASE64 || '',
    TEMPAT_TTD: settings.TEMPAT_TTD,
    PAPER_SIZE: settings.PAPER_SIZE || 'A4',
    PAPER_ORIENTATION: settings.PAPER_ORIENTATION || 'portrait',
    PAPER_MARGIN_MM: settings.PAPER_MARGIN_MM ?? 15,
    GEOTAG_LOGO_BASE64: settings.GEOTAG_LOGO_BASE64 || '',
    GEOTAG_LABEL: settings.GEOTAG_LABEL || '',
    GEOTAG_POSITION: settings.GEOTAG_POSITION || 'bottom-left',
    GEOTAG_SHOW_LOGO: settings.GEOTAG_SHOW_LOGO ?? true,
    GEOTAG_SHOW_COORDS: settings.GEOTAG_SHOW_COORDS ?? true,
    GEOTAG_SHOW_TIMESTAMP: settings.GEOTAG_SHOW_TIMESTAMP ?? true,
  };
}

export function getEffectiveUserSettings(
  user:
    | Pick<UserProfile, 'ID_User' | 'Role' | 'Unit_Kerja' | 'User_Settings' | 'Google_Drive_Links' | 'Active_Drive_Id'>
    | null
    | undefined,
  globalSettings: InstansiSettings,
): InstansiSettings {
  const baseline = buildBaselineUserInstansiSettings(user?.Unit_Kerja);
  const { links: driveLinks, activeDriveId } = getEffectiveUserDriveLinks(user, globalSettings);
  const personal = sanitizeUserSettings(user?.User_Settings);

  if (!user) {
    return {
      ...globalSettings,
      GOOGLE_DRIVE_LINKS: driveLinks,
      ACTIVE_DRIVE_ID: activeDriveId,
    };
  }

  if (user.Role === 'Admin') {
    return {
      ...globalSettings,
      ...baseline,
      ...(personal
        ? personal
        : {
            NAMA_INSTANSI: globalSettings.NAMA_INSTANSI,
            ALAMAT_KOP: globalSettings.ALAMAT_KOP,
            JUDUL_LAPORAN: globalSettings.JUDUL_LAPORAN,
            LOGO_KIRI_BASE64: globalSettings.LOGO_KIRI_BASE64,
            LOGO_KANAN_BASE64: globalSettings.LOGO_KANAN_BASE64,
            TEMPAT_TTD: globalSettings.TEMPAT_TTD,
            PAPER_SIZE: globalSettings.PAPER_SIZE || 'A4',
            PAPER_ORIENTATION: globalSettings.PAPER_ORIENTATION || 'portrait',
            PAPER_MARGIN_MM: globalSettings.PAPER_MARGIN_MM ?? 15,
            GEOTAG_LOGO_BASE64: globalSettings.GEOTAG_LOGO_BASE64 || '',
            GEOTAG_LABEL: globalSettings.GEOTAG_LABEL || baseline.GEOTAG_LABEL,
            GEOTAG_POSITION: globalSettings.GEOTAG_POSITION || 'bottom-left',
            GEOTAG_SHOW_LOGO: globalSettings.GEOTAG_SHOW_LOGO ?? true,
            GEOTAG_SHOW_COORDS: globalSettings.GEOTAG_SHOW_COORDS ?? true,
            GEOTAG_SHOW_TIMESTAMP: globalSettings.GEOTAG_SHOW_TIMESTAMP ?? true,
          }),
      GOOGLE_DRIVE_LINKS: driveLinks,
      ACTIVE_DRIVE_ID: activeDriveId,
    };
  }

  return {
    ...globalSettings,
    ...baseline,
    ...(personal || {}),
    GOOGLE_DRIVE_LINKS: driveLinks,
    ACTIVE_DRIVE_ID: activeDriveId,
  };
}

export function buildScopedUserBackupPayload(
  db: EkinerjaDatabase,
  targetUserId: string,
): EkinerjaDatabase {
  const targetUser = db.users.find((u) => u.ID_User === targetUserId);
  return {
    users: targetUser ? [targetUser] : [],
    rhk: db.rhk.filter((r) => r.ID_User === targetUserId),
    realisasi: db.realisasi.filter((l) => l.ID_User === targetUserId),
    attachments: (db.attachments || []).filter((a) => a.ID_User === targetUserId),
    finalizedReports: (db.finalizedReports || []).filter((f) => f.ID_User === targetUserId),
    orders: (db.orders || []).filter((o) => o.ID_User === targetUserId),
    messages: (db.messages || []).filter((m) => m.ID_User === targetUserId),
    settings: getEffectiveUserSettings(targetUser, db.settings),
  };
}

export function getRealisasiPhotos(
  item?: Pick<RealisasiKinerja, 'Foto_Base64_Atau_URL' | 'Foto_List'> | null,
): string[] {
  if (!item) return [];
  const list: string[] = [];
  const seen = new Set<string>();

  if (Array.isArray(item.Foto_List)) {
    for (const src of item.Foto_List) {
      const clean = typeof src === 'string' ? src.trim() : '';
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push(clean);
      }
    }
  }

  const single =
    typeof item.Foto_Base64_Atau_URL === 'string' ? item.Foto_Base64_Atau_URL.trim() : '';
  if (single && !seen.has(single)) {
    seen.add(single);
    if (list.length === 0) {
      list.push(single);
    } else {
      list.unshift(single);
    }
  }

  return list;
}

export function buildRealisasiPhotoFields(photos: string[]): {
  Foto_Base64_Atau_URL: string;
  Foto_List: string[];
} {
  const cleanList: string[] = [];
  const seen = new Set<string>();
  for (const raw of photos || []) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      cleanList.push(clean);
    }
  }
  return {
    Foto_Base64_Atau_URL: cleanList[0] || '',
    Foto_List: cleanList,
  };
}

export type BulkDateScope = 'today' | 'single' | 'range' | 'month' | 'custom_dates';
export type BulkScheduleMode = 'shift' | 'outside_shift';

export interface BulkActivityDraft {
  id: string;
  rhkId: string;
  judul: string;
  deskripsiStyle: DescriptionStyle;
  deskripsi: string;
  startTime: string;
  durationMinutes: number;
  kuantitas: number;
  linkBukti: string;
  photos: string[];
  aiMatchReason?: string;
}

function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function expandBulkTargetDates(params: {
  scope: BulkDateScope;
  todayIso?: string;
  singleDate?: string;
  startDate?: string;
  endDate?: string;
  monthYear?: string; // YYYY-MM
  customDates?: string[];
  includeWeekends?: boolean;
}): string[] {
  const includeWeekends = params.includeWeekends ?? true;
  const today = params.todayIso && isValidIsoDate(params.todayIso)
    ? params.todayIso
    : new Date().toISOString().slice(0, 10);

  const filterWeekend = (iso: string): boolean => {
    if (includeWeekends) return true;
    const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
    const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return day !== 0 && day !== 6;
  };

  if (params.scope === 'today') {
    return [today];
  }

  if (params.scope === 'single') {
    const target = String(params.singleDate || '').trim();
    return isValidIsoDate(target) ? [target] : [];
  }

  if (params.scope === 'custom_dates') {
    const unique = Array.from(
      new Set((params.customDates || []).map((d) => String(d || '').trim()).filter(isValidIsoDate)),
    ).sort();
    return unique;
  }

  if (params.scope === 'month') {
    const my = String(params.monthYear || '').trim();
    const match = my.match(/^(\d{4})-(\d{2})$/);
    if (!match) return [];
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    if (month < 1 || month > 12) return [];
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const results: string[] = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (filterWeekend(iso)) results.push(iso);
    }
    return results;
  }

  // scope === 'range'
  const start = String(params.startDate || '').trim();
  const end = String(params.endDate || '').trim();
  if (!isValidIsoDate(start) || !isValidIsoDate(end)) return [];
  const [sy, sm, sd] = start.split('-').map((n) => parseInt(n, 10));
  const [ey, em, ed] = end.split('-').map((n) => parseInt(n, 10));
  let curMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (curMs > endMs) return [];

  const results: string[] = [];
  const dayMs = 24 * 60 * 60 * 1000;
  for (let count = 0; count < 366 && curMs <= endMs; count += 1) {
    const iso = new Date(curMs).toISOString().slice(0, 10);
    if (filterWeekend(iso)) results.push(iso);
    curMs += dayMs;
  }
  return results;
}

export function buildBulkRealisasiPayloads(params: {
  userId: string;
  dates: string[];
  drafts: BulkActivityDraft[];
  scheduleMode: BulkScheduleMode;
  selectedShift: ShiftKerja;
  rhkList: MasterRHK[];
  existingRealisasi: RealisasiKinerja[];
  autoSequencePerDate?: boolean;
}): Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'>[] {
  const {
    userId,
    dates,
    drafts,
    scheduleMode,
    selectedShift,
    rhkList,
    existingRealisasi,
    autoSequencePerDate = true,
  } = params;

  const cleanDates = Array.from(new Set(dates.filter(isValidIsoDate))).sort();
  const validDrafts = drafts.filter((d) => String(d.judul || '').trim().length > 0 && d.rhkId);
  if (!cleanDates.length || !validDrafts.length) return [];

  const results: Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'>[] = [];
  const workingRealisasi = [...existingRealisasi];

  for (const dateIso of cleanDates) {
    let cursorStart: string | null = null;
    if (autoSequencePerDate) {
      if (scheduleMode === 'shift' && selectedShift !== 'Di Luar Shift') {
        const nextSched = resolveNextActivitySchedule({
          realisasiList: workingRealisasi,
          userId,
          dateIso,
          preferredShift: selectedShift,
        });
        cursorStart = nextSched.startTime;
      } else {
        cursorStart = validDrafts[0].startTime || '16:00';
      }
    }

    for (const draft of validDrafts) {
      const startTime = autoSequencePerDate && cursorStart
        ? cursorStart
        : draft.startTime || getShiftDefaultStartTime(selectedShift);
      const durationMinutes = Math.max(5, Math.min(720, Math.round(Number(draft.durationMinutes) || 60)));
      const jamRange = formatTimeRangeDot(startTime, durationMinutes);
      const effectiveShift: ShiftKerja =
        scheduleMode === 'outside_shift' || selectedShift === 'Di Luar Shift'
          ? 'Di Luar Shift'
          : selectedShift;

      const matchedRhk =
        rhkList.find((r) => r.ID_RHK === draft.rhkId) || matchBestRhk(draft.judul, rhkList);
      const cleanTitle = draft.judul.trim();
      const cleanDesc =
        String(draft.deskripsi || '').trim() ||
        buildFallbackNarrative(cleanTitle, matchedRhk, draft.deskripsiStyle || 'lengkap');
      const photoFields = buildRealisasiPhotoFields(draft.photos || []);

      const entry: Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'> = {
        ID_User: userId,
        ID_RHK: draft.rhkId,
        Tanggal: dateIso,
        Jam_Kegiatan: jamRange,
        Shift_Kerja: effectiveShift,
        Judul_Kegiatan: cleanTitle,
        Deskripsi_AI: cleanDesc,
        Kuantitas_Realisasi: Math.max(1, Math.round(Number(draft.kuantitas) || 1)),
        Link_Bukti: String(draft.linkBukti || '').trim(),
        Foto_Base64_Atau_URL: photoFields.Foto_Base64_Atau_URL,
        Foto_List: photoFields.Foto_List,
      };

      results.push(entry);

      if (autoSequencePerDate) {
        cursorStart = computeEndTime(startTime, durationMinutes);
      }

      workingRealisasi.push({
        ...entry,
        ID_Laporan: `TMP-${results.length}`,
        Status_Verifikasi: 'Selesai',
        Catatan_Penilai: '',
      });
    }
  }

  return results;
}

export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + Math.trunc(deltaDays)));
  return dt.toISOString().slice(0, 10);
}

export interface RhkAiCandidate {
  ID_RHK: string;
  Nomor_RHK: number;
  Jenis_RHK: 'Utama' | 'Tambahan';
  Rencana_Hasil_Kerja: string;
  Rencana_Aksi: string;
  Target_Kuantitas: number;
  Satuan: string;
  Konteks_Data_Excel?: string;
}

export function extractExcelContextForRhk(analisisJson?: string): string {
  const raw = String(analisisJson || '').trim();
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as Partial<ExcelAnalysisData>;
    const parts: string[] = [];
    if (parsed.fileName) parts.push(`Berkas: ${parsed.fileName}`);
    if (parsed.totalRows) parts.push(`${parsed.totalRows} baris`);
    if (Array.isArray(parsed.numericStats) && parsed.numericStats.length) {
      parts.push(
        parsed.numericStats
          .slice(0, 4)
          .map((n) => `${n.kolom} (total ${n.total}, rerata ${n.rataRata})`)
          .join('; '),
      );
    }
    if (parsed.insight) parts.push(parsed.insight);
    return parts.join(' | ').slice(0, 600);
  } catch {
    return raw.slice(0, 300);
  }
}

export function buildRhkAiCatalog(rhkList: MasterRHK[]): RhkAiCandidate[] {
  return (rhkList || []).map((r, idx) => ({
    ID_RHK: r.ID_RHK,
    Nomor_RHK: idx + 1,
    Jenis_RHK: r.Jenis_RHK || 'Utama',
    Rencana_Hasil_Kerja: r.Rencana_Hasil_Kerja || '',
    Rencana_Aksi: r.Rencana_Aksi || '',
    Target_Kuantitas: Number(r.Target_Kuantitas || 1),
    Satuan: r.Satuan || 'Laporan',
    Konteks_Data_Excel: extractExcelContextForRhk(r.Analisis_Excel_JSON),
  }));
}

export function resolveMatchedRhkId(
  aiIdRhk: string | undefined,
  rhkList: MasterRHK[],
  fallbackText = '',
): string {
  if (!rhkList.length) return '';
  const cleanAiId = String(aiIdRhk || '').trim();
  if (cleanAiId) {
    const exact = rhkList.find((r) => r.ID_RHK === cleanAiId);
    if (exact) return exact.ID_RHK;

    const ci = rhkList.find((r) => r.ID_RHK.toLowerCase() === cleanAiId.toLowerCase());
    if (ci) return ci.ID_RHK;

    const ordinalMatch = cleanAiId.match(/^RHK\s*[-#]?\s*(\d+)$/i);
    if (ordinalMatch) {
      const idx = parseInt(ordinalMatch[1], 10) - 1;
      if (idx >= 0 && idx < rhkList.length) return rhkList[idx].ID_RHK;
    }

    const textMatch = rhkList.find(
      (r) => r.Rencana_Hasil_Kerja.toLowerCase().includes(cleanAiId.toLowerCase()),
    );
    if (textMatch) return textMatch.ID_RHK;
  }

  const best = matchBestRhk(fallbackText, rhkList);
  return best?.ID_RHK || rhkList[0].ID_RHK;
}

export function sanitizeAiPlainText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^[#>*]+\s+/gm, '')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripJsonCodeFences(rawText: string): string {
  const trimmed = String(rawText || '').trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch?.[1]) return fenceMatch[1].trim();
  return trimmed;
}

export interface AiMatchSingleResult {
  id_rhk: string;
  judul: string;
  deskripsi: string;
  alasan_pencocokan: string;
  match_score: number;
  tanggal: string;
  jam: string;
  shift: ShiftKerja | '';
  kuantitas: number;
}

export function parseAiMatchSingleResponse(
  rawText: string,
  rhkList: MasterRHK[],
  fallbackText = '',
): AiMatchSingleResult {
  const parsed = JSON.parse(stripJsonCodeFences(rawText)) as Record<string, unknown>;
  const judul = sanitizeAiPlainText(parsed.judul || fallbackText || 'Pelaksanaan Kegiatan Kedinasan');
  const deskripsi = sanitizeAiPlainText(parsed.deskripsi);
  const alasan = sanitizeAiPlainText(
    parsed.alasan_pencocokan || 'Diselaraskan dengan substansi RHK dan Rencana Aksi terkait.',
  );
  const idRhk = resolveMatchedRhkId(
    typeof parsed.id_rhk === 'string' ? parsed.id_rhk : undefined,
    rhkList,
    `${judul} ${deskripsi} ${fallbackText}`,
  );
  const rawScore = Number(parsed.match_score);
  const matchScore = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : 90;

  const rawDate = String(parsed.tanggal || '').trim();
  const tanggal = isValidIsoDate(rawDate) ? rawDate : '';
  const rawJam = String(parsed.jam || '').trim();
  const jam = parseTimeAndDurationFromAi(rawJam) ? rawJam : '';
  const rawShift = String(parsed.shift || '').trim();
  const shift: ShiftKerja | '' =
    rawShift === 'Pagi' ||
    rawShift === 'Siang' ||
    rawShift === 'Malam' ||
    rawShift === 'Di Luar Shift'
      ? rawShift
      : '';
  const rawQty = Number(parsed.kuantitas);
  const kuantitas = Number.isFinite(rawQty) && rawQty >= 1 ? Math.round(rawQty) : 1;

  return {
    id_rhk: idRhk,
    judul,
    deskripsi,
    alasan_pencocokan: alasan,
    match_score: matchScore,
    tanggal,
    jam,
    shift,
    kuantitas,
  };
}

export interface AiMatchBulkItemResult {
  row_id: string;
  id_rhk: string;
  judul: string;
  deskripsi: string;
  alasan_pencocokan: string;
  match_score: number;
}

export function parseAiMatchBulkResponse(
  rawText: string,
  rhkList: MasterRHK[],
  inputRows: Array<{ id: string; judul: string }>,
): AiMatchBulkItemResult[] {
  const parsed = JSON.parse(stripJsonCodeFences(rawText)) as {
    items?: Array<Record<string, unknown>>;
  };
  const items = Array.isArray(parsed?.items) ? parsed.items : [];

  return inputRows.map((row, idx) => {
    const matched =
      items.find((it) => String(it?.row_id || '') === row.id) || items[idx] || {};
    const judul = sanitizeAiPlainText(matched.judul || row.judul || 'Kegiatan Kedinasan');
    const deskripsi = sanitizeAiPlainText(matched.deskripsi);
    const alasan = sanitizeAiPlainText(
      matched.alasan_pencocokan || 'Dicocokkan dengan indikator RHK dan Rencana Aksi terkait.',
    );
    const idRhk = resolveMatchedRhkId(
      typeof matched.id_rhk === 'string' ? matched.id_rhk : undefined,
      rhkList,
      `${judul} ${deskripsi} ${row.judul}`,
    );
    const rawScore = Number(matched.match_score);
    const matchScore = Number.isFinite(rawScore)
      ? Math.max(0, Math.min(100, Math.round(rawScore)))
      : 90;

    return {
      row_id: row.id,
      id_rhk: idRhk,
      judul,
      deskripsi,
      alasan_pencocokan: alasan,
      match_score: matchScore,
    };
  });
}




