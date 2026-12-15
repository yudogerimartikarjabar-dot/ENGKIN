import {
  AdminMessage,
  AnalyzedAttachment,
  EkinerjaDatabase,
  FinalizedReportRecord,
  InstansiSettings,
  MasterRHK,
  OrderInvoice,
  RealisasiKinerja,
  UserProfile,
} from '../types/ekinerja';
import { INITIAL_EKINERJA_DB } from '../utils/seedData';
import {
  buildRealisasiPhotoFields,
  getRealisasiPhotos,
  mergeImportedRhkList,
  mergeServerUserPreservingPending,
  type PendingProfileSyncPayload,
} from '../utils/ekinerjaLogic';

const DB_STORAGE_KEY = 'ekinerja_digital_saas_db_v3';
const LEGACY_DB_STORAGE_KEY = 'ekinerja_digital_personal_db_v2';
const PENDING_PROFILE_SYNC_KEY = 'ekinerja_pending_profile_sync_v1';
const PENDING_DB_SYNC_KEY = 'ekinerja_pending_db_sync_v1';

// Kept strictly in memory (never localStorage/sessionStorage) per security guidelines
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function getAuthHeaders(): Record<string, string> {
  return inMemoryAuthToken ? { Authorization: `Bearer ${inMemoryAuthToken}` } : {};
}

function normalizeSettings(settings?: Partial<InstansiSettings>): InstansiSettings {
  return {
    ...INITIAL_EKINERJA_DB.settings,
    ...settings,
    PAPER_SIZE: settings?.PAPER_SIZE || 'A4',
    PAPER_ORIENTATION: settings?.PAPER_ORIENTATION || 'portrait',
    PAPER_MARGIN_MM:
      typeof settings?.PAPER_MARGIN_MM === 'number' && settings.PAPER_MARGIN_MM >= 5
        ? settings.PAPER_MARGIN_MM
        : 15,
    OFFICE_CONTACT_NAME:
      settings?.OFFICE_CONTACT_NAME || INITIAL_EKINERJA_DB.settings.OFFICE_CONTACT_NAME,
    OFFICE_CONTACT_PHONE:
      settings?.OFFICE_CONTACT_PHONE || INITIAL_EKINERJA_DB.settings.OFFICE_CONTACT_PHONE,
    OFFICE_CONTACT_EMAIL:
      settings?.OFFICE_CONTACT_EMAIL || INITIAL_EKINERJA_DB.settings.OFFICE_CONTACT_EMAIL,
    PAYMENT_BANK_NAME:
      settings?.PAYMENT_BANK_NAME || INITIAL_EKINERJA_DB.settings.PAYMENT_BANK_NAME,
    PAYMENT_ACCOUNT_NUMBER:
      settings?.PAYMENT_ACCOUNT_NUMBER || INITIAL_EKINERJA_DB.settings.PAYMENT_ACCOUNT_NUMBER,
    PAYMENT_ACCOUNT_HOLDER:
      settings?.PAYMENT_ACCOUNT_HOLDER || INITIAL_EKINERJA_DB.settings.PAYMENT_ACCOUNT_HOLDER,
    PAYMENT_EWALLET:
      settings?.PAYMENT_EWALLET || INITIAL_EKINERJA_DB.settings.PAYMENT_EWALLET,
    PAYMENT_NOTES:
      settings?.PAYMENT_NOTES || INITIAL_EKINERJA_DB.settings.PAYMENT_NOTES,
    MONTHLY_PRICE_IDR:
      typeof settings?.MONTHLY_PRICE_IDR === 'number' && settings.MONTHLY_PRICE_IDR >= 1000
        ? settings.MONTHLY_PRICE_IDR
        : INITIAL_EKINERJA_DB.settings.MONTHLY_PRICE_IDR,
    SUPABASE_AUTO_SYNC: settings?.SUPABASE_AUTO_SYNC ?? true,
    SUPABASE_LAST_SYNC_AT: settings?.SUPABASE_LAST_SYNC_AT || '',
    GEOTAG_LOGO_BASE64: settings?.GEOTAG_LOGO_BASE64 || '',
    GEOTAG_LABEL: settings?.GEOTAG_LABEL || INITIAL_EKINERJA_DB.settings.GEOTAG_LABEL,
    GEOTAG_POSITION: settings?.GEOTAG_POSITION || 'bottom-left',
    GEOTAG_SHOW_LOGO: settings?.GEOTAG_SHOW_LOGO ?? true,
    GEOTAG_SHOW_COORDS: settings?.GEOTAG_SHOW_COORDS ?? true,
    GEOTAG_SHOW_TIMESTAMP: settings?.GEOTAG_SHOW_TIMESTAMP ?? true,
    GOOGLE_DRIVE_LINKS: Array.isArray(settings?.GOOGLE_DRIVE_LINKS)
      ? settings.GOOGLE_DRIVE_LINKS
      : INITIAL_EKINERJA_DB.settings.GOOGLE_DRIVE_LINKS,
    ACTIVE_DRIVE_ID:
      settings?.ACTIVE_DRIVE_ID !== undefined
        ? settings.ACTIVE_DRIVE_ID
        : (Array.isArray(settings?.GOOGLE_DRIVE_LINKS) && settings.GOOGLE_DRIVE_LINKS[0]?.id) ||
          INITIAL_EKINERJA_DB.settings.ACTIVE_DRIVE_ID,
  };
}

function dedupeById<T>(items: T[], getId: (item: T) => string | undefined): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    const id = getId(item);
    if (id) map.set(id, item);
  }
  return Array.from(map.values());
}

export function normalizeDatabase(raw?: Partial<EkinerjaDatabase> | null): EkinerjaDatabase {
  const base = structuredClone(INITIAL_EKINERJA_DB);
  if (!raw) return base;
  return {
    users:
      Array.isArray(raw.users) && raw.users.length
        ? dedupeById(raw.users, (u) => u.ID_User)
        : base.users,
    rhk: Array.isArray(raw.rhk) ? dedupeById(raw.rhk, (r) => r.ID_RHK) : base.rhk,
    realisasi: Array.isArray(raw.realisasi)
      ? dedupeById(raw.realisasi, (l) => l.ID_Laporan).map((item, idx) => {
          const photos = getRealisasiPhotos(item);
          return {
            ...item,
            Foto_Base64_Atau_URL: photos[0] || item.Foto_Base64_Atau_URL || '',
            Foto_List: photos,
            Urutan: item.Urutan ?? idx + 1,
          };
        })
      : base.realisasi,
    attachments: Array.isArray(raw.attachments)
      ? dedupeById(raw.attachments, (a) => a.ID_Lampiran)
      : [],
    finalizedReports: Array.isArray(raw.finalizedReports)
      ? dedupeById(raw.finalizedReports, (f) => f.ID_Final)
      : [],
    orders: Array.isArray(raw.orders) ? dedupeById(raw.orders, (o) => o.ID_Order) : base.orders,
    messages: Array.isArray(raw.messages)
      ? dedupeById(raw.messages, (m) => m.ID_Pesan)
      : [],
    settings: normalizeSettings(raw.settings),
  };
}

export function loadDatabase(): EkinerjaDatabase {
  try {
    const raw =
      localStorage.getItem(DB_STORAGE_KEY) || localStorage.getItem(LEGACY_DB_STORAGE_KEY);
    if (!raw) {
      const cloned = structuredClone(INITIAL_EKINERJA_DB);
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(cloned));
      return cloned;
    }
    const parsed = JSON.parse(raw) as Partial<EkinerjaDatabase>;
    const normalized = normalizeDatabase(parsed);
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(normalized));
    return normalized;
  } catch {
    return structuredClone(INITIAL_EKINERJA_DB);
  }
}

export type SupabaseSyncEvent =
  | { status: 'synced'; syncedAt: string }
  | { status: 'rls_blocked'; warning: string }
  | { status: 'error'; message: string };

type SyncEventListener = (event: SupabaseSyncEvent) => void;
const syncListeners = new Set<SyncEventListener>();

export function subscribeSupabaseSyncEvents(listener: SyncEventListener): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

function emitSyncEvent(event: SupabaseSyncEvent): void {
  syncListeners.forEach((listener) => {
    try {
      listener(event);
    } catch {
      // ignore listener errors
    }
  });
}

let pendingSyncSnapshot: EkinerjaDatabase | null = null;
let syncWorkerActive = false;
let dbSyncDebounceTimer: number | null = null;
let profileSyncDebounceTimer: number | null = null;
let profileSyncWorkerActive = false;

interface PendingDbMarker {
  queuedAt: string;
  userId?: string;
}

function readPendingProfileMap(): Record<string, PendingProfileSyncPayload> {
  try {
    const raw = localStorage.getItem(PENDING_PROFILE_SYNC_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, PendingProfileSyncPayload>;
  } catch {
    return {};
  }
}

function writePendingProfileMap(map: Record<string, PendingProfileSyncPayload>): void {
  try {
    if (!Object.keys(map).length) {
      localStorage.removeItem(PENDING_PROFILE_SYNC_KEY);
    } else {
      localStorage.setItem(PENDING_PROFILE_SYNC_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore storage quota errors
  }
}

function readPendingDbMarker(): PendingDbMarker | null {
  try {
    const raw = localStorage.getItem(PENDING_DB_SYNC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingDbMarker;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function markPendingDatabaseSync(pending: boolean, userId?: string): void {
  try {
    if (!pending) {
      localStorage.removeItem(PENDING_DB_SYNC_KEY);
    } else {
      localStorage.setItem(
        PENDING_DB_SYNC_KEY,
        JSON.stringify({ queuedAt: new Date().toISOString(), userId } satisfies PendingDbMarker),
      );
    }
  } catch {
    // ignore storage errors
  }
}

export function hasPendingDatabaseSync(userId?: string): boolean {
  const marker = readPendingDbMarker();
  if (!marker) return false;
  if (userId && marker.userId && marker.userId !== userId) return false;
  return true;
}

export function hasPendingProfileSync(userId?: string): boolean {
  const map = readPendingProfileMap();
  if (userId) return Boolean(map[userId]);
  return Object.keys(map).length > 0;
}

async function drainSyncQueue(): Promise<boolean> {
  if (syncWorkerActive) return false;
  syncWorkerActive = true;
  let allSucceeded = true;
  try {
    while (pendingSyncSnapshot) {
      const snapshot = pendingSyncSnapshot;
      pendingSyncSnapshot = null;
      if (!inMemoryAuthToken) {
        allSucceeded = false;
        continue;
      }
      try {
        const res = await fetch('/api/db/state', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ db: snapshot }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
          saved?: boolean;
          rlsBlocked?: boolean;
          syncedAt?: string;
          warning?: string;
          error?: string;
        };
        if (data.rlsBlocked) {
          markPendingDatabaseSync(false);
          emitSyncEvent({
            status: 'rls_blocked',
            warning:
              data.warning ||
              'Penyimpanan ke Supabase terblokir RLS. Jalankan skrip SQL pembuka RLS di menu Database Supabase.',
          });
        } else if (!res.ok) {
          allSucceeded = false;
          markPendingDatabaseSync(true);
          emitSyncEvent({
            status: 'error',
            message: data.error || 'Gagal menyinkronkan data ke Supabase.',
          });
        } else if (data.configured === false) {
          markPendingDatabaseSync(false);
        } else if (data.configured && data.saved) {
          markPendingDatabaseSync(false);
          const syncedAt = data.syncedAt || new Date().toISOString();
          try {
            const current = loadDatabase();
            const updated: EkinerjaDatabase = {
              ...current,
              settings: {
                ...current.settings,
                SUPABASE_LAST_SYNC_AT: syncedAt,
              },
            };
            localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // ignore storage write edge cases
          }
          emitSyncEvent({ status: 'synced', syncedAt });
        }
      } catch {
        // Network error / offline: retain persistent pending marker so reload or reconnect flushes safely
        allSucceeded = false;
        markPendingDatabaseSync(true);
      }
    }
  } finally {
    syncWorkerActive = false;
  }
  return allSucceeded;
}

function scheduleDatabaseSync(): void {
  if (typeof window === 'undefined') {
    void drainSyncQueue();
    return;
  }
  if (dbSyncDebounceTimer !== null) {
    window.clearTimeout(dbSyncDebounceTimer);
  }
  dbSyncDebounceTimer = window.setTimeout(() => {
    dbSyncDebounceTimer = null;
    void drainSyncQueue();
  }, 300);
}

export async function flushPendingDatabaseSync(userId?: string): Promise<boolean> {
  if (!inMemoryAuthToken) return false;
  if (dbSyncDebounceTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(dbSyncDebounceTimer);
    dbSyncDebounceTimer = null;
  }
  if (!pendingSyncSnapshot && hasPendingDatabaseSync(userId)) {
    const marker = readPendingDbMarker();
    if (!userId || !marker?.userId || marker.userId === userId) {
      pendingSyncSnapshot = loadDatabase();
    }
  }
  if (!pendingSyncSnapshot) return true;
  return drainSyncQueue();
}

export async function flushPendingProfileSync(targetUserId?: string): Promise<boolean> {
  if (!inMemoryAuthToken || profileSyncWorkerActive) return false;
  if (profileSyncDebounceTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(profileSyncDebounceTimer);
    profileSyncDebounceTimer = null;
  }
  const map = readPendingProfileMap();
  const keys = Object.keys(map).filter((id) => !targetUserId || id === targetUserId);
  if (!keys.length) return true;

  profileSyncWorkerActive = true;
  let allOk = true;
  try {
    for (const idUser of keys) {
      const pending = readPendingProfileMap()[idUser];
      if (!pending) continue;
      try {
        const res = await fetch('/api/profile/me', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            namaLengkap: pending.Nama_Lengkap,
            nip: pending.NIP,
            jabatan: pending.Jabatan,
            unitKerja: pending.Unit_Kerja,
            email: pending.Email || '',
            userSettings: pending.User_Settings ?? null,
            googleDriveLinks: pending.Google_Drive_Links ?? [],
            activeDriveId: pending.Active_Drive_Id ?? '',
          }),
        });
        if (res.ok) {
          const currentMap = readPendingProfileMap();
          if (currentMap[idUser]?.queuedAt === pending.queuedAt) {
            delete currentMap[idUser];
            writePendingProfileMap(currentMap);
          }
        } else {
          allOk = false;
        }
      } catch {
        allOk = false;
      }
    }
  } finally {
    profileSyncWorkerActive = false;
  }
  return allOk;
}

export function queueAndSyncProfile(user: UserProfile): void {
  const map = readPendingProfileMap();
  map[user.ID_User] = {
    ID_User: user.ID_User,
    Nama_Lengkap: user.Nama_Lengkap,
    NIP: user.NIP,
    Jabatan: user.Jabatan,
    Unit_Kerja: user.Unit_Kerja,
    Email: user.Email || '',
    User_Settings: user.User_Settings,
    Google_Drive_Links: user.Google_Drive_Links ?? [],
    Active_Drive_Id: user.Active_Drive_Id ?? '',
    queuedAt: new Date().toISOString(),
  };
  writePendingProfileMap(map);

  if (!inMemoryAuthToken) return;
  if (typeof window === 'undefined') {
    void flushPendingProfileSync(user.ID_User);
    return;
  }
  if (profileSyncDebounceTimer !== null) {
    window.clearTimeout(profileSyncDebounceTimer);
  }
  profileSyncDebounceTimer = window.setTimeout(() => {
    profileSyncDebounceTimer = null;
    void flushPendingProfileSync(user.ID_User);
  }, 250);
}

export function setupOfflineSyncListeners(
  actorUserId: string,
  onRecovered?: () => void | Promise<void>,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleOnline = () => {
    void (async () => {
      await flushPendingProfileSync(actorUserId);
      await flushPendingDatabaseSync(actorUserId);
      await onRecovered?.();
    })();
  };
  const handlePageHide = () => {
    void flushPendingProfileSync(actorUserId);
    void flushPendingDatabaseSync(actorUserId);
  };
  window.addEventListener('online', handleOnline);
  window.addEventListener('pagehide', handlePageHide);
  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('pagehide', handlePageHide);
  };
}

export function saveDatabaseLocalOnly(db: EkinerjaDatabase): EkinerjaDatabase {
  const normalized = normalizeDatabase(db);
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function saveDatabase(db: EkinerjaDatabase, syncUserId?: string): void {
  const normalized = saveDatabaseLocalOnly(db);
  if (normalized.settings.SUPABASE_AUTO_SYNC !== false) {
    pendingSyncSnapshot = normalized;
    markPendingDatabaseSync(true, syncUserId);
    scheduleDatabaseSync();
  }
}

export function importDatabaseBackup(rawDb: Partial<EkinerjaDatabase>): EkinerjaDatabase {
  const normalized = saveDatabaseLocalOnly(rawDb as EkinerjaDatabase);
  if (normalized.settings.SUPABASE_AUTO_SYNC !== false) {
    pendingSyncSnapshot = normalized;
    markPendingDatabaseSync(true);
    scheduleDatabaseSync();
  }
  return normalized;
}

export async function loadRemoteDatabaseIfConfigured(
  actorUserId?: string,
): Promise<EkinerjaDatabase | null> {
  if (!inMemoryAuthToken) return null;
  try {
    const res = await fetch('/api/db/state', {
      headers: {
        ...getAuthHeaders(),
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      configured?: boolean;
      db?: EkinerjaDatabase | null;
      rlsBlocked?: boolean;
      warning?: string;
    };
    if (data.rlsBlocked && data.warning) {
      emitSyncEvent({ status: 'rls_blocked', warning: data.warning });
    }
    if (data.configured && data.db) {
      const prevLocal = loadDatabase();
      const prevById = new Map(prevLocal.users.map((u) => [u.ID_User, u]));
      const pendingProfileMap = readPendingProfileMap();
      const mergedUsers = (data.db.users || []).map((ru) =>
        mergeServerUserPreservingPending(ru, pendingProfileMap[ru.ID_User], prevById.get(ru.ID_User)),
      );

      // If unsynced local DB changes still remain (e.g. offline failure), keep local records & settings while applying server-authoritative users
      if (hasPendingDatabaseSync(actorUserId)) {
        return saveDatabaseLocalOnly({
          ...prevLocal,
          users: mergedUsers.length ? mergedUsers : prevLocal.users,
        });
      }

      const mergedRemote: EkinerjaDatabase = {
        ...data.db,
        users: mergedUsers,
      };
      return saveDatabaseLocalOnly(mergedRemote);
    }
    return null;
  } catch {
    return null;
  }
}

export function resetDatabaseToSeed(): EkinerjaDatabase {
  const cloned = structuredClone(INITIAL_EKINERJA_DB);
  saveDatabase(cloned);
  return cloned;
}

export function resetScopedUserDatabase(userId: string): EkinerjaDatabase {
  const db = loadDatabase();
  const nextDb: EkinerjaDatabase = {
    ...db,
    users: db.users.map((u) =>
      u.ID_User === userId
        ? {
            ...u,
            User_Settings: undefined,
            Google_Drive_Links: [],
            Active_Drive_Id: '',
          }
        : u,
    ),
    rhk: db.rhk.filter((r) => r.ID_User !== userId),
    realisasi: db.realisasi.filter((l) => l.ID_User !== userId),
    attachments: (db.attachments || []).filter((a) => a.ID_User !== userId),
    finalizedReports: (db.finalizedReports || []).filter((f) => f.ID_User !== userId),
  };
  saveDatabase(nextDb);
  return nextDb;
}

export function upsertRhk(
  payload: Omit<MasterRHK, 'ID_RHK'> & { ID_RHK?: string },
): EkinerjaDatabase {
  const db = loadDatabase();
  if (payload.ID_RHK) {
    const idx = db.rhk.findIndex((r) => r.ID_RHK === payload.ID_RHK);
    if (idx >= 0) {
      db.rhk[idx] = {
        ...db.rhk[idx],
        ...payload,
        ID_RHK: payload.ID_RHK,
        Analisis_Excel_JSON: payload.Analisis_Excel_JSON || db.rhk[idx].Analisis_Excel_JSON,
      };
      saveDatabase(db);
      return db;
    }
  }
  const newRhk: MasterRHK = {
    ...payload,
    ID_RHK: `RHK-${Date.now().toString().slice(-6)}`,
    Analisis_Excel_JSON: payload.Analisis_Excel_JSON || '',
  };
  db.rhk = [...db.rhk, newRhk];
  saveDatabase(db);
  return db;
}

export function updateRhkText(
  idRhk: string,
  rencanaHasilKerja: string,
  rencanaAksi?: string,
): EkinerjaDatabase {
  const db = loadDatabase();
  db.rhk = db.rhk.map((r) =>
    r.ID_RHK === idRhk
      ? {
          ...r,
          Rencana_Hasil_Kerja: rencanaHasilKerja,
          Rencana_Aksi: rencanaAksi !== undefined ? rencanaAksi : r.Rencana_Aksi,
        }
      : r,
  );
  saveDatabase(db);
  return db;
}

export function removeRhk(idRhk: string): EkinerjaDatabase {
  const db = loadDatabase();
  db.rhk = db.rhk.filter((r) => r.ID_RHK !== idRhk);
  saveDatabase(db);
  return db;
}

export function importRhkBatch(
  userId: string,
  entries: Omit<MasterRHK, 'ID_RHK'>[],
): { db: EkinerjaDatabase; addedCount: number; updatedCount: number } {
  const db = loadDatabase();
  const { nextRhk, addedCount, updatedCount } = mergeImportedRhkList(db.rhk, userId, entries);
  db.rhk = nextRhk;
  saveDatabase(db);
  return { db, addedCount, updatedCount };
}

export function attachExcelToRhk(idRhk: string, analisisJson: string): EkinerjaDatabase {
  const db = loadDatabase();
  db.rhk = db.rhk.map((r) =>
    r.ID_RHK === idRhk ? { ...r, Analisis_Excel_JSON: analisisJson } : r,
  );
  saveDatabase(db);
  return db;
}

export function addRealisasi(
  payload: Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'>,
): EkinerjaDatabase {
  const db = loadDatabase();
  const maxOrder = db.realisasi.reduce(
    (max, item) => Math.max(max, Number(item.Urutan ?? 0)),
    db.realisasi.length,
  );
  const photoFields = buildRealisasiPhotoFields(getRealisasiPhotos(payload));
  const record: RealisasiKinerja = {
    ...payload,
    ...photoFields,
    ID_Laporan: `LAP-${Date.now().toString().slice(-6)}`,
    Status_Verifikasi: 'Selesai',
    Catatan_Penilai: '',
    Urutan: payload.Urutan ?? maxOrder + 1,
    Created_At: payload.Created_At || new Date().toISOString(),
  };
  db.realisasi = [...db.realisasi, record];
  saveDatabase(db);
  return db;
}

export function addRealisasiBatch(
  payloads: Omit<RealisasiKinerja, 'ID_Laporan' | 'Status_Verifikasi' | 'Catatan_Penilai'>[],
): { db: EkinerjaDatabase; addedCount: number } {
  const db = loadDatabase();
  if (!payloads.length) return { db, addedCount: 0 };

  let nextOrder = db.realisasi.reduce(
    (max, item) => Math.max(max, Number(item.Urutan ?? 0)),
    db.realisasi.length,
  );
  const seed = Date.now().toString().slice(-7);
  const nowIso = new Date().toISOString();

  const records: RealisasiKinerja[] = payloads.map((payload, idx) => {
    nextOrder += 1;
    const photoFields = buildRealisasiPhotoFields(getRealisasiPhotos(payload));
    return {
      ...payload,
      ...photoFields,
      ID_Laporan: `LAP-${seed}-${idx + 1}`,
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Urutan: payload.Urutan ?? nextOrder,
      Created_At: payload.Created_At || nowIso,
    };
  });

  db.realisasi = [...db.realisasi, ...records];
  saveDatabase(db);
  return { db, addedCount: records.length };
}

export function updateRealisasi(
  idLaporan: string,
  patch: Partial<RealisasiKinerja>,
): EkinerjaDatabase {
  const db = loadDatabase();
  db.realisasi = db.realisasi.map((item) => {
    if (item.ID_Laporan !== idLaporan) return item;
    const merged = { ...item, ...patch, ID_Laporan: idLaporan };
    const photoFields =
      patch.Foto_List !== undefined || patch.Foto_Base64_Atau_URL !== undefined
        ? buildRealisasiPhotoFields(getRealisasiPhotos(merged))
        : {};
    return {
      ...merged,
      ...photoFields,
    };
  });
  saveDatabase(db);
  return db;
}

export function removeRealisasi(idLaporan: string): EkinerjaDatabase {
  const db = loadDatabase();
  db.realisasi = db.realisasi.filter((l) => l.ID_Laporan !== idLaporan);
  saveDatabase(db);
  return db;
}

export function addAttachment(attachment: AnalyzedAttachment): EkinerjaDatabase {
  const db = loadDatabase();
  db.attachments = [...db.attachments, attachment];
  saveDatabase(db);
  return db;
}

export function updateAttachment(
  idLampiran: string,
  patch: Partial<AnalyzedAttachment>,
): EkinerjaDatabase {
  const db = loadDatabase();
  db.attachments = db.attachments.map((att) =>
    att.ID_Lampiran === idLampiran ? { ...att, ...patch, ID_Lampiran: idLampiran } : att,
  );
  saveDatabase(db);
  return db;
}

export function removeAttachment(idLampiran: string): EkinerjaDatabase {
  const db = loadDatabase();
  db.attachments = db.attachments.filter((att) => att.ID_Lampiran !== idLampiran);
  saveDatabase(db);
  return db;
}

export function addFinalizedReport(record: FinalizedReportRecord): EkinerjaDatabase {
  const db = loadDatabase();
  db.finalizedReports = [record, ...db.finalizedReports.filter((f) => f.ID_Final !== record.ID_Final)];
  saveDatabase(db);
  return db;
}

export function updateUserProfile(
  payload: UserProfile,
  localOnly = false,
  authoritativeFromServer = false,
): EkinerjaDatabase {
  const db = loadDatabase();
  const idx = db.users.findIndex((u) => u.ID_User === payload.ID_User);
  const pendingMap = readPendingProfileMap();
  const pending = pendingMap[payload.ID_User];
  if (idx >= 0) {
    const prev = db.users[idx];
    db.users[idx] = authoritativeFromServer
      ? mergeServerUserPreservingPending(payload, pending, prev)
      : {
          ...prev,
          ...payload,
          Allowed_Menus:
            payload.Allowed_Menus !== undefined ? payload.Allowed_Menus : prev.Allowed_Menus,
          User_Settings: payload.User_Settings,
        };
  } else {
    db.users = [
      ...db.users,
      authoritativeFromServer ? mergeServerUserPreservingPending(payload, pending, null) : payload,
    ];
  }
  if (localOnly) {
    return saveDatabaseLocalOnly(db);
  }
  saveDatabase(db, payload.ID_User);
  return db;
}

export function syncUsersList(users: UserProfile[], localOnly = true): EkinerjaDatabase {
  const db = loadDatabase();
  db.users = users;
  if (localOnly) {
    return saveDatabaseLocalOnly(db);
  }
  saveDatabase(db);
  return db;
}

export function updateInstansiSettings(
  settings: InstansiSettings,
  localOnly = false,
): EkinerjaDatabase {
  const db = loadDatabase();
  db.settings = normalizeSettings({ ...db.settings, ...settings });
  if (localOnly) {
    return saveDatabaseLocalOnly(db);
  }
  saveDatabase(db);
  return db;
}

export function syncOrdersList(orders: OrderInvoice[], localOnly = true): EkinerjaDatabase {
  const db = loadDatabase();
  db.orders = orders;
  if (localOnly) {
    return saveDatabaseLocalOnly(db);
  }
  saveDatabase(db);
  return db;
}

export function syncMessagesList(messages: AdminMessage[], localOnly = true): EkinerjaDatabase {
  const db = loadDatabase();
  db.messages = messages;
  if (localOnly) {
    return saveDatabaseLocalOnly(db);
  }
  saveDatabase(db);
  return db;
}
