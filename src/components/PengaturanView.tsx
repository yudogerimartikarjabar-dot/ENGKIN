import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  FileText,
  MapPin,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  UserCog,
} from 'lucide-react';
import {
  GeotagPosition,
  GoogleDriveTarget,
  InstansiSettings,
  PaperOrientation,
  PaperSize,
  UserProfile,
} from '../types/ekinerja';
import {
  getGoogleDriveAuthState,
  type GoogleDriveAuthState,
  initGoogleDriveAuthListener,
  signInGoogleDrive,
  signOutGoogleDrive,
} from '../services/googleDriveClient';
import { canAccessMenu, getEffectiveUserDriveLinks } from '../utils/ekinerjaLogic';
import { GoogleDriveConfigCard } from './GoogleDriveConfigCard';

interface PengaturanViewProps {
  currentUser: UserProfile;
  settings: InstansiSettings;
  onSaveProfile: (payload: UserProfile) => void;
  onSaveSettings: (settings: InstansiSettings) => void;
  onSaveUserDriveConfig: (nextLinks: GoogleDriveTarget[], nextActiveId: string) => void;
  onResetDemo: () => void;
  onNotify: (message: string, isError?: boolean) => void;
}

export const PengaturanView: React.FC<PengaturanViewProps> = ({
  currentUser,
  settings,
  onSaveProfile,
  onSaveSettings,
  onSaveUserDriveConfig,
  onResetDemo,
  onNotify,
}) => {
  const [nama, setNama] = useState(currentUser.Nama_Lengkap);
  const [nip, setNip] = useState(currentUser.NIP);
  const [jabatan, setJabatan] = useState(currentUser.Jabatan);
  const [unit, setUnit] = useState(currentUser.Unit_Kerja);

  const [namaInstansi, setNamaInstansi] = useState(settings.NAMA_INSTANSI);
  const [alamatKop, setAlamatKop] = useState(settings.ALAMAT_KOP);
  const [judulLaporan, setJudulLaporan] = useState(settings.JUDUL_LAPORAN);
  const [tempatTtd, setTempatTtd] = useState(settings.TEMPAT_TTD);
  const [logoKiri, setLogoKiri] = useState(settings.LOGO_KIRI_BASE64);
  const [logoKanan, setLogoKanan] = useState(settings.LOGO_KANAN_BASE64);
  const [paperSize, setPaperSize] = useState<PaperSize>(settings.PAPER_SIZE || 'A4');
  const [paperOrientation, setPaperOrientation] = useState<PaperOrientation>(
    settings.PAPER_ORIENTATION || 'portrait',
  );
  const [paperMarginMm, setPaperMarginMm] = useState<number>(settings.PAPER_MARGIN_MM ?? 15);
  const [geotagLogo, setGeotagLogo] = useState<string>(settings.GEOTAG_LOGO_BASE64 || '');
  const [geotagLabel, setGeotagLabel] = useState<string>(
    settings.GEOTAG_LABEL || 'Sekolah Rakyat Terintegrasi 16 Bandung',
  );
  const [geotagPos, setGeotagPos] = useState<GeotagPosition>(settings.GEOTAG_POSITION || 'bottom-left');
  const [geotagShowLogo, setGeotagShowLogo] = useState<boolean>(settings.GEOTAG_SHOW_LOGO ?? true);
  const [geotagShowCoords, setGeotagShowCoords] = useState<boolean>(
    settings.GEOTAG_SHOW_COORDS ?? true,
  );
  const [geotagShowTimestamp, setGeotagShowTimestamp] = useState<boolean>(
    settings.GEOTAG_SHOW_TIMESTAMP ?? true,
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const [googleAuthState, setGoogleAuthState] = useState<GoogleDriveAuthState>(() =>
    getGoogleDriveAuthState(),
  );

  useEffect(() => {
    return initGoogleDriveAuthListener(setGoogleAuthState);
  }, []);

  const canAccessDriveConfig = canAccessMenu(currentUser, 'drive_config');
  const { links: userDriveLinks, activeDriveId: userActiveDriveId } = getEffectiveUserDriveLinks(
    currentUser,
    settings,
  );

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

  const profileSig = JSON.stringify([
    currentUser.ID_User,
    currentUser.Nama_Lengkap,
    currentUser.NIP,
    currentUser.Jabatan,
    currentUser.Unit_Kerja,
  ]);
  const lastProfileSigRef = useRef<string>(profileSig);

  useEffect(() => {
    if (lastProfileSigRef.current === profileSig) return;
    lastProfileSigRef.current = profileSig;
    setNama(currentUser.Nama_Lengkap);
    setNip(currentUser.NIP);
    setJabatan(currentUser.Jabatan);
    setUnit(currentUser.Unit_Kerja);
  }, [profileSig, currentUser]);

  const settingsSig = JSON.stringify([
    currentUser.ID_User,
    settings.NAMA_INSTANSI,
    settings.ALAMAT_KOP,
    settings.JUDUL_LAPORAN,
    settings.TEMPAT_TTD,
    settings.LOGO_KIRI_BASE64,
    settings.LOGO_KANAN_BASE64,
    settings.PAPER_SIZE || 'A4',
    settings.PAPER_ORIENTATION || 'portrait',
    settings.PAPER_MARGIN_MM ?? 15,
    settings.GEOTAG_LOGO_BASE64 || '',
    settings.GEOTAG_LABEL || '',
    settings.GEOTAG_POSITION || 'bottom-left',
    settings.GEOTAG_SHOW_LOGO ?? true,
    settings.GEOTAG_SHOW_COORDS ?? true,
    settings.GEOTAG_SHOW_TIMESTAMP ?? true,
  ]);
  const lastSettingsSigRef = useRef<string>(settingsSig);

  useEffect(() => {
    if (lastSettingsSigRef.current === settingsSig) return;
    lastSettingsSigRef.current = settingsSig;
    setNamaInstansi(settings.NAMA_INSTANSI);
    setAlamatKop(settings.ALAMAT_KOP);
    setJudulLaporan(settings.JUDUL_LAPORAN);
    setTempatTtd(settings.TEMPAT_TTD);
    setLogoKiri(settings.LOGO_KIRI_BASE64);
    setLogoKanan(settings.LOGO_KANAN_BASE64);
    setPaperSize(settings.PAPER_SIZE || 'A4');
    setPaperOrientation(settings.PAPER_ORIENTATION || 'portrait');
    setPaperMarginMm(settings.PAPER_MARGIN_MM ?? 15);
    setGeotagLogo(settings.GEOTAG_LOGO_BASE64 || '');
    setGeotagLabel(settings.GEOTAG_LABEL || currentUser.Unit_Kerja || 'Sekolah Rakyat Terintegrasi 16 Bandung');
    setGeotagPos(settings.GEOTAG_POSITION || 'bottom-left');
    setGeotagShowLogo(settings.GEOTAG_SHOW_LOGO ?? true);
    setGeotagShowCoords(settings.GEOTAG_SHOW_COORDS ?? true);
    setGeotagShowTimestamp(settings.GEOTAG_SHOW_TIMESTAMP ?? true);
  }, [settingsSig, settings, currentUser.Unit_Kerja]);

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      ...currentUser,
      Nama_Lengkap: nama.trim(),
      NIP: nip.trim(),
      Jabatan: jabatan.trim(),
      Unit_Kerja: unit.trim(),
    });
    onNotify('Biodata pribadi berhasil diperbarui.');
  };

  const applyLogoValue = (side: 'kiri' | 'kanan' | 'geotag', dataUrl: string) => {
    if (side === 'kiri') setLogoKiri(dataUrl);
    else if (side === 'kanan') setLogoKanan(dataUrl);
    else setGeotagLogo(dataUrl);
    onNotify(`Logo ${side} siap disimpan. Klik tombol Simpan di bawah untuk menerapkan permanen.`);
  };

  const handleLogoUpload = (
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
        applyLogoValue(side, rawDataUrl);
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
            applyLogoValue(side, canvas.toDataURL('image/png'));
          } else {
            applyLogoValue(side, rawDataUrl);
          }
        } catch {
          applyLogoValue(side, rawDataUrl);
        }
      };
      img.onerror = () => {
        if (rawDataUrl.startsWith('data:image/')) {
          applyLogoValue(side, rawDataUrl);
        } else {
          onNotify(`Format gambar logo ${side} tidak didukung.`, true);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSettingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...settings,
      NAMA_INSTANSI: namaInstansi,
      ALAMAT_KOP: alamatKop,
      JUDUL_LAPORAN: judulLaporan,
      LOGO_KIRI_BASE64: logoKiri,
      LOGO_KANAN_BASE64: logoKanan,
      TEMPAT_TTD: tempatTtd,
      PAPER_SIZE: paperSize,
      PAPER_ORIENTATION: paperOrientation,
      PAPER_MARGIN_MM: paperMarginMm,
      GEOTAG_LOGO_BASE64: geotagLogo,
      GEOTAG_LABEL: geotagLabel.trim() || currentUser.Unit_Kerja,
      GEOTAG_POSITION: geotagPos,
      GEOTAG_SHOW_LOGO: geotagShowLogo,
      GEOTAG_SHOW_COORDS: geotagShowCoords,
      GEOTAG_SHOW_TIMESTAMP: geotagShowTimestamp,
    });
    onNotify('Pengaturan kop surat, kertas, dan logo geotag berhasil disimpan.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            Pengaturan Profil, Kertas &amp; Kop Surat
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Atur biodata pribadi penanda tangan laporan, ukuran kertas cetak/PDF, serta logo kop surat instansi
          </p>
        </div>

        <div className="shrink-0">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{currentUser.Role === 'Admin' ? 'Reset Data Awal' : 'Reset Data Saya'}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
              <span className="text-xs font-semibold text-rose-800">
                {currentUser.Role === 'Admin' ? 'Kembalikan data awal?' : 'Reset data & kop saya?'}
              </span>
              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  setConfirmReset(false);
                  onNotify(
                    currentUser.Role === 'Admin'
                      ? 'Data dikembalikan ke kondisi awal.'
                      : 'Data dan pengaturan kop pribadi Anda dikembalikan ke setelan standar.',
                  );
                }}
                className="text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 px-2.5 py-1 rounded-lg cursor-pointer"
              >
                Ya, Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 px-2 py-1 cursor-pointer"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Biodata Pegawai */}
        <form
          onSubmit={handleProfileSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <UserCog className="w-4 h-4 text-blue-900" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Biodata Pribadi (Penanda Tangan Laporan)
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="profNama" className="block text-xs font-bold text-slate-700 mb-1.5">
                Nama Lengkap &amp; Gelar
              </label>
              <input
                id="profNama"
                type="text"
                required
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label htmlFor="profNip" className="block text-xs font-bold text-slate-700 mb-1.5">
                NIP
              </label>
              <input
                id="profNip"
                type="text"
                required
                value={nip}
                onChange={(e) => setNip(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label htmlFor="profJabatan" className="block text-xs font-bold text-slate-700 mb-1.5">
                Jabatan
              </label>
              <input
                id="profJabatan"
                type="text"
                required
                value={jabatan}
                onChange={(e) => setJabatan(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label htmlFor="profUnit" className="block text-xs font-bold text-slate-700 mb-1.5">
                Unit Kerja
              </label>
              <input
                id="profUnit"
                type="text"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full bg-blue-900 hover:bg-blue-800 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>Simpan Profil Saya</span>
          </button>
        </form>

        {/* Editor Kop Surat Instansi Dual Logo & Kertas */}
        <form
          onSubmit={handleSettingsSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <Building2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Editor Kop Surat &amp; Pengaturan Kertas
            </h3>
          </div>

          <div>
            <label htmlFor="setNamaInstansi" className="block text-xs font-bold text-slate-700 mb-1.5">
              Judul Utama Kop Surat (Nama Kementerian / Pemda / Instansi)
            </label>
            <textarea
              id="setNamaInstansi"
              rows={3}
              value={namaInstansi}
              onChange={(e) => setNamaInstansi(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label htmlFor="setAlamatKop" className="block text-xs font-bold text-slate-700 mb-1.5">
              Alamat, NPSN, Email &amp; Website Kop Surat
            </label>
            <textarea
              id="setAlamatKop"
              rows={2}
              value={alamatKop}
              onChange={(e) => setAlamatKop(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label htmlFor="setJudulLaporan" className="block text-xs font-bold text-slate-700 mb-1.5">
              Judul Header Laporan Harian
            </label>
            <input
              id="setJudulLaporan"
              type="text"
              value={judulLaporan}
              onChange={(e) => setJudulLaporan(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5 text-center">
              <p className="text-xs font-extrabold text-slate-700">Logo Kiri Kop</p>
              <div className="h-16 flex items-center justify-center bg-white rounded-xl border border-slate-200 p-1.5">
                {logoKiri ? (
                  <img
                    src={logoKiri}
                    alt="Pratinjau logo kiri kop"
                    referrerPolicy="no-referrer"
                    className="max-h-14 object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">Belum ada logo</span>
                )}
              </div>
              <div className="flex justify-center gap-1.5">
                <label className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg transition">
                  Pilih Logo
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Pilih Logo Kiri Kop"
                    onChange={(e) => handleLogoUpload(e, 'kiri')}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setLogoKiri('')}
                  className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5 text-center">
              <p className="text-xs font-extrabold text-slate-700">Logo Kanan Kop</p>
              <div className="h-16 flex items-center justify-center bg-white rounded-xl border border-slate-200 p-1.5">
                {logoKanan ? (
                  <img
                    src={logoKanan}
                    alt="Pratinjau logo kanan kop"
                    referrerPolicy="no-referrer"
                    className="max-h-14 object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">Belum ada logo</span>
                )}
              </div>
              <div className="flex justify-center gap-1.5">
                <label className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg transition">
                  Pilih Logo
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Pilih Logo Kanan Kop"
                    onChange={(e) => handleLogoUpload(e, 'kanan')}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setLogoKanan('')}
                  className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-900" aria-hidden="true" />
              <p className="text-xs font-extrabold text-slate-900">Pengaturan Kertas Cetak &amp; PDF</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="setPaperSize" className="block text-xs font-bold text-slate-700 mb-1">
                  Ukuran Kertas
                </label>
                <select
                  id="setPaperSize"
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                >
                  <option value="A4">A4 (210x297 mm)</option>
                  <option value="F4">F4 (215x330 mm)</option>
                  <option value="Letter">Letter</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="setPaperOrientation"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Orientasi
                </label>
                <select
                  id="setPaperOrientation"
                  value={paperOrientation}
                  onChange={(e) => setPaperOrientation(e.target.value as PaperOrientation)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
              <div>
                <label htmlFor="setPaperMargin" className="block text-xs font-bold text-slate-700 mb-1">
                  Margin (mm)
                </label>
                <select
                  id="setPaperMargin"
                  value={paperMarginMm}
                  onChange={(e) => setPaperMarginMm(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold font-mono tabular-nums text-slate-900"
                >
                  <option value={10}>10 mm</option>
                  <option value={15}>15 mm</option>
                  <option value={20}>20 mm</option>
                  <option value={25}>25 mm</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="setTempatTtd" className="block text-xs font-bold text-slate-700 mb-1.5">
              Kota / Tempat Tanda Tangan Laporan
            </label>
            <input
              id="setTempatTtd"
              type="text"
              value={tempatTtd}
              onChange={(e) => setTempatTtd(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
            />
          </div>

          {/* Pengaturan Logo & Watermark Geotag Kamera */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <p className="text-xs font-extrabold text-slate-900">
                Pengaturan Logo &amp; Watermark Geotag Kamera
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="setGeotagLabel" className="block text-xs font-bold text-slate-700 mb-1">
                  Label Lokasi / Instansi Geotag
                </label>
                <input
                  id="setGeotagLabel"
                  type="text"
                  value={geotagLabel}
                  onChange={(e) => setGeotagLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="setGeotagPos" className="block text-xs font-bold text-slate-700 mb-1">
                  Posisi Stempel Geotag
                </label>
                <select
                  id="setGeotagPos"
                  value={geotagPos}
                  onChange={(e) => setGeotagPos(e.target.value as GeotagPosition)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                >
                  <option value="bottom-left">Kiri Bawah</option>
                  <option value="bottom-right">Kanan Bawah</option>
                  <option value="top-left">Kiri Atas</option>
                  <option value="top-right">Kanan Atas</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              {geotagLogo ? (
                <img
                  src={geotagLogo}
                  alt="Logo geotag"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 p-1"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5" aria-hidden="true" />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload Logo Geotag</span>
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Upload Logo Geotag"
                    onChange={(e) => handleLogoUpload(e, 'geotag')}
                    className="sr-only"
                  />
                </label>
                {geotagLogo && (
                  <button
                    type="button"
                    onClick={() => setGeotagLogo('')}
                    className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-xs font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-3 text-xs font-semibold text-slate-700 w-full pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={geotagShowLogo}
                    onChange={(e) => setGeotagShowLogo(e.target.checked)}
                  />
                  <span>Tampilkan Logo</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={geotagShowCoords}
                    onChange={(e) => setGeotagShowCoords(e.target.checked)}
                  />
                  <span>Tampilkan GPS</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={geotagShowTimestamp}
                    onChange={(e) => setGeotagShowTimestamp(e.target.checked)}
                  />
                  <span>Tampilkan Waktu</span>
                </label>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>Simpan Pengaturan Kop, Kertas &amp; Geotag</span>
          </button>
        </form>
      </div>

      {/* Konfigurasi Multi-Link Google Drive (Terisolasi Per User & Terbatas Akses Menu) */}
      {canAccessDriveConfig && (
        <GoogleDriveConfigCard
          driveLinks={userDriveLinks}
          activeDriveId={userActiveDriveId}
          onSaveDriveConfig={onSaveUserDriveConfig}
          googleAuthState={googleAuthState}
          onConnectGoogle={handleConnectGoogle}
          onDisconnectGoogle={handleDisconnectGoogle}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
