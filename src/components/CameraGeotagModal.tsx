import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FlipHorizontal2,
  MapPin,
  RefreshCw,
  Settings2,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { GeotagPosition, InstansiSettings, UserProfile } from '../types/ekinerja';
import { buildProgressiveCameraConstraints } from '../utils/ekinerjaLogic';
import { renderGeotagOnCanvas } from '../utils/geotagCanvas';

interface CameraGeotagModalProps {
  isOpen: boolean;
  currentUser: UserProfile;
  settings: InstansiSettings;
  onSaveSettings: (settings: InstansiSettings) => void;
  onCaptureComplete: (stampedDataUrl: string) => void;
  onClose: () => void;
  onNotify: (message: string, isError?: boolean) => void;
}

export const CameraGeotagModal: React.FC<CameraGeotagModalProps> = ({
  isOpen,
  currentUser,
  settings,
  onSaveSettings,
  onCaptureComplete,
  onClose,
  onNotify,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraPermState, setCameraPermState] = useState<string>('prompt');
  const [gpsPermState, setGpsPermState] = useState<string>('prompt');
  const [initializingCamera, setInitializingCamera] = useState<boolean>(false);
  const [showLogoConfig, setShowLogoConfig] = useState<boolean>(false);

  const [coordsText, setCoordsText] = useState<string>('-7.005145, 107.528412');
  const [gpsStatus, setGpsStatus] = useState<string>('Mendeteksi lokasi GPS...');
  const [nowText, setNowText] = useState<string>(() =>
    new Date().toLocaleString('id-ID', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB',
  );

  const [geotagLabel, setGeotagLabel] = useState<string>(
    settings.GEOTAG_LABEL || currentUser.Unit_Kerja || 'Sekolah Rakyat Terintegrasi 16 Bandung',
  );
  const [geotagLogo, setGeotagLogo] = useState<string>(
    settings.GEOTAG_LOGO_BASE64 || settings.LOGO_KIRI_BASE64 || '',
  );
  const [geotagPos, setGeotagPos] = useState<GeotagPosition>(settings.GEOTAG_POSITION || 'bottom-left');
  const [showLogo, setShowLogo] = useState<boolean>(settings.GEOTAG_SHOW_LOGO ?? true);
  const [showCoords, setShowCoords] = useState<boolean>(settings.GEOTAG_SHOW_COORDS ?? true);
  const [showTimestamp, setShowTimestamp] = useState<boolean>(settings.GEOTAG_SHOW_TIMESTAMP ?? true);
  const [capturing, setCapturing] = useState<boolean>(false);

  useEffect(() => {
    setGeotagLabel(
      settings.GEOTAG_LABEL || currentUser.Unit_Kerja || 'Sekolah Rakyat Terintegrasi 16 Bandung',
    );
    setGeotagLogo(settings.GEOTAG_LOGO_BASE64 || settings.LOGO_KIRI_BASE64 || '');
    setGeotagPos(settings.GEOTAG_POSITION || 'bottom-left');
    setShowLogo(settings.GEOTAG_SHOW_LOGO ?? true);
    setShowCoords(settings.GEOTAG_SHOW_COORDS ?? true);
    setShowTimestamp(settings.GEOTAG_SHOW_TIMESTAMP ?? true);
  }, [settings, currentUser.Unit_Kerja]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const refreshGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsPermState('unavailable');
      setGpsStatus('Geolokasi browser tidak tersedia — gunakan koordinat manual.');
      return;
    }
    setGpsStatus('Mengaktifkan izin & mengambil titik GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setCoordsText(`${lat}, ${lng}`);
        setGpsPermState('granted');
        setGpsStatus(`GPS aktif otomatis (±${Math.round(pos.coords.accuracy)} m)`);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsPermState('denied');
          setGpsStatus('Izin GPS ditolak — izinkan lokasi browser atau edit koordinat manual.');
        } else {
          setGpsStatus('Sinyal GPS lemah — menggunakan koordinat lokasi instansi (dapat diedit).');
        }
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 },
    );
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    setInitializingCamera(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      setInitializingCamera(false);
      setCameraError(
        'Peramban atau konteks keamanan tidak mendukung kamera langsung (pastikan HTTPS). Gunakan tombol "Kamera Perangkat" atau "Stempel Foto Galeri" di bawah.',
      );
      return;
    }

    const constraintsList = buildProgressiveCameraConstraints(facingMode);
    let acquiredStream: MediaStream | null = null;
    let lastError: unknown = null;

    for (const constraint of constraintsList) {
      try {
        acquiredStream = await navigator.mediaDevices.getUserMedia(constraint);
        break;
      } catch (err) {
        lastError = err;
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'SecurityError') {
          break;
        }
      }
    }

    if (!acquiredStream) {
      setInitializingCamera(false);
      const errName = lastError instanceof DOMException ? lastError.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraPermState('denied');
        setCameraError(
          'Izin kamera ditolak oleh peramban. Klik ikon gembok/kamera di bilah alamat untuk mengizinkan kamera lalu klik "Aktifkan Izin Kamera & GPS", atau gunakan tombol Kamera Perangkat / Galeri.',
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraError(
          'Tidak ditemukan perangkat kamera aktif pada komputer/ponsel ini. Anda tetap dapat memakai tombol "Kamera Perangkat" atau "Stempel Foto Galeri".',
        );
      } else {
        setCameraError(
          'Kamera realtime sedang digunakan aplikasi lain atau belum mendapat izin otomatis. Klik "Aktifkan Izin Kamera & GPS" untuk mencoba lagi.',
        );
      }
      return;
    }

    streamRef.current = acquiredStream;
    setCameraPermState('granted');
    if (videoRef.current) {
      videoRef.current.srcObject = acquiredStream;
      try {
        await videoRef.current.play();
      } catch {
        // onLoadedMetadata handler ensures playback completes smoothly
      }
      setCameraReady(true);
    }
    setInitializingCamera(false);
  }, [facingMode, stopCamera]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;

    const inspectPermissions = async () => {
      if (!navigator.permissions?.query) return;
      try {
        const camStatus = await navigator.permissions.query({ name: 'camera' as PermissionName });
        if (!cancelled) setCameraPermState(camStatus.state);
        camStatus.onchange = () => {
          if (!cancelled) {
            setCameraPermState(camStatus.state);
            if (camStatus.state === 'granted') {
              void startCamera();
            }
          }
        };
      } catch {
        // Safari/older browsers throw on 'camera' permission query
      }
      try {
        const geoStatus = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
        if (!cancelled) setGpsPermState(geoStatus.state);
        geoStatus.onchange = () => {
          if (!cancelled) {
            setGpsPermState(geoStatus.state);
            if (geoStatus.state === 'granted') {
              refreshGps();
            }
          }
        };
      } catch {
        // ignore unsupported permissions query
      }
    };

    const timer = window.setInterval(() => {
      setNowText(
        new Date().toLocaleString('id-ID', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }) + ' WIB',
      );
    }, 10000);

    void inspectPermissions();
    refreshGps();
    void startCamera();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stopCamera();
    };
  }, [isOpen, refreshGps, startCamera, stopCamera]);

  if (!isOpen) return null;

  const handleSaveGeotagConfig = () => {
    onSaveSettings({
      ...settings,
      GEOTAG_LOGO_BASE64: geotagLogo,
      GEOTAG_LABEL: geotagLabel.trim() || currentUser.Unit_Kerja,
      GEOTAG_POSITION: geotagPos,
      GEOTAG_SHOW_LOGO: showLogo,
      GEOTAG_SHOW_COORDS: showCoords,
      GEOTAG_SHOW_TIMESTAMP: showTimestamp,
    });
    onNotify('Pengaturan logo dan stempel geotag kamera disimpan.');
    setShowLogoConfig(false);
  };

  const handleUploadGeotagLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        const maxD = 180;
        const scale = Math.min(1, maxD / Math.max(img.width, img.height));
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, c.width, c.height);
          setGeotagLogo(c.toDataURL('image/png'));
          setShowLogo(true);
        }
      };
      if (typeof ev.target?.result === 'string') {
        img.src = ev.target.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const stampOptions = {
    label: geotagLabel,
    coordsText,
    timestampText: nowText,
    logoDataUrl: geotagLogo,
    position: geotagPos,
    showLogo,
    showCoords,
    showTimestamp,
  };

  const handleCaptureLive = async () => {
    if (!videoRef.current || !cameraReady) return;
    const vw = videoRef.current.videoWidth;
    const vh = videoRef.current.videoHeight;
    if (!vw || !vh) {
      onNotify('Kamera belum siap menghasilkan gambar. Tunggu sesaat lalu coba lagi.', true);
      return;
    }
    setCapturing(true);
    try {
      const maxSide = 960;
      const ratio = Math.min(1, maxSide / Math.max(vw, vh));
      const targetW = Math.max(1, Math.round(vw * ratio));
      const targetH = Math.max(1, Math.round(vh * ratio));
      const stamped = await renderGeotagOnCanvas(videoRef.current, targetW, targetH, stampOptions);
      onCaptureComplete(stamped);
      onClose();
    } catch {
      onNotify('Gagal mengambil tangkapan kamera geotag.', true);
    } finally {
      setCapturing(false);
    }
  };

  const handleStampGalleryImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCapturing(true);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = async () => {
        try {
          if (!img.width || !img.height) {
            onNotify('Ukuran foto tidak valid.', true);
            return;
          }
          const maxSide = 960;
          const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
          const targetW = Math.max(1, Math.round(img.width * ratio));
          const targetH = Math.max(1, Math.round(img.height * ratio));
          const stamped = await renderGeotagOnCanvas(img, targetW, targetH, stampOptions);
          onCaptureComplete(stamped);
          onClose();
        } catch {
          onNotify('Gagal menempelkan geotag pada foto.', true);
        } finally {
          setCapturing(false);
        }
      };
      if (typeof ev.target?.result === 'string') {
        img.src = ev.target.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const overlayPosClass =
    geotagPos === 'bottom-right'
      ? 'bottom-3 right-3'
      : geotagPos === 'top-left'
        ? 'top-3 left-3'
        : geotagPos === 'top-right'
          ? 'top-3 right-3'
          : 'bottom-3 left-3';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kamera Realtime dengan Stempel Geotag & Logo"
      data-testid="camera-geotag-modal"
      data-camera-status={cameraReady ? 'ready' : cameraError ? 'error' : 'initializing'}
      data-camera-permission={cameraPermState}
      data-gps-permission={gpsPermState}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl overflow-hidden shadow-xl my-auto">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-blue-900 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">
                Kamera Realtime Geotag &amp; Logo Instansi
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {cameraReady
                  ? 'Kamera aktif otomatis • Lokasi GPS terhubung ke stempel geotag'
                  : initializingCamera
                    ? 'Meminta izin kamera & GPS otomatis...'
                    : 'Mode siap ambil foto — gunakan kamera realtime, kamera perangkat, atau galeri'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="btn-toggle-geotag-settings"
              onClick={() => setShowLogoConfig((p) => !p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition ${
                showLogoConfig
                  ? 'bg-blue-900 text-white border-blue-900'
                  : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Atur Logo Geotag</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal kamera geotag"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {showLogoConfig && (
            <div
              data-testid="geotag-logo-config-panel"
              className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <p className="text-xs font-extrabold text-slate-900">
                  Pengaturan Logo &amp; Stempel Geotag
                </p>
                <button
                  type="button"
                  data-testid="btn-save-geotag-config"
                  onClick={handleSaveGeotagConfig}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Simpan Setelan Geotag</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="modalGeotagLabel" className="block text-[11px] font-bold text-slate-700 mb-1">
                    Label Lokasi / Instansi pada Geotag
                  </label>
                  <input
                    id="modalGeotagLabel"
                    type="text"
                    value={geotagLabel}
                    onChange={(e) => setGeotagLabel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="modalGeotagPos" className="block text-[11px] font-bold text-slate-700 mb-1">
                    Posisi Watermark Geotag
                  </label>
                  <select
                    id="modalGeotagPos"
                    value={geotagPos}
                    onChange={(e) => setGeotagPos(e.target.value as GeotagPosition)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                  >
                    <option value="bottom-left">Kiri Bawah</option>
                    <option value="bottom-right">Kanan Bawah</option>
                    <option value="top-left">Kiri Atas</option>
                    <option value="top-right">Kanan Atas</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="flex items-center gap-2">
                  {geotagLogo ? (
                    <img
                      src={geotagLogo}
                      alt="Pratinjau logo geotag"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 object-contain rounded-lg border border-slate-300 bg-white p-1"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-blue-900 text-white flex items-center justify-center">
                      <MapPin className="w-5 h-5" aria-hidden="true" />
                    </div>
                  )}
                  <label className="cursor-pointer bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pilih Logo Geotag</span>
                    <input
                      type="file"
                      accept="image/*"
                      aria-label="Upload logo geotag"
                      onChange={handleUploadGeotagLogo}
                      className="sr-only"
                    />
                  </label>
                  {geotagLogo && (
                    <button
                      type="button"
                      onClick={() => setGeotagLogo('')}
                      className="text-xs font-bold text-rose-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pakai Ikon Default</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-700 ml-auto">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showLogo}
                      onChange={(e) => setShowLogo(e.target.checked)}
                    />
                    <span>Tampilkan Logo</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCoords}
                      onChange={(e) => setShowCoords(e.target.checked)}
                    />
                    <span>Koordinat GPS</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showTimestamp}
                      onChange={(e) => setShowTimestamp(e.target.checked)}
                    />
                    <span>Waktu Realtime</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Viewfinder with Live Geotag Watermark Preview */}
          <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-video flex items-center justify-center border border-slate-800">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => {
                if (videoRef.current) {
                  void videoRef.current.play().catch(() => {});
                  setCameraReady(true);
                }
              }}
              className={`w-full h-full object-contain bg-slate-950 ${cameraReady ? 'block' : 'hidden'}`}
            />

            {!cameraReady && (
              <div className="p-6 text-center text-slate-200 max-w-md space-y-3">
                <Camera className="w-8 h-8 mx-auto text-slate-400" aria-hidden="true" />
                <p className="text-xs leading-relaxed">
                  {cameraError || 'Mengaktifkan izin kamera & GPS perangkat secara otomatis...'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    data-testid="btn-retry-camera-permission"
                    onClick={() => {
                      refreshGps();
                      void startCamera();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Aktifkan Izin Kamera &amp; GPS</span>
                  </button>
                  <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Kamera Perangkat</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      data-testid="input-native-camera-capture"
                      aria-label="Buka kamera perangkat langsung dan tempel geotag"
                      onChange={handleStampGalleryImage}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Live Geotag Watermark Preview */}
            <div
              data-testid="live-geotag-preview"
              className={`absolute ${overlayPosClass} bg-slate-950/80 border border-white/25 rounded-xl px-3 py-2 flex items-center gap-2.5 max-w-[90%]`}
            >
              {showLogo &&
                (geotagLogo ? (
                  <img
                    src={geotagLogo}
                    alt="Logo stempel geotag"
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
                    <MapPin className="w-4 h-4" aria-hidden="true" />
                  </div>
                ))}
              <div className="min-w-0 text-left">
                <p className="text-xs font-bold text-white truncate">{geotagLabel}</p>
                {showTimestamp && (
                  <p className="text-[11px] text-slate-200 font-mono truncate">{nowText}</p>
                )}
                {showCoords && (
                  <p className="text-[11px] text-blue-300 font-mono truncate">{coordsText}</p>
                )}
              </div>
            </div>
          </div>

          {/* Coordinates + Camera Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label htmlFor="modalGpsCoords" className="block text-[11px] font-bold text-slate-700 mb-1">
                Koordinat GPS ({gpsStatus})
              </label>
              <div className="flex gap-2">
                <input
                  id="modalGpsCoords"
                  type="text"
                  value={coordsText}
                  onChange={(e) => setCoordsText(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900"
                />
                <button
                  type="button"
                  onClick={refreshGps}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
                >
                  Perbarui GPS
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <FlipHorizontal2 className="w-4 h-4" aria-hidden="true" />
                <span>Balik Kamera</span>
              </button>

              <label className="cursor-pointer px-3 py-2.5 rounded-xl border border-emerald-700 text-emerald-800 hover:bg-emerald-50 text-xs font-bold flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" aria-hidden="true" />
                <span>Kamera HP</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  aria-label="Ambil foto dengan kamera native HP untuk stempel geotag"
                  onChange={handleStampGalleryImage}
                  className="sr-only"
                />
              </label>

              <label className="cursor-pointer px-3 py-2.5 rounded-xl border border-blue-900 text-blue-900 hover:bg-blue-50 text-xs font-bold flex items-center gap-1.5">
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Stempel Galeri</span>
                <input
                  type="file"
                  accept="image/*"
                  data-testid="input-geotag-gallery-fallback"
                  aria-label="Pilih foto dari galeri untuk ditempel stempel geotag"
                  onChange={handleStampGalleryImage}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                disabled={!cameraReady || capturing}
                data-testid="btn-capture-geotag-photo"
                onClick={() => void handleCaptureLive()}
                className="px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>{capturing ? 'Memproses...' : 'Ambil Foto Geotag'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
