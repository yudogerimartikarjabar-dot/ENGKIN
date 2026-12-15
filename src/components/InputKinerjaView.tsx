import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Bot,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  FileUp,
  Images,
  Layers,
  Lightbulb,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  InstansiSettings,
  MasterRHK,
  RealisasiKinerja,
  ShiftKerja,
  UserProfile,
} from '../types/ekinerja';
import {
  AiMatchBulkItemResult,
  AiMatchSingleResult,
  analyzeTabularRows,
  buildBulkRealisasiPayloads,
  buildEditableScheduleFromRealisasi,
  buildFallbackNarrative,
  buildRealisasiPhotoFields,
  buildRhkAiCatalog,
  BulkActivityDraft,
  BulkDateScope,
  BulkScheduleMode,
  computeEndTime,
  DescriptionStyle,
  determineShift,
  expandBulkTargetDates,
  formatTanggalIndoShort,
  formatTimeRangeDot,
  getLastEndTimeForDate,
  getLocalTodayIso,
  getRealisasiPhotos,
  getShiftDefaultStartTime,
  matchBestRhk,
  parseTimeAndDurationFromAi,
  resolveNextActivitySchedule,
  SHIFT_DEFINITIONS,
} from '../utils/ekinerjaLogic';
import { getAuthHeaders } from '../services/ekinerjaStorage';
import { renderGeotagOnCanvas } from '../utils/geotagCanvas';
import { DailyWorkBanner } from './DailyWorkBanner';
import { CameraGeotagModal } from './CameraGeotagModal';
import {
  SelectedRecommendationPayload,
  UnrealizedRhkAlertPanel,
} from './UnrealizedRhkAlertPanel';

interface InputKinerjaViewProps {
  currentUser: UserProfile;
  rhkList: MasterRHK[];
  realisasiList: RealisasiKinerja[];
  settings: InstansiSettings;
  prefillDraft?: SelectedRecommendationPayload | null;
  editingRealisasi?: RealisasiKinerja | null;
  initialMode?: 'single' | 'bulk';
  onConsumePrefill?: () => void;
  onCancelEdit?: () => void;
  onSaveSettings: (settings: InstansiSettings) => void;
  onSaveRealisasi: (
    payload: Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'>,
  ) => void;
  onSaveRealisasiBatch?: (
    payloads: Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'>[],
  ) => void;
  onUpdateRealisasi?: (idLaporan: string, patch: Partial<RealisasiKinerja>) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

function compressImageFile(file: File, maxSide = 960): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
      if (typeof ev.target?.result === 'string') {
        img.src = ev.target.result;
      } else {
        reject(new Error('Format berkas tidak valid.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

function createEmptyBulkDraft(rhkId: string, startTime = '07:00'): BulkActivityDraft {
  return {
    id: `BLK-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    rhkId,
    judul: '',
    deskripsiStyle: 'singkat',
    deskripsi: '',
    startTime,
    durationMinutes: 60,
    kuantitas: 1,
    linkBukti: '',
    photos: [],
  };
}

export const InputKinerjaView: React.FC<InputKinerjaViewProps> = ({
  currentUser,
  rhkList,
  realisasiList,
  settings,
  prefillDraft,
  editingRealisasi = null,
  initialMode = 'single',
  onConsumePrefill,
  onCancelEdit,
  onSaveSettings,
  onSaveRealisasi,
  onSaveRealisasiBatch,
  onUpdateRealisasi,
  onNotify,
}) => {
  const myRhk = useMemo(
    () => rhkList.filter((r) => r.ID_User === currentUser.ID_User),
    [rhkList, currentUser.ID_User],
  );
  const todayIso = getLocalTodayIso();

  const [inputMode, setInputMode] = useState<'single' | 'bulk'>(
    editingRealisasi ? 'single' : initialMode,
  );

  useEffect(() => {
    if (editingRealisasi) {
      setInputMode('single');
    } else {
      setInputMode(initialMode);
    }
  }, [initialMode, editingRealisasi]);

  // ========== SINGLE INPUT STATE ==========
  const [judul, setJudul] = useState('');
  const [selectedRhkId, setSelectedRhkId] = useState('');
  const [tanggal, setTanggal] = useState(() => todayIso);
  const initialSchedule = resolveNextActivitySchedule({
    realisasiList,
    userId: currentUser.ID_User,
    dateIso: todayIso,
  });
  const [jamMulai, setJamMulai] = useState<string>(initialSchedule.startTime);
  const [durasiMenit, setDurasiMenit] = useState<number>(60);
  const [shift, setShift] = useState<ShiftKerja>(initialSchedule.shift);
  const manualStartRef = useRef<boolean>(false);
  const [kuantitas, setKuantitas] = useState<number>(1);
  const [linkBukti, setLinkBukti] = useState('');
  const [deskripsiStyle, setDeskripsiStyle] = useState<DescriptionStyle>('lengkap');
  const [deskripsi, setDeskripsi] = useState('');
  const [photoList, setPhotoList] = useState<string[]>([]);
  const [templateStatusMessage, setTemplateStatusMessage] = useState<string | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraTargetBulkId, setCameraTargetBulkId] = useState<string | null>(null);
  const [showRecommendationsDrawer, setShowRecommendationsDrawer] = useState(false);

  // ========== AI BACA & COCOKKAN DATA STATE ==========
  const [aiMatching, setAiMatching] = useState(false);
  const [aiMatchResult, setAiMatchResult] = useState<AiMatchSingleResult | null>(null);
  const [showAiReaderPanel, setShowAiReaderPanel] = useState(false);
  const [aiDataContextText, setAiDataContextText] = useState('');
  const [aiSupportingFile, setAiSupportingFile] = useState<{
    fileName: string;
    fileType: 'excel' | 'word' | 'pdf' | 'image';
    mimeType: string;
    base64Data?: string;
    summaryText?: string;
  } | null>(null);

  // ========== BULK INPUT STATE ==========
  const [bulkDateScope, setBulkDateScope] = useState<BulkDateScope>('today');
  const [bulkSingleDate, setBulkSingleDate] = useState<string>(todayIso);
  const [bulkStartDate, setBulkStartDate] = useState<string>(todayIso);
  const [bulkEndDate, setBulkEndDate] = useState<string>(todayIso);
  const [bulkMonthYear, setBulkMonthYear] = useState<string>(() => todayIso.slice(0, 7));
  const [bulkCustomDates, setBulkCustomDates] = useState<string[]>([todayIso]);
  const [bulkCustomPicker, setBulkCustomPicker] = useState<string>(todayIso);
  const [bulkIncludeWeekends, setBulkIncludeWeekends] = useState<boolean>(false);
  const [bulkScheduleMode, setBulkScheduleMode] = useState<BulkScheduleMode>('shift');
  const [bulkShift, setBulkShift] = useState<ShiftKerja>('Pagi');
  const [bulkAutoSequence, setBulkAutoSequence] = useState<boolean>(true);
  const [bulkAiContextText, setBulkAiContextText] = useState<string>('');
  const [aiMatchingBulk, setAiMatchingBulk] = useState(false);
  const [aiMatchingBulkRowId, setAiMatchingBulkRowId] = useState<string | null>(null);
  const [bulkDrafts, setBulkDrafts] = useState<BulkActivityDraft[]>(() => [
    createEmptyBulkDraft(myRhk[0]?.ID_RHK || '', '07:00'),
  ]);

  useEffect(() => {
    if (!myRhk.length) return;
    if (!selectedRhkId || !myRhk.some((r) => r.ID_RHK === selectedRhkId)) {
      setSelectedRhkId(myRhk[0].ID_RHK);
    }
    setBulkDrafts((prev) => {
      const needsFix = prev.some((d) => !d.rhkId || !myRhk.some((r) => r.ID_RHK === d.rhkId));
      if (!needsFix) return prev;
      return prev.map((d) =>
        !d.rhkId || !myRhk.some((r) => r.ID_RHK === d.rhkId)
          ? { ...d, rhkId: myRhk[0].ID_RHK }
          : d,
      );
    });
  }, [myRhk, selectedRhkId]);

  useEffect(() => {
    if (!editingRealisasi) return;
    const sched = buildEditableScheduleFromRealisasi(editingRealisasi);
    manualStartRef.current = true;
    setSelectedRhkId(editingRealisasi.ID_RHK);
    setTanggal(editingRealisasi.Tanggal);
    setJamMulai(sched.startTime);
    setDurasiMenit(sched.durationMinutes);
    setShift(sched.shift);
    setJudul(editingRealisasi.Judul_Kegiatan || '');
    setDeskripsi(editingRealisasi.Deskripsi_AI || '');
    setKuantitas(Number(editingRealisasi.Kuantitas_Realisasi) || 1);
    setLinkBukti(editingRealisasi.Link_Bukti || '');
    setPhotoList(getRealisasiPhotos(editingRealisasi));
    setTemplateStatusMessage(
      'Mode edit kegiatan tersimpan aktif. Sesuaikan isian lalu klik "Simpan Perubahan Kegiatan".',
    );
  }, [editingRealisasi]);

  const applyRecommendationDraft = (draft: SelectedRecommendationPayload) => {
    if (inputMode === 'bulk') {
      const targetRhk =
        draft.rhkId && myRhk.some((r) => r.ID_RHK === draft.rhkId)
          ? draft.rhkId
          : myRhk[0]?.ID_RHK || '';
      const matched = myRhk.find((r) => r.ID_RHK === targetRhk) || null;
      setBulkDrafts((prev) => {
        const firstEmpty = prev.find((p) => !p.judul.trim());
        const updatedDraft: BulkActivityDraft = {
          id: firstEmpty ? firstEmpty.id : createEmptyBulkDraft(targetRhk).id,
          rhkId: targetRhk,
          judul: draft.judul,
          deskripsiStyle: firstEmpty?.deskripsiStyle || 'lengkap',
          deskripsi:
            firstEmpty?.deskripsiStyle === 'singkat'
              ? buildFallbackNarrative(draft.judul, matched, 'singkat')
              : draft.deskripsi,
          startTime:
            bulkScheduleMode === 'outside_shift'
              ? firstEmpty?.startTime || '16:00'
              : getShiftDefaultStartTime(draft.shift),
          durationMinutes: draft.durasiMenit,
          kuantitas: 1,
          linkBukti: '',
          photos: firstEmpty?.photos || [],
        };
        if (firstEmpty) {
          return prev.map((p) => (p.id === firstEmpty.id ? updatedDraft : p));
        }
        return [...prev, updatedDraft];
      });
      onNotify(`Rekomendasi "${draft.judul}" ditambahkan ke daftar Input Kinerja Masal.`);
      return;
    }

    if (draft.rhkId && myRhk.some((r) => r.ID_RHK === draft.rhkId)) {
      setSelectedRhkId(draft.rhkId);
    }
    setJudul(draft.judul);
    setDeskripsi(
      deskripsiStyle === 'singkat'
        ? buildFallbackNarrative(
            draft.judul,
            myRhk.find((r) => r.ID_RHK === draft.rhkId) || null,
            'singkat',
          )
        : draft.deskripsi,
    );
    setDurasiMenit(draft.durasiMenit);
    manualStartRef.current = false;
    setShift(draft.shift);
    const resolved = resolveNextActivitySchedule({
      realisasiList,
      userId: currentUser.ID_User,
      dateIso: tanggal,
      preferredShift: draft.shift,
    });
    setJamMulai(resolved.startTime);
    setTemplateStatusMessage(
      'Rekomendasi kegiatan keasramaan Sekolah Rakyat siap disesuaikan atau langsung disimpan.',
    );
  };

  useEffect(() => {
    if (!prefillDraft) return;
    setInputMode('single');
    applyRecommendationDraft(prefillDraft);
    onConsumePrefill?.();
  }, [prefillDraft]);

  // Keep continuous start time synced when activities are added/deleted or date changes
  useEffect(() => {
    if (manualStartRef.current || editingRealisasi || shift === 'Di Luar Shift') return;
    const resolved = resolveNextActivitySchedule({
      realisasiList,
      userId: currentUser.ID_User,
      dateIso: tanggal,
    });
    setJamMulai((prev) => (prev === resolved.startTime ? prev : resolved.startTime));
    setShift((prev) => (prev === resolved.shift ? prev : resolved.shift));
  }, [realisasiList, currentUser.ID_User, tanggal, editingRealisasi, shift]);

  const activeRhk = myRhk.find((r) => r.ID_RHK === selectedRhkId);
  const computedEndTime = computeEndTime(jamMulai, durasiMenit);
  const formattedJamRange = formatTimeRangeDot(jamMulai, durasiMenit);
  const lastEndOnSelectedDate = getLastEndTimeForDate(
    realisasiList,
    currentUser.ID_User,
    tanggal,
  );

  const handleDateChange = (nextDate: string) => {
    manualStartRef.current = false;
    setTanggal(nextDate);
    if (shift === 'Di Luar Shift') return;
    const resolved = resolveNextActivitySchedule({
      realisasiList,
      userId: currentUser.ID_User,
      dateIso: nextDate,
    });
    setJamMulai(resolved.startTime);
    setShift(resolved.shift);
  };

  const handleShiftChange = (nextShift: ShiftKerja) => {
    setShift(nextShift);
    if (nextShift === 'Di Luar Shift') {
      manualStartRef.current = true;
      return;
    }
    manualStartRef.current = false;
    const resolved = resolveNextActivitySchedule({
      realisasiList,
      userId: currentUser.ID_User,
      dateIso: tanggal,
      preferredShift: nextShift,
    });
    setJamMulai(resolved.startTime);
  };

  const handleStartTimeChange = (nextStart: string) => {
    manualStartRef.current = true;
    setJamMulai(nextStart);
    if (nextStart && shift !== 'Di Luar Shift') {
      setShift(determineShift(nextStart));
    }
  };

  const applyNarrativeStyle = (style: DescriptionStyle) => {
    setDeskripsiStyle(style);
    const cleanKeyword = judul.trim() || 'Pelaksanaan Kegiatan Kedinasan';
    const matched = matchBestRhk(cleanKeyword, myRhk) || activeRhk || null;
    if (matched) setSelectedRhkId(matched.ID_RHK);
    if (!judul.trim()) setJudul(cleanKeyword);
    if (shift !== 'Di Luar Shift') {
      setShift(determineShift(jamMulai));
    }
    setDeskripsi(buildFallbackNarrative(cleanKeyword, matched, style));
    setTemplateStatusMessage(
      style === 'singkat'
        ? 'Deskripsi Singkat (ringkas & formal) berhasil disusun sesuai kata kunci dan RHK.'
        : 'Templat Formal lengkap berhasil disusun sesuai kata kunci, RHK, dan Rencana Aksi.',
    );
    onNotify(
      style === 'singkat'
        ? 'Menu Deskripsi Singkat berhasil diterapkan.'
        : 'Narasi Templat Formal Lengkap berhasil diterapkan.',
    );
  };

  const handleUploadSupportingFileForAi = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        const sheetName = wb.SheetNames[0];
        if (!sheetName) {
          onNotify('Sheet pada berkas Excel tidak ditemukan.', true);
          return;
        }
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName]);
        const analysis = analyzeTabularRows(rows, file.name, sheetName);
        const sampleRows = rows.slice(0, 8);
        const summaryText = [
          `Nama Berkas: ${file.name} (Sheet: ${sheetName}, Total Baris: ${analysis.totalRows})`,
          `Ringkasan Statistik: ${analysis.insight}`,
          analysis.numericStats.length
            ? `Statistik Numerik: ${analysis.numericStats
                .map((n) => `${n.kolom}: total ${n.total}, rerata ${n.rataRata}, rentang ${n.minimum}-${n.maksimum}`)
                .join(' | ')}`
            : '',
          sampleRows.length ? `Sampel Data (${sampleRows.length} baris pertama): ${JSON.stringify(sampleRows)}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        setAiSupportingFile({
          fileName: file.name,
          fileType: 'excel',
          mimeType: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          summaryText,
        });
        setShowAiReaderPanel(true);
        onNotify(`Data Excel/CSV "${file.name}" (${analysis.totalRows} baris) siap dibaca AI.`);
        return;
      }

      if (lower.endsWith('.docx') || lower.endsWith('.doc')) {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === 'string'
              ? resolve(reader.result)
              : reject(new Error('Gagal membaca berkas Word.'));
          reader.onerror = () => reject(new Error('Gagal membaca berkas Word.'));
          reader.readAsDataURL(file);
        });
        setAiSupportingFile({
          fileName: file.name,
          fileType: 'word',
          mimeType:
            file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          base64Data,
        });
        setShowAiReaderPanel(true);
        onNotify(`Dokumen Word "${file.name}" siap dibaca dan dicocokkan AI.`);
        return;
      }

      if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === 'string'
              ? resolve(reader.result)
              : reject(new Error('Gagal membaca berkas PDF.'));
          reader.onerror = () => reject(new Error('Gagal membaca berkas PDF.'));
          reader.readAsDataURL(file);
        });
        setAiSupportingFile({
          fileName: file.name,
          fileType: 'pdf',
          mimeType: 'application/pdf',
          base64Data,
        });
        setShowAiReaderPanel(true);
        onNotify(`Berkas PDF "${file.name}" siap dibaca dan dicocokkan AI.`);
        return;
      }

      if (file.type.startsWith('image/')) {
        const compressed = await compressImageFile(file);
        setAiSupportingFile({
          fileName: file.name,
          fileType: 'image',
          mimeType: 'image/jpeg',
          base64Data: compressed,
        });
        setShowAiReaderPanel(true);
        onNotify(`Gambar data "${file.name}" siap dibaca AI.`);
        return;
      }

      onNotify('Format belum didukung. Gunakan berkas Excel (.xlsx/.csv), Word (.docx), PDF, atau Gambar.', true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membaca berkas pendukung.';
      onNotify(msg, true);
    }
  };

  const handleAiMatchSingle = async () => {
    if (!myRhk.length) {
      onNotify('Buat Master RHK terlebih dahulu agar AI dapat mencocokkan kegiatan Anda.', true);
      return;
    }
    if (
      !judul.trim() &&
      !aiDataContextText.trim() &&
      !deskripsi.trim() &&
      !photoList.length &&
      !aiSupportingFile
    ) {
      onNotify(
        'Masukkan kata kunci, catatan data pendukung, lampiran dokumen, atau foto kegiatan sebelum menjalankan Baca & Cocokkan AI.',
        true,
      );
      return;
    }

    setAiMatching(true);
    try {
      const resp = await fetch('/api/ai/match-kinerja', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          keyword: judul.trim(),
          dataPendukungText: aiDataContextText.trim(),
          existingDeskripsi: deskripsi.trim(),
          deskripsiStyle,
          images: photoList.slice(0, 3),
          attachment: aiSupportingFile,
          rhkList: buildRhkAiCatalog(myRhk),
        }),
      });

      const result = (await resp.json()) as {
        success?: boolean;
        message?: string;
        data?: AiMatchSingleResult;
      };

      if (!resp.ok || !result?.success || !result.data) {
        throw new Error(result?.message || 'AI gagal membaca dan mencocokkan data kegiatan.');
      }

      const matched = result.data;
      if (matched.id_rhk && myRhk.some((r) => r.ID_RHK === matched.id_rhk)) {
        setSelectedRhkId(matched.id_rhk);
      }
      if (matched.judul) setJudul(matched.judul);
      if (matched.deskripsi) setDeskripsi(matched.deskripsi);
      if (matched.kuantitas >= 1 && (!editingRealisasi || matched.kuantitas > 1)) {
        setKuantitas(matched.kuantitas);
      }
      if (!editingRealisasi) {
        if (matched.tanggal) setTanggal(matched.tanggal);
        if (matched.jam) {
          const parsedJam = parseTimeAndDurationFromAi(matched.jam);
          if (parsedJam) {
            manualStartRef.current = true;
            setJamMulai(parsedJam.startTime);
            setDurasiMenit(parsedJam.durationMinutes);
            setShift(matched.shift || determineShift(parsedJam.startTime));
          }
        } else if (matched.shift) {
          setShift(matched.shift);
        }
      }

      setAiMatchResult(matched);
      setTemplateStatusMessage(
        `AI mencocokkan kegiatan (${matched.match_score}%) dengan RHK terkait dan menyusun deskripsi terstruktur.`,
      );
      onNotify(`AI berhasil membaca data & mencocokkan ke RHK (${matched.match_score}% cocok).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      onNotify(msg, true);
    } finally {
      setAiMatching(false);
    }
  };

  const handleSingleMultiPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    e.target.value = '';
    if (!files.length) return;

    try {
      const compressedList = await Promise.all(files.map((f) => compressImageFile(f)));
      setPhotoList((prev) => buildRealisasiPhotoFields([...prev, ...compressedList]).Foto_List);
      if (!deskripsi.trim() && judul.trim()) {
        const matched = matchBestRhk(judul.trim(), myRhk);
        setDeskripsi(buildFallbackNarrative(judul.trim(), matched || activeRhk || null, deskripsiStyle));
      }
      onNotify(`${compressedList.length} foto bukti kegiatan ditambahkan.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses foto yang diunggah.';
      onNotify(msg, true);
    }
  };

  const applyGeotagStampToSingleIndex = (targetIdx: number) => {
    const sourceUrl = photoList[targetIdx];
    if (!sourceUrl) return;
    const applyStamp = (coordsText: string) => {
      const img = new Image();
      img.onload = async () => {
        const nowText =
          new Date().toLocaleString('id-ID', {
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }) + ' WIB';
        const stamped = await renderGeotagOnCanvas(
          img,
          Math.min(960, img.width),
          Math.round((img.height / img.width) * Math.min(960, img.width)),
          {
            label: settings.GEOTAG_LABEL || currentUser.Unit_Kerja,
            coordsText,
            timestampText: nowText,
            logoDataUrl: settings.GEOTAG_LOGO_BASE64 || settings.LOGO_KIRI_BASE64,
            position: settings.GEOTAG_POSITION || 'bottom-left',
            showLogo: settings.GEOTAG_SHOW_LOGO ?? true,
            showCoords: settings.GEOTAG_SHOW_COORDS ?? true,
            showTimestamp: settings.GEOTAG_SHOW_TIMESTAMP ?? true,
          },
        );
        setPhotoList((prev) => prev.map((p, idx) => (idx === targetIdx ? stamped : p)));
        onNotify(`Stempel geotag & logo ditempelkan pada Foto ${targetIdx + 1}.`);
      };
      img.src = sourceUrl;
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => applyStamp(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`),
        () => applyStamp('-7.005145, 107.528412'),
        { enableHighAccuracy: true, timeout: 4000 },
      );
    } else {
      applyStamp('-7.005145, 107.528412');
    }
  };

  const handleCameraCaptureComplete = (stampedDataUrl: string) => {
    if (cameraTargetBulkId) {
      setBulkDrafts((prev) =>
        prev.map((row) =>
          row.id === cameraTargetBulkId
            ? { ...row, photos: buildRealisasiPhotoFields([...row.photos, stampedDataUrl]).Foto_List }
            : row,
        ),
      );
      setCameraTargetBulkId(null);
      onNotify('Foto realtime dengan geotag ditambahkan ke baris kegiatan masal.');
      return;
    }

    setPhotoList((prev) => buildRealisasiPhotoFields([...prev, stampedDataUrl]).Foto_List);
    if (!deskripsi.trim() && judul.trim()) {
      const matched = matchBestRhk(judul.trim(), myRhk);
      setDeskripsi(buildFallbackNarrative(judul.trim(), matched || activeRhk || null, deskripsiStyle));
    }
    onNotify('Foto realtime dengan geotag & logo berhasil ditambahkan ke dokumentasi kegiatan.');
  };

  const handleSubmitSingle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRhkId) {
      onNotify('Buat Master RHK terlebih dahulu sebelum menyimpan kegiatan.', true);
      return;
    }

    const photoFields = buildRealisasiPhotoFields(photoList);
    const payload = {
      ID_User: currentUser.ID_User,
      ID_RHK: selectedRhkId,
      Tanggal: tanggal,
      Jam_Kegiatan: formattedJamRange,
      Shift_Kerja: shift,
      Judul_Kegiatan: judul.trim(),
      Deskripsi_AI: deskripsi.trim(),
      Kuantitas_Realisasi: Number(kuantitas),
      Link_Bukti: linkBukti.trim(),
      Foto_Base64_Atau_URL: photoFields.Foto_Base64_Atau_URL,
      Foto_List: photoFields.Foto_List,
    };

    if (editingRealisasi && onUpdateRealisasi) {
      onUpdateRealisasi(editingRealisasi.ID_Laporan, payload);
      return;
    }

    onSaveRealisasi(payload);

    const nextSuggestedStart = computedEndTime;
    manualStartRef.current = shift === 'Di Luar Shift';
    setJamMulai(nextSuggestedStart);
    if (shift !== 'Di Luar Shift') {
      setShift(determineShift(nextSuggestedStart));
    }
    setJudul('');
    setDeskripsi('');
    setLinkBukti('');
    setPhotoList([]);
    setAiMatchResult(null);
    setAiDataContextText('');
    setAiSupportingFile(null);
    setTemplateStatusMessage(null);
    onNotify('Kegiatan berhasil dicatat secara berurutan dan langsung masuk ke laporan.');
  };

  // ========== BULK INPUT HANDLERS ==========
  const bulkResolvedDates = useMemo(
    () =>
      expandBulkTargetDates({
        scope: bulkDateScope,
        todayIso,
        singleDate: bulkSingleDate,
        startDate: bulkStartDate,
        endDate: bulkEndDate,
        monthYear: bulkMonthYear,
        customDates: bulkCustomDates,
        includeWeekends: bulkIncludeWeekends,
      }),
    [
      bulkDateScope,
      todayIso,
      bulkSingleDate,
      bulkStartDate,
      bulkEndDate,
      bulkMonthYear,
      bulkCustomDates,
      bulkIncludeWeekends,
    ],
  );

  const bulkPreviewEntries = useMemo(
    () =>
      buildBulkRealisasiPayloads({
        userId: currentUser.ID_User,
        dates: bulkResolvedDates,
        drafts: bulkDrafts,
        scheduleMode: bulkScheduleMode,
        selectedShift: bulkScheduleMode === 'outside_shift' ? 'Di Luar Shift' : bulkShift,
        rhkList: myRhk,
        existingRealisasi: realisasiList,
        autoSequencePerDate: bulkAutoSequence,
      }),
    [
      currentUser.ID_User,
      bulkResolvedDates,
      bulkDrafts,
      bulkScheduleMode,
      bulkShift,
      myRhk,
      realisasiList,
      bulkAutoSequence,
    ],
  );

  const updateBulkDraft = (id: string, patch: Partial<BulkActivityDraft>) => {
    setBulkDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const applyNarrativeToBulkRow = (rowId: string, style: DescriptionStyle) => {
    setBulkDrafts((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const cleanKeyword = row.judul.trim() || 'Pelaksanaan Kegiatan Kedinasan';
        const matched =
          myRhk.find((r) => r.ID_RHK === row.rhkId) || matchBestRhk(cleanKeyword, myRhk);
        return {
          ...row,
          judul: row.judul.trim() ? row.judul : cleanKeyword,
          rhkId: matched?.ID_RHK || row.rhkId,
          deskripsiStyle: style,
          deskripsi: buildFallbackNarrative(cleanKeyword, matched, style),
        };
      }),
    );
  };

  const applyNarrativeToAllBulkRows = (style: DescriptionStyle) => {
    setBulkDrafts((prev) =>
      prev.map((row) => {
        const cleanKeyword = row.judul.trim() || 'Pelaksanaan Kegiatan Kedinasan';
        const matched =
          myRhk.find((r) => r.ID_RHK === row.rhkId) || matchBestRhk(cleanKeyword, myRhk);
        return {
          ...row,
          judul: row.judul.trim() ? row.judul : cleanKeyword,
          rhkId: matched?.ID_RHK || row.rhkId,
          deskripsiStyle: style,
          deskripsi: buildFallbackNarrative(cleanKeyword, matched, style),
        };
      }),
    );
    onNotify(
      style === 'singkat'
        ? 'Deskripsi Singkat diterapkan ke semua baris kegiatan masal.'
        : 'Templat Formal Lengkap diterapkan ke semua baris kegiatan masal.',
    );
  };

  const handleAiMatchBulkRows = async (targetRowId?: string) => {
    if (!myRhk.length) {
      onNotify('Buat Master RHK terlebih dahulu agar AI dapat mencocokkan kegiatan masal.', true);
      return;
    }

    const candidates = targetRowId
      ? bulkDrafts.filter((r) => r.id === targetRowId)
      : bulkDrafts.filter((r) => r.judul.trim() || r.deskripsi.trim() || r.photos.length > 0);

    if (!candidates.length) {
      onNotify('Isi minimal judul, draf deskripsi, atau lampirkan foto pada baris kegiatan masal.', true);
      return;
    }

    if (targetRowId) {
      setAiMatchingBulkRowId(targetRowId);
    } else {
      setAiMatchingBulk(true);
    }

    try {
      const resp = await fetch('/api/ai/match-bulk-kinerja', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          rows: candidates.map((r) => ({
            id: r.id,
            judul: r.judul,
            deskripsi: r.deskripsi,
            deskripsiStyle: r.deskripsiStyle,
            rhkId: r.rhkId,
            imagePreview: r.photos[0] || undefined,
          })),
          dataPendukungText: bulkAiContextText.trim(),
          rhkList: buildRhkAiCatalog(myRhk),
        }),
      });

      const result = (await resp.json()) as {
        success?: boolean;
        message?: string;
        data?: { items?: AiMatchBulkItemResult[] };
      };

      if (!resp.ok || !result?.success || !Array.isArray(result.data?.items)) {
        throw new Error(result?.message || 'AI gagal membaca dan mencocokkan daftar kegiatan masal.');
      }

      const byRowId = new Map(result.data.items.map((item) => [item.row_id, item]));
      setBulkDrafts((prev) =>
        prev.map((row) => {
          const matched = byRowId.get(row.id);
          if (!matched) return row;
          const validRhkId = myRhk.some((r) => r.ID_RHK === matched.id_rhk)
            ? matched.id_rhk
            : row.rhkId;
          return {
            ...row,
            rhkId: validRhkId,
            judul: matched.judul || row.judul,
            deskripsi: matched.deskripsi || row.deskripsi,
            aiMatchReason: `${matched.match_score}% cocok — ${matched.alasan_pencocokan}`,
          };
        }),
      );

      onNotify(
        targetRowId
          ? 'Baris kegiatan masal berhasil dicocokkan & disusun oleh AI.'
          : `${result.data.items.length} kegiatan masal berhasil dicocokkan ke RHK & disusun terstruktur oleh AI.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI masal.';
      onNotify(msg, true);
    } finally {
      setAiMatchingBulk(false);
      setAiMatchingBulkRowId(null);
    }
  };

  const handleBulkRowPhotoUpload = async (
    rowId: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files || []) as File[];
    e.target.value = '';
    if (!files.length) return;
    try {
      const compressed = await Promise.all(files.map((f) => compressImageFile(f)));
      setBulkDrafts((prev) =>
        prev.map((row) =>
          row.id === rowId
            ? {
                ...row,
                photos: buildRealisasiPhotoFields([...row.photos, ...compressed]).Foto_List,
              }
            : row,
        ),
      );
      onNotify(`${compressed.length} foto ditambahkan ke baris kegiatan masal.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses foto.';
      onNotify(msg, true);
    }
  };

  const handleAddBulkRow = () => {
    const last = bulkDrafts[bulkDrafts.length - 1];
    const nextStart = last
      ? computeEndTime(last.startTime || '07:00', last.durationMinutes || 60)
      : bulkScheduleMode === 'outside_shift'
        ? '16:00'
        : getShiftDefaultStartTime(bulkShift);
    setBulkDrafts((prev) => [...prev, createEmptyBulkDraft(myRhk[0]?.ID_RHK || '', nextStart)]);
  };

  const handleAddCustomBulkDate = () => {
    if (!bulkCustomPicker) return;
    setBulkCustomDates((prev) =>
      Array.from(new Set([...prev, bulkCustomPicker])).sort(),
    );
  };

  const handleSubmitBulk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myRhk.length) {
      onNotify('Buat Master RHK terlebih dahulu sebelum menyimpan kegiatan masal.', true);
      return;
    }
    if (!bulkResolvedDates.length) {
      onNotify('Pilih minimal 1 tanggal target untuk Input Kinerja Masal.', true);
      return;
    }
    if (!bulkPreviewEntries.length) {
      onNotify('Lengkapi minimal 1 baris judul kegiatan masal sebelum menyimpan.', true);
      return;
    }

    if (onSaveRealisasiBatch) {
      onSaveRealisasiBatch(bulkPreviewEntries);
    } else {
      bulkPreviewEntries.forEach((item) => onSaveRealisasi(item));
    }

    onNotify(
      `Berhasil menyimpan ${bulkPreviewEntries.length} kegiatan kinerja masal ke ${bulkResolvedDates.length} tanggal.`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            {editingRealisasi
              ? 'Edit Laporan Kegiatan Tersimpan'
              : inputMode === 'bulk'
                ? 'Input Kinerja Masal (Hari Ini, Lampau, Bulan & Kedepannya)'
                : 'Catat Kinerja Harian & Bukti Pelaksanaan'}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {inputMode === 'bulk'
              ? 'Catat banyak kegiatan sekaligus untuk hari ini, di dalam atau di luar jam shift, tanggal lampau, bulan tertentu, maupun rencana kedepannya lengkap dengan multi-foto dokumentasi.'
              : 'Setiap unggahan terekap secara berurutan dengan dukungan multi-foto dokumentasi dan pilihan Menu Deskripsi Singkat maupun Templat Formal.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!editingRealisasi && (
            <div
              role="tablist"
              aria-label="Pilih mode input kinerja"
              className="inline-flex rounded-xl bg-slate-200/70 p-1 border border-slate-200"
            >
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'single'}
                data-testid="tab-input-satuan"
                onClick={() => setInputMode('single')}
                className={`px-3.5 py-2 rounded-lg text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer ${
                  inputMode === 'single'
                    ? 'bg-blue-900 text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Input Satuan</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'bulk'}
                data-testid="tab-input-masal"
                onClick={() => setInputMode('bulk')}
                className={`px-3.5 py-2 rounded-lg text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer ${
                  inputMode === 'bulk'
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Input Kinerja Masal</span>
              </button>
            </div>
          )}

          {editingRealisasi && onCancelEdit && (
            <button
              type="button"
              data-testid="btn-cancel-edit-top"
              onClick={onCancelEdit}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Batal Edit</span>
            </button>
          )}
        </div>
      </div>

      {editingRealisasi && (
        <div
          data-testid="edit-realisasi-banner"
          className="rounded-2xl bg-blue-50 border border-blue-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-blue-950"
        >
          <div className="flex items-center gap-2 font-bold">
            <Pencil className="w-4 h-4 text-blue-900 shrink-0" aria-hidden="true" />
            <span>
              Sedang Mengedit Laporan: &quot;{editingRealisasi.Judul_Kegiatan}&quot; (
              {editingRealisasi.Tanggal})
            </span>
          </div>
          {onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="text-xs font-bold text-blue-900 hover:underline self-start sm:self-auto cursor-pointer"
            >
              Kembali tanpa menyimpan
            </button>
          )}
        </div>
      )}

      {/* Pemantauan 8 Jam Hari Dipilih */}
      <DailyWorkBanner
        userId={currentUser.ID_User}
        realisasiList={realisasiList}
        selectedDate={inputMode === 'bulk' ? bulkResolvedDates[0] || todayIso : tanggal}
        onDateChange={inputMode === 'bulk' ? undefined : handleDateChange}
      />

      {/* Drawer RHK Belum Terealisasi & Bank Contoh Keasramaan Sekolah Rakyat */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <button
          type="button"
          data-testid="btn-toggle-input-recommendations"
          onClick={() => setShowRecommendationsDrawer((p) => !p)}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Lightbulb className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                Rekomendasi Kegiatan Keasramaan Sekolah Rakyat &amp; RHK Belum Terealisasi
              </p>
              <p className="text-[11px] text-slate-500">
                Klik untuk memilih contoh kegiatan pengasuhan asrama (masuk ke form satuan atau daftar masal)
              </p>
            </div>
          </div>
          {showRecommendationsDrawer ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showRecommendationsDrawer && (
          <UnrealizedRhkAlertPanel
            userId={currentUser.ID_User}
            rhkList={rhkList}
            realisasiList={realisasiList}
            referenceDateIso={inputMode === 'bulk' ? bulkResolvedDates[0] || todayIso : tanggal}
            compact
            onSelectRecommendation={(payload) => {
              applyRecommendationDraft(payload);
              setShowRecommendationsDrawer(false);
            }}
          />
        )}
      </div>

      {inputMode === 'bulk' ? (
        <form
          data-testid="bulk-input-panel"
          onSubmit={handleSubmitBulk}
          className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-6"
        >
          {/* Step A: Cakupan Tanggal Masal */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                  1. Pilih Target Tanggal (Hari Ini, Lampau, Bulan Tertentu, atau Kedepannya)
                </h3>
              </div>
              <span
                data-testid="bulk-date-count-badge"
                className="text-xs font-extrabold font-mono tabular-nums px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-200 self-start"
              >
                {bulkResolvedDates.length} Tanggal Terpilih
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'today', label: 'Hari Ini' },
                  { id: 'single', label: '1 Tanggal (Lampau / Depan)' },
                  { id: 'custom_dates', label: 'Multi-Tanggal Pilihan' },
                  { id: 'month', label: 'Bulan Tertentu' },
                  { id: 'range', label: 'Rentang Tanggal / Kedepannya' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`bulk-scope-${opt.id}`}
                  onClick={() => setBulkDateScope(opt.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    bulkDateScope === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {bulkDateScope === 'today' && (
              <p className="text-xs text-slate-700 font-semibold">
                Target tanggal: <span className="font-mono font-bold">{formatTanggalIndoShort(todayIso)}</span> (Hari Ini).
              </p>
            )}

            {bulkDateScope === 'single' && (
              <div className="max-w-xs space-y-1">
                <label htmlFor="bulkSingleDate" className="block text-xs font-bold text-slate-700">
                  Pilih Tanggal (Bisa Waktu Lampau maupun Mendatang)
                </label>
                <input
                  id="bulkSingleDate"
                  data-testid="input-bulk-single-date"
                  type="date"
                  value={bulkSingleDate}
                  onChange={(e) => setBulkSingleDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                />
              </div>
            )}

            {bulkDateScope === 'custom_dates' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label htmlFor="bulkCustomPicker" className="block text-xs font-bold text-slate-700 mb-1">
                      Tambah Tanggal Pilihan (Lampau / Hari Ini / Mendatang)
                    </label>
                    <input
                      id="bulkCustomPicker"
                      data-testid="input-bulk-custom-date"
                      type="date"
                      value={bulkCustomPicker}
                      onChange={(e) => setBulkCustomPicker(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="btn-add-custom-date"
                    onClick={handleAddCustomBulkDate}
                    className="px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tambah Tanggal</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {bulkCustomDates.map((dt) => (
                    <span
                      key={dt}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-mono font-bold text-slate-800"
                    >
                      <span>{formatTanggalIndoShort(dt)}</span>
                      <button
                        type="button"
                        aria-label={`Hapus tanggal ${dt}`}
                        onClick={() =>
                          setBulkCustomDates((prev) => prev.filter((item) => item !== dt))
                        }
                        className="text-slate-400 hover:text-rose-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {bulkDateScope === 'month' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label htmlFor="bulkMonthInput" className="block text-xs font-bold text-slate-700 mb-1">
                    Pilih Bulan &amp; Tahun (Lampau / Berjalan / Kedepannya)
                  </label>
                  <input
                    id="bulkMonthInput"
                    data-testid="input-bulk-month"
                    type="month"
                    value={bulkMonthYear}
                    onChange={(e) => setBulkMonthYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                  />
                </div>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkIncludeWeekends}
                    onChange={(e) => setBulkIncludeWeekends(e.target.checked)}
                    className="rounded"
                  />
                  <span>Sertakan Sabtu &amp; Minggu</span>
                </label>
              </div>
            )}

            {bulkDateScope === 'range' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label htmlFor="bulkStartDate" className="block text-xs font-bold text-slate-700 mb-1">
                    Dari Tanggal
                  </label>
                  <input
                    id="bulkStartDate"
                    data-testid="input-bulk-range-start"
                    type="date"
                    value={bulkStartDate}
                    onChange={(e) => setBulkStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="bulkEndDate" className="block text-xs font-bold text-slate-700 mb-1">
                    Sampai Tanggal
                  </label>
                  <input
                    id="bulkEndDate"
                    data-testid="input-bulk-range-end"
                    type="date"
                    value={bulkEndDate}
                    onChange={(e) => setBulkEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                  />
                </div>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkIncludeWeekends}
                    onChange={(e) => setBulkIncludeWeekends(e.target.checked)}
                    className="rounded"
                  />
                  <span>Sertakan Sabtu &amp; Minggu</span>
                </label>
              </div>
            )}

            {bulkResolvedDates.length > 0 && (
              <p className="text-[11px] text-slate-500 font-mono">
                Cakupan: {formatTanggalIndoShort(bulkResolvedDates[0])}
                {bulkResolvedDates.length > 1
                  ? ` s/d ${formatTanggalIndoShort(bulkResolvedDates[bulkResolvedDates.length - 1])} (${bulkResolvedDates.length} hari)`
                  : ''}
              </p>
            )}
          </section>

          {/* Step B: Mode Waktu Shift vs Di Luar Shift */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-900" aria-hidden="true" />
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                2. Waktu Pelaksanaan (Dalam Shift Kerja atau Di Luar Shift)
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="bulk-mode-shift"
                  onClick={() => {
                    setBulkScheduleMode('shift');
                    if (bulkShift === 'Di Luar Shift') setBulkShift('Pagi');
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    bulkScheduleMode === 'shift'
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Waktu Shift Kerja
                </button>
                <button
                  type="button"
                  data-testid="bulk-mode-outside-shift"
                  onClick={() => setBulkScheduleMode('outside_shift')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    bulkScheduleMode === 'outside_shift'
                      ? 'bg-amber-700 text-white border-amber-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Di Luar Shift (Lembur / Jam Bebas)
                </button>
              </div>

              {bulkScheduleMode === 'shift' ? (
                <div>
                  <label htmlFor="bulkShiftSelect" className="sr-only">
                    Pilih Shift Kerja Masal
                  </label>
                  <select
                    id="bulkShiftSelect"
                    value={bulkShift}
                    onChange={(e) => setBulkShift(e.target.value as ShiftKerja)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  >
                    {SHIFT_DEFINITIONS.filter((s) => s.id !== 'Di Luar Shift').map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Mode Di Luar Shift: Anda bebas menentukan jam mulai &amp; durasi tiap kegiatan di bawah.
                </p>
              )}

              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkAutoSequence}
                  onChange={(e) => setBulkAutoSequence(e.target.checked)}
                  className="rounded"
                />
                <span>Rangkaikan jam berurutan otomatis</span>
              </label>
            </div>
          </section>

          {/* Step C: Baris Kegiatan Masal, Menu Deskripsi Singkat & Multi-Foto */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                  3. Daftar Kegiatan Masal, Deskripsi Singkat &amp; Multi-Foto ({bulkDrafts.length} Kegiatan)
                </h3>
                <p className="text-xs text-slate-500">
                  Setiap kegiatan mendukung lebih dari 1 foto bukti dokumentasi serta pilihan Deskripsi Singkat atau Templat Formal Lengkap.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="btn-bulk-all-ai-match"
                  disabled={aiMatchingBulk}
                  onClick={() => void handleAiMatchBulkRows()}
                  className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {aiMatchingBulk ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {aiMatchingBulk ? 'AI Mencocokkan...' : 'Baca & Cocokkan RHK AI (Semua)'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="btn-bulk-all-brief"
                  onClick={() => applyNarrativeToAllBulkRows('singkat')}
                  className="px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Menu Deskripsi Singkat (Semua)</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyNarrativeToAllBulkRows('lengkap')}
                  className="px-3 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Templat Formal (Semua)</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-add-bulk-row"
                  onClick={handleAddBulkRow}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Baris Kegiatan</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
              <label
                htmlFor="bulkAiContextInput"
                className="block text-[11px] font-bold text-slate-700"
              >
                Catatan / Data Pendukung Tambahan untuk AI Masal (Opsional — misal lokasi, jumlah peserta, atau rincian data laporan)
              </label>
              <input
                id="bulkAiContextInput"
                data-testid="input-bulk-ai-context"
                type="text"
                value={bulkAiContextText}
                onChange={(e) => setBulkAiContextText(e.target.value)}
                placeholder="Contoh: Kegiatan pembinaan 120 siswa asrama putra/putri selama pekan evaluasi semester..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
              />
            </div>

            <div className="space-y-4">
              {bulkDrafts.map((row, idx) => (
                <div
                  key={row.id}
                  data-testid={`bulk-row-${idx}`}
                  className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      Kegiatan Masal #{idx + 1}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid={`btn-bulk-row-ai-${idx}`}
                        disabled={aiMatchingBulkRowId === row.id || aiMatchingBulk}
                        onClick={() => void handleAiMatchBulkRows(row.id)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-slate-900 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        {aiMatchingBulkRowId === row.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Bot className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>AI Cocokkan</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`btn-bulk-row-brief-${idx}`}
                        onClick={() => applyNarrativeToBulkRow(row.id, 'singkat')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                          row.deskripsiStyle === 'singkat'
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-teal-50'
                        }`}
                      >
                        Deskripsi Singkat
                      </button>
                      <button
                        type="button"
                        onClick={() => applyNarrativeToBulkRow(row.id, 'lengkap')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                          row.deskripsiStyle === 'lengkap'
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50'
                        }`}
                      >
                        Templat Lengkap
                      </button>
                      {bulkDrafts.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setBulkDrafts((prev) => prev.filter((item) => item.id !== row.id))
                          }
                          aria-label={`Hapus baris kegiatan ${idx + 1}`}
                          className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        RHK Terkait
                      </label>
                      <select
                        value={row.rhkId}
                        onChange={(e) => updateBulkDraft(row.id, { rhkId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                      >
                        {!myRhk.length ? (
                          <option value="">-- Buat RHK dahulu --</option>
                        ) : (
                          myRhk.map((r, rIdx) => (
                            <option key={r.ID_RHK} value={r.ID_RHK}>
                              RHK {rIdx + 1}: {r.Rencana_Hasil_Kerja}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Judul / Kata Kunci Kegiatan
                      </label>
                      <input
                        type="text"
                        data-testid={`input-bulk-judul-${idx}`}
                        value={row.judul}
                        onChange={(e) => updateBulkDraft(row.id, { judul: e.target.value })}
                        placeholder="Misal: Apel pagi pembinaan disiplin siswa"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Jam Mulai
                      </label>
                      <input
                        type="time"
                        data-testid={`input-bulk-start-${idx}`}
                        value={row.startTime}
                        onChange={(e) => updateBulkDraft(row.id, { startTime: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                      />
                    </div>

                    <div className="md:col-span-1">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Menit
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={720}
                        value={row.durationMinutes}
                        onChange={(e) =>
                          updateBulkDraft(row.id, {
                            durationMinutes: Math.max(5, Number(e.target.value) || 30),
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                      />
                    </div>

                    <div className="md:col-span-1">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Vol
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={row.kuantitas}
                        onChange={(e) =>
                          updateBulkDraft(row.id, {
                            kuantitas: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Deskripsi Kegiatan ({row.deskripsiStyle === 'singkat' ? 'Mode Deskripsi Singkat' : 'Mode Formal Lengkap'} — opsional jika ingin dibuat otomatis saat simpan)
                    </label>
                    <textarea
                      rows={2}
                      data-testid={`input-bulk-desc-${idx}`}
                      value={row.deskripsi}
                      onChange={(e) => updateBulkDraft(row.id, { deskripsi: e.target.value })}
                      placeholder="Kosongkan untuk auto-isi sesuai Mode Deskripsi Singkat / Lengkap, atau edit manual di sini..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs leading-relaxed"
                    />
                    {row.aiMatchReason && (
                      <p
                        data-testid={`bulk-row-ai-reason-${idx}`}
                        className="mt-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>AI Match: {row.aiMatchReason}</span>
                      </p>
                    )}
                  </div>

                  {/* Multi-Foto per Bulk Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCameraTargetBulkId(row.id);
                          setShowCameraModal(true);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Kamera Geotag</span>
                      </button>
                      <label className="cursor-pointer px-3 py-1.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold flex items-center gap-1">
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Upload Multi-Foto ({row.photos.length})</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          aria-label={`Upload multi-foto baris ${idx + 1}`}
                          onChange={(ev) => void handleBulkRowPhotoUpload(row.id, ev)}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {row.photos.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {row.photos.map((src, pIdx) => (
                          <div
                            key={`${row.id}-photo-${pIdx}`}
                            className="relative group w-16 h-12 rounded-lg border border-slate-300 bg-white overflow-hidden"
                          >
                            <img
                              src={src}
                              alt={`Foto masal ${idx + 1}-${pIdx + 1}`}
                              className="w-full h-full object-contain"
                            />
                            <button
                              type="button"
                              aria-label={`Hapus foto ${pIdx + 1}`}
                              onClick={() =>
                                updateBulkDraft(row.id, {
                                  photos: row.photos.filter((_, i) => i !== pIdx),
                                })
                              }
                              className="absolute top-0.5 right-0.5 bg-rose-600 text-white rounded-full p-0.5 cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Step D: Pratinjau & Simpan Masal */}
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-emerald-950 font-bold">
                Pratinjau Penjadwalan Masal:{' '}
                <span className="font-mono font-extrabold">
                  {bulkResolvedDates.length} Tanggal × {bulkDrafts.filter((d) => d.judul.trim()).length} Kegiatan ={' '}
                  {bulkPreviewEntries.length} Total Laporan
                </span>
              </div>
              <button
                type="submit"
                data-testid="btn-submit-bulk-realisasi"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>Simpan {bulkPreviewEntries.length} Kegiatan Masal</span>
              </button>
            </div>

            {bulkPreviewEntries.length > 0 && (
              <div className="overflow-x-auto bg-white border border-emerald-200 rounded-xl">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                      <th className="py-2 px-3">Tanggal</th>
                      <th className="py-2 px-3">Jam &amp; Shift</th>
                      <th className="py-2 px-3">Kegiatan &amp; Deskripsi</th>
                      <th className="py-2 px-3 text-right">Foto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulkPreviewEntries.slice(0, 8).map((item, idx) => (
                      <tr key={`${item.Tanggal}-${item.Jam_Kegiatan}-${idx}`}>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">
                          {formatTanggalIndoShort(item.Tanggal)}
                        </td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">
                          {item.Jam_Kegiatan} ({item.Shift_Kerja})
                        </td>
                        <td className="py-2 px-3 max-w-md truncate">
                          <span className="font-bold text-slate-900">{item.Judul_Kegiatan}:</span>{' '}
                          <span className="text-slate-600">{item.Deskripsi_AI}</span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold">
                          {getRealisasiPhotos(item).length}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {bulkPreviewEntries.length > 8 && (
                  <p className="text-[11px] text-slate-500 px-3 py-1.5 bg-slate-50 border-t border-slate-100">
                    ...dan {bulkPreviewEntries.length - 8} entri lainnya siap disimpan.
                  </p>
                )}
              </div>
            )}
          </section>
        </form>
      ) : (
        <form
          onSubmit={handleSubmitSingle}
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-6"
        >
          {/* Step 1: Keyword, Multi-Photo Upload, & Realtime Geotag Camera */}
          <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  1. Dokumentasi Multi-Foto &amp; Kata Kunci Kegiatan
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Lampirkan satu atau beberapa foto bukti kegiatan sekaligus (upload banyak foto atau ambil kamera realtime ber-geotag berulang kali).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="btn-open-camera-geotag"
                  onClick={() => {
                    setCameraTargetBulkId(null);
                    setShowCameraModal(true);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl transition flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Kamera Realtime (Geotag)</span>
                </button>
                <label className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center justify-center gap-2 whitespace-nowrap">
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Upload Foto (Bisa Banyak)</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    data-testid="input-upload-multi-foto"
                    aria-label="Upload Foto Bukti"
                    onChange={(ev) => void handleSingleMultiPhotoUpload(ev)}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row gap-2.5">
              <div className="flex-1">
                <label htmlFor="inpJudul" className="sr-only">
                  Kata kunci atau judul kegiatan
                </label>
                <input
                  id="inpJudul"
                  type="text"
                  required
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Ketik kata kunci kegiatan (misal: pembinaan kedisiplinan / makan sore asrama)..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="btn-ai-match-kinerja"
                  disabled={aiMatching}
                  onClick={() => void handleAiMatchSingle()}
                  className="bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition"
                >
                  {aiMatching ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Bot className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{aiMatching ? 'AI Membaca & Mencocokkan...' : 'Baca & Cocokkan AI'}</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-apply-brief-description"
                  onClick={() => applyNarrativeStyle('singkat')}
                  className={`font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition border ${
                    deskripsiStyle === 'singkat'
                      ? 'bg-teal-700 hover:bg-teal-800 text-white border-teal-800'
                      : 'bg-teal-50 hover:bg-teal-100 text-teal-900 border-teal-300'
                  }`}
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Deskripsi Singkat</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-apply-formal-template"
                  onClick={() => applyNarrativeStyle('lengkap')}
                  className="bg-blue-900 hover:bg-blue-800 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition"
                >
                  <Wand2 className="w-4 h-4" aria-hidden="true" />
                  <span>Templat Formal</span>
                </button>
              </div>
            </div>

            {/* Panel Opsional Data Pendukung & Berkas untuk Dibaca AI */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="btn-toggle-ai-data-reader"
                  onClick={() => setShowAiReaderPanel((prev) => !prev)}
                  className="text-xs font-extrabold text-slate-800 hover:text-blue-900 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5 text-blue-900" aria-hidden="true" />
                  <span>
                    Data / Dokumen Pendukung untuk Dibaca AI (Opsional: Catatan Mentah, Excel, Word, PDF)
                  </span>
                  {showAiReaderPanel ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  )}
                </button>

                <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-800">
                  <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{aiSupportingFile ? aiSupportingFile.fileName : 'Lampirkan Data (Excel/Word/PDF)'}</span>
                  <input
                    type="file"
                    data-testid="input-ai-supporting-file"
                    accept=".xlsx,.xls,.csv,.docx,.doc,.pdf,image/*"
                    aria-label="Lampirkan Berkas Pendukung untuk Dibaca AI"
                    onChange={(ev) => void handleUploadSupportingFileForAi(ev)}
                    className="sr-only"
                  />
                </label>
              </div>

              {(showAiReaderPanel || aiSupportingFile || aiDataContextText.trim()) && (
                <div className="space-y-2 pt-1">
                  <textarea
                    rows={2}
                    data-testid="input-ai-data-pendukung"
                    value={aiDataContextText}
                    onChange={(e) => setAiDataContextText(e.target.value)}
                    placeholder="Tempel catatan mentah, angka realisasi, lokasi, jumlah peserta, atau poin fakta agar AI membaca seluruh konteks dan mencocokkannya dengan RHK..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50/50 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                  />
                  {aiSupportingFile && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-blue-50 border border-blue-200 px-3 py-1.5 text-[11px] text-blue-950">
                      <span className="font-bold truncate">
                        Berkas siap dibaca AI: [{aiSupportingFile.fileType.toUpperCase()}] {aiSupportingFile.fileName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAiSupportingFile(null)}
                        className="text-rose-700 font-bold hover:underline shrink-0 cursor-pointer"
                      >
                        Hapus Berkas
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {aiMatchResult && (
              <div
                data-testid="ai-match-result-banner"
                className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-1 text-xs text-emerald-950"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>
                      Hasil Pencocokan AI:{' '}
                      {(() => {
                        const matchedIdx = myRhk.findIndex((r) => r.ID_RHK === aiMatchResult.id_rhk);
                        const matchedObj = myRhk[matchedIdx];
                        return matchedIdx >= 0
                          ? `RHK ${matchedIdx + 1} — ${matchedObj.Rencana_Hasil_Kerja}`
                          : aiMatchResult.id_rhk;
                      })()}
                    </span>
                  </span>
                  <span className="font-mono font-extrabold px-2 py-0.5 rounded-md bg-emerald-700 text-white">
                    {aiMatchResult.match_score}% Sesuai
                  </span>
                </div>
                <p className="text-[11px] text-emerald-900 leading-relaxed">
                  {aiMatchResult.alasan_pencocokan}
                </p>
              </div>
            )}

            {templateStatusMessage && (
              <p className="text-xs font-semibold text-emerald-700">{templateStatusMessage}</p>
            )}

            {photoList.length > 0 && (
              <div
                data-testid="single-photo-gallery"
                className="pt-4 border-t border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Images className="w-4 h-4 text-blue-900" aria-hidden="true" />
                    <span>{photoList.length} Foto Dokumentasi Terlampir (Geotag Tampil Utuh)</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setPhotoList([])}
                    className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                  >
                    Hapus Semua Foto
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {photoList.map((src, pIdx) => (
                    <div
                      key={`single-photo-${pIdx}`}
                      data-testid={`single-photo-card-${pIdx}`}
                      className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                        <span>Foto {pIdx + 1}</span>
                        <button
                          type="button"
                          data-testid={`btn-remove-photo-${pIdx}`}
                          onClick={() =>
                            setPhotoList((prev) => prev.filter((_, idx) => idx !== pIdx))
                          }
                          className="text-rose-700 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Hapus</span>
                        </button>
                      </div>
                      <img
                        src={src}
                        alt={`Pratinjau foto bukti ${pIdx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-40 object-contain rounded-lg border border-slate-200 bg-slate-100"
                      />
                      <button
                        type="button"
                        data-testid={
                          pIdx === 0
                            ? 'btn-stamp-uploaded-photo'
                            : `btn-stamp-uploaded-photo-${pIdx}`
                        }
                        onClick={() => applyGeotagStampToSingleIndex(pIdx)}
                        className="w-full bg-blue-50 border border-blue-200 text-blue-900 hover:bg-blue-100 text-xs font-bold px-3 py-1.5 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Stempel Geotag + Logo</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Step 2: RHK, Date, Shift / Di Luar Shift */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="inpRhkId" className="block text-xs font-bold text-slate-700 mb-1.5">
                RHK Terpilih (Mendukung Penggabungan Multi-RHK per Hari)
              </label>
              <select
                id="inpRhkId"
                required
                value={selectedRhkId}
                onChange={(e) => setSelectedRhkId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-900"
              >
                {!myRhk.length ? (
                  <option value="">-- Buat Master RHK terlebih dahulu --</option>
                ) : (
                  myRhk.map((r, idx) => (
                    <option key={r.ID_RHK} value={r.ID_RHK}>
                      [RHK {idx + 1} - {r.Jenis_RHK}] {r.Rencana_Hasil_Kerja}
                    </option>
                  ))
                )}
              </select>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                <span className="font-bold text-slate-800">Rencana Aksi:</span>{' '}
                {activeRhk ? activeRhk.Rencana_Aksi : '-'}
              </p>
            </div>

            <div>
              <label htmlFor="inpTanggal" className="block text-xs font-bold text-slate-700 mb-1.5">
                Tanggal Pelaksanaan
              </label>
              <input
                id="inpTanggal"
                type="date"
                required
                value={tanggal}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>

            <div>
              <label htmlFor="inpShift" className="block text-xs font-bold text-slate-700 mb-1.5">
                Waktu / Shift Kerja
              </label>
              <select
                id="inpShift"
                value={shift}
                onChange={(e) => handleShiftChange(e.target.value as ShiftKerja)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-900"
              >
                {SHIFT_DEFINITIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Step 3: Waktu Pelaksanaan Otomatis & Berkelanjutan */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-900" aria-hidden="true" />
                <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                  Waktu &amp; Lama Pelaksanaan ({shift === 'Di Luar Shift' ? 'Di Luar Shift / Jam Bebas' : 'Berkelanjutan'})
                </h3>
              </div>
              {lastEndOnSelectedDate ? (
                <button
                  type="button"
                  data-testid="btn-continue-last-time"
                  onClick={() => {
                    manualStartRef.current = false;
                    setJamMulai(lastEndOnSelectedDate);
                    if (shift !== 'Di Luar Shift') {
                      setShift(determineShift(lastEndOnSelectedDate));
                    }
                  }}
                  className="text-[11px] font-bold text-blue-900 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg hover:bg-blue-100 cursor-pointer"
                >
                  Otomatis lanjutan kegiatan sebelumnya ({lastEndOnSelectedDate.replace(':', '.')})
                </button>
              ) : (
                <span
                  data-testid="fresh-day-start-badge"
                  className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg"
                >
                  Hari baru dimulai dari {jamMulai.replace(':', '.')} WIB
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
              <div>
                <label htmlFor="inpJamMulai" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Jam Mulai
                </label>
                <input
                  id="inpJamMulai"
                  type="time"
                  required
                  value={jamMulai}
                  onChange={(e) => handleStartTimeChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="inpDurasiMenit"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Lama Pelaksanaan (Menit)
                </label>
                <input
                  id="inpDurasiMenit"
                  type="number"
                  min={1}
                  max={720}
                  required
                  value={durasiMenit}
                  onChange={(e) => setDurasiMenit(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-900"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDurasiMenit(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono tabular-nums border cursor-pointer transition ${
                        durasiMenit === preset
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {preset}m
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-bold text-slate-700 mb-1.5">
                  Jam Selesai (Otomatis)
                </span>
                <div
                  data-testid="computed-end-time"
                  className="px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 flex flex-col justify-center"
                >
                  <span className="text-sm font-extrabold font-mono tabular-nums text-emerald-800">
                    {computedEndTime.replace(':', '.')} WIB
                  </span>
                  <span
                    data-testid="computed-time-range"
                    className="text-[11px] font-mono tabular-nums text-emerald-700 mt-0.5"
                  >
                    Format Laporan: {formattedJamRange}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Menu Deskripsi Singkat & Deskripsi Manual */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="inpDeskripsi" className="block text-xs font-bold text-slate-700">
                Deskripsi Kegiatan (Pilih Menu Deskripsi Singkat atau Templat Formal — Dapat Diedit Manual)
              </label>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  data-testid="menu-desc-singkat-pill"
                  onClick={() => applyNarrativeStyle('singkat')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    deskripsiStyle === 'singkat'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ringkas / Singkat
                </button>
                <button
                  type="button"
                  data-testid="menu-desc-lengkap-pill"
                  onClick={() => applyNarrativeStyle('lengkap')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    deskripsiStyle === 'lengkap'
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Formal Lengkap
                </button>
              </div>
            </div>
            <textarea
              id="inpDeskripsi"
              rows={4}
              required
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              placeholder="Klik 'Deskripsi Singkat' untuk uraian padat 1 kalimat atau 'Templat Formal' untuk narasi akademis lengkap..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 leading-relaxed focus:outline-none focus:border-blue-900"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="inpKuantitas" className="block text-xs font-bold text-slate-700 mb-1.5">
                Kuantitas Luaran
              </label>
              <input
                id="inpKuantitas"
                type="number"
                min={1}
                required
                value={kuantitas}
                onChange={(e) => setKuantitas(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="inpLink" className="block text-xs font-bold text-slate-700 mb-1.5">
                Tautan Referensi / Dokumen Pendukung (Opsional)
              </label>
              <input
                id="inpLink"
                type="url"
                value={linkBukti}
                onChange={(e) => setLinkBukti(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              data-testid="btn-submit-realisasi"
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-7 py-3 rounded-xl text-sm transition flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>
                {editingRealisasi ? 'Simpan Perubahan Kegiatan' : 'Simpan Kegiatan Berurutan'}
              </span>
            </button>
            {editingRealisasi && onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="w-full sm:w-auto bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold px-5 py-3 rounded-xl text-sm transition cursor-pointer"
              >
                Batal Edit
              </button>
            )}
          </div>
        </form>
      )}

      <CameraGeotagModal
        isOpen={showCameraModal}
        currentUser={currentUser}
        settings={settings}
        onSaveSettings={onSaveSettings}
        onCaptureComplete={handleCameraCaptureComplete}
        onClose={() => {
          setCameraTargetBulkId(null);
          setShowCameraModal(false);
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
