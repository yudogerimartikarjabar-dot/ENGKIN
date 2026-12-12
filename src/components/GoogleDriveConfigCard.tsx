import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderUp,
  Link2,
  LogOut,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { GoogleDriveTarget } from '../types/ekinerja';
import { GoogleDriveAuthState } from '../services/googleDriveClient';
import { formatTanggalIndoShort, normalizeGoogleDriveLink } from '../utils/ekinerjaLogic';

interface GoogleDriveConfigCardProps {
  driveLinks: GoogleDriveTarget[];
  activeDriveId: string;
  onSaveDriveConfig: (nextLinks: GoogleDriveTarget[], nextActiveId: string) => void;
  onNotify: (message: string, isError?: boolean) => void;
  selectedDate?: string;
  onSendToDrive?: (target: GoogleDriveTarget) => void | Promise<void>;
  uploadingDriveId?: string | null;
  googleAuthState: GoogleDriveAuthState;
  onConnectGoogle: () => void | Promise<void>;
  onDisconnectGoogle: () => void | Promise<void>;
  compact?: boolean;
}

export const GoogleDriveConfigCard: React.FC<GoogleDriveConfigCardProps> = ({
  driveLinks,
  activeDriveId,
  onSaveDriveConfig,
  onNotify,
  selectedDate,
  onSendToDrive,
  uploadingDriveId = null,
  googleAuthState,
  onConnectGoogle,
  onDisconnectGoogle,
  compact = false,
}) => {
  const activeDrive =
    driveLinks.find((d) => d.id === activeDriveId) || driveLinks[0] || null;

  const [showAddForm, setShowAddForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newNote, setNewNote] = useState('');

  const handleAddDriveLink = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = newLabel.trim();
    if (!cleanLabel) {
      onNotify('Nama tujuan Google Drive wajib diisi.', true);
      return;
    }
    try {
      const normalizedUrl = normalizeGoogleDriveLink(newUrl);
      const created: GoogleDriveTarget = {
        id: `DRV-${Date.now().toString().slice(-6)}`,
        label: cleanLabel,
        folderUrl: normalizedUrl,
        scheduleNote: newNote.trim() || 'Tujuan pengiriman laporan harian',
      };
      const nextLinks = [...driveLinks, created];
      onSaveDriveConfig(nextLinks, created.id);
      setNewLabel('');
      setNewUrl('');
      setNewNote('');
      setShowAddForm(false);
      onNotify(`Link Google Drive "${cleanLabel}" berhasil ditambahkan & diaktifkan untuk akun Anda.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Link Google Drive tidak valid.';
      onNotify(msg, true);
    }
  };

  const handleSelectActiveDrive = (id: string) => {
    onSaveDriveConfig(driveLinks, id);
    const chosen = driveLinks.find((d) => d.id === id);
    if (chosen) {
      onNotify(`Tujuan Google Drive harian dialihkan ke "${chosen.label}".`);
    }
  };

  const handleDeleteDriveLink = (id: string) => {
    const nextLinks = driveLinks.filter((d) => d.id !== id);
    const nextActive = activeDriveId === id ? nextLinks[0]?.id || '' : activeDriveId;
    onSaveDriveConfig(nextLinks, nextActive);
    onNotify('Link Google Drive tujuan dihapus dari akun Anda.');
  };

  return (
    <section
      data-testid="google-drive-config-card"
      aria-label="Konfigurasi Link Google Drive Tujuan Harian"
      className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex items-center justify-center shrink-0">
            <FolderUp className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Konfigurasi Link Google Drive (Kirim Harian Multi-Drive)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Simpan tautan folder Google Drive milik akun Anda agar dapat mengunggah laporan PDF langsung ke Google Drive tanpa unduh manual.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="btn-toggle-add-drive"
          onClick={() => setShowAddForm((p) => !p)}
          className="px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 self-start shrink-0 cursor-pointer transition"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{showAddForm ? 'Tutup Form' : 'Tambah Link Drive'}</span>
        </button>
      </div>

      {/* Google OAuth Account Status */}
      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {googleAuthState.connected ? (
          <>
            <div className="flex items-center gap-2 text-xs text-emerald-800 font-semibold min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Terhubung ke Google Drive:{' '}
                <strong className="font-bold">
                  {googleAuthState.email || googleAuthState.displayName || 'Akun Google'}
                </strong>
              </span>
            </div>
            <button
              type="button"
              data-testid="btn-google-drive-signout"
              onClick={() => void onDisconnectGoogle()}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Putuskan Akun Google</span>
            </button>
          </>
        ) : (
          <>
            <p className="text-xs text-slate-600">
              Hubungkan akun Google Anda untuk mengirim PDF langsung dari aplikasi E-Kinerja ke folder Google Drive tujuan.
            </p>
            <button
              type="button"
              data-testid="btn-google-drive-signin"
              onClick={() => void onConnectGoogle()}
              className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold shadow-xs self-start sm:self-auto shrink-0 cursor-pointer transition"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.225 1.18-3.25 0-6-2.19-6.985-5.14H1.01v3.14C3.025 21.17 7.19 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.015 14.03A7.2 7.2 0 0 1 4.635 12c0-.7.13-1.38.38-2.03V6.83H1.01A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.01 5.17l4.005-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.075 1.19 15.295 0 12 0 7.19 0 3.025 2.83 1.01 6.83l4.005 3.14C6 6.94 8.75 4.75 12 4.75Z"
                />
              </svg>
              <span>Sign in with Google</span>
            </button>
          </>
        )}
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddDriveLink}
          data-testid="form-add-drive-link"
          className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="driveTargetLabel" className="block text-xs font-bold text-slate-700 mb-1">
                Nama Tujuan Google Drive
              </label>
              <input
                id="driveTargetLabel"
                type="text"
                required
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Misal: Drive Sekolah Rakyat 2026"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="driveTargetUrl" className="block text-xs font-bold text-slate-700 mb-1">
                Tautan / Link Folder Google Drive
              </label>
              <input
                id="driveTargetUrl"
                type="text"
                required
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <label htmlFor="driveTargetNote" className="block text-xs font-bold text-slate-700 mb-1">
                Catatan Pengiriman (Opsional)
              </label>
              <input
                id="driveTargetNote"
                type="text"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Misal: Folder rekap bulanan pengasuhan asrama"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
              />
            </div>
            <button
              type="submit"
              data-testid="btn-save-drive-link"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              Simpan Link Drive
            </button>
          </div>
        </form>
      )}

      {/* List of Configured Google Drive Links */}
      {!driveLinks.length ? (
        <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
          Belum ada link Google Drive milik akun Anda. Klik &quot;Tambah Link Drive&quot; untuk menambahkan folder tujuan pribadi atau unit kerja Anda.
        </div>
      ) : (
        <div className={`grid grid-cols-1 ${compact ? 'md:grid-cols-2' : ''} gap-3`}>
          {driveLinks.map((target) => {
            const isActive = activeDrive?.id === target.id;
            const isUploading = uploadingDriveId === target.id;
            return (
              <div
                key={target.id}
                data-testid={`drive-target-${target.id}`}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                  isActive ? 'border-blue-900 bg-blue-50/50' : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                      <Link2 className="w-3.5 h-3.5 text-blue-900 shrink-0" aria-hidden="true" />
                      <span className="truncate">{target.label}</span>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 shrink-0">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          <span>Aktif</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 truncate mt-1">
                      {target.folderUrl}
                    </p>
                    {target.lastSentAt && (
                      <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                        Terakhir dikirim: {target.lastSentTitle || '-'} (
                        {new Date(target.lastSentAt).toLocaleString('id-ID')})
                      </p>
                    )}
                    {target.lastUploadedFileUrl && (
                      <a
                        href={target.lastUploadedFileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-900 hover:underline mt-1"
                      >
                        <span>Lihat File Terunggah di Drive</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteDriveLink(target.id)}
                    aria-label={`Hapus link Drive ${target.label}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-200/70">
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => handleSelectActiveDrive(target.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-800 cursor-pointer"
                    >
                      Jadikan Drive Utama
                    </button>
                  )}

                  {onSendToDrive && (
                    <button
                      type="button"
                      disabled={isUploading}
                      data-testid={`btn-send-drive-${target.id}`}
                      onClick={() => void onSendToDrive(target)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {isUploading
                          ? 'Mengunggah ke Drive...'
                          : `Kirim Langsung ke Drive${selectedDate ? ` (${formatTanggalIndoShort(selectedDate)})` : ''}`}
                      </span>
                    </button>
                  )}

                  <a
                    href={target.folderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg border border-blue-900 text-blue-900 hover:bg-blue-900 hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition ml-auto"
                  >
                    <span>Buka Folder Drive</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
