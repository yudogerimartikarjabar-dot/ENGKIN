import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Download,
  FileJson,
  HardDriveUpload,
  Inbox,
  KeyRound,
  Landmark,
  ListChecks,
  MailCheck,
  Power,
  Receipt,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AdminMessage,
  AppMenuKey,
  EkinerjaDatabase,
  InstansiSettings,
  OrderInvoice,
  UserProfile,
} from '../types/ekinerja';
import { getAuthHeaders, importDatabaseBackup } from '../services/ekinerjaStorage';
import {
  buildScopedUserBackupPayload,
  checkAccountSubscriptionStatus,
  DEFAULT_PEGAWAI_MENUS,
  formatRupiah,
  formatTanggalIndoShort,
  getAllowedMenusForUser,
  MENU_PERMISSION_OPTIONS,
  parseBackupJsonSafely,
} from '../utils/ekinerjaLogic';
import { exportInvoicePdf } from '../utils/invoicePdfExport';

interface AdminPanelViewProps {
  currentUser: UserProfile;
  db: EkinerjaDatabase;
  usersList: UserProfile[];
  orders: OrderInvoice[];
  messages: AdminMessage[];
  settings: InstansiSettings;
  onUsersSynced: (users: UserProfile[]) => void;
  onOrdersSynced: (orders: OrderInvoice[]) => void;
  onMessagesSynced: (messages: AdminMessage[]) => void;
  onSaveSettings: (settings: InstansiSettings) => void;
  onRestoreDatabase: (nextDb: EkinerjaDatabase) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  currentUser,
  db,
  usersList,
  orders,
  messages,
  settings,
  onUsersSynced,
  onOrdersSynced,
  onMessagesSynced,
  onSaveSettings,
  onRestoreDatabase,
  onNotify,
}) => {
  const [adminSubTab, setAdminSubTab] = useState<
    'users' | 'billing' | 'messages' | 'payment_info' | 'backup'
  >('users');

  const uniqueUsersList = useMemo(() => {
    const byId = new Map<string, UserProfile>();
    for (const u of usersList) {
      if (u?.ID_User) byId.set(u.ID_User, u);
    }
    return Array.from(byId.values());
  }, [usersList]);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [nip, setNip] = useState('');
  const [jabatan, setJabatan] = useState('Pegawai');
  const [unitKerja, setUnitKerja] = useState('Instansi Pengguna');
  const [email, setEmail] = useState('');
  const [durationMonths, setDurationMonths] = useState<number>(1);
  const [customExpiry, setCustomExpiry] = useState('');
  const [paketSewa, setPaketSewa] = useState('Bulanan (1 Bulan)');
  const [allowedMenusDraft, setAllowedMenusDraft] = useState<AppMenuKey[]>([
    ...DEFAULT_PEGAWAI_MENUS,
  ]);
  const [submitting, setSubmitting] = useState(false);

  const [passwordEditUserId, setPasswordEditUserId] = useState<string>('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [menuEditUserId, setMenuEditUserId] = useState<string>('');
  const [menuDrafts, setMenuDrafts] = useState<AppMenuKey[]>([]);
  const [officeName, setOfficeName] = useState(
    settings.OFFICE_CONTACT_NAME || 'Office E-Kinerja Digital',
  );
  const [officePhone, setOfficePhone] = useState(
    settings.OFFICE_CONTACT_PHONE || '0812-3456-7890',
  );
  const [officeEmail, setOfficeEmail] = useState(
    settings.OFFICE_CONTACT_EMAIL || 'office@ekinerja-digital.id',
  );

  const [payBankName, setPayBankName] = useState(
    settings.PAYMENT_BANK_NAME || 'Bank BRI / Bank Mandiri',
  );
  const [payAccNumber, setPayAccNumber] = useState(
    settings.PAYMENT_ACCOUNT_NUMBER || '0123-01-004567-50-8',
  );
  const [payAccHolder, setPayAccHolder] = useState(
    settings.PAYMENT_ACCOUNT_HOLDER || 'Office E-Kinerja Digital',
  );
  const [payEwallet, setPayEwallet] = useState(
    settings.PAYMENT_EWALLET || 'QRIS / DANA / OVO (0812-3456-7890)',
  );
  const [payNotes, setPayNotes] = useState(
    settings.PAYMENT_NOTES ||
      'Cantumkan Nomor Invoice pada berita transfer lalu konfirmasi pembayaran pada menu Tagihan.',
  );
  const [monthlyPriceIdr, setMonthlyPriceIdr] = useState<number>(
    Number(settings.MONTHLY_PRICE_IDR ?? 50000),
  );

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string>('');
  const [verifyingOrderId, setVerifyingOrderId] = useState<string>('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [selectedBackupUserId, setSelectedBackupUserId] = useState<string>(
    () => uniqueUsersList.find((u) => u.Role !== 'Admin')?.ID_User || uniqueUsersList[0]?.ID_User || '',
  );

  useEffect(() => {
    if (
      uniqueUsersList.length > 0 &&
      !uniqueUsersList.some((u) => u.ID_User === selectedBackupUserId)
    ) {
      setSelectedBackupUserId(
        uniqueUsersList.find((u) => u.Role !== 'Admin')?.ID_User || uniqueUsersList[0].ID_User,
      );
    }
  }, [uniqueUsersList, selectedBackupUserId]);

  const mergeRemoteAndLocalForBackup = (
    remoteDb: EkinerjaDatabase | null,
    localDb: EkinerjaDatabase,
  ): EkinerjaDatabase => {
    if (!remoteDb) return localDb;
    const dedupe = <T,>(primary: T[], secondary: T[], getId: (v: T) => string): T[] => {
      const map = new Map<string, T>();
      for (const item of secondary) {
        const id = getId(item);
        if (id) map.set(id, item);
      }
      for (const item of primary) {
        const id = getId(item);
        if (id) map.set(id, item);
      }
      return Array.from(map.values());
    };
    return {
      users: dedupe(remoteDb.users || [], localDb.users || [], (u) => u.ID_User),
      rhk: dedupe(remoteDb.rhk || [], localDb.rhk || [], (r) => r.ID_RHK),
      realisasi: dedupe(remoteDb.realisasi || [], localDb.realisasi || [], (l) => l.ID_Laporan),
      attachments: dedupe(
        remoteDb.attachments || [],
        localDb.attachments || [],
        (a) => a.ID_Lampiran,
      ),
      finalizedReports: dedupe(
        remoteDb.finalizedReports || [],
        localDb.finalizedReports || [],
        (f) => f.ID_Final,
      ),
      orders: dedupe(remoteDb.orders || [], localDb.orders || [], (o) => o.ID_Order),
      messages: dedupe(remoteDb.messages || [], localDb.messages || [], (m) => m.ID_Pesan),
      settings: remoteDb.settings || localDb.settings,
    };
  };

  const fetchCompleteMergedBackup = async (): Promise<EkinerjaDatabase> => {
    let remoteDb: EkinerjaDatabase | null = null;
    try {
      const res = await fetch('/api/admin/backup/export', {
        headers: { ...getAuthHeaders() },
      });
      if (res.ok) {
        const data = (await res.json()) as { success?: boolean; db?: EkinerjaDatabase };
        if (data.success && data.db) {
          remoteDb = data.db;
        }
      }
    } catch {
      // Fall back to current local database snapshot
    }
    return mergeRemoteAndLocalForBackup(remoteDb, db);
  };

  const triggerJsonDownload = (payload: unknown, fileName: string) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportFullBackup = async () => {
    setBackupBusy(true);
    try {
      const mergedDb = await fetchCompleteMergedBackup();
      const todayIso = new Date().toISOString().slice(0, 10);
      triggerJsonDownload(mergedDb, `ekinerja-backup-semua-user-${todayIso}.json`);
      onNotify(
        `Cadangan lengkap berhasil diunduh (${mergedDb.users.length} user, ${mergedDb.realisasi.length} kegiatan, ${mergedDb.attachments.length} file lampiran).`,
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleExportSingleUserBackup = async () => {
    if (!selectedBackupUserId) {
      onNotify('Pilih akun pengguna terlebih dahulu.', true);
      return;
    }
    setBackupBusy(true);
    try {
      const mergedDb = await fetchCompleteMergedBackup();
      const scoped = buildScopedUserBackupPayload(mergedDb, selectedBackupUserId);
      const targetUser = scoped.users[0];
      const safeName = (targetUser?.Username || selectedBackupUserId).replace(/[^a-zA-Z0-9_-]/g, '_');
      const todayIso = new Date().toISOString().slice(0, 10);
      triggerJsonDownload(scoped, `ekinerja-backup-${safeName}-${todayIso}.json`);
      onNotify(
        `Cadangan akun ${targetUser?.Nama_Lengkap || safeName} berhasil diunduh (${scoped.rhk.length} RHK, ${scoped.realisasi.length} kegiatan, ${scoped.attachments.length} file).`,
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportAdminBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    try {
      const text = await file.text();
      const parsed = parseBackupJsonSafely(text);
      const localNormalized = importDatabaseBackup(parsed);
      let finalDb: EkinerjaDatabase = localNormalized;
      let serverMsg = '';
      try {
        const res = await fetch('/api/admin/backup/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ db: localNormalized }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          db?: EkinerjaDatabase;
          message?: string;
        };
        if (res.ok && data.success && data.db) {
          finalDb = importDatabaseBackup(data.db);
          serverMsg = data.message || '';
        }
      } catch {
        // Offline local fallback already normalized above
      }

      onRestoreDatabase(finalDb);
      onUsersSynced(finalDb.users);
      onOrdersSynced(finalDb.orders);
      onMessagesSynced(finalDb.messages);
      onNotify(
        serverMsg ||
          `Pemulihan cadangan berhasil (${finalDb.users.length} user, ${finalDb.attachments.length} lampiran file).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membaca berkas cadangan JSON.';
      onNotify(msg, true);
    } finally {
      setBackupBusy(false);
    }
  };

  const fetchAllAdminData = async () => {
    try {
      const [uRes, oRes, mRes] = await Promise.all([
        fetch('/api/admin/users', { headers: { ...getAuthHeaders() } }),
        fetch('/api/orders', { headers: { ...getAuthHeaders() } }),
        fetch('/api/messages', { headers: { ...getAuthHeaders() } }),
      ]);
      if (uRes.ok) {
        const uData = (await uRes.json()) as { success?: boolean; users?: UserProfile[] };
        if (uData.success && Array.isArray(uData.users)) onUsersSynced(uData.users);
      }
      if (oRes.ok) {
        const oData = (await oRes.json()) as { success?: boolean; orders?: OrderInvoice[] };
        if (oData.success && Array.isArray(oData.orders)) onOrdersSynced(oData.orders);
      }
      if (mRes.ok) {
        const mData = (await mRes.json()) as { success?: boolean; messages?: AdminMessage[] };
        if (mData.success && Array.isArray(mData.messages)) onMessagesSynced(mData.messages);
      }
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    void fetchAllAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          username: username.trim(),
          password,
          namaLengkap: namaLengkap.trim(),
          nip: nip.trim(),
          jabatan: jabatan.trim(),
          unitKerja: unitKerja.trim(),
          email: email.trim(),
          durationMonths,
          expiresAt: customExpiry || undefined,
          paketSewa,
          allowedMenus: allowedMenusDraft,
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        users?: UserProfile[];
        message?: string;
      };
      if (!res.ok || !data.success || !data.users) {
        onNotify(data.message || 'Gagal menambahkan akun pengguna.', true);
        return;
      }
      onUsersSynced(data.users);
      setUsername('');
      setPassword('');
      setNamaLengkap('');
      setNip('');
      setEmail('');
      setCustomExpiry('');
      setAllowedMenusDraft([...DEFAULT_PEGAWAI_MENUS]);
      onNotify('Akun sewa pengguna berhasil dibuat.');
    } catch {
      onNotify('Gagal terhubung ke server untuk membuat akun.', true);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleMenuSelection = (list: AppMenuKey[], key: AppMenuKey): AppMenuKey[] =>
    list.includes(key) ? list.filter((item) => item !== key) : [...list, key];

  const handlePatchUser = async (
    idUser: string,
    patch: Record<string, unknown>,
    successMsg: string,
  ): Promise<boolean> => {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(idUser)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as {
        success?: boolean;
        users?: UserProfile[];
        message?: string;
      };
      if (!res.ok || !data.success || !data.users) {
        onNotify(data.message || 'Gagal memperbarui akun.', true);
        return false;
      }
      onUsersSynced(data.users);
      onNotify(successMsg);
      return true;
    } catch {
      onNotify('Gagal menghubungi server.', true);
      return false;
    }
  };

  const handleDeleteUser = async (idUser: string, label: string) => {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(idUser)}`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders() },
      });
      const data = (await res.json()) as {
        success?: boolean;
        users?: UserProfile[];
        message?: string;
      };
      if (!res.ok || !data.success || !data.users) {
        onNotify(data.message || 'Akun tidak dapat dihapus.', true);
        return;
      }
      onUsersSynced(data.users);
      onNotify(`Akun ${label} berhasil dihapus.`);
    } catch {
      onNotify('Gagal menghapus akun.', true);
    }
  };

  const handleSaveOfficeContact = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...settings,
      OFFICE_CONTACT_NAME: officeName.trim(),
      OFFICE_CONTACT_PHONE: officePhone.trim(),
      OFFICE_CONTACT_EMAIL: officeEmail.trim(),
    });
    onNotify('Informasi kontak Office berhasil diperbarui.');
  };

  const handleSavePaymentInfo = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...settings,
      PAYMENT_BANK_NAME: payBankName.trim(),
      PAYMENT_ACCOUNT_NUMBER: payAccNumber.trim(),
      PAYMENT_ACCOUNT_HOLDER: payAccHolder.trim(),
      PAYMENT_EWALLET: payEwallet.trim(),
      PAYMENT_NOTES: payNotes.trim(),
      MONTHLY_PRICE_IDR: Math.max(1000, Math.round(Number(monthlyPriceIdr) || 50000)),
    });
    onNotify('Informasi pembayaran resmi dan tarif sewa bulanan berhasil disimpan.');
  };

  const handleVerifyMarkPaid = async (ord: OrderInvoice) => {
    setVerifyingOrderId(ord.ID_Order);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(ord.ID_Order)}/mark-paid`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders() },
      });
      const data = (await res.json()) as {
        success?: boolean;
        orders?: OrderInvoice[];
        users?: UserProfile[];
        message?: string;
      };
      if (!res.ok || !data.success || !data.orders) {
        onNotify(data.message || 'Gagal memverifikasi pelunasan.', true);
        return;
      }
      onOrdersSynced(data.orders);
      if (Array.isArray(data.users)) {
        onUsersSynced(data.users);
      }
      onNotify(
        `Invoice ${ord.Nomor_Invoice} berstatus LUNAS dan masa aktif ${ord.Nama_Pemesan} diperpanjang +${ord.Durasi_Bulan} bulan.`,
      );
    } catch {
      onNotify('Gagal terhubung ke server untuk memverifikasi pelunasan.', true);
    } finally {
      setVerifyingOrderId('');
    }
  };

  const handleReplyMessage = async (idPesan: string) => {
    const text = (replyDrafts[idPesan] || '').trim();
    if (!text) {
      onNotify('Isi balasan wajib ditulis terlebih dahulu.', true);
      return;
    }
    setReplyingId(idPesan);
    try {
      const res = await fetch(`/api/admin/messages/${encodeURIComponent(idPesan)}/reply`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ balasanAdmin: text }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        messages?: AdminMessage[];
        message?: string;
      };
      if (!res.ok || !data.success || !data.messages) {
        onNotify(data.message || 'Gagal mengirim balasan pesan.', true);
        return;
      }
      onMessagesSynced(data.messages);
      setReplyDrafts((prev) => ({ ...prev, [idPesan]: '' }));
      onNotify('Balasan pesan berhasil dikirim ke pengguna.');
    } catch {
      onNotify('Gagal terhubung ke server.', true);
    } finally {
      setReplyingId('');
    }
  };

  const managedPegawai = uniqueUsersList.filter((u) => u.Role !== 'Admin');
  const activeCount = managedPegawai.filter(
    (u) => checkAccountSubscriptionStatus(u).allowed,
  ).length;
  const expiredCount = managedPegawai.length - activeCount;
  const openBillsCount = orders.filter(
    (o) => o.Status_Pembayaran === 'Belum Dibayar' || o.Status_Pembayaran === 'Menunggu Verifikasi',
  ).length;
  const unrepliedCount = messages.filter((m) => m.Status_Pesan !== 'Dibalas').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            Panel Administrator Office &amp; Layanan
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Kelola akun penyewa bulanan, verifikasi tagihan &amp; invoice pemesanan, balas kotak pesan pengguna, serta atur rekening info pembayaran resmi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchAllAdminData()}
          className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer transition"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Muat Ulang Data Office</span>
        </button>
      </div>

      {/* Ringkasan Sewa */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-bold text-slate-500">Penyewa Aktif / Total</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-2">
            {activeCount} / {managedPegawai.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-bold text-slate-500">Kadaluarsa / Nonaktif</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 mt-2">
            {expiredCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-bold text-slate-500">Tagihan Perlu Diproses</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-blue-900 mt-2">
            {openBillsCount} Invoice
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-bold text-slate-500">Pesan Belum Dibalas</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-2">
            {unrepliedCount} Pesan
          </p>
        </div>
      </section>

      {/* Admin Sub-Tab Switcher */}
      <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-white border border-slate-200">
        <button
          type="button"
          onClick={() => setAdminSubTab('users')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
            adminSubTab === 'users'
              ? 'bg-blue-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Kelola Akun &amp; Sewa</span>
        </button>
        <button
          type="button"
          data-testid="admin-tab-billing"
          onClick={() => setAdminSubTab('billing')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
            adminSubTab === 'billing'
              ? 'bg-blue-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Tagihan &amp; Invoice ({orders.length})</span>
        </button>
        <button
          type="button"
          data-testid="admin-tab-messages"
          onClick={() => setAdminSubTab('messages')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
            adminSubTab === 'messages'
              ? 'bg-blue-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Inbox className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Kotak Pesan Pengguna ({messages.length})</span>
        </button>
        <button
          type="button"
          data-testid="admin-tab-payment-info"
          onClick={() => setAdminSubTab('payment_info')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
            adminSubTab === 'payment_info'
              ? 'bg-blue-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Info Pembayaran &amp; Tarif</span>
        </button>
        <button
          type="button"
          data-testid="admin-tab-backup"
          onClick={() => setAdminSubTab('backup')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
            adminSubTab === 'backup'
              ? 'bg-blue-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Archive className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Cadangan Data &amp; File</span>
        </button>
      </div>

      {adminSubTab === 'users' && (

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form Tambah Akun Sewa Baru + Kontak Office */}
        <div className="space-y-5">
          <form
            onSubmit={handleCreateUser}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <UserPlus className="w-4 h-4 text-blue-900" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Tambah Akun Penyewa Baru
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="admUser" className="block text-xs font-bold text-slate-700 mb-1">
                  Username Login
                </label>
                <input
                  id="admUser"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="misal: budi.santoso"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label htmlFor="admPass" className="block text-xs font-bold text-slate-700 mb-1">
                  Kata Sandi Awal
                </label>
                <input
                  id="admPass"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 karakter"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="admNama" className="block text-xs font-bold text-slate-700 mb-1">
                Nama Lengkap &amp; Gelar
              </label>
              <input
                id="admNama"
                type="text"
                required
                value={namaLengkap}
                onChange={(e) => setNamaLengkap(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="admNip" className="block text-xs font-bold text-slate-700 mb-1">
                  NIP
                </label>
                <input
                  id="admNip"
                  type="text"
                  value={nip}
                  onChange={(e) => setNip(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label htmlFor="admJabatan" className="block text-xs font-bold text-slate-700 mb-1">
                  Jabatan
                </label>
                <input
                  id="admJabatan"
                  type="text"
                  value={jabatan}
                  onChange={(e) => setJabatan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="admUnit" className="block text-xs font-bold text-slate-700 mb-1">
                Unit Kerja / Sekolah
              </label>
              <input
                id="admUnit"
                type="text"
                value={unitKerja}
                onChange={(e) => setUnitKerja(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="admPaket" className="block text-xs font-bold text-slate-700 mb-1">
                  Durasi Sewa
                </label>
                <select
                  id="admPaket"
                  value={durationMonths}
                  onChange={(e) => {
                    const m = Number(e.target.value);
                    setDurationMonths(m);
                    setPaketSewa(`Bulanan (${m} Bulan)`);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                >
                  <option value={1}>1 Bulan</option>
                  <option value={3}>3 Bulan</option>
                  <option value={6}>6 Bulan</option>
                  <option value={12}>12 Bulan</option>
                </select>
              </div>
              <div>
                <label htmlFor="admExpiry" className="block text-xs font-bold text-slate-700 mb-1">
                  Tgl Kadaluarsa (Opsional)
                </label>
                <input
                  id="admExpiry"
                  type="date"
                  value={customExpiry}
                  onChange={(e) => setCustomExpiry(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Menu yang Tampil di Akun ({allowedMenusDraft.length}/{MENU_PERMISSION_OPTIONS.length})
                </span>
                <div className="flex items-center gap-2 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setAllowedMenusDraft([...DEFAULT_PEGAWAI_MENUS])}
                    className="text-blue-900 hover:underline cursor-pointer"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllowedMenusDraft([])}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {MENU_PERMISSION_OPTIONS.map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      data-testid={`create-menu-perm-${opt.key}`}
                      checked={allowedMenusDraft.includes(opt.key)}
                      onChange={() =>
                        setAllowedMenusDraft((prev) => toggleMenuSelection(prev, opt.key))
                      }
                      className="mt-0.5 rounded"
                    />
                    <span className="font-semibold leading-snug">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white font-bold py-2.5 px-4 rounded-xl text-xs transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? 'Menyimpan...' : 'Buat Akun & Aktifkan Sewa'}</span>
            </button>
          </form>

          {/* Kontak Office */}
          <form
            onSubmit={handleSaveOfficeContact}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3.5"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">Kontak Layanan Office</h3>
            </div>
            <p className="text-xs text-slate-500">
              Ditampilkan kepada pengguna apabila masa sewa akun berakhir.
            </p>
            <div>
              <label htmlFor="offName" className="block text-xs font-bold text-slate-700 mb-1">
                Nama Office / Pengelola
              </label>
              <input
                id="offName"
                type="text"
                value={officeName}
                onChange={(e) => setOfficeName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="offPhone" className="block text-xs font-bold text-slate-700 mb-1">
                Nomor Telepon / WhatsApp Office
              </label>
              <input
                id="offPhone"
                type="text"
                value={officePhone}
                onChange={(e) => setOfficePhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="offEmail" className="block text-xs font-bold text-slate-700 mb-1">
                Email Office
              </label>
              <input
                id="offEmail"
                type="email"
                value={officeEmail}
                onChange={(e) => setOfficeEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer"
            >
              Simpan Kontak Office
            </button>
          </form>
        </div>

        {/* Daftar Akun Pengguna */}
        <div className="lg:col-span-2 space-y-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-900" aria-hidden="true" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Daftar Akun Terdaftar ({uniqueUsersList.length})
                </h3>
              </div>
              <span className="text-xs text-slate-500">
                Admin Aktif: {currentUser.Nama_Lengkap}
              </span>
            </div>

            <div className="space-y-3">
              {uniqueUsersList.map((u) => {
                const sub = checkAccountSubscriptionStatus(u);
                const isAdmin = u.Role === 'Admin';
                const effectiveMenus = getAllowedMenusForUser(u);
                return (
                  <article
                    key={u.ID_User}
                    data-testid={`admin-user-row-${u.Username}`}
                    className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/60"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-extrabold text-slate-900">
                            {u.Nama_Lengkap}
                          </h4>
                          <span className="text-xs font-mono text-slate-500">@{u.Username}</span>
                          {isAdmin ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-900 text-white text-[11px] font-bold">
                              Administrator Office
                            </span>
                          ) : sub.allowed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Aktif
                              {sub.daysRemaining !== null ? ` (${sub.daysRemaining} hari lagi)` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-bold">
                              <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                              {sub.expired ? 'Kadaluarsa (Data Aman)' : 'Nonaktif (Data Aman)'}
                            </span>
                          )}
                          {!isAdmin && (
                            <span
                              data-testid={`user-menu-count-${u.Username}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-900 text-[11px] font-bold"
                            >
                              Menu: {effectiveMenus.length}/{MENU_PERMISSION_OPTIONS.length}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          {u.Jabatan} · {u.Unit_Kerja} · NIP.{' '}
                          <span className="font-mono tabular-nums">{u.NIP}</span>
                        </p>
                        {!isAdmin && (
                          <div
                            data-testid={`user-active-menus-${u.Username}`}
                            className="flex flex-wrap items-center gap-1 mt-2"
                          >
                            {effectiveMenus.length === 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">
                                Semua Menu Dinonaktifkan
                              </span>
                            ) : (
                              MENU_PERMISSION_OPTIONS.filter((opt) =>
                                effectiveMenus.includes(opt.key),
                              ).map((opt) => (
                                <span
                                  key={opt.key}
                                  className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-semibold"
                                >
                                  {opt.label}
                                </span>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      {!isAdmin && (
                        <div className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                          Berlaku s/d:{' '}
                          <span className="font-bold">
                            {u.Expires_At ? formatTanggalIndoShort(u.Expires_At) : '-'}
                          </span>
                        </div>
                      )}
                    </div>

                    {!isAdmin && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchUser(
                              u.ID_User,
                              { extendMonths: 1, isActive: true },
                              `Masa aktif ${u.Nama_Lengkap} diperpanjang +1 Bulan.`,
                            )
                          }
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>+1 Bulan</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchUser(
                              u.ID_User,
                              { extendMonths: 3, isActive: true },
                              `Masa aktif ${u.Nama_Lengkap} diperpanjang +3 Bulan.`,
                            )
                          }
                          className="bg-blue-800 hover:bg-blue-900 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>+3 Bulan</span>
                        </button>

                        <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 bg-white border border-slate-300 rounded-lg px-2 py-1">
                          <span>Set Tgl:</span>
                          <input
                            type="date"
                            aria-label={`Atur tanggal kadaluarsa ${u.Username}`}
                            value={u.Expires_At || ''}
                            onChange={(e) =>
                              void handlePatchUser(
                                u.ID_User,
                                { expiresAt: e.target.value },
                                `Tanggal kadaluarsa ${u.Nama_Lengkap} diubah menjadi ${e.target.value}.`,
                              )
                            }
                            className="text-[11px] font-mono bg-transparent focus:outline-none"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchUser(
                              u.ID_User,
                              { isActive: u.Is_Active === false },
                              u.Is_Active === false
                                ? `Akun ${u.Nama_Lengkap} diaktifkan kembali.`
                                : `Akun ${u.Nama_Lengkap} dinonaktifkan (data tetap aman).`,
                            )
                          }
                          className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border flex items-center gap-1 cursor-pointer transition ${
                            u.Is_Active === false
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{u.Is_Active === false ? 'Aktifkan' : 'Nonaktifkan'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPasswordEditUserId(
                              passwordEditUserId === u.ID_User ? '' : u.ID_User,
                            );
                            setNewUserPassword('');
                          }}
                          className="bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition"
                        >
                          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Atur Sandi</span>
                        </button>

                        <button
                          type="button"
                          data-testid={`btn-edit-menus-${u.Username}`}
                          onClick={() => {
                            if (menuEditUserId === u.ID_User) {
                              setMenuEditUserId('');
                            } else {
                              setMenuEditUserId(u.ID_User);
                              setMenuDrafts(getAllowedMenusForUser(u));
                            }
                          }}
                          className={`border text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition ${
                            menuEditUserId === u.ID_User
                              ? 'bg-blue-900 border-blue-900 text-white'
                              : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Atur Menu</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteUser(u.ID_User, u.Nama_Lengkap)}
                          aria-label={`Hapus akun ${u.Nama_Lengkap}`}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    )}

                    {passwordEditUserId === u.ID_User && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <input
                          type="password"
                          minLength={6}
                          value={newUserPassword}
                          onChange={(e) => setNewUserPassword(e.target.value)}
                          placeholder="Kata sandi baru (min. 6 karakter)"
                          className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (newUserPassword.length < 6) {
                              onNotify('Kata sandi baru minimal 6 karakter.', true);
                              return;
                            }
                            void handlePatchUser(
                              u.ID_User,
                              { newPassword: newUserPassword },
                              `Kata sandi ${u.Nama_Lengkap} diperbarui.`,
                            );
                            setPasswordEditUserId('');
                            setNewUserPassword('');
                          }}
                          className="bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          Simpan Sandi
                        </button>
                      </div>
                    )}

                    {!isAdmin && menuEditUserId === u.ID_User && (
                      <div
                        data-testid={`menu-perm-editor-${u.Username}`}
                        className="rounded-xl bg-white border border-blue-200 p-3.5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                          <span className="text-xs font-extrabold text-slate-900">
                            Pilih Menu yang Tampil untuk {u.Nama_Lengkap} ({menuDrafts.length}/
                            {MENU_PERMISSION_OPTIONS.length})
                          </span>
                          <div className="flex items-center gap-3 text-[11px] font-bold">
                            <button
                              type="button"
                              onClick={() => setMenuDrafts([...DEFAULT_PEGAWAI_MENUS])}
                              className="text-blue-900 hover:underline cursor-pointer"
                            >
                              Pilih Semua
                            </button>
                            <button
                              type="button"
                              onClick={() => setMenuDrafts([])}
                              className="text-slate-500 hover:underline cursor-pointer"
                            >
                              Hapus Semua
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          {MENU_PERMISSION_OPTIONS.map((opt) => (
                            <label
                              key={opt.key}
                              className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-[11px] text-slate-800 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                data-testid={`edit-menu-perm-${u.Username}-${opt.key}`}
                                checked={menuDrafts.includes(opt.key)}
                                onChange={() =>
                                  setMenuDrafts((prev) => toggleMenuSelection(prev, opt.key))
                                }
                                className="mt-0.5 rounded"
                              />
                              <div>
                                <span className="font-bold block leading-tight">{opt.label}</span>
                                <span className="text-[10px] text-slate-500 leading-tight">
                                  {opt.description}
                                </span>
                              </div>
                            </label>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setMenuEditUserId('')}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            data-testid={`btn-save-menus-${u.Username}`}
                            onClick={async () => {
                              const ok = await handlePatchUser(
                                u.ID_User,
                                { allowedMenus: menuDrafts },
                                `Hak akses menu untuk ${u.Nama_Lengkap} disimpan (${menuDrafts.length} menu aktif).`,
                              );
                              if (ok) {
                                setMenuEditUserId('');
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            Simpan Menu Akun
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      )}

      {adminSubTab === 'billing' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-blue-900" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Daftar Tagihan &amp; Verifikasi Invoice Pemesanan ({orders.length})
              </h3>
            </div>
          </div>

          {!orders.length ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Belum ada invoice pemesanan dari pengguna.
            </p>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => (
                <article
                  key={ord.ID_Order}
                  data-testid={`admin-order-row-${ord.Nomor_Invoice}`}
                  className="rounded-2xl border border-slate-200 p-4 bg-slate-50/60 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-slate-900">
                          {ord.Nomor_Invoice}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                            ord.Status_Pembayaran === 'Lunas'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : ord.Status_Pembayaran === 'Menunggu Verifikasi'
                                ? 'bg-blue-50 border-blue-200 text-blue-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          {ord.Status_Pembayaran}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-800 mt-1">
                        {ord.Nama_Pemesan} (@{ord.Username}) · {ord.Paket_Sewa}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Order: {formatTanggalIndoShort(ord.Tanggal_Order)} · Jatuh Tempo:{' '}
                        {formatTanggalIndoShort(ord.Jatuh_Tempo)}
                        {ord.Metode_Bayar ? ` · Metode: ${ord.Metode_Bayar}` : ''}
                      </p>
                      {ord.Bukti_Catatan && (
                        <p className="text-[11px] text-slate-700 mt-1 bg-white border border-slate-200 rounded px-2 py-1">
                          Bukti/Catatan User: {ord.Bukti_Catatan}
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-base font-extrabold font-mono tabular-nums text-blue-900">
                        {formatRupiah(ord.Total_Tagihan)}
                      </p>
                      <p className="text-[11px] text-slate-500">+{ord.Durasi_Bulan} Bulan</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => exportInvoicePdf(ord, settings)}
                      className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Unduh Invoice PDF</span>
                    </button>
                    {ord.Status_Pembayaran !== 'Lunas' && ord.Status_Pembayaran !== 'Dibatalkan' && (
                      <button
                        type="button"
                        disabled={verifyingOrderId === ord.ID_Order}
                        data-testid={`btn-admin-verify-paid-${ord.Nomor_Invoice}`}
                        onClick={() => void handleVerifyMarkPaid(ord)}
                        className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white flex items-center gap-1 cursor-pointer ml-auto"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {verifyingOrderId === ord.ID_Order
                            ? 'Memverifikasi...'
                            : `Verifikasi Lunas & Perpanjang (+${ord.Durasi_Bulan} Bln)`}
                        </span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {adminSubTab === 'messages' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Inbox className="w-4 h-4 text-blue-900" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Kotak Pesan Masuk dari Pengguna ({messages.length})
              </h3>
            </div>
          </div>

          {!messages.length ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Belum ada pesan masuk dari pengguna.
            </p>
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => (
                <article
                  key={msg.ID_Pesan}
                  data-testid={`admin-message-row-${msg.ID_Pesan}`}
                  className="rounded-2xl border border-slate-200 p-4 bg-slate-50/60 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-extrabold text-slate-900">{msg.Subjek}</h4>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                          {msg.Kategori}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Pengirim: <strong>{msg.Nama_Pengirim}</strong> (@{msg.Username}) ·{' '}
                        {new Date(msg.Created_At).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded border ${
                        msg.Status_Pesan === 'Dibalas'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      {msg.Status_Pesan}
                    </span>
                  </div>

                  <p className="text-xs text-slate-800 bg-white border border-slate-200 rounded-xl p-3 leading-relaxed">
                    {msg.Isi_Pesan}
                  </p>

                  {msg.Balasan_Admin ? (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-1">
                      <p className="text-[11px] font-extrabold text-emerald-900 flex items-center gap-1">
                        <MailCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Dibalas oleh {msg.Dibalas_Oleh || 'Admin'}:</span>
                      </p>
                      <p className="text-xs text-emerald-950">{msg.Balasan_Admin}</p>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={replyDrafts[msg.ID_Pesan] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [msg.ID_Pesan]: e.target.value }))
                        }
                        placeholder="Tulis balasan resmi Admin Office..."
                        aria-label={`Balasan untuk ${msg.Subjek}`}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                      />
                      <button
                        type="button"
                        disabled={replyingId === msg.ID_Pesan}
                        onClick={() => void handleReplyMessage(msg.ID_Pesan)}
                        className="bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{replyingId === msg.ID_Pesan ? 'Mengirim...' : 'Kirim Balasan'}</span>
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {adminSubTab === 'payment_info' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSavePaymentInfo}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Landmark className="w-5 h-5 text-blue-900" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Pengaturan Info Pembayaran &amp; Tarif Sewa Bulanan
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="payBank" className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Bank Transfer
                </label>
                <input
                  id="payBank"
                  type="text"
                  required
                  value={payBankName}
                  onChange={(e) => setPayBankName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="payAccNo" className="block text-xs font-bold text-slate-700 mb-1">
                  Nomor Rekening
                </label>
                <input
                  id="payAccNo"
                  type="text"
                  required
                  value={payAccNumber}
                  onChange={(e) => setPayAccNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="payHolder" className="block text-xs font-bold text-slate-700 mb-1">
                  Atas Nama Rekening
                </label>
                <input
                  id="payHolder"
                  type="text"
                  required
                  value={payAccHolder}
                  onChange={(e) => setPayAccHolder(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="payRate" className="block text-xs font-bold text-slate-700 mb-1">
                  Tarif Sewa Dasar / Bulan (IDR)
                </label>
                <input
                  id="payRate"
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  value={monthlyPriceIdr}
                  onChange={(e) => setMonthlyPriceIdr(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="payEwallet" className="block text-xs font-bold text-slate-700 mb-1">
                QRIS / E-Wallet Resmi
              </label>
              <input
                id="payEwallet"
                type="text"
                value={payEwallet}
                onChange={(e) => setPayEwallet(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="payNotes" className="block text-xs font-bold text-slate-700 mb-1">
                Catatan Instruksi Pembayaran
              </label>
              <textarea
                id="payNotes"
                rows={3}
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>

            <button
              type="submit"
              data-testid="btn-save-payment-info"
              className="w-full bg-blue-900 hover:bg-blue-800 text-white font-bold py-2.5 px-4 rounded-xl text-xs cursor-pointer transition"
            >
              Simpan Info Pembayaran &amp; Tarif
            </button>
          </form>

          <form
            onSubmit={handleSaveOfficeContact}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="w-5 h-5 text-emerald-700" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">Kontak Layanan Office</h3>
            </div>
            <div>
              <label htmlFor="offName2" className="block text-xs font-bold text-slate-700 mb-1">
                Nama Office / Pengelola
              </label>
              <input
                id="offName2"
                type="text"
                value={officeName}
                onChange={(e) => setOfficeName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="offPhone2" className="block text-xs font-bold text-slate-700 mb-1">
                Nomor Telepon / WhatsApp Office
              </label>
              <input
                id="offPhone2"
                type="text"
                value={officePhone}
                onChange={(e) => setOfficePhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="offEmail2" className="block text-xs font-bold text-slate-700 mb-1">
                Email Office
              </label>
              <input
                id="offEmail2"
                type="email"
                value={officeEmail}
                onChange={(e) => setOfficeEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl text-xs cursor-pointer transition"
            >
              Simpan Kontak Office
            </button>
          </form>
        </section>
      )}

      {adminSubTab === 'backup' && (
        <section className="space-y-6" data-testid="admin-backup-panel">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start gap-2.5 border-b border-slate-100 pb-3">
              <Archive className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Cadangan Lengkap Seluruh Data &amp; File Pengguna (Admin Vault)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Amankan seluruh akun pengguna, Kop Surat &amp; logo pribadi per user, tautan Google Drive, RHK, realisasi beserta foto geotag, file lampiran dokumen (PDF/Word/Excel/Gambar), arsip final, invoice, dan kotak pesan agar Admin selalu memiliki file arsip utuh apabila data sewaktu-waktu hilang.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold text-slate-500">Total Akun</p>
                <p className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                  {uniqueUsersList.length}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold text-slate-500">Master RHK</p>
                <p className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                  {db.rhk.length}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold text-slate-500">Kegiatan &amp; Foto</p>
                <p className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                  {db.realisasi.length}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold text-slate-500">File Lampiran</p>
                <p className="text-lg font-extrabold font-mono tabular-nums text-blue-900 mt-1">
                  {db.attachments.length}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold text-slate-500">Arsip Final</p>
                <p className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                  {db.finalizedReports.length}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold text-slate-500">Invoice &amp; Pesan</p>
                <p className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
                  {orders.length + messages.length}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Export Full Backup */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center">
                  <FileJson className="w-5 h-5" aria-hidden="true" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Unduh Cadangan Lengkap Semua User (.json)
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Menggabungkan seluruh data dari server/Supabase dan penyimpanan lokal ke dalam satu file arsip lengkap termasuk Kop Surat per user, foto geotag, dan lampiran file.
                </p>
              </div>

              <button
                type="button"
                disabled={backupBusy}
                data-testid="btn-admin-export-full-backup"
                onClick={() => void handleExportFullBackup()}
                className="w-full bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{backupBusy ? 'Menyiapkan File...' : 'Unduh Backup Semua User & File'}</span>
              </button>
            </div>

            {/* Export Per-User Backup */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
                  <Users className="w-5 h-5" aria-hidden="true" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Unduh Cadangan Per User Tertentu (.json)
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Ekspor arsip khusus milik satu pegawai saja beserta Kop Surat, RHK, kegiatan, dan seluruh lampiran filenya.
                </p>

                <div>
                  <label
                    htmlFor="backupUserSelect"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    Pilih Akun Pengguna
                  </label>
                  <select
                    id="backupUserSelect"
                    data-testid="select-backup-user"
                    value={selectedBackupUserId}
                    onChange={(e) => setSelectedBackupUserId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                  >
                    {uniqueUsersList.map((u) => (
                      <option key={u.ID_User} value={u.ID_User}>
                        {u.Nama_Lengkap} (@{u.Username}) — {u.Role}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={backupBusy || !selectedBackupUserId}
                data-testid="btn-admin-export-user-backup"
                onClick={() => void handleExportSingleUserBackup()}
                className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Unduh Cadangan Akun Terpilih</span>
              </button>
            </div>

            {/* Restore Backup */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center">
                  <HardDriveUpload className="w-5 h-5" aria-hidden="true" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Pulihkan / Impor Berkas Cadangan (.json)
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Unggah kembali file cadangan <code className="font-mono">.json</code> untuk memulihkan seluruh akun pengguna, file lampiran, foto, RHK, dan pengaturan ke server &amp; Supabase.
                </p>
              </div>

              <label className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition text-center">
                <HardDriveUpload className="w-4 h-4" aria-hidden="true" />
                <span>{backupBusy ? 'Memulihkan...' : 'Pilih & Pulihkan File Cadangan'}</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  disabled={backupBusy}
                  data-testid="input-admin-restore-backup"
                  onChange={(e) => void handleImportAdminBackup(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
