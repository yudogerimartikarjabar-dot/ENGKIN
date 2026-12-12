import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardEdit,
  Database,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Printer,
  Receipt,
  Settings,
  ShieldCheck,
  Target,
} from 'lucide-react';
import {
  AdminMessage,
  AnalyzedAttachment,
  AppTab,
  EkinerjaDatabase,
  FinalizedReportRecord,
  GoogleDriveTarget,
  InstansiSettings,
  MasterRHK,
  OrderInvoice,
  RealisasiKinerja,
  UserProfile,
} from './types/ekinerja';
import {
  addAttachment,
  addFinalizedReport,
  addRealisasi,
  attachExcelToRhk,
  getAuthHeaders,
  getAuthToken,
  importRhkBatch,
  loadDatabase,
  loadRemoteDatabaseIfConfigured,
  removeAttachment,
  removeRealisasi,
  removeRhk,
  resetDatabaseToSeed,
  saveDatabaseLocalOnly,
  setAuthToken,
  subscribeSupabaseSyncEvents,
  syncMessagesList,
  syncOrdersList,
  syncUsersList,
  updateAttachment,
  updateInstansiSettings,
  updateRealisasi,
  updateRhkText,
  updateUserProfile,
  upsertRhk,
} from './services/ekinerjaStorage';
import {
  buildMergedSettingsDriveLinks,
  canAccessMenu,
  formatTanggalIndoShort,
  getFirstAllowedTab,
} from './utils/ekinerjaLogic';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { RhkView } from './components/RhkView';
import { InputKinerjaView } from './components/InputKinerjaView';
import { LaporanView } from './components/LaporanView';
import { LayananBillingView } from './components/LayananBillingView';
import { SupabaseConfigView } from './components/SupabaseConfigView';
import { PengaturanView } from './components/PengaturanView';
import { AdminPanelView } from './components/AdminPanelView';
import { SelectedRecommendationPayload } from './components/UnrealizedRhkAlertPanel';

interface ToastState {
  message: string;
  isError: boolean;
}

const BASE_NAV_ITEMS: { id: AppTab; label: string; mobileLabel: string; icon: React.ReactNode }[] = [
  {
    id: 'dashboard',
    label: 'Dashboard Ringkasan',
    mobileLabel: 'Beranda',
    icon: <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'rhk',
    label: 'Master RHK & Target',
    mobileLabel: 'RHK',
    icon: <Target className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'input',
    label: 'Input Kinerja',
    mobileLabel: 'Input',
    icon: <ClipboardEdit className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'laporan',
    label: 'Pusat Laporan & PDF',
    mobileLabel: 'Laporan',
    icon: <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'layanan',
    label: 'Pesan & Tagihan',
    mobileLabel: 'Tagihan',
    icon: <Receipt className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'supabase',
    label: 'Database Supabase',
    mobileLabel: 'Supabase',
    icon: <Database className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'pengaturan',
    label: 'Profil & Kop Surat',
    mobileLabel: 'Profil',
    icon: <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />,
  },
];

function getInitials(name: string): string {
  if (!name) return 'PG';
  return name
    .split(' ')
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
}

export default function App() {
  const [db, setDb] = useState<EkinerjaDatabase>(() => loadDatabase());
  const [authUser, setAuthUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [prefillDraft, setPrefillDraft] = useState<SelectedRecommendationPayload | null>(null);
  const [editingRealisasi, setEditingRealisasi] = useState<RealisasiKinerja | null>(null);
  const [editReturnTab, setEditReturnTab] = useState<AppTab>('dashboard');

  const currentUser =
    (authUser && db.users.find((u) => u.ID_User === authUser.ID_User)) || authUser;

  useEffect(() => {
    if (!currentUser) return;
    if (!canAccessMenu(currentUser, activeTab)) {
      setActiveTab(getFirstAllowedTab(currentUser));
    }
  }, [currentUser, activeTab]);

  const hydrateBillingAndMessages = async () => {
    if (!getAuthToken()) return;
    try {
      const [oRes, mRes] = await Promise.all([
        fetch('/api/orders', { headers: { ...getAuthHeaders() } }),
        fetch('/api/messages', { headers: { ...getAuthHeaders() } }),
      ]);
      if (oRes.ok) {
        const oData = (await oRes.json()) as { success?: boolean; orders?: OrderInvoice[] };
        if (oData.success && Array.isArray(oData.orders)) {
          setDb(syncOrdersList(oData.orders));
        }
      }
      if (mRes.ok) {
        const mData = (await mRes.json()) as { success?: boolean; messages?: AdminMessage[] };
        if (mData.success && Array.isArray(mData.messages)) {
          setDb(syncMessagesList(mData.messages));
        }
      }
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    if (!authUser || !getAuthToken()) return;
    let active = true;
    let warnedRlsOnce = false;

    const unsubscribe = subscribeSupabaseSyncEvents((ev) => {
      if (!active) return;
      if (ev.status === 'synced') {
        setDb((prev) =>
          saveDatabaseLocalOnly({
            ...prev,
            settings: {
              ...prev.settings,
              SUPABASE_LAST_SYNC_AT: ev.syncedAt,
            },
          }),
        );
      } else if (ev.status === 'rls_blocked' && !warnedRlsOnce) {
        warnedRlsOnce = true;
        showToast(ev.warning, true);
      }
    });

    const hydrateAll = async () => {
      const remoteDb = await loadRemoteDatabaseIfConfigured();
      if (active && remoteDb) {
        setDb(remoteDb);
      }
      if (active) {
        await hydrateBillingAndMessages();
      }
    };

    void hydrateAll();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [authUser?.ID_User]);

  const showToast = (message: string, isError = false) => {
    setToast({ message, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3800);
  };

  const handleLoginSuccess = (user: UserProfile, token: string) => {
    setAuthToken(token);
    setDb(updateUserProfile(user, true));
    setAuthUser(user);
    setEditingRealisasi(null);
    setActiveTab(getFirstAllowedTab(user));
    showToast(`Selamat datang, ${user.Nama_Lengkap}.`);
  };

  const handleBootstrapAdminSuccess = (user: UserProfile, token: string) => {
    setAuthToken(token);
    setDb(updateUserProfile(user, true));
    setAuthUser(user);
    setEditingRealisasi(null);
    setActiveTab('admin');
    showToast('Akun Administrator Office berhasil diaktifkan.');
  };

  const handleLogout = () => {
    setAuthToken(null);
    setAuthUser(null);
    setEditingRealisasi(null);
    setActiveTab('dashboard');
    setToast(null);
  };

  const handleRefresh = async () => {
    setDb(loadDatabase());
    const token = getAuthToken();
    if (token && authUser) {
      try {
        const res = await fetch('/api/auth/me', { headers: { ...getAuthHeaders() } });
        if (res.status === 401 || res.status === 403) {
          handleLogout();
          showToast('Sesi berakhir atau masa aktif akun telah habis. Silakan masuk kembali.', true);
          return;
        }
      } catch {
        // ignore transient network check
      }
      const remoteDb = await loadRemoteDatabaseIfConfigured();
      if (remoteDb) setDb(remoteDb);
      await hydrateBillingAndMessages();
    }
    showToast('Data berhasil disegarkan.');
  };

  const handleSaveRhk = (payload: Omit<MasterRHK, 'ID_RHK'> & { ID_RHK?: string }) => {
    setDb(upsertRhk(payload));
  };

  const handleUpdateRhkText = (idRhk: string, rencanaHasilKerja: string) => {
    setDb(updateRhkText(idRhk, rencanaHasilKerja));
  };

  const handleDeleteRhk = (idRhk: string) => {
    setDb(removeRhk(idRhk));
  };

  const handleImportRhk = (
    entries: Omit<MasterRHK, 'ID_RHK'>[],
  ): { addedCount: number; updatedCount: number } => {
    if (!currentUser) return { addedCount: 0, updatedCount: 0 };
    const result = importRhkBatch(currentUser.ID_User, entries);
    setDb(result.db);
    return { addedCount: result.addedCount, updatedCount: result.updatedCount };
  };

  const handleAttachExcel = (idRhk: string, analisisJson: string) => {
    setDb(attachExcelToRhk(idRhk, analisisJson));
  };

  const handleSaveRealisasi = (
    payload: Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'>,
  ) => {
    setDb(addRealisasi(payload));
    setActiveTab(canAccessMenu(currentUser, 'dashboard') ? 'dashboard' : getFirstAllowedTab(currentUser));
  };

  const handleUpdateRealisasi = (idLaporan: string, patch: Partial<RealisasiKinerja>) => {
    setDb(updateRealisasi(idLaporan, patch));
  };

  const handleStartEditRealisasi = (item: RealisasiKinerja) => {
    if (!canAccessMenu(currentUser, 'input')) {
      showToast('Menu Input Kinerja belum diaktifkan untuk akun Anda.', true);
      return;
    }
    setEditReturnTab(activeTab === 'laporan' ? 'laporan' : 'dashboard');
    setEditingRealisasi(item);
    setActiveTab('input');
  };

  const handleUpdateRealisasiFromInput = (
    idLaporan: string,
    patch: Partial<RealisasiKinerja>,
  ) => {
    setDb(updateRealisasi(idLaporan, patch));
    setEditingRealisasi(null);
    const returnTarget = canAccessMenu(currentUser, editReturnTab)
      ? editReturnTab
      : getFirstAllowedTab(currentUser);
    setActiveTab(returnTarget);
    showToast('Perubahan laporan kegiatan berhasil disimpan.');
  };

  const handleCancelEditRealisasi = () => {
    setEditingRealisasi(null);
    const returnTarget = canAccessMenu(currentUser, editReturnTab)
      ? editReturnTab
      : getFirstAllowedTab(currentUser);
    setActiveTab(returnTarget);
  };

  const handleDeleteRealisasi = (idLaporan: string) => {
    setDb(removeRealisasi(idLaporan));
    showToast('Kegiatan berhasil dihapus.');
  };

  const handleAddAttachment = (attachment: AnalyzedAttachment) => {
    setDb(addAttachment(attachment));
  };

  const handleUpdateAttachment = (idLampiran: string, patch: Partial<AnalyzedAttachment>) => {
    setDb(updateAttachment(idLampiran, patch));
  };

  const handleRemoveAttachment = (idLampiran: string) => {
    setDb(removeAttachment(idLampiran));
  };

  const handleSaveFinalizedReport = (record: FinalizedReportRecord) => {
    setDb(addFinalizedReport(record));
  };

  const handleSaveProfile = (payload: UserProfile) => {
    setDb(updateUserProfile(payload));
    setAuthUser(payload);
  };

  const handleSaveSettings = (nextSettings: InstansiSettings) => {
    setDb(updateInstansiSettings(nextSettings));
  };

  const handleSaveSettingsLocalOnly = (nextSettings: InstansiSettings) => {
    setDb(updateInstansiSettings(nextSettings, true));
  };

  const handleSaveUserDriveConfig = (
    nextLinks: GoogleDriveTarget[],
    nextActiveId: string,
  ) => {
    if (!currentUser) return;
    const stampedLinks = nextLinks.map((d) => ({
      ...d,
      ownerUserId: d.ownerUserId || currentUser.ID_User,
    }));
    const updatedUser: UserProfile = {
      ...currentUser,
      Google_Drive_Links: stampedLinks,
      Active_Drive_Id: nextActiveId,
    };
    updateUserProfile(updatedUser);
    setAuthUser(updatedUser);

    const mergedGlobalLinks = buildMergedSettingsDriveLinks(
      currentUser.ID_User,
      stampedLinks,
      db.settings.GOOGLE_DRIVE_LINKS || [],
      currentUser.Role === 'Admin',
    );
    setDb(
      updateInstansiSettings({
        ...db.settings,
        GOOGLE_DRIVE_LINKS: mergedGlobalLinks,
        ACTIVE_DRIVE_ID:
          currentUser.Role === 'Admin' ? nextActiveId : db.settings.ACTIVE_DRIVE_ID || '',
      }),
    );
  };

  const handleApplyRecommendation = (payload: SelectedRecommendationPayload) => {
    if (!canAccessMenu(currentUser, 'input')) {
      showToast('Menu Input Kinerja belum diaktifkan untuk akun Anda.', true);
      return;
    }
    setEditingRealisasi(null);
    setPrefillDraft(payload);
    setActiveTab('input');
    showToast('Rekomendasi kegiatan keasramaan diterapkan ke formulir input kinerja.');
  };

  const handleUsersSynced = (users: UserProfile[]) => {
    setDb(syncUsersList(users));
  };

  const handleOrdersSynced = (orders: OrderInvoice[]) => {
    setDb(syncOrdersList(orders));
  };

  const handleMessagesSynced = (messages: AdminMessage[]) => {
    setDb(syncMessagesList(messages));
  };

  const handleResetDemo = () => {
    setDb(resetDatabaseToSeed());
  };

  if (!currentUser) {
    return (
      <>
        <LoginScreen
          settings={db.settings}
          onLoginSuccess={handleLoginSuccess}
          onBootstrapAdminSuccess={handleBootstrapAdminSuccess}
        />
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-2.5 max-w-sm"
          >
            {toast.isError ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <span>{toast.message}</span>
          </div>
        )}
      </>
    );
  }

  const filteredBaseNav = BASE_NAV_ITEMS.filter((item) =>
    canAccessMenu(currentUser, item.id),
  );
  const navItems =
    currentUser.Role === 'Admin'
      ? [
          ...filteredBaseNav,
          {
            id: 'admin' as AppTab,
            label: 'Kelola Akun & Sewa',
            mobileLabel: 'Admin',
            icon: <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />,
          },
        ]
      : filteredBaseNav;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F4F7FB]">
      {/* Sidebar Desktop */}
      <aside className="hidden md:flex md:w-68 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200 z-30 no-print">
        <div className="p-5 flex items-center gap-3 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-extrabold text-slate-900 text-sm tracking-tight truncate">
              E-Kinerja Digital
            </h1>
            <p className="text-xs text-slate-500 font-medium truncate">
              {currentUser.Jabatan || 'Portal SKP'}
            </p>
          </div>
        </div>

        <nav aria-label="Menu navigasi utama" className="flex-1 p-3.5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="w-9 h-9 rounded-lg bg-blue-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
              {getInitials(currentUser.Nama_Lengkap)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {currentUser.Nama_Lengkap}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 truncate">
                {currentUser.Role === 'Admin'
                  ? 'Administrator Office'
                  : currentUser.Expires_At
                    ? `Aktif s/d ${formatTanggalIndoShort(currentUser.Expires_At)}`
                    : `NIP. ${currentUser.NIP}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 px-3 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Keluar Akun</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 md:pl-68 pb-20 md:pb-10 flex flex-col min-w-0">
        {/* Top Bar Mobile */}
        <header className="md:hidden bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="text-sm font-extrabold text-slate-900 block leading-tight truncate">
                E-Kinerja Digital
              </span>
              <span className="text-[11px] text-slate-500 block truncate">
                {currentUser.Nama_Lengkap}
                {currentUser.Expires_At
                  ? ` · s/d ${formatTanggalIndoShort(currentUser.Expires_At)}`
                  : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar akun"
            className="p-2 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <main className="max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex-1">
          {activeTab === 'dashboard' && canAccessMenu(currentUser, 'dashboard') && (
            <DashboardView
              currentUser={currentUser}
              rhkList={db.rhk}
              realisasiList={db.realisasi}
              onSwitchTab={setActiveTab}
              onRefresh={() => void handleRefresh()}
              onEditRealisasi={handleStartEditRealisasi}
              onDeleteRealisasi={handleDeleteRealisasi}
              onApplyRecommendation={handleApplyRecommendation}
            />
          )}

          {activeTab === 'rhk' && canAccessMenu(currentUser, 'rhk') && (
            <RhkView
              currentUser={currentUser}
              rhkList={db.rhk}
              realisasiList={db.realisasi}
              attachments={db.attachments}
              onSaveRhk={handleSaveRhk}
              onImportRhk={handleImportRhk}
              onDeleteRhk={handleDeleteRhk}
              onAttachExcel={handleAttachExcel}
              onAddAttachment={handleAddAttachment}
              onRemoveAttachment={handleRemoveAttachment}
              onNotify={showToast}
            />
          )}

          {activeTab === 'input' && canAccessMenu(currentUser, 'input') && (
            <InputKinerjaView
              currentUser={currentUser}
              rhkList={db.rhk}
              realisasiList={db.realisasi}
              settings={db.settings}
              prefillDraft={prefillDraft}
              editingRealisasi={editingRealisasi}
              onConsumePrefill={() => setPrefillDraft(null)}
              onCancelEdit={handleCancelEditRealisasi}
              onSaveSettings={handleSaveSettings}
              onSaveRealisasi={handleSaveRealisasi}
              onUpdateRealisasi={handleUpdateRealisasiFromInput}
              onNotify={showToast}
            />
          )}

          {activeTab === 'laporan' && canAccessMenu(currentUser, 'laporan') && (
            <LaporanView
              currentUser={currentUser}
              rhkList={db.rhk}
              realisasiList={db.realisasi}
              attachments={db.attachments}
              finalizedReports={db.finalizedReports}
              settings={db.settings}
              onSaveSettings={handleSaveSettings}
              onSaveUserDriveConfig={handleSaveUserDriveConfig}
              onSaveProfile={handleSaveProfile}
              onUpdateRhkText={handleUpdateRhkText}
              onUpdateRealisasi={handleUpdateRealisasi}
              onEditRealisasi={handleStartEditRealisasi}
              onAddAttachment={handleAddAttachment}
              onUpdateAttachment={handleUpdateAttachment}
              onRemoveAttachment={handleRemoveAttachment}
              onSaveFinalizedReport={handleSaveFinalizedReport}
              onSwitchTab={setActiveTab}
              onNotify={showToast}
            />
          )}

          {activeTab === 'layanan' && canAccessMenu(currentUser, 'layanan') && (
            <LayananBillingView
              currentUser={currentUser}
              orders={db.orders}
              messages={db.messages}
              settings={db.settings}
              onOrdersSynced={handleOrdersSynced}
              onMessagesSynced={handleMessagesSynced}
              onNotify={showToast}
            />
          )}

          {activeTab === 'supabase' && canAccessMenu(currentUser, 'supabase') && (
            <SupabaseConfigView
              currentUser={currentUser}
              db={db}
              onReplaceDatabase={setDb}
              onSaveSettings={handleSaveSettings}
              onSaveSettingsLocalOnly={handleSaveSettingsLocalOnly}
              onNotify={showToast}
            />
          )}

          {activeTab === 'pengaturan' && canAccessMenu(currentUser, 'pengaturan') && (
            <PengaturanView
              currentUser={currentUser}
              settings={db.settings}
              onSaveProfile={handleSaveProfile}
              onSaveSettings={handleSaveSettings}
              onSaveUserDriveConfig={handleSaveUserDriveConfig}
              onResetDemo={handleResetDemo}
              onNotify={showToast}
            />
          )}

          {activeTab === 'admin' && currentUser.Role === 'Admin' && (
            <AdminPanelView
              currentUser={currentUser}
              usersList={db.users}
              orders={db.orders}
              messages={db.messages}
              settings={db.settings}
              onUsersSynced={handleUsersSynced}
              onOrdersSynced={handleOrdersSynced}
              onMessagesSynced={handleMessagesSynced}
              onSaveSettings={handleSaveSettings}
              onNotify={showToast}
            />
          )}
        </main>
      </div>

      {/* Bottom Navigation Mobile */}
      <nav
        aria-label="Navigasi bawah seluler"
        className={`md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-30 ${
          navItems.length > 6
            ? 'flex overflow-x-auto'
            : navItems.length === 6
              ? 'grid grid-cols-6'
              : 'grid grid-cols-5'
        } py-1.5 px-1 text-[10px] font-semibold text-slate-600 no-print`}
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg cursor-pointer transition ${
                navItems.length > 6 ? 'min-w-[60px] flex-1' : ''
              } ${isActive ? 'text-blue-900 font-bold' : 'text-slate-500'}`}
            >
              <span
                className={`p-1 rounded-lg ${isActive ? 'bg-blue-50 text-blue-900' : ''}`}
              >
                {item.icon}
              </span>
              <span className="truncate max-w-full">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-2.5 max-w-sm no-print"
        >
          {toast.isError ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
