import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Code2,
  Copy,
  Database,
  Download,
  FileJson,
  HardDriveUpload,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  EkinerjaDatabase,
  InstansiSettings,
  UserProfile,
} from '../types/ekinerja';
import {
  getAuthHeaders,
  importDatabaseBackup,
  saveDatabaseLocalOnly,
} from '../services/ekinerjaStorage';
import {
  buildDatabaseSyncSummary,
  parseBackupJsonSafely,
  SUPABASE_RLS_FIX_SQL,
} from '../utils/ekinerjaLogic';
import defaultSchemaSql from '../../supabase/schema.sql?raw';

interface SupabaseDiagnosticsResponse {
  success?: boolean;
  configured: boolean;
  connected: boolean;
  writeAllowed?: boolean;
  rlsBlocked?: boolean;
  schemaUpToDate?: boolean;
  missingColumns?: string[];
  maskedHost: string;
  hasServiceRoleKey: boolean;
  hasAnonKey: boolean;
  tablesStatus: Record<string, { exists: boolean; count: number | null }>;
  message: string;
  schemaSql?: string;
}

interface SupabaseConfigViewProps {
  currentUser: UserProfile;
  db: EkinerjaDatabase;
  onReplaceDatabase: (nextDb: EkinerjaDatabase) => void;
  onSaveSettings: (settings: InstansiSettings) => void;
  onSaveSettingsLocalOnly?: (settings: InstansiSettings) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

export const SupabaseConfigView: React.FC<SupabaseConfigViewProps> = ({
  currentUser,
  db,
  onReplaceDatabase,
  onSaveSettings,
  onSaveSettingsLocalOnly,
  onNotify,
}) => {
  const [diagnostics, setDiagnostics] = useState<SupabaseDiagnosticsResponse | null>(null);
  const [schemaSql, setSchemaSql] = useState<string>(defaultSchemaSql);
  const [checking, setChecking] = useState<boolean>(false);
  const [pushing, setPushing] = useState<boolean>(false);
  const [pulling, setPulling] = useState<boolean>(false);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [copiedRlsSql, setCopiedRlsSql] = useState<boolean>(false);

  const [autoSync, setAutoSync] = useState<boolean>(db.settings.SUPABASE_AUTO_SYNC ?? true);

  useEffect(() => {
    setAutoSync(db.settings.SUPABASE_AUTO_SYNC ?? true);
  }, [db.settings.SUPABASE_AUTO_SYNC]);

  const fetchStatusAndSql = async (notifyOnSuccess = false) => {
    setChecking(true);
    try {
      const res = await fetch('/api/supabase/status', {
        headers: { ...getAuthHeaders() },
      });
      const data = (await res.json()) as SupabaseDiagnosticsResponse;
      setDiagnostics(data);
      if (data.schemaSql && !data.schemaSql.startsWith('-- Skrip supabase/schema.sql tidak ditemukan')) {
        setSchemaSql(data.schemaSql);
      }
      if (notifyOnSuccess) {
        onNotify(
          data.message || 'Status koneksi Supabase diperbarui.',
          !data.configured || Boolean(data.rlsBlocked),
        );
      }
    } catch {
      onNotify('Gagal memeriksa status koneksi Supabase di server.', true);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void fetchStatusAndSql(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tableRows = useMemo(
    () => buildDatabaseSyncSummary(db, diagnostics?.tablesStatus),
    [db, diagnostics?.tablesStatus],
  );

  const handleSaveSyncConfig = () => {
    onSaveSettings({
      ...db.settings,
      SUPABASE_AUTO_SYNC: autoSync,
    });
    onNotify(
      autoSync
        ? 'Sinkronisasi otomatis ke Supabase diaktifkan.'
        : 'Sinkronisasi otomatis dijeda (mode sinkronisasi manual).',
    );
  };

  const handlePushToSupabase = async () => {
    setPushing(true);
    try {
      const res = await fetch('/api/supabase/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ db }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        syncedAt?: string;
        diagnostics?: SupabaseDiagnosticsResponse;
        message?: string;
      };
      if (!res.ok || !data.success) {
        onNotify(data.message || 'Gagal menyinkronkan data ke Supabase.', true);
        return;
      }
      if (data.diagnostics) {
        setDiagnostics((prev) => ({
          ...data.diagnostics!,
          schemaSql: prev?.schemaSql,
        }));
      }
      const syncedAt = data.syncedAt || new Date().toISOString();
      const nextSettings: InstansiSettings = {
        ...db.settings,
        SUPABASE_AUTO_SYNC: autoSync,
        SUPABASE_LAST_SYNC_AT: syncedAt,
      };
      if (onSaveSettingsLocalOnly) {
        onSaveSettingsLocalOnly(nextSettings);
      } else {
        onReplaceDatabase(saveDatabaseLocalOnly({ ...db, settings: nextSettings }));
      }
      onNotify(data.message || 'Sinkronisasi upload ke Supabase berhasil.');
    } catch {
      onNotify('Gagal terhubung ke server untuk mengirim data ke Supabase.', true);
    } finally {
      setPushing(false);
    }
  };

  const handlePullFromSupabase = async () => {
    setPulling(true);
    try {
      const res = await fetch('/api/supabase/pull', {
        method: 'POST',
        headers: { ...getAuthHeaders() },
      });
      const data = (await res.json()) as {
        success?: boolean;
        db?: EkinerjaDatabase;
        diagnostics?: SupabaseDiagnosticsResponse;
        syncedAt?: string;
        message?: string;
      };
      if (!res.ok || !data.success || !data.db) {
        onNotify(data.message || 'Gagal menarik data dari Supabase.', true);
        return;
      }
      const nextDb: EkinerjaDatabase = {
        ...data.db,
        settings: {
          ...data.db.settings,
          SUPABASE_AUTO_SYNC: autoSync,
          SUPABASE_LAST_SYNC_AT: data.syncedAt || new Date().toISOString(),
        },
      };
      const savedLocal = saveDatabaseLocalOnly(nextDb);
      onReplaceDatabase(savedLocal);
      if (data.diagnostics) {
        setDiagnostics((prev) => ({
          ...data.diagnostics!,
          schemaSql: prev?.schemaSql,
        }));
      }
      onNotify(data.message || 'Data terbaru berhasil ditarik dari Supabase.');
    } catch {
      onNotify('Gagal terhubung ke server untuk menarik data dari Supabase.', true);
    } finally {
      setPulling(false);
    }
  };

  const handleExportJsonBackup = () => {
    const today = new Date().toISOString().slice(0, 10);
    const exportPayload =
      currentUser.Role === 'Admin'
        ? db
        : {
            ...db,
            users: db.users.filter((u) => u.ID_User === currentUser.ID_User),
            rhk: db.rhk.filter((r) => r.ID_User === currentUser.ID_User),
            realisasi: db.realisasi.filter((l) => l.ID_User === currentUser.ID_User),
            attachments: db.attachments.filter((a) => a.ID_User === currentUser.ID_User),
            finalizedReports: db.finalizedReports.filter((f) => f.ID_User === currentUser.ID_User),
            orders: db.orders.filter((o) => o.ID_User === currentUser.ID_User),
            messages: db.messages.filter((m) => m.ID_User === currentUser.ID_User),
          };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ekinerja-backup-${today}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(`Cadangan JSON ekinerja-backup-${today}.json berhasil diunduh.`);
  };

  const handleImportJsonBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseBackupJsonSafely(text);
        const restored = importDatabaseBackup(parsed);
        onReplaceDatabase(restored);
        onNotify(`Cadangan data "${file.name}" berhasil dipulihkan ke workspace.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membaca berkas cadangan JSON.';
        onNotify(msg, true);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(schemaSql);
      setCopiedSql(true);
      onNotify('Skrip SQL Supabase berhasil disalin ke papan klip.');
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan salin langsung dari kotak kode SQL.', true);
    }
  };

  const handleCopyRlsSql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_RLS_FIX_SQL);
      setCopiedRlsSql(true);
      onNotify('Skrip SQL pembuka akses RLS berhasil disalin. Jalankan di SQL Editor Supabase lalu klik Uji Koneksi.');
      window.setTimeout(() => setCopiedRlsSql(false), 3000);
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan salin langsung dari kotak kode RLS.', true);
    }
  };

  const handleDownloadSql = () => {
    const blob = new Blob([schemaSql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'supabase-ekinerja-schema.sql';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('Berkas supabase-ekinerja-schema.sql berhasil diunduh.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            Konfigurasi, Sinkronisasi &amp; Skrip SQL Supabase
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Pantau koneksi database Supabase server, kelola sinkronisasi data dua arah, ekspor/impor cadangan JSON, serta salin skrip SQL pembuatan seluruh tabel.
          </p>
        </div>
        <button
          type="button"
          disabled={checking}
          data-testid="btn-test-supabase"
          onClick={() => void fetchStatusAndSql(true)}
          className="bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer transition"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{checking ? 'Memeriksa...' : 'Uji Koneksi & Cek Tabel'}</span>
        </button>
      </div>

      {/* Status Koneksi & Preferensi Sinkronisasi */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section
          data-testid="supabase-status-card"
          className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-start gap-2.5">
              <Database className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Status Koneksi &amp; Keamanan Server Supabase
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kredensial Supabase dikelola aman di environment server (Settings &gt; Secrets).
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border self-start shrink-0 ${
                diagnostics?.connected && !diagnostics?.rlsBlocked
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : diagnostics?.configured
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              {diagnostics?.connected && !diagnostics?.rlsBlocked ? (
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {diagnostics?.connected
                  ? diagnostics?.rlsBlocked
                    ? 'Terkoneksi (RLS Tulis Terkunci)'
                    : 'Terhubung (Baca & Tulis Siap)'
                  : diagnostics?.configured
                    ? 'Perlu Skema SQL'
                    : 'Mode Lokal (Secrets Belum Diisi)'}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
              <p className="text-slate-500 font-semibold">Host Proyek Supabase</p>
              <p className="font-mono font-bold text-slate-900 truncate">
                {diagnostics?.maskedHost || 'Belum diatur'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
              <p className="text-slate-500 font-semibold">Kunci Akses Server</p>
              <p className="font-bold text-slate-900 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>
                  {diagnostics?.hasServiceRoleKey
                    ? 'Service Role Key Aktif'
                    : diagnostics?.hasAnonKey
                      ? 'Publishable / Anon Key Aktif'
                      : 'Belum Diatur'}
                </span>
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
              <p className="text-slate-500 font-semibold">Sinkronisasi Terakhir</p>
              <p className="font-mono font-bold text-slate-900">
                {db.settings.SUPABASE_LAST_SYNC_AT
                  ? new Date(db.settings.SUPABASE_LAST_SYNC_AT).toLocaleString('id-ID')
                  : 'Belum ada log sinkron'}
              </p>
            </div>
          </div>

          <div
            className={`rounded-xl border p-4 text-xs text-slate-700 space-y-3 ${
              diagnostics?.connected && !diagnostics?.rlsBlocked && diagnostics?.schemaUpToDate !== false
                ? 'bg-emerald-50/70 border-emerald-200'
                : diagnostics?.rlsBlocked || diagnostics?.schemaUpToDate === false
                  ? 'bg-amber-50/80 border-amber-200'
                  : 'bg-blue-50/70 border-blue-200'
            }`}
          >
            <p
              className={`font-bold ${
                diagnostics?.connected && !diagnostics?.rlsBlocked && diagnostics?.schemaUpToDate !== false
                  ? 'text-emerald-950'
                  : diagnostics?.rlsBlocked || diagnostics?.schemaUpToDate === false
                    ? 'text-amber-950'
                    : 'text-blue-950'
              }`}
            >
              {diagnostics?.message || 'Memeriksa konfigurasi server Supabase...'}
            </p>
            {diagnostics?.rlsBlocked ? (
              <div className="space-y-3" data-testid="rls-unlock-guide">
                <p className="text-slate-700 leading-relaxed">
                  Koneksi ke <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-amber-200">{diagnostics.maskedHost}</code> berhasil dan 8 tabel sudah tersedia, namun kebijakan RLS Supabase memblokir penulisan untuk Publishable Key. Jalankan skrip pembuka kebijakan RLS berikut di <strong>SQL Editor Supabase</strong> Anda (atau tambahkan <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-amber-200">SUPABASE_SERVICE_ROLE_KEY</code> pada Secrets), lalu klik <strong>Uji Koneksi &amp; Cek Tabel</strong>:
                </p>
                <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-amber-300">
                      Skrip Cepat Pembuka Akses RLS (8 Tabel)
                    </span>
                    <button
                      type="button"
                      data-testid="btn-copy-rls-sql"
                      onClick={() => void handleCopyRlsSql()}
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition"
                    >
                      {copiedRlsSql ? (
                        <Check className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{copiedRlsSql ? 'Tersalin!' : 'Salin SQL Pembuka RLS'}</span>
                    </button>
                  </div>
                  <pre
                    data-testid="supabase-rls-sql-snippet"
                    className="text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-40 overflow-y-auto leading-relaxed whitespace-pre"
                  >
                    <code>{SUPABASE_RLS_FIX_SQL}</code>
                  </pre>
                </div>
              </div>
            ) : diagnostics?.connected ? (
              <p className="text-slate-600 leading-relaxed">
                Koneksi server ke proyek Supabase (<code className="font-mono bg-white px-1.5 py-0.5 rounded border border-emerald-200">{diagnostics.maskedHost}</code>) telah aktif untuk baca dan tulis.{' '}
                {diagnostics.schemaUpToDate === false
                  ? `Catatan: masih ada kolom baru yang belum ditambahkan (${(diagnostics.missingColumns || []).join(', ')}). Salin & jalankan ulang Skrip SQL Lengkap di bawah (aman tanpa menghapus data lama).`
                  : 'Seluruh 8 tabel serta kolom geotag, Google Drive, tagihan, dan sinkronisasi otomatis telah siap digunakan.'}
              </p>
            ) : (
              <p className="text-slate-600 leading-relaxed">
                Untuk mengaktifkan penyimpanan cloud permanen, tambahkan variabel{' '}
                <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-blue-200">
                  SUPABASE_URL
                </code>{' '}
                dan{' '}
                <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-blue-200">
                  SUPABASE_ANON_KEY
                </code>{' '}
                (atau <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-blue-200">SUPABASE_SERVICE_ROLE_KEY</code>) pada panel <strong>Settings &gt; Secrets</strong>, lalu jalankan skrip SQL di bawah ini pada SQL Editor Supabase.
              </p>
            )}
          </div>
        </section>

        {/* Pengaturan & Tombol Aksi Sinkronisasi */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-3">
              Kontrol Sinkronisasi &amp; Cadangan Data
            </h3>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                data-testid="toggle-supabase-autosync"
                className="mt-0.5 w-4 h-4 accent-blue-900 rounded"
              />
              <span className="text-xs leading-relaxed">
                <strong className="block text-slate-900">
                  Sinkronisasi Otomatis ke Supabase
                </strong>
                <span className="text-slate-500">
                  Kirim pembaruan ke database Supabase setiap kali Anda menyimpan RHK, laporan, atau pengaturan.
                </span>
              </span>
            </label>

            <button
              type="button"
              data-testid="btn-save-sync-pref"
              onClick={handleSaveSyncConfig}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Simpan Preferensi Sinkronisasi</span>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <button
              type="button"
              disabled={pushing}
              data-testid="btn-push-supabase"
              onClick={() => void handlePushToSupabase()}
              className="w-full bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <CloudUpload className="w-4 h-4" aria-hidden="true" />
              <span>{pushing ? 'Mengunggah...' : 'Kirim Data Lokal ke Supabase'}</span>
            </button>

            <button
              type="button"
              disabled={pulling}
              data-testid="btn-pull-supabase"
              onClick={() => void handlePullFromSupabase()}
              className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <CloudDownload className="w-4 h-4" aria-hidden="true" />
              <span>{pulling ? 'Menarik Data...' : 'Tarik Data Terbaru dari Supabase'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                data-testid="btn-export-json-backup"
                onClick={handleExportJsonBackup}
                className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-[11px] font-bold py-2 px-3 rounded-xl flex items-center justify-center gap-1 cursor-pointer transition"
              >
                <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ekspor JSON</span>
              </button>

              <label className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-[11px] font-bold py-2 px-3 rounded-xl flex items-center justify-center gap-1 cursor-pointer transition">
                <HardDriveUpload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Impor JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  aria-label="Impor Cadangan JSON"
                  onChange={handleImportJsonBackup}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </section>
      </div>

      {/* Matriks Status 8 Tabel Database */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-extrabold text-slate-900">
            Ringkasan Tabel &amp; Jumlah Baris Data (Lokal vs. Cloud Supabase)
          </h3>
          <span className="text-xs text-slate-500">8 Tabel Skema Terpadu</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-bold">
                <th className="py-2.5 pr-4">Nama Tabel SQL</th>
                <th className="py-2.5 pr-4">Deskripsi Data</th>
                <th className="py-2.5 pr-4 text-right">Baris Lokal</th>
                <th className="py-2.5 pr-4 text-right">Baris Supabase</th>
                <th className="py-2.5 text-right">Status Tabel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableRows.map((row) => (
                <tr key={row.tableName} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pr-4 font-mono font-bold text-slate-900">
                    public.{row.tableName}
                  </td>
                  <td className="py-2.5 pr-4 text-slate-600">{row.label}</td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums font-bold text-slate-900">
                    {row.localCount}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-700">
                    {row.remoteCount !== null ? row.remoteCount : '-'}
                  </td>
                  <td className="py-2.5 text-right">
                    {row.tableExists === true ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[11px]">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Siap
                      </span>
                    ) : row.tableExists === false ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[11px]">
                        Belum Dibuat
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Menunggu Koneksi</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Skrip SQL Skema Supabase */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-start gap-2.5">
            <Code2 className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Skrip SQL Skema Database Supabase (Diperbarui &amp; Aman Migrasi)
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-900 border border-blue-200">
                  8 Tabel &middot; Migrasi Aman &middot; Reload Cache
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Memuat skema lengkap 8 tabel termasuk migrasi <code>ALTER TABLE IF NOT EXISTS</code> untuk semua tabel, isolasi Kop Surat &amp; pengaturan per akun (<code>user_settings</code>), pembatasan menu (<code>allowed_menus</code>), multi-foto dokumentasi (<code>foto_list</code>), Multi-Drive, Geotag, kebijakan RLS, serta <code>NOTIFY pgrst</code> agar cache Supabase langsung diperbarui.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="btn-copy-sql"
              onClick={() => void handleCopySql()}
              className="bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition"
            >
              {copiedSql ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedSql ? 'Tersalin!' : 'Salin Skrip SQL'}</span>
            </button>
            <button
              type="button"
              data-testid="btn-download-sql"
              onClick={handleDownloadSql}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unduh schema.sql</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 overflow-x-auto max-h-[420px] overflow-y-auto">
          <pre
            data-testid="supabase-sql-script"
            className="text-[11px] sm:text-xs font-mono text-emerald-300 leading-relaxed whitespace-pre"
          >
            <code>{schemaSql}</code>
          </pre>
        </div>
      </section>
    </div>
  );
};
