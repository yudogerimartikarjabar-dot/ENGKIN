import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Clock,
  Lightbulb,
  MapPin,
  RefreshCcw,
  Save,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  InstansiSettings,
  MasterRHK,
  RealisasiKinerja,
  ShiftKerja,
  UserProfile,
} from '../types/ekinerja';
import {
  buildFallbackNarrative,
  computeEndTime,
  determineShift,
  formatGeminiFriendlyError,
  formatTimeRangeDot,
  getLastEndTimeForDate,
  matchBestRhk,
  parseTimeAndDurationFromAi,
  resolveNextActivitySchedule,
  SHIFT_DEFINITIONS,
} from '../utils/ekinerjaLogic';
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
  onConsumePrefill?: () => void;
  onSaveSettings: (settings: InstansiSettings) => void;
  onSaveRealisasi: (
    payload: Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'>,
  ) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

export const InputKinerjaView: React.FC<InputKinerjaViewProps> = ({
  currentUser,
  rhkList,
  realisasiList,
  settings,
  prefillDraft,
  onConsumePrefill,
  onSaveSettings,
  onSaveRealisasi,
  onNotify,
}) => {
  const myRhk = rhkList.filter((r) => r.ID_User === currentUser.ID_User);

  const [judul, setJudul] = useState('');
  const [selectedRhkId, setSelectedRhkId] = useState('');
  const [tanggal, setTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const initialSchedule = resolveNextActivitySchedule({
    realisasiList,
    userId: currentUser.ID_User,
    dateIso: new Date().toISOString().slice(0, 10),
  });
  const [jamMulai, setJamMulai] = useState<string>(initialSchedule.startTime);
  const [durasiMenit, setDurasiMenit] = useState<number>(60);
  const [shift, setShift] = useState<ShiftKerja>(initialSchedule.shift);
  const manualStartRef = useRef<boolean>(false);
  const [kuantitas, setKuantitas] = useState<number>(1);
  const [linkBukti, setLinkBukti] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [photoBase64, setPhotoBase64] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatusMessage, setAiStatusMessage] = useState<string | null>(null);
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showRecommendationsDrawer, setShowRecommendationsDrawer] = useState(false);

  useEffect(() => {
    if (myRhk.length && (!selectedRhkId || !myRhk.some((r) => r.ID_RHK === selectedRhkId))) {
      setSelectedRhkId(myRhk[0].ID_RHK);
    }
  }, [myRhk, selectedRhkId]);

  const applyRecommendationDraft = (draft: SelectedRecommendationPayload) => {
    if (draft.rhkId && myRhk.some((r) => r.ID_RHK === draft.rhkId)) {
      setSelectedRhkId(draft.rhkId);
    }
    setJudul(draft.judul);
    setDeskripsi(draft.deskripsi);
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
    setAiErrorMessage(null);
    setAiStatusMessage('Rekomendasi kegiatan keasramaan Sekolah Rakyat siap disesuaikan atau langsung disimpan.');
  };

  useEffect(() => {
    if (!prefillDraft) return;
    applyRecommendationDraft(prefillDraft);
    onConsumePrefill?.();
  }, [prefillDraft]);

  // Keep continuous start time synced when activities are added/deleted or date changes
  useEffect(() => {
    if (manualStartRef.current) return;
    const resolved = resolveNextActivitySchedule({
      realisasiList,
      userId: currentUser.ID_User,
      dateIso: tanggal,
    });
    setJamMulai(resolved.startTime);
    setShift(resolved.shift);
  }, [realisasiList, currentUser.ID_User, tanggal]);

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
    const resolved = resolveNextActivitySchedule({
      realisasiList,
      userId: currentUser.ID_User,
      dateIso: nextDate,
    });
    setJamMulai(resolved.startTime);
    setShift(resolved.shift);
  };

  const handleShiftChange = (nextShift: ShiftKerja) => {
    manualStartRef.current = false;
    setShift(nextShift);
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
    if (nextStart) {
      setShift(determineShift(nextStart));
    }
  };

  const runServerAi = async (customPhoto?: string) => {
    const activePhoto = customPhoto !== undefined ? customPhoto : photoBase64;
    const cleanKeyword = judul.trim();

    if (!activePhoto && !cleanKeyword) {
      onNotify('Unggah foto bukti atau masukkan kata kunci kegiatan terlebih dahulu.', true);
      return;
    }

    setAiLoading(true);
    setAiErrorMessage(null);
    setAiStatusMessage('Menghubungi layanan AI untuk menyusun narasi akademis dan memetakan RHK...');

    try {
      const rhkPayload = myRhk.map((r) => ({
        ID_RHK: r.ID_RHK,
        Rencana_Hasil_Kerja: r.Rencana_Hasil_Kerja,
        Rencana_Aksi: r.Rencana_Aksi,
      }));

      const endpoint = activePhoto ? '/api/ai/analyze-evidence' : '/api/ai/generate-narasi';
      const body = activePhoto
        ? { imageDataUrl: activePhoto, keywordHint: cleanKeyword, rhkList: rhkPayload }
        : { keyword: cleanKeyword, rhkList: rhkPayload };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Layanan AI server tidak dapat merespons.');
      }

      const d = result.data || {};
      if (d.id_rhk && myRhk.some((r) => r.ID_RHK === d.id_rhk)) {
        setSelectedRhkId(d.id_rhk);
      }
      if (d.judul && !cleanKeyword) setJudul(d.judul);
      if (d.tanggal) setTanggal(d.tanggal);
      if (d.jam) {
        const parsedTime = parseTimeAndDurationFromAi(d.jam);
        if (parsedTime) {
          setJamMulai(parsedTime.startTime);
          setDurasiMenit(parsedTime.durationMinutes);
          if (!d.shift) setShift(determineShift(parsedTime.startTime));
        }
      }
      if (d.shift && ['Pagi', 'Siang', 'Malam'].includes(d.shift)) {
        setShift(d.shift as ShiftKerja);
      }
      if (d.kuantitas) setKuantitas(Number(d.kuantitas));
      if (d.deskripsi) setDeskripsi(d.deskripsi);

      setAiStatusMessage('RHK, Rencana Aksi, dan narasi laporan akademis berhasil disusun oleh AI.');
      onNotify('Asisten AI otomatis menyusun narasi kegiatan Anda.');
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      const friendly = formatGeminiFriendlyError(rawMsg).userMessage;
      setAiStatusMessage(null);
      setAiErrorMessage(friendly);
      onNotify(friendly, true);
    } finally {
      setAiLoading(false);
    }
  };

  const applyLocalTemplate = () => {
    const cleanKeyword = judul.trim() || 'Pelaksanaan Kegiatan Kedinasan';
    const matched = matchBestRhk(cleanKeyword, myRhk);
    if (matched) setSelectedRhkId(matched.ID_RHK);
    if (!judul.trim()) setJudul(cleanKeyword);
    setShift(determineShift(jamMulai));
    setDeskripsi(buildFallbackNarrative(cleanKeyword, matched));
    setAiErrorMessage(null);
    setAiStatusMessage('RHK dicocokkan dan narasi disusun menggunakan templat akademis lokal.');
    onNotify('Narasi templat formal lokal diterapkan.');
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 900;
        const scale = Math.min(1, MAX_WIDTH / img.width);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          setPhotoBase64(compressed);
          void runServerAi(compressed);
        }
      };
      if (typeof ev.target?.result === 'string') {
        img.src = ev.target.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleStampExistingPhoto = () => {
    if (!photoBase64) return;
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
        setPhotoBase64(stamped);
        onNotify('Stempel geotag dan logo instansi berhasil ditempelkan ke foto.');
      };
      img.src = photoBase64;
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
    setPhotoBase64(stampedDataUrl);
    onNotify('Foto realtime dengan geotag & logo berhasil diambil.');
    if (judul.trim()) {
      void runServerAi(stampedDataUrl);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRhkId) {
      onNotify('Buat Master RHK terlebih dahulu sebelum menyimpan kegiatan.', true);
      return;
    }

    onSaveRealisasi({
      ID_User: currentUser.ID_User,
      ID_RHK: selectedRhkId,
      Tanggal: tanggal,
      Jam_Kegiatan: formattedJamRange,
      Shift_Kerja: shift,
      Judul_Kegiatan: judul.trim(),
      Deskripsi_AI: deskripsi.trim(),
      Kuantitas_Realisasi: Number(kuantitas),
      Link_Bukti: linkBukti.trim(),
      Foto_Base64_Atau_URL: photoBase64,
    });

    const nextSuggestedStart = computedEndTime;
    manualStartRef.current = false;
    setJamMulai(nextSuggestedStart);
    setShift(determineShift(nextSuggestedStart));
    setJudul('');
    setDeskripsi('');
    setLinkBukti('');
    setPhotoBase64('');
    setAiStatusMessage(null);
    setAiErrorMessage(null);
    onNotify('Kegiatan berhasil dicatat secara berurutan dan langsung masuk ke laporan.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
          Catat Kinerja Harian &amp; Bukti Pelaksanaan
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Setiap unggahan terekap secara berurutan dan berkelanjutan untuk memenuhi standar 8 jam kerja harian lintas RHK.
        </p>
      </div>

      {/* Pemantauan 8 Jam Hari Dipilih */}
      <DailyWorkBanner
        userId={currentUser.ID_User}
        realisasiList={realisasiList}
        selectedDate={tanggal}
        onDateChange={handleDateChange}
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
                Klik untuk memilih contoh kegiatan pengasuhan asrama &amp; melihat RHK yang belum penuh target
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
            referenceDateIso={tanggal}
            compact
            onSelectRecommendation={(payload) => {
              applyRecommendationDraft(payload);
              setShowRecommendationsDrawer(false);
            }}
          />
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-6"
      >
        {/* Step 1: Keyword, Gallery Photo Upload, & Realtime Geotag Camera */}
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                1. Foto Bukti &amp; Kata Kunci Kegiatan
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Unggah foto atau ambil kamera realtime ber-geotag &amp; logo — sistem menyusun deskripsi baku secara akademis.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="btn-open-camera-geotag"
                onClick={() => setShowCameraModal(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl transition flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Kamera Realtime (Geotag)</span>
              </button>
              <label className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center justify-center gap-2 whitespace-nowrap">
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Upload Foto Bukti</span>
                <input
                  type="file"
                  accept="image/*"
                  aria-label="Upload Foto Bukti"
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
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
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void runServerAi()}
              className="bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 shrink-0 whitespace-nowrap cursor-pointer transition"
            >
              <Wand2 className="w-4 h-4" aria-hidden="true" />
              <span>{aiLoading ? 'Memproses AI...' : 'Proses AI Otomatis'}</span>
            </button>
            <button
              type="button"
              onClick={applyLocalTemplate}
              className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition"
            >
              <span>Templat Formal</span>
            </button>
          </div>

          {aiStatusMessage && (
            <p className="text-xs font-semibold text-emerald-700">{aiStatusMessage}</p>
          )}

          {aiErrorMessage && (
            <div
              role="alert"
              data-testid="ai-error-banner"
              className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <span className="leading-relaxed">{aiErrorMessage}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void runServerAi()}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                >
                  Coba Lagi AI
                </button>
                <button
                  type="button"
                  onClick={applyLocalTemplate}
                  className="px-3 py-1.5 rounded-lg border border-blue-900 text-blue-900 hover:bg-blue-50 font-bold cursor-pointer"
                >
                  Gunakan Templat Lokal
                </button>
              </div>
            </div>
          )}

          {photoBase64 && (
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center gap-4">
              <img
                src={photoBase64}
                alt="Pratinjau foto bukti kegiatan"
                referrerPolicy="no-referrer"
                className="w-full sm:w-52 h-36 object-cover rounded-xl border border-slate-200 bg-white"
              />
              <div className="flex-1 space-y-2 text-center sm:text-left">
                <p className="text-xs font-bold text-slate-800">Foto bukti dukung siap dilampirkan.</p>
                <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    data-testid="btn-stamp-uploaded-photo"
                    onClick={handleStampExistingPhoto}
                    className="bg-blue-50 border border-blue-200 text-blue-900 hover:bg-blue-100 text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Stempel Geotag + Logo</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void runServerAi()}
                    className="bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Analisis Ulang AI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoBase64('')}
                    className="bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hapus Foto</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Step 2: RHK, Date, Shift */}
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
              Shift Kerja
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
                Waktu &amp; Lama Pelaksanaan (Berkelanjutan)
              </h3>
            </div>
            {lastEndOnSelectedDate ? (
              <button
                type="button"
                data-testid="btn-continue-last-time"
                onClick={() => {
                  manualStartRef.current = false;
                  setJamMulai(lastEndOnSelectedDate);
                  setShift(determineShift(lastEndOnSelectedDate));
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
                Hari baru dimulai dari awal shift ({jamMulai.replace(':', '.')})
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

        <div>
          <label htmlFor="inpDeskripsi" className="block text-xs font-bold text-slate-700 mb-1.5">
            Deskripsi Kegiatan (Narasi Akademis Formal Laporan — Dapat Diedit Manual)
          </label>
          <textarea
            id="inpDeskripsi"
            rows={4}
            required
            value={deskripsi}
            onChange={(e) => setDeskripsi(e.target.value)}
            placeholder="Narasi formal kegiatan akan terisi otomatis berdasarkan kata kunci, foto, RHK, dan Rencana Aksi..."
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

        <div>
          <button
            type="submit"
            className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-7 py-3 rounded-xl text-sm transition flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>Simpan Kegiatan Berurutan</span>
          </button>
        </div>
      </form>

      <CameraGeotagModal
        isOpen={showCameraModal}
        currentUser={currentUser}
        settings={settings}
        onSaveSettings={onSaveSettings}
        onCaptureComplete={handleCameraCaptureComplete}
        onClose={() => setShowCameraModal(false)}
        onNotify={onNotify}
      />
    </div>
  );
};
