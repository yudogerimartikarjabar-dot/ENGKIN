import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Archive,
  Building2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  MapPin,
  Pencil,
  Printer,
  Save,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AnalyzedAttachment,
  AppTab,
  ExcelAnalysisData,
  FinalizedReportRecord,
  GeotagPosition,
  GoogleDriveTarget,
  InstansiSettings,
  MasterRHK,
  PaperOrientation,
  PaperSize,
  RealisasiKinerja,
  ShiftKerja,
  UserProfile,
} from '../types/ekinerja';
import {
  buildConsolidatedRhkReport,
  buildDailyReportHistory,
  canAccessMenu,
  computeDailyWorkSummary,
  DailyReportHistoryEntry,
  formatFinalReportTitle,
  formatPeriodeBulanTahun,
  formatTanggalIndoShort,
  getEffectiveUserDriveLinks,
  getLocalTodayIso,
  getPaperDimensionsMm,
  getRealisasiPhotos,
  shiftIsoDateDays,
  sortRealisasiSequentially,
} from '../utils/ekinerjaLogic';
import {
  buildEkinerjaPdfBlob,
  downloadEkinerjaPdf,
  type ReportDisplayMode,
} from '../utils/pdfExport';
import {
  getGoogleDriveAccessToken,
  getGoogleDriveAuthState,
  type GoogleDriveAuthState,
  initGoogleDriveAuthListener,
  signInGoogleDrive,
  signOutGoogleDrive,
  uploadPdfBlobToGoogleDrive,
} from '../services/googleDriveClient';
import { DailyWorkBanner } from './DailyWorkBanner';
import { AttachmentUploaderCard } from './AttachmentUploaderCard';
import { GoogleDriveConfigCard } from './GoogleDriveConfigCard';

interface LaporanViewProps {
  currentUser: UserProfile;
  rhkList: MasterRHK[];
  realisasiList: RealisasiKinerja[];
  attachments: AnalyzedAttachment[];
  finalizedReports: FinalizedReportRecord[];
  settings: InstansiSettings;
  onSaveSettings: (settings: InstansiSettings) => void;
  onSaveUserDriveConfig: (nextLinks: GoogleDriveTarget[], nextActiveId: string) => void;
  onSaveProfile: (profile: UserProfile) => void;
  onUpdateRhkText: (idRhk: string, rencanaHasilKerja: string) => void;
  onUpdateRealisasi: (idLaporan: string, patch: Partial<RealisasiKinerja>) => void;
  onEditRealisasi?: (item: RealisasiKinerja) => void;
  onAddAttachment: (attachment: AnalyzedAttachment) => void;
  onUpdateAttachment: (idLampiran: string, patch: Partial<AnalyzedAttachment>) => void;
  onRemoveAttachment: (idLampiran: string) => void;
  onSaveFinalizedReport: (record: FinalizedReportRecord) => void;
  onSwitchTab: (tab: AppTab) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

const MONTH_OPTIONS = [
  { value: 'ALL', label: 'Semua Bulan' },
  { value: '01', label: 'Januari' },
  { value: '02', label: 'Februari' },
  { value: '03', label: 'Maret' },
  { value: '04', label: 'April' },
  { value: '05', label: 'Mei' },
  { value: '06', label: 'Juni' },
  { value: '07', label: 'Juli' },
  { value: '08', label: 'Agustus' },
  { value: '09', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' },
];

export const LaporanView: React.FC<LaporanViewProps> = ({
  currentUser,
  rhkList,
  realisasiList,
  attachments,
  finalizedReports,
  settings,
  onSaveSettings,
  onSaveUserDriveConfig,
  onSaveProfile,
  onUpdateRhkText,
  onUpdateRealisasi,
  onEditRealisasi,
  onAddAttachment,
  onUpdateAttachment,
  onRemoveAttachment,
  onSaveFinalizedReport,
  onSwitchTab,
  onNotify,
}) => {
  const canAccessDriveConfig = canAccessMenu(currentUser, 'drive_config');
  const canInput = canAccessMenu(currentUser, 'input');
  const canPengaturan = canAccessMenu(currentUser, 'pengaturan');

  const myRhk = rhkList.filter((r) => r.ID_User === currentUser.ID_User);
  const myLap = sortRealisasiSequentially(
    realisasiList.filter((l) => l.ID_User === currentUser.ID_User),
  );
  const myAttachments = attachments.filter((a) => a.ID_User === currentUser.ID_User);
  const myFinalized = finalizedReports.filter((f) => f.ID_User === currentUser.ID_User);

  const todayIso = getLocalTodayIso();

  const [reportMode, setReportMode] = useState<ReportDisplayMode>('per_rhk');
  const [filterRhk, setFilterRhk] = useState('ALL');
  const [filterBulan, setFilterBulan] = useState('ALL');
  const [selectedDate, setSelectedDate] = useState<string>(() => todayIso);
  const [consolidatedYear, setConsolidatedYear] = useState<number>(() => {
    const firstYear = myRhk[0]?.Periode_Tahun || Number(todayIso.split('-')[0]);
    return firstYear || new Date().getFullYear();
  });
  const [filterSingleDay, setFilterSingleDay] = useState<boolean>(true);
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [showPaperPanel, setShowPaperPanel] = useState(false);
  const [showKopEditorPanel, setShowKopEditorPanel] = useState(false);
  const [kopNamaInstansi, setKopNamaInstansi] = useState(settings.NAMA_INSTANSI);
  const [kopAlamat, setKopAlamat] = useState(settings.ALAMAT_KOP);
  const [kopJudulLaporan, setKopJudulLaporan] = useState(settings.JUDUL_LAPORAN);
  const [kopTempatTtd, setKopTempatTtd] = useState(settings.TEMPAT_TTD);
  const [kopLogoKiri, setKopLogoKiri] = useState(settings.LOGO_KIRI_BASE64 || '');
  const [kopLogoKanan, setKopLogoKanan] = useState(settings.LOGO_KANAN_BASE64 || '');
  const [kopGeotagLogo, setKopGeotagLogo] = useState(settings.GEOTAG_LOGO_BASE64 || '');
  const [kopGeotagLabel, setKopGeotagLabel] = useState(
    settings.GEOTAG_LABEL || currentUser.Unit_Kerja || '',
  );
  const [kopGeotagPos, setKopGeotagPos] = useState<GeotagPosition>(
    settings.GEOTAG_POSITION || 'bottom-left',
  );
  const [kopPaperSize, setKopPaperSize] = useState<PaperSize>(settings.PAPER_SIZE || 'A4');
  const [kopPaperOrientation, setKopPaperOrientation] = useState<PaperOrientation>(
    settings.PAPER_ORIENTATION || 'portrait',
  );
  const [kopPaperMarginMm, setKopPaperMarginMm] = useState<number>(settings.PAPER_MARGIN_MM ?? 15);
  const [kopUnitKerja, setKopUnitKerja] = useState(currentUser.Unit_Kerja || '');
  const [kopNamaPegawai, setKopNamaPegawai] = useState(currentUser.Nama_Lengkap || '');
  const [kopNipPegawai, setKopNipPegawai] = useState(currentUser.NIP || '');
  const [kopJabatanPegawai, setKopJabatanPegawai] = useState(currentUser.Jabatan || '');
  const [kopGeotagShowLogo, setKopGeotagShowLogo] = useState<boolean>(
    settings.GEOTAG_SHOW_LOGO ?? true,
  );
  const [kopGeotagShowCoords, setKopGeotagShowCoords] = useState<boolean>(
    settings.GEOTAG_SHOW_COORDS ?? true,
  );
  const [kopGeotagShowTimestamp, setKopGeotagShowTimestamp] = useState<boolean>(
    settings.GEOTAG_SHOW_TIMESTAMP ?? true,
  );

  const [uploadingDriveId, setUploadingDriveId] = useState<string | null>(null);
  const [googleAuthState, setGoogleAuthState] = useState<GoogleDriveAuthState>(() =>
    getGoogleDriveAuthState(),
  );
  const reportContainerRef = useRef<HTMLDivElement>(null);

  const kopSettingsSig = JSON.stringify([
    currentUser.ID_User,
    currentUser.Nama_Lengkap,
    currentUser.NIP,
    currentUser.Jabatan,
    currentUser.Unit_Kerja,
    settings.NAMA_INSTANSI,
    settings.ALAMAT_KOP,
    settings.JUDUL_LAPORAN,
    settings.TEMPAT_TTD,
    settings.LOGO_KIRI_BASE64 || '',
    settings.LOGO_KANAN_BASE64 || '',
    settings.GEOTAG_LOGO_BASE64 || '',
    settings.GEOTAG_LABEL || '',
    settings.GEOTAG_POSITION || 'bottom-left',
    settings.GEOTAG_SHOW_LOGO ?? true,
    settings.GEOTAG_SHOW_COORDS ?? true,
    settings.GEOTAG_SHOW_TIMESTAMP ?? true,
    settings.PAPER_SIZE || 'A4',
    settings.PAPER_ORIENTATION || 'portrait',
    settings.PAPER_MARGIN_MM ?? 15,
  ]);
  const lastKopSettingsSigRef = useRef<string>(kopSettingsSig);

  useEffect(() => {
    if (lastKopSettingsSigRef.current === kopSettingsSig) return;
    lastKopSettingsSigRef.current = kopSettingsSig;
    setKopNamaInstansi(settings.NAMA_INSTANSI);
    setKopAlamat(settings.ALAMAT_KOP);
    setKopJudulLaporan(settings.JUDUL_LAPORAN);
    setKopTempatTtd(settings.TEMPAT_TTD);
    setKopLogoKiri(settings.LOGO_KIRI_BASE64 || '');
    setKopLogoKanan(settings.LOGO_KANAN_BASE64 || '');
    setKopGeotagLogo(settings.GEOTAG_LOGO_BASE64 || '');
    setKopGeotagLabel(settings.GEOTAG_LABEL || currentUser.Unit_Kerja || '');
    setKopGeotagPos(settings.GEOTAG_POSITION || 'bottom-left');
    setKopGeotagShowLogo(settings.GEOTAG_SHOW_LOGO ?? true);
    setKopGeotagShowCoords(settings.GEOTAG_SHOW_COORDS ?? true);
    setKopGeotagShowTimestamp(settings.GEOTAG_SHOW_TIMESTAMP ?? true);
    setKopPaperSize(settings.PAPER_SIZE || 'A4');
    setKopPaperOrientation(settings.PAPER_ORIENTATION || 'portrait');
    setKopPaperMarginMm(settings.PAPER_MARGIN_MM ?? 15);
    setKopUnitKerja(currentUser.Unit_Kerja || '');
    setKopNamaPegawai(currentUser.Nama_Lengkap || '');
    setKopNipPegawai(currentUser.NIP || '');
    setKopJabatanPegawai(currentUser.Jabatan || '');
  }, [kopSettingsSig, settings, currentUser]);

  useEffect(() => {
    return initGoogleDriveAuthListener(setGoogleAuthState);
  }, []);

  const paperSize: PaperSize = settings.PAPER_SIZE || 'A4';
  const paperOrientation: PaperOrientation = settings.PAPER_ORIENTATION || 'portrait';
  const paperMarginMm = settings.PAPER_MARGIN_MM ?? 15;
  const paperDims = getPaperDimensionsMm(paperSize, orientationFallback(paperOrientation));

  function orientationFallback(o: PaperOrientation): PaperOrientation {
    return o;
  }

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>([2025, 2026, 2027, consolidatedYear]);
    myRhk.forEach((r) => {
      if (r.Periode_Tahun) yearSet.add(Number(r.Periode_Tahun));
    });
    myLap.forEach((l) => {
      const y = Number(String(l.Tanggal || '').slice(0, 4));
      if (!Number.isNaN(y) && y >= 2020) yearSet.add(y);
    });
    return Array.from(yearSet).sort((a, b) => a - b);
  }, [myRhk, myLap, consolidatedYear]);

  const rhkToRender =
    filterRhk === 'ALL' ? myRhk : myRhk.filter((r) => r.ID_RHK === filterRhk);

  const todayStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const activeRhkLabel = (() => {
    if (reportMode === 'daily_combined' || filterRhk === 'ALL') {
      const uniqueDayRhks = new Set(
        myLap.filter((l) => l.Tanggal === selectedDate).map((l) => l.ID_RHK),
      );
      if (uniqueDayRhks.size === 1) {
        const onlyId = Array.from(uniqueDayRhks)[0];
        const idx = myRhk.findIndex((r) => r.ID_RHK === onlyId);
        return idx >= 0 ? `RHK ${idx + 1}` : 'RHK 1';
      }
      return 'RHK Gabungan';
    }
    const idx = myRhk.findIndex((r) => r.ID_RHK === filterRhk);
    return idx >= 0 ? `RHK ${idx + 1}` : 'RHK 1';
  })();

  const consolidatedData = useMemo(
    () =>
      buildConsolidatedRhkReport({
        rhkList: myRhk,
        realisasiList: myLap,
        userId: currentUser.ID_User,
        year: consolidatedYear,
        monthFilter: filterBulan,
      }),
    [myRhk, myLap, currentUser.ID_User, consolidatedYear, filterBulan],
  );

  const dailyHistory = useMemo(
    () => buildDailyReportHistory(myRhk, myLap, myFinalized, currentUser.ID_User),
    [myRhk, myLap, myFinalized, currentUser.ID_User],
  );

  const safeEmployeeName = currentUser.Nama_Lengkap.replace(/[^\w\s,-]/g, '').replace(/[.\s]+$/, '').trim();
  const computedFinalTitle =
    reportMode === 'periodic_consolidated'
      ? filterBulan === 'ALL'
        ? `Laporan RHK Tahunan ${consolidatedYear} - ${safeEmployeeName}`
        : `Laporan RHK Bulanan ${consolidatedData.periodLabel.replace('Periode : ', '')} - ${safeEmployeeName}`
      : formatFinalReportTitle(activeRhkLabel, selectedDate);

  const dailySummary = computeDailyWorkSummary(myLap, currentUser.ID_User, selectedDate, 480);

  const { links: userDriveLinks, activeDriveId: userActiveDriveId } = getEffectiveUserDriveLinks(
    currentUser,
    settings,
  );
  const activeDriveTarget =
    userDriveLinks.find((d) => d.id === userActiveDriveId) || userDriveLinks[0] || null;

  // Combine legacy Excel attachments on RHKs + new multi-format AnalyzedAttachment list for final section
  const legacyExcelAttachments: AnalyzedAttachment[] = [];
  rhkToRender.forEach((rhkObj) => {
    if (rhkObj.Analisis_Excel_JSON) {
      try {
        const parsed = JSON.parse(rhkObj.Analisis_Excel_JSON) as ExcelAnalysisData;
        legacyExcelAttachments.push({
          ID_Lampiran: `LEGACY-${rhkObj.ID_RHK}`,
          ID_User: currentUser.ID_User,
          ID_RHK: rhkObj.ID_RHK,
          Tanggal: selectedDate,
          File_Name: parsed.fileName,
          File_Type: 'excel',
          Mime_Type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          Ringkasan_Akademis: parsed.insight,
          Temuan_Utama: parsed.numericStats.map(
            (n) =>
              `${n.kolom}: Total ${n.total.toLocaleString('id-ID')}, Rerata ${n.rataRata.toLocaleString('id-ID')} (${n.minimum}-${n.maksimum})`,
          ),
          Rekomendasi:
            'Statistik data kuantitatif mendukung pencapaian indikator RHK terkait secara objektif.',
          Excel_Data: parsed,
          Created_At: new Date().toISOString(),
        });
      } catch {
        // ignore invalid legacy JSON
      }
    }
  });

  const allEndAttachments = [...myAttachments, ...legacyExcelAttachments];

  const handlePaperChange = (patch: Partial<InstansiSettings>) => {
    onSaveSettings({
      ...settings,
      ...patch,
    });
  };

  const applyKopLogoValue = (side: 'kiri' | 'kanan' | 'geotag', dataUrl: string) => {
    if (side === 'kiri') setKopLogoKiri(dataUrl);
    else if (side === 'kanan') setKopLogoKanan(dataUrl);
    else setKopGeotagLogo(dataUrl);
    onNotify(`Logo ${side} siap disimpan. Klik Simpan Kop, Logo & Kertas.`);
  };

  const handleKopLogoUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    side: 'kiri' | 'kanan' | 'geotag',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => {
      onNotify(`Gagal membaca berkas gambar logo ${side}.`, true);
    };
    reader.onload = (ev) => {
      const rawDataUrl = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (!rawDataUrl) return;
      if (file.type === 'image/svg+xml' && rawDataUrl.length < 300_000) {
        applyKopLogoValue(side, rawDataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const MAX_DIM = 320;
          const maxSide = Math.max(img.width || 1, img.height || 1);
          const scale = Math.min(1, MAX_DIM / maxSide);
          canvas.width = Math.max(1, Math.round((img.width || MAX_DIM) * scale));
          canvas.height = Math.max(1, Math.round((img.height || MAX_DIM) * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            applyKopLogoValue(side, canvas.toDataURL('image/png'));
          } else {
            applyKopLogoValue(side, rawDataUrl);
          }
        } catch {
          applyKopLogoValue(side, rawDataUrl);
        }
      };
      img.onerror = () => {
        if (rawDataUrl.startsWith('data:image/')) {
          applyKopLogoValue(side, rawDataUrl);
        } else {
          onNotify(`Format gambar logo ${side} tidak didukung.`, true);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveKopEditor = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUnit = kopUnitKerja.trim();
    const trimmedNama = kopNamaPegawai.trim() || currentUser.Nama_Lengkap;
    const trimmedNip = kopNipPegawai.trim() || currentUser.NIP;
    const trimmedJabatan = kopJabatanPegawai.trim() || currentUser.Jabatan;
    if (
      (trimmedUnit && trimmedUnit !== currentUser.Unit_Kerja) ||
      trimmedNama !== currentUser.Nama_Lengkap ||
      trimmedNip !== currentUser.NIP ||
      trimmedJabatan !== currentUser.Jabatan
    ) {
      onSaveProfile({
        ...currentUser,
        Nama_Lengkap: trimmedNama,
        NIP: trimmedNip,
        Jabatan: trimmedJabatan,
        Unit_Kerja: trimmedUnit || currentUser.Unit_Kerja,
      });
    }
    onSaveSettings({
      ...settings,
      NAMA_INSTANSI: kopNamaInstansi,
      ALAMAT_KOP: kopAlamat,
      JUDUL_LAPORAN: kopJudulLaporan,
      TEMPAT_TTD: kopTempatTtd,
      LOGO_KIRI_BASE64: kopLogoKiri,
      LOGO_KANAN_BASE64: kopLogoKanan,
      GEOTAG_LOGO_BASE64: kopGeotagLogo,
      GEOTAG_LABEL: kopGeotagLabel.trim() || trimmedUnit || currentUser.Unit_Kerja,
      GEOTAG_POSITION: kopGeotagPos,
      GEOTAG_SHOW_LOGO: kopGeotagShowLogo,
      GEOTAG_SHOW_COORDS: kopGeotagShowCoords,
      GEOTAG_SHOW_TIMESTAMP: kopGeotagShowTimestamp,
      PAPER_SIZE: kopPaperSize,
      PAPER_ORIENTATION: kopPaperOrientation,
      PAPER_MARGIN_MM: kopPaperMarginMm,
    });
    onNotify('Kop surat, logo mandiri, geotag, dan kertas akun Anda berhasil disimpan.');
  };

  const handleDownloadPdf = (
    customName?: string,
    overrideDate?: string,
    overrideMode?: ReportDisplayMode,
  ) => {
    const effectiveMode = overrideMode || reportMode;
    const effectiveDate = overrideDate || selectedDate;
    if (!rhkToRender.length && effectiveMode === 'per_rhk') {
      onNotify('Belum ada data RHK untuk diunduh sebagai PDF.', true);
      return;
    }
    downloadEkinerjaPdf({
      currentUser,
      rhkToRender,
      allMyRhk: myRhk,
      myLap,
      attachments: myAttachments,
      settings,
      filterBulan,
      consolidatedYear,
      selectedDate:
        effectiveMode === 'daily_combined' || filterSingleDay ? effectiveDate : undefined,
      reportMode: effectiveMode,
      todayStr,
      customFileName: customName || computedFinalTitle,
    });
    onNotify(`Dokumen PDF "${customName || computedFinalTitle}.pdf" berhasil diunduh.`);
  };

  const handleFinalizeAndDownload = () => {
    const record: FinalizedReportRecord = {
      ID_Final: `FIN-${Date.now().toString().slice(-6)}`,
      ID_User: currentUser.ID_User,
      Title: computedFinalTitle,
      Tanggal: selectedDate,
      RHK_Label: activeRhkLabel,
      Total_Menit_Kerja: dailySummary.totalMinutes,
      Drive_Target_Label: activeDriveTarget?.label,
      Drive_Folder_Url: activeDriveTarget?.folderUrl,
      Created_At: new Date().toISOString(),
    };
    onSaveFinalizedReport(record);
    handleDownloadPdf(computedFinalTitle);
  };

  const handleRedownloadHistoryDay = (entry: DailyReportHistoryEntry) => {
    handleDownloadPdf(entry.title, entry.dateIso, 'daily_combined');
  };

  const handleConnectGoogle = async () => {
    try {
      const { user } = await signInGoogleDrive();
      setGoogleAuthState({
        connected: true,
        email: user.email,
        displayName: user.displayName,
      });
      onNotify(`Akun Google (${user.email || 'Google Drive'}) siap untuk upload langsung.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungkan akun Google Drive.';
      onNotify(msg, true);
    }
  };

  const handleDisconnectGoogle = async () => {
    try {
      await signOutGoogleDrive();
      setGoogleAuthState({ connected: false, email: null, displayName: null });
      onNotify('Koneksi akun Google Drive diputuskan.');
    } catch {
      onNotify('Gagal memutuskan koneksi akun Google.', true);
    }
  };

  const handleSendReportToDrive = async (
    target: GoogleDriveTarget,
    overrideDate?: string,
    overrideTitle?: string,
  ) => {
    if (!canAccessDriveConfig) {
      onNotify('Menu Google Drive tidak diaktifkan untuk akun Anda.', true);
      return;
    }

    const targetDate = overrideDate || selectedDate;
    const targetMode: ReportDisplayMode =
      !overrideDate && reportMode === 'periodic_consolidated'
        ? 'periodic_consolidated'
        : 'daily_combined';
    const daySummary = computeDailyWorkSummary(myLap, currentUser.ID_User, targetDate, 480);
    const title =
      overrideTitle ||
      (targetMode === 'periodic_consolidated'
        ? computedFinalTitle
        : formatFinalReportTitle(activeRhkLabel, targetDate));

    setUploadingDriveId(target.id);
    try {
      let accessToken = getGoogleDriveAccessToken();
      if (!accessToken) {
        const authResult = await signInGoogleDrive();
        accessToken = authResult.accessToken;
        setGoogleAuthState({
          connected: true,
          email: authResult.user.email,
          displayName: authResult.user.displayName,
        });
      }

      const { blob, fileName } = buildEkinerjaPdfBlob({
        currentUser,
        rhkToRender: rhkToRender.length ? rhkToRender : myRhk,
        allMyRhk: myRhk,
        myLap,
        attachments: myAttachments,
        settings,
        filterBulan,
        consolidatedYear,
        selectedDate: targetMode === 'daily_combined' ? targetDate : undefined,
        reportMode: targetMode,
        todayStr,
        customFileName: title,
      });

      const uploaded = await uploadPdfBlobToGoogleDrive({
        accessToken,
        blob,
        fileName,
        folderUrl: target.folderUrl,
      });

      const record: FinalizedReportRecord = {
        ID_Final: `FIN-${Date.now().toString().slice(-6)}`,
        ID_User: currentUser.ID_User,
        Title: title,
        Tanggal: targetDate,
        RHK_Label:
          targetMode === 'periodic_consolidated' ? 'RHK Gabungan Periode' : activeRhkLabel,
        Total_Menit_Kerja: daySummary.totalMinutes,
        Drive_Target_Label: target.label,
        Drive_Folder_Url: target.folderUrl,
        Created_At: new Date().toISOString(),
      };
      onSaveFinalizedReport(record);

      const nowIso = new Date().toISOString();
      const updatedLinks = userDriveLinks.map((d) =>
        d.id === target.id
          ? {
              ...d,
              lastSentAt: nowIso,
              lastSentTitle: title,
              lastUploadedFileUrl: uploaded.webViewLink,
            }
          : d,
      );
      onSaveUserDriveConfig(updatedLinks, target.id);

      onNotify(
        `Laporan "${uploaded.name}" berhasil dikirim langsung ke Google Drive "${target.label}".`,
      );
    } catch (err) {
      setGoogleAuthState(getGoogleDriveAuthState());
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengirim laporan langsung ke Google Drive.';
      onNotify(msg, true);
    } finally {
      setUploadingDriveId(null);
    }
  };

  const handleExportWord = () => {
    const pages = reportContainerRef.current?.querySelectorAll('[data-report-page="true"]');
    const joinedHtml = pages?.length
      ? Array.from(pages)
          .map((el, idx) =>
            idx > 0
              ? `<br clear="all" style="page-break-before:always" />${el.innerHTML}`
              : el.innerHTML,
          )
          .join('')
      : reportContainerRef.current?.innerHTML || '';

    const wordDocHtml = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office'
            xmlns:w='urn:schemas-microsoft-com:office:word'
            xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset="utf-8">
        <title>${computedFinalTitle}</title>
        <style>
          @page Section1 {
            size: ${paperDims.widthMm}mm ${paperDims.heightMm}mm;
            margin: ${paperMarginMm}mm;
          }
          div.Section1 { page: Section1; }
          body { font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000000; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #000000; padding: 6px; vertical-align: middle; }
        </style>
      </head>
      <body><div class="Section1">${joinedHtml}</div></body>
      </html>
    `;

    const blob = new Blob(['\ufeff', wordDocHtml], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${computedFinalTitle}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(`Dokumen Word "${computedFinalTitle}.doc" berhasil diunduh.`);
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const wsRhk = XLSX.utils.json_to_sheet(
      myRhk.map((r, i) => ({
        No_RHK: `RHK ${i + 1}`,
        ID_RHK: r.ID_RHK,
        Periode_Tahun: r.Periode_Tahun,
        Jenis_RHK: r.Jenis_RHK,
        Rencana_Hasil_Kerja: r.Rencana_Hasil_Kerja,
        Rencana_Aksi: r.Rencana_Aksi,
        Target: r.Target_Kuantitas,
        Satuan: r.Satuan,
      })),
    );

    const wsLap = XLSX.utils.json_to_sheet(
      myLap.map((l, i) => {
        const rhkIdx = myRhk.findIndex((r) => r.ID_RHK === l.ID_RHK);
        return {
          No_Urut: i + 1,
          RHK: rhkIdx >= 0 ? `RHK ${rhkIdx + 1}` : l.ID_RHK,
          Tanggal: l.Tanggal,
          Jam: l.Jam_Kegiatan || '-',
          Shift: l.Shift_Kerja,
          Judul_Kegiatan: l.Judul_Kegiatan,
          Deskripsi_Kegiatan: l.Deskripsi_AI,
          Output: l.Kuantitas_Realisasi,
          Status: l.Status_Verifikasi,
        };
      }),
    );

    XLSX.utils.book_append_sheet(wb, wsRhk, 'Master_RHK');
    XLSX.utils.book_append_sheet(wb, wsLap, 'Laporan_Berurutan');

    if (reportMode === 'periodic_consolidated') {
      const wsMatrix = XLSX.utils.json_to_sheet(
        consolidatedData.rhkSummaries.map((s) => ({
          Kode_RHK: `RHK ${s.rhkNumber}`,
          Rencana_Hasil_Kerja: s.rhk.Rencana_Hasil_Kerja,
          Target: s.target,
          Satuan: s.rhk.Satuan,
          Realisasi_Periode: s.periodVolume,
          Jumlah_Kegiatan: s.periodActivitiesCount,
          Jam_Kerja: s.periodHoursText,
          Capaian_Persen: `${s.percentage}%`,
          Status: s.statusLabel,
        })),
      );
      XLSX.utils.book_append_sheet(wb, wsMatrix, 'Rekap_RHK_Periode');
    }

    if (allEndAttachments.length) {
      const wsLampiran = XLSX.utils.json_to_sheet(
        allEndAttachments.map((a, idx) => ({
          No: idx + 1,
          Jenis: a.File_Type.toUpperCase(),
          Berkas: a.File_Name,
          Tanggal: a.Tanggal,
          Ringkasan_Akademis: a.Ringkasan_Akademis,
          Temuan_Utama: a.Temuan_Utama.join(' | '),
          Rekomendasi: a.Rekomendasi,
        })),
      );
      XLSX.utils.book_append_sheet(wb, wsLampiran, 'Lampiran_Akhir_Analisis');
    }

    XLSX.writeFile(wb, `${computedFinalTitle}.xlsx`);
    onNotify(`Workbook Excel "${computedFinalTitle}.xlsx" berhasil diunduh.`);
  };

  const renderEditableKopSurat = () => (
    <table className="w-full border-b-2 border-slate-900 pb-3 mb-4 border-collapse">
      <tbody>
        <tr>
          <td className="w-24 text-center align-middle pb-3">
            {settings.LOGO_KIRI_BASE64 && (
              <img
                src={settings.LOGO_KIRI_BASE64}
                alt="Logo Instansi Kiri"
                referrerPolicy="no-referrer"
                className="w-16 h-16 object-contain mx-auto"
              />
            )}
          </td>
          <td className="text-center align-middle px-2 pb-3">
            {isEditMode ? (
              <div className="space-y-1.5">
                <textarea
                  aria-label="Edit Nama Instansi Kop Surat"
                  rows={2}
                  value={settings.NAMA_INSTANSI}
                  onChange={(e) =>
                    onSaveSettings({ ...settings, NAMA_INSTANSI: e.target.value })
                  }
                  className="w-full text-center text-xs font-extrabold uppercase border border-blue-300 bg-blue-50/40 rounded-lg p-1.5"
                />
                <textarea
                  aria-label="Edit Alamat Kop Surat"
                  rows={2}
                  value={settings.ALAMAT_KOP}
                  onChange={(e) =>
                    onSaveSettings({ ...settings, ALAMAT_KOP: e.target.value })
                  }
                  className="w-full text-center text-[11px] border border-blue-300 bg-blue-50/40 rounded-lg p-1.5"
                />
              </div>
            ) : (
              <>
                <div className="text-sm font-extrabold uppercase whitespace-pre-line leading-snug">
                  {settings.NAMA_INSTANSI}
                </div>
                <div className="text-[11px] text-slate-700 whitespace-pre-line mt-1 leading-snug">
                  {settings.ALAMAT_KOP}
                </div>
              </>
            )}
          </td>
          <td className="w-24 text-center align-middle pb-3">
            {settings.LOGO_KANAN_BASE64 && (
              <img
                src={settings.LOGO_KANAN_BASE64}
                alt="Logo Instansi Kanan"
                referrerPolicy="no-referrer"
                className="w-16 h-16 object-contain mx-auto"
              />
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );

  const renderIdentitasPegawai = () => (
    <table className="text-xs font-bold mb-4 border-collapse">
      <tbody>
        <tr>
          <td className="py-0.5 w-20">Nama</td>
          <td className="py-0.5 w-4">:</td>
          <td className="py-0.5 uppercase">
            {isEditMode ? (
              <input
                type="text"
                aria-label="Edit Nama Pegawai pada Laporan"
                value={currentUser.Nama_Lengkap}
                onChange={(e) =>
                  onSaveProfile({ ...currentUser, Nama_Lengkap: e.target.value })
                }
                className="px-2 py-0.5 border border-blue-300 bg-blue-50/40 rounded text-xs font-bold uppercase w-64"
              />
            ) : (
              currentUser.Nama_Lengkap
            )}
          </td>
        </tr>
        <tr>
          <td className="py-0.5">NIP</td>
          <td className="py-0.5">:</td>
          <td className="py-0.5 font-mono tabular-nums">
            {isEditMode ? (
              <input
                type="text"
                aria-label="Edit NIP Pegawai pada Laporan"
                value={currentUser.NIP}
                onChange={(e) => onSaveProfile({ ...currentUser, NIP: e.target.value })}
                className="px-2 py-0.5 border border-blue-300 bg-blue-50/40 rounded text-xs font-mono w-56"
              />
            ) : (
              currentUser.NIP
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );

  const renderSignatureBlock = () => (
    <table
      data-testid="signature-block"
      className="w-full text-xs mt-6 border-collapse break-inside-avoid"
    >
      <tbody>
        <tr>
          <td className="w-1/2" />
          <td className="w-1/2 text-center align-top">
            {isEditMode ? (
              <div className="space-y-1.5 inline-block">
                <input
                  type="text"
                  aria-label="Edit Tempat Tanda Tangan"
                  value={settings.TEMPAT_TTD}
                  onChange={(e) =>
                    onSaveSettings({ ...settings, TEMPAT_TTD: e.target.value })
                  }
                  className="px-2 py-0.5 border border-blue-300 bg-blue-50/40 rounded text-xs text-center w-48"
                />
                <br />
                <input
                  type="text"
                  aria-label="Edit Jabatan Penanda Tangan"
                  value={currentUser.Jabatan}
                  onChange={(e) =>
                    onSaveProfile({ ...currentUser, Jabatan: e.target.value })
                  }
                  className="px-2 py-0.5 border border-blue-300 bg-blue-50/40 rounded text-xs text-center font-semibold w-48"
                />
              </div>
            ) : (
              <>
                <p>
                  {settings.TEMPAT_TTD || 'Kabupaten Bandung'}, {todayStr}
                </p>
                <p className="font-semibold mt-0.5">
                  {currentUser.Jabatan || 'Pegawai Yang Melaporkan'}
                </p>
              </>
            )}
            <div className="h-16" />
            <p className="font-bold underline">{currentUser.Nama_Lengkap}</p>
            <p className="font-mono tabular-nums mt-0.5">NIP. {currentUser.NIP}</p>
          </td>
        </tr>
      </tbody>
    </table>
  );

  const renderActivityTableRow = (
    l: RealisasiKinerja,
    idx: number,
    showRhkColumn: boolean,
  ) => {
    const rhkIdx = myRhk.findIndex((r) => r.ID_RHK === l.ID_RHK);
    const photos = getRealisasiPhotos(l);
    return (
      <tr key={l.ID_Laporan} className="break-inside-avoid">
        <td className="border border-slate-900 p-2 text-center align-middle font-mono tabular-nums">
          {idx + 1}
        </td>
        <td className="border border-slate-900 p-2 text-center align-middle whitespace-nowrap font-mono tabular-nums">
          {isEditMode ? (
            <input
              type="date"
              aria-label={`Edit tanggal kegiatan ${idx + 1}`}
              value={l.Tanggal}
              onChange={(e) => onUpdateRealisasi(l.ID_Laporan, { Tanggal: e.target.value })}
              className="px-1 py-0.5 border border-blue-300 bg-blue-50/40 rounded text-[11px] font-mono w-28"
            />
          ) : (
            formatTanggalIndoShort(l.Tanggal)
          )}
        </td>
        <td className="border border-slate-900 p-2 text-center align-middle font-mono tabular-nums">
          {isEditMode ? (
            <input
              type="text"
              aria-label={`Edit jam kegiatan ${idx + 1}`}
              value={l.Jam_Kegiatan}
              onChange={(e) => onUpdateRealisasi(l.ID_Laporan, { Jam_Kegiatan: e.target.value })}
              className="px-1 py-0.5 border border-blue-300 bg-blue-50/40 rounded text-[11px] font-mono w-24 text-center"
            />
          ) : (
            l.Jam_Kegiatan || '-'
          )}
        </td>
        <td className="border border-slate-900 p-2 text-center align-middle">
          {showRhkColumn ? (
            <span className="font-bold text-[11px]">RHK {rhkIdx >= 0 ? rhkIdx + 1 : '-'}</span>
          ) : isEditMode ? (
            <select
              aria-label={`Edit shift kegiatan ${idx + 1}`}
              value={l.Shift_Kerja}
              onChange={(e) =>
                onUpdateRealisasi(l.ID_Laporan, { Shift_Kerja: e.target.value as ShiftKerja })
              }
              className="px-1 py-0.5 border border-blue-300 bg-blue-50/40 rounded text-[11px]"
            >
              <option value="Pagi">Pagi</option>
              <option value="Siang">Siang</option>
              <option value="Malam">Malam</option>
              <option value="Di Luar Shift">Di Luar Shift</option>
            </select>
          ) : (
            l.Shift_Kerja
          )}
        </td>
        <td className="border border-slate-900 p-3 text-left align-middle leading-relaxed whitespace-pre-line">
          {isEditMode ? (
            <textarea
              aria-label={`Edit deskripsi kegiatan ${idx + 1}`}
              data-testid={`edit-desc-${l.ID_Laporan}`}
              rows={3}
              value={l.Deskripsi_AI || l.Judul_Kegiatan}
              onChange={(e) => onUpdateRealisasi(l.ID_Laporan, { Deskripsi_AI: e.target.value })}
              className="w-full p-2 border border-blue-300 bg-blue-50/40 rounded-lg text-xs leading-relaxed"
            />
          ) : (
            <div className="space-y-1.5">
              <div>{l.Deskripsi_AI || l.Judul_Kegiatan}</div>
              {onEditRealisasi && canInput && (
                <button
                  type="button"
                  data-testid={`btn-report-edit-${l.ID_Laporan}`}
                  onClick={() => onEditRealisasi(l)}
                  className="no-print inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[11px] font-bold text-blue-900 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                  <span>Edit Kegiatan</span>
                </button>
              )}
            </div>
          )}
        </td>
        <td className="border border-slate-900 p-2 text-center align-middle">
          {photos.length ? (
            <div
              data-testid={`report-photos-${l.ID_Laporan}`}
              className={
                photos.length > 2
                  ? 'grid grid-cols-2 gap-1.5 items-center justify-items-center'
                  : 'flex flex-col items-center gap-1.5'
              }
            >
              {photos.map((src, pIdx) => (
                <img
                  key={`${l.ID_Laporan}-photo-${pIdx}`}
                  src={src}
                  alt={`Dokumentasi ${l.Judul_Kegiatan} (${pIdx + 1})`}
                  referrerPolicy="no-referrer"
                  className={`${
                    photos.length > 2 ? 'w-20 max-h-24' : 'w-44 max-h-36'
                  } object-contain bg-slate-50 mx-auto border border-slate-300`}
                />
              ))}
            </div>
          ) : (
            <span className="text-[11px] text-slate-400 italic">Tidak ada foto</span>
          )}
        </td>
      </tr>
    );
  };

  const dailyCombinedActivities = myLap.filter((l) => l.Tanggal === selectedDate);

  return (
    <div className="space-y-5">
      <style>{`@media print { @page { size: ${paperDims.cssSize}; margin: ${paperMarginMm}mm; } }`}</style>

      <div className="space-y-3 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              Pusat Laporan Resmi, Edit Manual &amp; Unduh Dokumen
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Menampilkan rekap berurutan lintas 1 atau gabungan RHK (standar 8 jam harian), mendukung penyuntingan manual langsung pada lembar laporan, dan menempatkan lampiran analisis pada halaman akhir.
            </p>
          </div>
          <button
            type="button"
            data-testid="toggle-inline-edit-btn"
            onClick={() => {
              setIsEditMode((prev) => !prev);
              onNotify(
                !isEditMode
                  ? 'Mode Edit Manual diaktifkan. Klik teks atau kolom di lembar laporan untuk mengedit.'
                  : 'Mode Edit Manual disimpan & dikunci.',
              );
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shrink-0 cursor-pointer transition border ${
              isEditMode
                ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {isEditMode ? (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Selesai Edit Manual</span>
              </>
            ) : (
              <>
                <Pencil className="w-4 h-4" aria-hidden="true" />
                <span>Edit Manual Laporan</span>
              </>
            )}
          </button>
        </div>

        {/* 8-Hour Daily Banner */}
        <DailyWorkBanner
          userId={currentUser.ID_User}
          realisasiList={realisasiList}
          selectedDate={selectedDate}
          onDateChange={(nextDate) => {
            setSelectedDate(nextDate);
            setFilterSingleDay(true);
          }}
          onQuickAddActivity={canInput ? () => onSwitchTab('input') : undefined}
        />

        {/* Controls Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5">
          {reportMode !== 'periodic_consolidated' && (
            <div
              data-testid="report-date-navigator"
              className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="btn-report-prev-day"
                  onClick={() => {
                    setSelectedDate(shiftIsoDateDays(selectedDate, -1));
                    setFilterSingleDay(true);
                  }}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sebelumnya</span>
                </button>

                <label htmlFor="reportDateNavInput" className="sr-only">
                  Pilih tanggal laporan
                </label>
                <input
                  id="reportDateNavInput"
                  data-testid="input-report-date-nav"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setSelectedDate(e.target.value);
                    setFilterSingleDay(true);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono font-bold text-slate-900"
                />

                <button
                  type="button"
                  data-testid="btn-report-today"
                  onClick={() => {
                    setSelectedDate(todayIso);
                    setFilterSingleDay(true);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
                    selectedDate === todayIso && filterSingleDay
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-blue-900 border-blue-300 hover:bg-blue-50'
                  }`}
                >
                  Hari Ini
                </button>

                <button
                  type="button"
                  data-testid="btn-report-next-day"
                  onClick={() => {
                    setSelectedDate(shiftIsoDateDays(selectedDate, 1));
                    setFilterSingleDay(true);
                  }}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="report-active-date-badge"
                  className={`text-[11px] font-extrabold px-2.5 py-1 rounded-lg border font-mono ${
                    !filterSingleDay && reportMode === 'per_rhk'
                      ? 'bg-slate-100 text-slate-700 border-slate-300'
                      : selectedDate === todayIso
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        : selectedDate < todayIso
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : 'bg-blue-50 text-blue-900 border-blue-200'
                  }`}
                >
                  {!filterSingleDay && reportMode === 'per_rhk'
                    ? 'Tampilan: Semua Tanggal'
                    : `${
                        selectedDate === todayIso
                          ? 'Khusus Hari Ini'
                          : selectedDate < todayIso
                            ? 'Tanggal Sebelumnya'
                            : 'Tanggal Ke Depan'
                      } · ${formatTanggalIndoShort(selectedDate)} (${dailyCombinedActivities.length} Kegiatan)`}
                </span>

                {reportMode === 'per_rhk' && (
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="checkbox-filter-single-day"
                      checked={filterSingleDay}
                      onChange={(e) => setFilterSingleDay(e.target.checked)}
                      className="rounded"
                    />
                    <span>Filter 1 Tanggal</span>
                  </label>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="reportModeSelect" className="sr-only">
              Mode Penyusunan Halaman Laporan
            </label>
            <select
              id="reportModeSelect"
              value={reportMode}
              onChange={(e) => setReportMode(e.target.value as ReportDisplayMode)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
            >
              <option value="per_rhk">Per RHK (Pisah Halaman)</option>
              <option value="daily_combined">Rekap Harian 8 Jam (Gabung Semua RHK)</option>
              <option value="periodic_consolidated">Laporan RHK Tahunan / Bulanan (Gabungan)</option>
            </select>

            {reportMode === 'periodic_consolidated' && (
              <>
                <label htmlFor="filterTahunLaporan" className="sr-only">
                  Pilih Tahun Laporan Gabungan
                </label>
                <select
                  id="filterTahunLaporan"
                  value={consolidatedYear}
                  onChange={(e) => setConsolidatedYear(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold font-mono tabular-nums"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      Tahun {yr}
                    </option>
                  ))}
                </select>

                <label htmlFor="filterBulanLaporan" className="sr-only">
                  Filter bulan laporan gabungan
                </label>
                <select
                  id="filterBulanLaporan"
                  value={filterBulan}
                  onChange={(e) => setFilterBulan(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.value === 'ALL' ? 'Semua Bulan (Setahunan Penuh)' : m.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            {reportMode === 'per_rhk' && (
              <>
                <label htmlFor="filterRhkLaporan" className="sr-only">
                  Filter berdasarkan RHK
                </label>
                <select
                  id="filterRhkLaporan"
                  value={filterRhk}
                  onChange={(e) => setFilterRhk(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold max-w-[210px]"
                >
                  <option value="ALL">Semua RHK (Pisah Halaman)</option>
                  {myRhk.map((r, idx) => (
                    <option key={r.ID_RHK} value={r.ID_RHK}>
                      RHK {idx + 1}: {r.Rencana_Hasil_Kerja}
                    </option>
                  ))}
                </select>

                <label htmlFor="filterBulanLaporan" className="sr-only">
                  Filter berdasarkan bulan
                </label>
                <select
                  id="filterBulanLaporan"
                  value={filterBulan}
                  onChange={(e) => setFilterBulan(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            <button
              type="button"
              aria-expanded={showPaperPanel}
              onClick={() => setShowPaperPanel((prev) => !prev)}
              className={`border text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                showPaperPanel
                  ? 'bg-blue-50 border-blue-900 text-blue-900'
                  : 'bg-white border-slate-300 hover:bg-slate-50 text-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Kertas: {paperSize} · {paperOrientation === 'landscape' ? 'Lanskap' : 'Potret'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="btn-toggle-kop-editor"
              aria-expanded={showKopEditorPanel}
              onClick={() => setShowKopEditorPanel((prev) => !prev)}
              className={`border text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                showKopEditorPanel
                  ? 'bg-emerald-50 border-emerald-700 text-emerald-900'
                  : 'bg-white border-slate-300 hover:bg-slate-50 text-slate-800'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Editor Kop, Logo &amp; Kertas</span>
            </button>

            {canPengaturan && (
              <button
                type="button"
                onClick={() => onSwitchTab('pengaturan')}
                className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
              >
                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Profil Lengkap</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleFinalizeAndDownload}
              className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Simpan Arsip Final &amp; PDF</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadPdf()}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download PDF</span>
            </button>

            <button
              type="button"
              onClick={handleExportWord}
              className="bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Word</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cetak</span>
            </button>
          </div>
          </div>
        </div>

        {/* Pengaturan Kertas Panel */}
        {showPaperPanel && (
          <div
            data-testid="paper-settings-panel"
            className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4"
          >
            <div>
              <label htmlFor="paperSizeSelect" className="block text-xs font-bold text-slate-700 mb-1.5">
                Ukuran Kertas
              </label>
              <select
                id="paperSizeSelect"
                value={paperSize}
                onChange={(e) => handlePaperChange({ PAPER_SIZE: e.target.value as PaperSize })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
              >
                <option value="A4">A4 (210 x 297 mm)</option>
                <option value="F4">F4 / Folio (215 x 330 mm)</option>
                <option value="Letter">Letter (215.9 x 279.4 mm)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="paperOrientationSelect"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                Orientasi Halaman
              </label>
              <select
                id="paperOrientationSelect"
                value={paperOrientation}
                onChange={(e) =>
                  handlePaperChange({ PAPER_ORIENTATION: e.target.value as PaperOrientation })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
              >
                <option value="portrait">Portrait (Tegak)</option>
                <option value="landscape">Landscape (Mendatar)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="paperMarginSelect"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                Margin Kertas (mm)
              </label>
              <select
                id="paperMarginSelect"
                value={paperMarginMm}
                onChange={(e) => handlePaperChange({ PAPER_MARGIN_MM: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold font-mono tabular-nums text-slate-900"
              >
                <option value={10}>10 mm (Sempit)</option>
                <option value={15}>15 mm (Standar)</option>
                <option value={20}>20 mm (Sedang)</option>
                <option value={25}>25 mm (Lebar)</option>
              </select>
            </div>
          </div>
        )}

        {/* Editor Kop Surat, Logo Mandiri & Pengaturan Kertas Per Akun */}
        {showKopEditorPanel && (
          <form
            data-testid="laporan-kop-editor-panel"
            onSubmit={handleSaveKopEditor}
            className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Editor Kop Surat, Logo Mandiri &amp; Kertas ({currentUser.Nama_Lengkap})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Pengaturan ini tersimpan khusus untuk akun Anda sesuai instansi masing-masing tanpa memengaruhi akun lain.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowKopEditorPanel(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 self-start sm:self-center cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div>
                  <label htmlFor="lapKopInstansi" className="block text-xs font-bold text-slate-700 mb-1">
                    Judul Utama Kop Surat (Kementerian / Pemda / Instansi)
                  </label>
                  <textarea
                    id="lapKopInstansi"
                    rows={2}
                    value={kopNamaInstansi}
                    onChange={(e) => setKopNamaInstansi(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                  />
                </div>

                <div>
                  <label htmlFor="lapKopAlamat" className="block text-xs font-bold text-slate-700 mb-1">
                    Alamat, NPSN, Email &amp; Telepon Kop Surat
                  </label>
                  <textarea
                    id="lapKopAlamat"
                    rows={2}
                    value={kopAlamat}
                    onChange={(e) => setKopAlamat(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="lapKopJudul" className="block text-xs font-bold text-slate-700 mb-1">
                      Judul Header Laporan
                    </label>
                    <input
                      id="lapKopJudul"
                      type="text"
                      value={kopJudulLaporan}
                      onChange={(e) => setKopJudulLaporan(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="lapKopTempatTtd" className="block text-xs font-bold text-slate-700 mb-1">
                      Kota / Tempat Tanda Tangan
                    </label>
                    <input
                      id="lapKopTempatTtd"
                      type="text"
                      value={kopTempatTtd}
                      onChange={(e) => setKopTempatTtd(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="lapKopUnitKerja" className="block text-xs font-bold text-slate-700 mb-1">
                      Unit Kerja / Instansi Akun
                    </label>
                    <input
                      id="lapKopUnitKerja"
                      type="text"
                      value={kopUnitKerja}
                      onChange={(e) => setKopUnitKerja(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="lapKopGeotagLabel" className="block text-xs font-bold text-slate-700 mb-1">
                      Label Stempel Geotag Kamera
                    </label>
                    <input
                      id="lapKopGeotagLabel"
                      type="text"
                      value={kopGeotagLabel}
                      onChange={(e) => setKopGeotagLabel(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="lapKopNamaPegawai" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Nama Pegawai
                    </label>
                    <input
                      id="lapKopNamaPegawai"
                      type="text"
                      value={kopNamaPegawai}
                      onChange={(e) => setKopNamaPegawai(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="lapKopNipPegawai" className="block text-[11px] font-bold text-slate-700 mb-1">
                      NIP / NUPTK
                    </label>
                    <input
                      id="lapKopNipPegawai"
                      type="text"
                      value={kopNipPegawai}
                      onChange={(e) => setKopNipPegawai(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="lapKopJabatanPegawai" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Jabatan TTD
                    </label>
                    <input
                      id="lapKopJabatanPegawai"
                      type="text"
                      value={kopJabatanPegawai}
                      onChange={(e) => setKopJabatanPegawai(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                  <div>
                    <label htmlFor="lapKopPaperSize" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Kertas
                    </label>
                    <select
                      id="lapKopPaperSize"
                      value={kopPaperSize}
                      onChange={(e) => setKopPaperSize(e.target.value as PaperSize)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    >
                      <option value="A4">A4</option>
                      <option value="F4">F4 / Folio</option>
                      <option value="Letter">Letter</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="lapKopPaperOrient" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Orientasi
                    </label>
                    <select
                      id="lapKopPaperOrient"
                      value={kopPaperOrientation}
                      onChange={(e) => setKopPaperOrientation(e.target.value as PaperOrientation)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    >
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="lapKopPaperMargin" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Margin
                    </label>
                    <select
                      id="lapKopPaperMargin"
                      value={kopPaperMarginMm}
                      onChange={(e) => setKopPaperMarginMm(Number(e.target.value))}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold font-mono text-slate-900"
                    >
                      <option value={10}>10 mm</option>
                      <option value={15}>15 mm</option>
                      <option value={20}>20 mm</option>
                      <option value={25}>25 mm</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="lapKopGeotagPos" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Posisi Geotag
                    </label>
                    <select
                      id="lapKopGeotagPos"
                      value={kopGeotagPos}
                      onChange={(e) => setKopGeotagPos(e.target.value as GeotagPosition)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    >
                      <option value="bottom-left">Kiri Bawah</option>
                      <option value="bottom-right">Kanan Bawah</option>
                      <option value="top-left">Kiri Atas</option>
                      <option value="top-right">Kanan Atas</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-center">
                    <p className="text-xs font-extrabold text-slate-700">Logo Kiri Kop</p>
                    <div className="h-16 flex items-center justify-center bg-white rounded-xl border border-slate-200 p-1.5">
                      {kopLogoKiri ? (
                        <img
                          src={kopLogoKiri}
                          alt="Pratinjau logo kiri kop laporan"
                          referrerPolicy="no-referrer"
                          className="max-h-14 object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-slate-400">Belum ada logo</span>
                      )}
                    </div>
                    <div className="flex justify-center gap-1.5">
                      <label className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition">
                        <Upload className="w-3 h-3" aria-hidden="true" />
                        <span>Pilih Logo</span>
                        <input
                          type="file"
                          accept="image/*"
                          aria-label="Pilih Logo Kiri Kop Laporan"
                          data-testid="input-kop-logo-kiri"
                          onChange={(e) => handleKopLogoUpload(e, 'kiri')}
                          className="sr-only"
                        />
                      </label>
                      {kopLogoKiri && (
                        <button
                          type="button"
                          onClick={() => setKopLogoKiri('')}
                          className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-[11px] font-bold px-2 py-1.5 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-center">
                    <p className="text-xs font-extrabold text-slate-700">Logo Kanan Kop</p>
                    <div className="h-16 flex items-center justify-center bg-white rounded-xl border border-slate-200 p-1.5">
                      {kopLogoKanan ? (
                        <img
                          src={kopLogoKanan}
                          alt="Pratinjau logo kanan kop laporan"
                          referrerPolicy="no-referrer"
                          className="max-h-14 object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-slate-400">Belum ada logo</span>
                      )}
                    </div>
                    <div className="flex justify-center gap-1.5">
                      <label className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition">
                        <Upload className="w-3 h-3" aria-hidden="true" />
                        <span>Pilih Logo</span>
                        <input
                          type="file"
                          accept="image/*"
                          aria-label="Pilih Logo Kanan Kop Laporan"
                          data-testid="input-kop-logo-kanan"
                          onChange={(e) => handleKopLogoUpload(e, 'kanan')}
                          className="sr-only"
                        />
                      </label>
                      {kopLogoKanan && (
                        <button
                          type="button"
                          onClick={() => setKopLogoKanan('')}
                          className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-[11px] font-bold px-2 py-1.5 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-center">
                    <p className="text-xs font-extrabold text-slate-700 flex items-center justify-center gap-1">
                      <MapPin className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                      <span>Logo Geotag</span>
                    </p>
                    <div className="h-16 flex items-center justify-center bg-white rounded-xl border border-slate-200 p-1.5">
                      {kopGeotagLogo ? (
                        <img
                          src={kopGeotagLogo}
                          alt="Pratinjau logo geotag laporan"
                          referrerPolicy="no-referrer"
                          className="max-h-14 object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-slate-400">Default GPS</span>
                      )}
                    </div>
                    <div className="flex justify-center gap-1.5">
                      <label className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition">
                        <Upload className="w-3 h-3" aria-hidden="true" />
                        <span>Pilih Logo</span>
                        <input
                          type="file"
                          accept="image/*"
                          aria-label="Pilih Logo Geotag Laporan"
                          data-testid="input-kop-logo-geotag"
                          onChange={(e) => handleKopLogoUpload(e, 'geotag')}
                          className="sr-only"
                        />
                      </label>
                      {kopGeotagLogo && (
                        <button
                          type="button"
                          onClick={() => setKopGeotagLogo('')}
                          className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-[11px] font-bold px-2 py-1.5 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 px-1 pt-0.5 text-[11px] font-bold text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={kopGeotagShowLogo}
                      onChange={(e) => setKopGeotagShowLogo(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>Logo Geotag</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={kopGeotagShowCoords}
                      onChange={(e) => setKopGeotagShowCoords(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>Koordinat GPS</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={kopGeotagShowTimestamp}
                      onChange={(e) => setKopGeotagShowTimestamp(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>Tanggal &amp; Jam</span>
                  </label>
                </div>

                <button
                  type="submit"
                  data-testid="btn-save-laporan-kop"
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl text-xs transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Simpan Kop, Logo &amp; Kertas Akun Ini</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Konfigurasi Multi-Link Google Drive Tujuan Harian (Terisolasi Per User & Terbatas Akses Menu) */}
        {canAccessDriveConfig && (
          <GoogleDriveConfigCard
            compact
            selectedDate={selectedDate}
            driveLinks={userDriveLinks}
            activeDriveId={userActiveDriveId}
            onSaveDriveConfig={onSaveUserDriveConfig}
            onSendToDrive={(target) => handleSendReportToDrive(target)}
            uploadingDriveId={uploadingDriveId}
            googleAuthState={googleAuthState}
            onConnectGoogle={handleConnectGoogle}
            onDisconnectGoogle={handleDisconnectGoogle}
            onNotify={onNotify}
          />
        )}

        {/* Riwayat Laporan Per Hari (Download Ulang & Kirim Drive) */}
        <section
          data-testid="daily-history-panel"
          aria-label="Riwayat Laporan Harian untuk Download Ulang"
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center shrink-0">
                <CalendarDays className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Riwayat Laporan Harian ({dailyHistory.length} Hari Tercatat)
                </h3>
                <p className="text-xs text-slate-500">
                  Pilih tanggal sebelumnya untuk melihat kembali atau mengunduh ulang PDF laporan harian kapan saja.
                </p>
              </div>
            </div>
          </div>

          {!dailyHistory.length ? (
            <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
              Belum ada riwayat kegiatan harian yang tercatat.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
              {dailyHistory.map((entry) => (
                <div
                  key={entry.dateIso}
                  data-testid={`daily-history-row-${entry.dateIso}`}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        {entry.title}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                          entry.isFinalized
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {entry.isFinalized ? 'Tersimpan Final' : 'Rekap Harian'}
                      </span>
                      {entry.driveTargetLabel && (
                        <span className="text-[11px] font-semibold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                          Drive: {entry.driveTargetLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums flex flex-wrap items-center gap-2">
                      <span>{entry.formattedDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.activitiesCount} Kegiatan</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.rhkCount} RHK</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {entry.totalHoursText}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(entry.dateIso);
                        setFilterSingleDay(true);
                        setReportMode('daily_combined');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Lihat</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`btn-redownload-${entry.dateIso}`}
                      onClick={() => handleRedownloadHistoryDay(entry)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Download Ulang PDF</span>
                    </button>

                    {canAccessDriveConfig && activeDriveTarget && (
                      <button
                        type="button"
                        disabled={uploadingDriveId === activeDriveTarget.id}
                        onClick={() =>
                          void handleSendReportToDrive(activeDriveTarget, entry.dateIso, entry.title)
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 hover:bg-emerald-50 disabled:opacity-60 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {uploadingDriveId === activeDriveTarget.id
                            ? 'Mengunggah...'
                            : 'Kirim Langsung Drive'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Uploader Multi-Format Langsung di Halaman Laporan */}
        <AttachmentUploaderCard
          currentUser={currentUser}
          attachments={attachments}
          selectedDate={selectedDate}
          onAddAttachment={onAddAttachment}
          onRemoveAttachment={onRemoveAttachment}
          onNotify={onNotify}
        />

        {/* Arsip Laporan Final (Format Penamaan Otomatis) */}
        {myFinalized.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <p className="text-xs font-extrabold text-slate-900">
              Riwayat Arsip Final Tersimpan ({myFinalized.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {myFinalized.slice(0, 6).map((f) => (
                <button
                  key={f.ID_Final}
                  type="button"
                  onClick={() => handleDownloadPdf(f.Title, f.Tanggal, 'daily_combined')}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                  <span>{f.Title}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Print-Ready Official Report Area */}
      <div id="printArea" ref={reportContainerRef} className="space-y-6 overflow-x-auto pb-4">
        {reportMode === 'periodic_consolidated' ? (
          <section
            data-testid="consolidated-report-page"
            aria-label="Halaman Laporan RHK Tahunan atau Bulanan Terpadu"
            className="bg-white border border-slate-200 rounded-2xl text-slate-900 mx-auto print:border-none print:rounded-none print:p-0 print:mx-0"
            style={{
              minWidth: paperOrientation === 'landscape' ? '920px' : '680px',
              maxWidth: paperOrientation === 'landscape' ? '1120px' : '860px',
              padding: `${Math.max(20, Math.round(paperMarginMm * 2.2))}px`,
            }}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mb-3 pb-2 border-b border-slate-100 no-print">
              <span>{computedFinalTitle}</span>
              <span className="font-mono tabular-nums">
                {paperSize} ({paperDims.widthMm}x{paperDims.heightMm} mm · Margin {paperMarginMm} mm)
              </span>
            </div>

            <div data-report-page="true">
              {renderEditableKopSurat()}

              <div className="text-center mb-5 space-y-1">
                <h3 className="text-sm font-extrabold uppercase">
                  {filterBulan === 'ALL'
                    ? 'LAPORAN CAPAIAN RHK TAHUNAN TERPADU'
                    : 'LAPORAN CAPAIAN RHK BULANAN TERPADU'}
                </h3>
                <p className="text-xs font-extrabold uppercase">
                  GABUNGAN SELURUH RHK HARIAN ({consolidatedData.rhkSummaries.length} RHK ·{' '}
                  {consolidatedData.totalActivities} KEGIATAN ·{' '}
                  {consolidatedData.totalHoursText.toUpperCase()})
                </p>
                <p className="text-xs font-bold">{consolidatedData.periodLabel}</p>
              </div>

              {renderIdentitasPegawai()}

              <p className="text-xs font-extrabold text-slate-900 mb-2">
                A. Rekapitulasi Capaian Target Rencana Hasil Kerja (RHK)
              </p>
              <table className="w-full text-xs border border-slate-900 border-collapse mb-6">
                <thead>
                  <tr className="bg-slate-50 text-slate-900 font-bold">
                    <th className="border border-slate-900 p-2 w-16 text-center">Kode</th>
                    <th className="border border-slate-900 p-2 text-left">
                      Rencana Hasil Kerja (RHK)
                    </th>
                    <th className="border border-slate-900 p-2 w-20 text-center">Target</th>
                    <th className="border border-slate-900 p-2 w-20 text-center">Realisasi</th>
                    <th className="border border-slate-900 p-2 w-28 text-center">Jam Kerja</th>
                    <th className="border border-slate-900 p-2 w-16 text-center">Capaian</th>
                    <th className="border border-slate-900 p-2 w-28 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {!consolidatedData.rhkSummaries.length ? (
                    <tr>
                      <td colSpan={7} className="border border-slate-900 p-4 text-center text-slate-500">
                        Belum ada Master RHK terdaftar.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {consolidatedData.rhkSummaries.map((s) => (
                        <tr key={s.rhk.ID_RHK} className="break-inside-avoid">
                          <td className="border border-slate-900 p-2 text-center font-bold">
                            RHK {s.rhkNumber}
                          </td>
                          <td className="border border-slate-900 p-2 text-left leading-snug">
                            {s.rhk.Rencana_Hasil_Kerja}
                          </td>
                          <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                            {s.target} {s.rhk.Satuan}
                          </td>
                          <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                            {s.periodVolume} {s.rhk.Satuan}
                          </td>
                          <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                            {s.periodHoursText}
                          </td>
                          <td className="border border-slate-900 p-2 text-center font-bold font-mono tabular-nums">
                            {s.percentage}%
                          </td>
                          <td className="border border-slate-900 p-2 text-center text-[11px] font-semibold">
                            {s.statusLabel}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 font-extrabold">
                        <td className="border border-slate-900 p-2 text-center">TOTAL</td>
                        <td className="border border-slate-900 p-2 text-left">
                          Akumulasi &amp; Rata-Rata Capaian Periode
                        </td>
                        <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                          {consolidatedData.totalTarget}
                        </td>
                        <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                          {consolidatedData.totalVolume}
                        </td>
                        <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                          {consolidatedData.totalHoursText}
                        </td>
                        <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                          {consolidatedData.averagePercentage}%
                        </td>
                        <td className="border border-slate-900 p-2 text-center text-[11px]">
                          {consolidatedData.totalActivities} Kegiatan
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>

              <p className="text-xs font-extrabold text-slate-900 mb-2">
                B. Lampiran Kronologis Gabungan Seluruh Kegiatan Harian ({consolidatedData.totalActivities} Kegiatan)
              </p>
              <table className="w-full text-xs border border-slate-900 border-collapse mb-6">
                <thead>
                  <tr className="bg-slate-50 text-slate-900 font-bold">
                    <th className="border border-slate-900 p-2 w-10 text-center">No</th>
                    <th className="border border-slate-900 p-2 w-24 text-center">Tanggal</th>
                    <th className="border border-slate-900 p-2 w-24 text-center">Jam</th>
                    <th className="border border-slate-900 p-2 w-20 text-center">RHK</th>
                    <th className="border border-slate-900 p-2 text-center">Deskripsi Kegiatan</th>
                    <th className="border border-slate-900 p-2 w-48 text-center">Dokumentasi</th>
                  </tr>
                </thead>
                <tbody>
                  {!consolidatedData.combinedActivities.length ? (
                    <tr>
                      <td colSpan={6} className="border border-slate-900 p-4 text-center text-slate-500">
                        Belum ada kegiatan harian tercatat pada periode {consolidatedYear}.
                      </td>
                    </tr>
                  ) : (
                    consolidatedData.combinedActivities.map((l, idx) =>
                      renderActivityTableRow(l, idx, true),
                    )
                  )}
                </tbody>
              </table>

              {renderSignatureBlock()}
            </div>
          </section>
        ) : reportMode === 'daily_combined' ? (
          <section
            data-testid="daily-combined-page-card"
            aria-label="Halaman Laporan Harian Gabungan"
            className="bg-white border border-slate-200 rounded-2xl text-slate-900 mx-auto print:border-none print:rounded-none print:p-0 print:mx-0"
            style={{
              minWidth: paperOrientation === 'landscape' ? '920px' : '680px',
              maxWidth: paperOrientation === 'landscape' ? '1120px' : '860px',
              padding: `${Math.max(20, Math.round(paperMarginMm * 2.2))}px`,
            }}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mb-3 pb-2 border-b border-slate-100 no-print">
              <span>{computedFinalTitle}</span>
              <span className="font-mono tabular-nums">
                {paperSize} ({paperDims.widthMm}x{paperDims.heightMm} mm · Margin {paperMarginMm} mm)
              </span>
            </div>

            <div data-report-page="true">
              {renderEditableKopSurat()}

              <div className="text-center mb-5 space-y-1">
                {isEditMode ? (
                  <input
                    type="text"
                    aria-label="Edit Judul Laporan"
                    value={settings.JUDUL_LAPORAN}
                    onChange={(e) =>
                      onSaveSettings({ ...settings, JUDUL_LAPORAN: e.target.value })
                    }
                    className="w-full max-w-md text-center text-sm font-extrabold uppercase border border-blue-300 bg-blue-50/40 rounded-lg px-2 py-1"
                  />
                ) : (
                  <h3 className="text-sm font-extrabold uppercase">{settings.JUDUL_LAPORAN}</h3>
                )}
                <p className="text-xs font-extrabold uppercase">
                  REKAPITULASI HARIAN GABUNGAN ({dailySummary.rhkCount || 1} RHK · TOTAL:{' '}
                  {dailySummary.totalHoursText.toUpperCase()} / 8 JAM)
                </p>
                <p className="text-xs font-bold">
                  {formatPeriodeBulanTahun(
                    selectedDate.split('-')[1] || filterBulan,
                    Number(selectedDate.split('-')[0] || 2026),
                    dailyCombinedActivities,
                  )}
                </p>
              </div>

              {renderIdentitasPegawai()}

              <table className="w-full text-xs border border-slate-900 border-collapse mb-4">
                <thead>
                  <tr className="bg-slate-50 text-slate-900 font-bold">
                    <th className="border border-slate-900 p-2 w-10 text-center">No</th>
                    <th className="border border-slate-900 p-2 w-24 text-center">Tanggal</th>
                    <th className="border border-slate-900 p-2 w-24 text-center">Jam</th>
                    <th className="border border-slate-900 p-2 w-20 text-center">RHK</th>
                    <th className="border border-slate-900 p-2 text-center">Deskripsi Kegiatan</th>
                    <th className="border border-slate-900 p-2 w-48 text-center">Dokumentasi</th>
                  </tr>
                </thead>
                <tbody>
                  {!dailyCombinedActivities.length ? (
                    <tr>
                      <td colSpan={6} className="border border-slate-900 p-4 text-center text-slate-500">
                        Belum ada kegiatan tercatat pada tanggal {formatTanggalIndoShort(selectedDate)}.
                      </td>
                    </tr>
                  ) : (
                    dailyCombinedActivities.map((l, idx) => renderActivityTableRow(l, idx, true))
                  )}
                </tbody>
              </table>

              {renderSignatureBlock()}
            </div>
          </section>
        ) : !rhkToRender.length ? (
          <section
            data-testid="empty-rhk-kop-preview-card"
            aria-label="Pratinjau Kop Surat dan Pengaturan Kertas Akun"
            className="bg-white border border-slate-200 rounded-2xl text-slate-900 mx-auto print:border-none print:rounded-none print:p-0 print:mx-0"
            style={{
              minWidth: paperOrientation === 'landscape' ? '920px' : '680px',
              maxWidth: paperOrientation === 'landscape' ? '1120px' : '860px',
              padding: `${Math.max(20, Math.round(paperMarginMm * 2.2))}px`,
            }}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mb-3 pb-2 border-b border-slate-100 no-print">
              <span>Pratinjau Kop Surat &amp; Identitas Akun</span>
              <span className="font-mono tabular-nums">
                {paperSize} ({paperDims.widthMm}x{paperDims.heightMm} mm · Margin {paperMarginMm} mm)
              </span>
            </div>

            <div data-report-page="true">
              {renderEditableKopSurat()}

              <div className="text-center mb-5 space-y-1">
                <h3 className="text-sm font-extrabold uppercase">{settings.JUDUL_LAPORAN}</h3>
              </div>

              {renderIdentitasPegawai()}

              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
                Belum ada data RHK untuk ditampilkan pada laporan. Pratinjau kop surat, logo, dan ukuran kertas akun Anda siap digunakan.
              </div>
            </div>
          </section>
        ) : (
          rhkToRender.map((rhkObj, loopIdx) => {
            const globalIdx = myRhk.findIndex((r) => r.ID_RHK === rhkObj.ID_RHK);
            const rhkNumber = globalIdx >= 0 ? globalIdx + 1 : loopIdx + 1;

            const lapRhk = myLap.filter((l) => {
              const matchRhk = l.ID_RHK === rhkObj.ID_RHK;
              const matchMonth =
                filterBulan === 'ALL' ||
                (l.Tanggal && String(l.Tanggal).split('-')[1] === filterBulan);
              const matchSingleDay = !filterSingleDay || l.Tanggal === selectedDate;
              return matchRhk && matchMonth && matchSingleDay;
            });

            const [selYearStr, selMonthStr] = selectedDate.split('-');
            const periodeLabel = formatPeriodeBulanTahun(
              filterBulan,
              (filterSingleDay ? Number(selYearStr) : undefined) || rhkObj.Periode_Tahun,
              lapRhk,
              filterSingleDay ? selMonthStr : undefined,
            );

            return (
              <section
                key={rhkObj.ID_RHK}
                data-testid="rhk-page-card"
                aria-label={`Halaman Laporan RHK ${rhkNumber}`}
                className={`bg-white border border-slate-200 rounded-2xl text-slate-900 mx-auto print:border-none print:rounded-none print:p-0 print:mx-0 ${
                  loopIdx > 0 ? 'page-break' : ''
                }`}
                style={{
                  minWidth: paperOrientation === 'landscape' ? '920px' : '680px',
                  maxWidth: paperOrientation === 'landscape' ? '1120px' : '860px',
                  padding: `${Math.max(20, Math.round(paperMarginMm * 2.2))}px`,
                }}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mb-3 pb-2 border-b border-slate-100 no-print">
                  <span>
                    Halaman {loopIdx + 1} · RHK {rhkNumber}
                  </span>
                  <span className="font-mono tabular-nums">
                    {paperSize} ({paperDims.widthMm}x{paperDims.heightMm} mm · Margin {paperMarginMm} mm)
                  </span>
                </div>

                <div data-report-page="true">
                  {renderEditableKopSurat()}

                  <div className="text-center mb-5 space-y-1">
                    {isEditMode ? (
                      <input
                        type="text"
                        aria-label="Edit Judul Laporan"
                        value={settings.JUDUL_LAPORAN}
                        onChange={(e) =>
                          onSaveSettings({ ...settings, JUDUL_LAPORAN: e.target.value })
                        }
                        className="w-full max-w-md text-center text-sm font-extrabold uppercase border border-blue-300 bg-blue-50/40 rounded-lg px-2 py-1"
                      />
                    ) : (
                      <h3 className="text-sm font-extrabold uppercase">{settings.JUDUL_LAPORAN}</h3>
                    )}
                    <p className="text-sm font-extrabold uppercase">RHK {rhkNumber}</p>
                    {isEditMode ? (
                      <textarea
                        aria-label={`Edit Rencana Hasil Kerja RHK ${rhkNumber}`}
                        rows={2}
                        value={rhkObj.Rencana_Hasil_Kerja}
                        onChange={(e) => onUpdateRhkText(rhkObj.ID_RHK, e.target.value)}
                        className="w-full max-w-2xl text-center text-xs sm:text-sm font-bold border border-blue-300 bg-blue-50/40 rounded-lg p-1.5"
                      />
                    ) : (
                      <p className="text-xs sm:text-sm font-bold max-w-2xl mx-auto leading-snug">
                        {rhkObj.Rencana_Hasil_Kerja}
                      </p>
                    )}
                    <p className="text-xs font-bold">{periodeLabel}</p>
                  </div>

                  {renderIdentitasPegawai()}

                  <table className="w-full text-xs border border-slate-900 border-collapse mb-8">
                    <thead>
                      <tr className="bg-slate-50 text-slate-900 font-bold">
                        <th className="border border-slate-900 p-2 w-10 text-center">No</th>
                        <th className="border border-slate-900 p-2 w-24 text-center">Tanggal</th>
                        <th className="border border-slate-900 p-2 w-24 text-center">Jam</th>
                        <th className="border border-slate-900 p-2 w-16 text-center">Shift</th>
                        <th className="border border-slate-900 p-2 text-center">Deskripsi Kegiatan</th>
                        <th className="border border-slate-900 p-2 w-48 text-center">Dokumentasi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!lapRhk.length ? (
                        <tr>
                          <td colSpan={6} className="border border-slate-900 p-4 text-center text-slate-500">
                            {filterSingleDay
                              ? `Belum ada kegiatan tercatat untuk RHK ${rhkNumber} pada tanggal ${formatTanggalIndoShort(selectedDate)}.`
                              : `Belum ada kegiatan tercatat untuk RHK ${rhkNumber} pada periode ini.`}
                          </td>
                        </tr>
                      ) : (
                        lapRhk.map((l, idx) => renderActivityTableRow(l, idx, false))
                      )}
                    </tbody>
                  </table>

                  {renderSignatureBlock()}
                </div>
              </section>
            );
          })
        )}

        {/* Halaman Lampiran Terakhir SETELAH Semua Laporan Harian Terekap */}
        {allEndAttachments.length > 0 && (
          <section
            data-testid="final-attachments-page"
            aria-label="Halaman Akhir Lampiran Analisis Dokumen Pendukung"
            className="page-break bg-white border border-slate-200 rounded-2xl text-slate-900 mx-auto print:border-none print:rounded-none print:p-0 print:mx-0"
            style={{
              minWidth: paperOrientation === 'landscape' ? '920px' : '680px',
              maxWidth: paperOrientation === 'landscape' ? '1120px' : '860px',
              padding: `${Math.max(20, Math.round(paperMarginMm * 2.2))}px`,
            }}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mb-3 pb-2 border-b border-slate-100 no-print">
              <span>Halaman Akhir · Lampiran Analisis Data &amp; Dokumen ({allEndAttachments.length})</span>
              <span className="font-mono tabular-nums">{paperSize}</span>
            </div>

            <div data-report-page="true" className="space-y-6">
              <div className="text-center border-b-2 border-slate-900 pb-3">
                <h3 className="text-sm font-extrabold uppercase">
                  LAMPIRAN ANALISIS DATA DUKUNG &amp; DOKUMEN PENDUKUNG
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Disusun pada halaman akhir setelah rekapitulasi seluruh laporan harian terekap
                </p>
              </div>

              {allEndAttachments.map((att, attIdx) => {
                const isLegacy = att.ID_Lampiran.startsWith('LEGACY-');
                return (
                  <article
                    key={att.ID_Lampiran}
                    className="border border-slate-300 rounded-xl p-4 space-y-3 break-inside-avoid"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <p className="text-xs font-extrabold uppercase">
                        {attIdx + 1}. [{att.File_Type.toUpperCase()}] {att.File_Name}
                      </p>
                      <span className="text-[11px] font-mono text-slate-600">
                        Tanggal: {formatTanggalIndoShort(att.Tanggal)}
                      </span>
                    </div>

                    <div>
                      <p className="text-xs font-bold mb-1">Analisis Deskriptif Akademis:</p>
                      {isEditMode && !isLegacy ? (
                        <textarea
                          aria-label={`Edit ringkasan akademis ${att.File_Name}`}
                          rows={3}
                          value={att.Ringkasan_Akademis}
                          onChange={(e) =>
                            onUpdateAttachment(att.ID_Lampiran, {
                              Ringkasan_Akademis: e.target.value,
                            })
                          }
                          className="w-full p-2 border border-blue-300 bg-blue-50/40 rounded-lg text-xs leading-relaxed"
                        />
                      ) : (
                        <p className="text-xs leading-relaxed whitespace-pre-line">
                          {att.Ringkasan_Akademis}
                        </p>
                      )}
                    </div>

                    {att.Temuan_Utama?.length > 0 && (
                      <div>
                        <p className="text-xs font-bold mb-1">Temuan Utama:</p>
                        <ul className="list-disc pl-5 text-xs space-y-1">
                          {att.Temuan_Utama.map((pt, pIdx) => (
                            <li key={pIdx}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {att.Rekomendasi && (
                      <div>
                        <p className="text-xs font-bold mb-1">Kesimpulan &amp; Rekomendasi:</p>
                        {isEditMode && !isLegacy ? (
                          <textarea
                            aria-label={`Edit rekomendasi ${att.File_Name}`}
                            rows={2}
                            value={att.Rekomendasi}
                            onChange={(e) =>
                              onUpdateAttachment(att.ID_Lampiran, {
                                Rekomendasi: e.target.value,
                              })
                            }
                            className="w-full p-2 border border-blue-300 bg-blue-50/40 rounded-lg text-xs"
                          />
                        ) : (
                          <p className="text-xs leading-relaxed">{att.Rekomendasi}</p>
                        )}
                      </div>
                    )}

                    {att.File_Type === 'image' && att.Preview_Data_URL && (
                      <img
                        src={att.Preview_Data_URL}
                        alt={`Lampiran ${att.File_Name}`}
                        referrerPolicy="no-referrer"
                        className="max-h-56 object-contain border border-slate-300 rounded-lg"
                      />
                    )}

                    {att.Excel_Data?.numericStats && att.Excel_Data.numericStats.length > 0 && (
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="border border-slate-900 p-2 text-left">Variabel / Kolom</th>
                            <th className="border border-slate-900 p-2 text-center">Total Akumulasi</th>
                            <th className="border border-slate-900 p-2 text-center">Rata-Rata</th>
                            <th className="border border-slate-900 p-2 text-center">Min</th>
                            <th className="border border-slate-900 p-2 text-center">Maks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {att.Excel_Data.numericStats.map((n) => (
                            <tr key={n.kolom}>
                              <td className="border border-slate-900 p-2 font-bold">{n.kolom}</td>
                              <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                                {n.total.toLocaleString('id-ID')}
                              </td>
                              <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                                {n.rataRata.toLocaleString('id-ID')}
                              </td>
                              <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                                {n.minimum}
                              </td>
                              <td className="border border-slate-900 p-2 text-center font-mono tabular-nums">
                                {n.maksimum}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
