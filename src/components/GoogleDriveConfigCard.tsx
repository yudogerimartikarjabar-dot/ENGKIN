import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderUp,
  Link2,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { GoogleDriveTarget, InstansiSettings } from '../types/ekinerja';
import { formatTanggalIndoShort, normalizeGoogleDriveLink } from '../utils/ekinerjaLogic';

interface GoogleDriveConfigCardProps {
  settings: InstansiSettings;
  onSaveSettings: (settings: InstansiSettings) => void;
  onNotify: (message: string, isError?: boolean) => void;
  selectedDate?: string;
  onSendToDrive?: (target: GoogleDriveTarget) => void;
  compact?: boolean;
}

export const GoogleDriveConfigCard: React.FC<GoogleDriveConfigCardProps> = ({
  settings,
  onSaveSettings,
  onNotify,
  selectedDate,
  onSendToDrive,
  compact = false,
}) => {
  const driveLinks = settings.GOOGLE_DRIVE_LINKS || [];
  const activeDrive =
    driveLinks.find((d) => d.id === settings.ACTIVE_DRIVE_ID) || driveLinks[0] || null;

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
      onSaveSettings({
        ...settings,
        GOOGLE_DRIVE_LINKS: nextLinks,
        ACTIVE_DRIVE_ID: created.id,
      });
      setNewLabel('');
      setNewUrl('');
      setNewNote('');
      setShowAddForm(false);
      onNotify(`Link Google Drive "${cleanLabel}" berhasil ditambahkan & diaktifkan.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Link Google Drive tidak valid.';
      onNotify(msg, true);
    }
  };

  const handleSelectActiveDrive = (id: string) => {
    onSaveSettings({
      ...settings,
      ACTIVE_DRIVE_ID: id,
    });
    const chosen = driveLinks.find((d) => d.id === id);
    if (chosen) {
      onNotify(`Tujuan Google Drive harian dialihkan ke "${chosen.label}".`);
    }
  };

  const handleDeleteDriveLink = (id: string) => {
    const nextLinks = driveLinks.filter((d) => d.id !== id);
    const nextActive =
      settings.ACTIVE_DRIVE_ID === id ? nextLinks[0]?.id || '' : settings.ACTIVE_DRIVE_ID;
    onSaveSettings({
      ...settings,
      GOOGLE_DRIVE_LINKS: nextLinks,
      ACTIVE_DRIVE_ID: nextActive,
    });
    onNotify('Link Google Drive tujuan dihapus.');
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
              Simpan beberapa tautan folder Google Drive instansi atau arsip pribadi agar dapat mengirim laporan ke Google Drive berbeda setiap hari.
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
          Belum ada link Google Drive yang dikonfigurasi. Klik &quot;Tambah Link Drive&quot; untuk menambahkan folder tujuan.
        </div>
      ) : (
        <div className={`grid grid-cols-1 ${compact ? 'md:grid-cols-2' : ''} gap-3`}>
          {driveLinks.map((target) => {
            const isActive = activeDrive?.id === target.id;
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
                      data-testid={`btn-send-drive-${target.id}`}
                      onClick={() => onSendToDrive(target)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3 h-3" aria-hidden="true" />
                      <span>
                        Siapkan PDF &amp; Kirim{selectedDate ? ` (${formatTanggalIndoShort(selectedDate)})` : ''}
                      </span>
                    </button>
                  )}

                  <a
                    href={target.folderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg border border-blue-900 text-blue-900 hover:bg-blue-900 hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition ml-auto"
                  >
                    <span>Buka Google Drive</span>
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
