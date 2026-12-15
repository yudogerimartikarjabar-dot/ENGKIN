import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import mammoth from 'mammoth';
import { GoogleGenAI, Type } from '@google/genai';
import {
  deleteUserFromSupabase,
  fetchSupabaseDatabase,
  getSupabaseConnectionDiagnostics,
  isSupabaseConfigured,
  isSupabaseRlsError,
  syncFullDatabaseToSupabase,
  syncScopedUserDataToSupabase,
  upsertMessageToSupabase,
  upsertOrderToSupabase,
  upsertSingleUserToSupabase,
} from './db/supabaseServer.ts';
import {
  bootstrapFirstAdmin,
  clearSessionCookie,
  createManagedUser,
  deleteManagedUser,
  extractSessionTokenFromRequest,
  findUserById,
  findUserByUsername,
  hasConfiguredAdmin,
  hydrateAuthUsersFromList,
  listAllUsers,
  requireAdminSession,
  requireAuthSession,
  setAuthHydrator,
  setSessionCookie,
  signSessionToken,
  updateManagedUser,
  verifyPasswordScrypt,
  verifySessionToken,
  type AuthedRequest,
} from './db/authServer.ts';
import {
  cancelOrderInvoice,
  confirmOrderPayment,
  createAuthenticatedMessage,
  createOrderInvoice,
  createPublicSupportMessage,
  getServerMonthlyPriceIdr,
  hydrateBillingFromSupabase,
  listAllMessages,
  listAllOrders,
  listMessagesForUser,
  listOrdersForUser,
  markOrderPaid,
  replyAdminMessage,
  setServerMonthlyPriceIdr,
} from './db/billingServer.ts';
import type { AppMenuKey, EkinerjaDatabase, MasterRHK } from './types/ekinerja.ts';
import {
  buildBaselineUserInstansiSettings,
  checkAccountSubscriptionStatus,
  formatGeminiFriendlyError,
  getEffectiveUserSettings,
  parseAiMatchBulkResponse,
  parseAiMatchSingleResponse,
} from './utils/ekinerjaLogic.ts';
import { INITIAL_EKINERJA_DB } from './utils/seedData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getValidGeminiKey(): string | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return apiKey;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = getValidGeminiKey();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum tersedia di server. Silakan atur GEMINI_API_KEY di panel Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRetryableGeminiError(err: unknown): boolean {
  const formatted = formatGeminiFriendlyError(err);
  if (formatted.isTransientOverload) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('fetch failed') ||
    msg.includes('timeout')
  );
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateGeminiWithRetry(
  ai: GoogleGenAI,
  requestParams: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
) {
  const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
  let lastErr: unknown;

  for (const modelName of modelsToTry) {
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await ai.models.generateContent({
          ...requestParams,
          model: modelName,
        });
      } catch (err) {
        lastErr = err;
        if (!isRetryableGeminiError(err)) {
          throw err;
        }
        if (attempt < maxAttempts) {
          await sleepMs(500 * attempt);
        }
      }
    }
  }

  throw lastErr;
}

interface RhkCandidate {
  ID_RHK: string;
  Nomor_RHK?: number;
  Jenis_RHK?: string;
  Rencana_Hasil_Kerja: string;
  Rencana_Aksi?: string;
  Target_Kuantitas?: number;
  Satuan?: string;
  Konteks_Data_Excel?: string;
}

function buildRhkPromptSection(rhkList: RhkCandidate[]): string {
  if (!rhkList.length) return '- Belum ada daftar Master RHK';
  return rhkList
    .map((r, idx) => {
      const no = r.Nomor_RHK ?? idx + 1;
      const jenis = r.Jenis_RHK ? ` [${r.Jenis_RHK}]` : '';
      const target =
        r.Target_Kuantitas !== undefined ? ` | Target: ${r.Target_Kuantitas} ${r.Satuan || ''}` : '';
      const excel = r.Konteks_Data_Excel ? ` | Konteks Data Excel: ${r.Konteks_Data_Excel}` : '';
      return `- ID_RHK: "${r.ID_RHK}" | RHK ${no}${jenis}: "${r.Rencana_Hasil_Kerja}" | Rencana Aksi: "${r.Rencana_Aksi || '-'}"${target}${excel}`;
    })
    .join('\n');
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=*, geolocation=*');
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  let inFlightHydration: Promise<void> | null = null;

  async function tryHydrateFromSupabase(context: string): Promise<void> {
    if (!isSupabaseConfigured()) return;
    if (inFlightHydration) {
      await inFlightHydration;
      return;
    }
    inFlightHydration = (async () => {
      try {
        await fetchSupabaseDatabase();
      } catch (err) {
        console.warn(
          `Supabase sync fallback (${context}):`,
          err instanceof Error ? err.message : err,
        );
      } finally {
        inFlightHydration = null;
      }
    })();
    await inFlightHydration;
  }

  setAuthHydrator(tryHydrateFromSupabase);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      supabaseConfigured: isSupabaseConfigured(),
    });
  });

  // Auth & Subscription Endpoints
  app.get('/api/auth/bootstrap-status', async (_req, res) => {
    await tryHydrateFromSupabase('bootstrap-status');
    res.json({ hasAdmin: hasConfiguredAdmin() });
  });

  app.post('/api/auth/bootstrap-admin', async (req, res) => {
    try {
      await tryHydrateFromSupabase('bootstrap-admin');
      const { username, password, namaLengkap } = req.body as {
        username?: string;
        password?: string;
        namaLengkap?: string;
      };
      if (!password || password.length < 6) {
        res.status(400).json({ success: false, message: 'Kata sandi Admin minimal 6 karakter.' });
        return;
      }
      const { profile } = bootstrapFirstAdmin(username || 'admin', password, namaLengkap);
      await upsertSingleUserToSupabase(profile);
      const token = signSessionToken(profile);
      setSessionCookie(req, res, token);
      res.json({ success: true, user: profile, token });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengaktifkan akun Admin.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { username, password } = req.body as { username?: string; password?: string };
      if (!username?.trim() || !password) {
        res.status(400).json({ success: false, message: 'Username dan kata sandi wajib diisi.' });
        return;
      }
      await tryHydrateFromSupabase('login');
      const record = findUserByUsername(username);
      if (!record || !record.passwordHash || !verifyPasswordScrypt(password, record.passwordHash)) {
        res.status(401).json({ success: false, message: 'Username atau kata sandi tidak valid.' });
        return;
      }

      const sub = checkAccountSubscriptionStatus(record.profile);
      if (!sub.allowed) {
        res.status(403).json({
          success: false,
          code: sub.expired ? 'SUBSCRIPTION_EXPIRED' : 'ACCOUNT_DISABLED',
          expiresAt: record.profile.Expires_At,
          message: sub.expired
            ? `Masa aktif akun Anda telah berakhir pada ${record.profile.Expires_At}. Silakan hubungi Office untuk perpanjangan. Seluruh data Anda tetap tersimpan aman.`
            : 'Akun Anda sedang dinonaktifkan oleh pengelola Office. Seluruh data Anda tetap tersimpan aman.',
        });
        return;
      }

      const token = signSessionToken(record.profile);
      setSessionCookie(req, res, token);
      res.json({ success: true, user: record.profile, token });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ success: false, message: 'Gagal memproses login.' });
    }
  });

  app.get('/api/auth/session', async (req, res) => {
    try {
      const token = extractSessionTokenFromRequest(req, true);
      if (!token) {
        res.json({ authenticated: false });
        return;
      }
      const decoded = verifySessionToken(token);
      if (!decoded) {
        clearSessionCookie(req, res);
        res.json({ authenticated: false });
        return;
      }
      await tryHydrateFromSupabase('auth-session-restore');
      const rec = findUserById(decoded.uid);
      if (!rec) {
        clearSessionCookie(req, res);
        res.json({ authenticated: false });
        return;
      }
      const sub = checkAccountSubscriptionStatus(rec.profile);
      if (!sub.allowed) {
        clearSessionCookie(req, res);
        res.json({
          authenticated: false,
          code: sub.expired ? 'SUBSCRIPTION_EXPIRED' : 'ACCOUNT_DISABLED',
        });
        return;
      }
      const freshToken = signSessionToken(rec.profile);
      setSessionCookie(req, res, freshToken);
      res.json({ authenticated: true, user: rec.profile, token: freshToken });
    } catch {
      res.json({ authenticated: false });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const originHeader = req.headers.origin;
    const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0]?.trim();
    const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest' || Boolean(req.headers.authorization);
    let sameOrigin = !originHeader;
    if (originHeader && hostHeader) {
      try {
        sameOrigin = new URL(originHeader).host === hostHeader;
      } catch {
        sameOrigin = false;
      }
    }
    if (!sameOrigin && !hasCustomHeader) {
      res.status(403).json({ success: false, message: 'Permintaan logout ditolak.' });
      return;
    }
    clearSessionCookie(req, res);
    res.json({ success: true });
  });

  app.get('/api/auth/me', requireAuthSession, (req: AuthedRequest, res) => {
    res.json({ success: true, user: req.authUser });
  });

  app.patch('/api/profile/me', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      const idUser = req.authUser!.ID_User;
      const body = req.body as {
        namaLengkap?: string;
        nip?: string;
        jabatan?: string;
        unitKerja?: string;
        email?: string;
        userSettings?: Record<string, unknown> | null;
        googleDriveLinks?: unknown[];
        activeDriveId?: string;
      };
      const { profile } = updateManagedUser(idUser, {
        namaLengkap: typeof body?.namaLengkap === 'string' ? body.namaLengkap : undefined,
        nip: typeof body?.nip === 'string' ? body.nip : undefined,
        jabatan: typeof body?.jabatan === 'string' ? body.jabatan : undefined,
        unitKerja: typeof body?.unitKerja === 'string' ? body.unitKerja : undefined,
        email: typeof body?.email === 'string' ? body.email : undefined,
        userSettings:
          body?.userSettings !== undefined
            ? (body.userSettings as Parameters<typeof updateManagedUser>[1]['userSettings'])
            : undefined,
        googleDriveLinks: Array.isArray(body?.googleDriveLinks)
          ? (body.googleDriveLinks as Parameters<typeof updateManagedUser>[1]['googleDriveLinks'])
          : undefined,
        activeDriveId:
          typeof body?.activeDriveId === 'string' ? body.activeDriveId : undefined,
      });
      await upsertSingleUserToSupabase(profile);
      res.json({ success: true, user: profile });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menyimpan pengaturan akun.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  // Admin Account & Subscription Management Endpoints
  app.get('/api/admin/users', requireAdminSession, async (_req: AuthedRequest, res) => {
    await tryHydrateFromSupabase('admin-users-list');
    res.json({ success: true, users: listAllUsers() });
  });

  app.post('/api/admin/users', requireAdminSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('admin-users-create');
      const body = req.body as {
        username: string;
        password: string;
        namaLengkap: string;
        nip: string;
        jabatan: string;
        unitKerja: string;
        email?: string;
        durationMonths?: number;
        expiresAt?: string;
        paketSewa?: string;
        allowedMenus?: AppMenuKey[];
      };
      const { profile } = createManagedUser(body);
      await upsertSingleUserToSupabase(profile);
      res.json({ success: true, user: profile, users: listAllUsers() });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal membuat akun pengguna.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.patch('/api/admin/users/:id', requireAdminSession, async (req: AuthedRequest, res) => {
    try {
      if (!findUserById(req.params.id)) {
        await tryHydrateFromSupabase('admin-users-patch');
      }
      const idUser = req.params.id;
      const { profile } = updateManagedUser(idUser, req.body);
      await upsertSingleUserToSupabase(profile);
      res.json({ success: true, user: profile, users: listAllUsers() });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal memperbarui akun pengguna.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.delete('/api/admin/users/:id', requireAdminSession, async (req: AuthedRequest, res) => {
    if (!findUserById(req.params.id)) {
      await tryHydrateFromSupabase('admin-users-delete');
    }
    const ok = deleteManagedUser(req.params.id);
    if (!ok) {
      res.status(400).json({ success: false, message: 'Akun tidak dapat dihapus.' });
      return;
    }
    await deleteUserFromSupabase(req.params.id);
    res.json({ success: true, users: listAllUsers() });
  });

  async function readSchemaSql(): Promise<string> {
    const candidates = [
      path.resolve(process.cwd(), 'supabase', 'schema.sql'),
      path.resolve(__dirname, '..', 'supabase', 'schema.sql'),
      path.resolve(__dirname, 'supabase', 'schema.sql'),
    ];
    for (const candidate of candidates) {
      try {
        return await fs.readFile(candidate, 'utf8');
      } catch {
        // try next path
      }
    }
    return '-- Skrip supabase/schema.sql tidak ditemukan.';
  }

  function scopeDatabaseForUser(
    db: EkinerjaDatabase,
    userId: string,
    role: 'Admin' | 'Pegawai',
  ): EkinerjaDatabase {
    if (role === 'Admin') return db;
    const thisUser = db.users.find((u) => u.ID_User === userId);
    const baseline = buildBaselineUserInstansiSettings(thisUser?.Unit_Kerja);
    const ownDriveLinks = Array.isArray(thisUser?.Google_Drive_Links)
      ? thisUser.Google_Drive_Links
      : (db.settings.GOOGLE_DRIVE_LINKS || []).filter((d) => d.ownerUserId === userId);
    const isolatedGlobalBase = {
      ...db.settings,
      ...baseline,
      GOOGLE_DRIVE_LINKS: ownDriveLinks,
      ACTIVE_DRIVE_ID: thisUser?.Active_Drive_Id || ownDriveLinks[0]?.id || '',
    };
    const effectiveSettings = getEffectiveUserSettings(thisUser, isolatedGlobalBase);
    return {
      ...db,
      users: thisUser ? [thisUser] : [],
      rhk: db.rhk.filter((r) => r.ID_User === userId),
      realisasi: db.realisasi.filter((l) => l.ID_User === userId),
      attachments: (db.attachments || []).filter((a) => a.ID_User === userId),
      finalizedReports: (db.finalizedReports || []).filter((f) => f.ID_User === userId),
      orders: (db.orders || []).filter((o) => o.ID_User === userId),
      messages: (db.messages || []).filter((m) => m.ID_User === userId),
      settings: effectiveSettings,
    };
  }

  // Admin Full Workspace Backup & Restore Endpoints
  app.get('/api/admin/backup/export', requireAdminSession, async (_req: AuthedRequest, res) => {
    try {
      let remoteDb: EkinerjaDatabase | null = null;
      if (isSupabaseConfigured()) {
        try {
          remoteDb = await fetchSupabaseDatabase();
        } catch {
          remoteDb = null;
        }
      }
      const fallbackDb: EkinerjaDatabase = {
        ...structuredClone(INITIAL_EKINERJA_DB),
        users: listAllUsers(),
        orders: listAllOrders(),
        messages: listAllMessages(),
        settings: {
          ...INITIAL_EKINERJA_DB.settings,
          MONTHLY_PRICE_IDR: getServerMonthlyPriceIdr(),
        },
      };
      const exportDb = remoteDb || fallbackDb;
      res.json({
        success: true,
        source: remoteDb ? 'supabase' : 'server-memory',
        exportedAt: new Date().toISOString(),
        db: exportDb,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengekspor cadangan lengkap.';
      res.status(500).json({ success: false, message: msg });
    }
  });

  app.post('/api/admin/backup/restore', requireAdminSession, async (req: AuthedRequest, res) => {
    try {
      const body = req.body as { db?: EkinerjaDatabase };
      if (
        !body?.db ||
        !Array.isArray(body.db.users) ||
        !Array.isArray(body.db.rhk) ||
        !Array.isArray(body.db.realisasi) ||
        !body.db.settings
      ) {
        res.status(400).json({ success: false, message: 'Format berkas cadangan tidak valid.' });
        return;
      }

      const restoredDb: EkinerjaDatabase = {
        ...body.db,
        attachments: Array.isArray(body.db.attachments) ? body.db.attachments : [],
        finalizedReports: Array.isArray(body.db.finalizedReports) ? body.db.finalizedReports : [],
        orders: Array.isArray(body.db.orders) ? body.db.orders : [],
        messages: Array.isArray(body.db.messages) ? body.db.messages : [],
      };

      hydrateAuthUsersFromList(restoredDb.users, undefined, { forceReplace: true });
      hydrateBillingFromSupabase({
        orders: restoredDb.orders,
        messages: restoredDb.messages,
        monthlyPriceIdr: restoredDb.settings.MONTHLY_PRICE_IDR,
      });

      let supabaseSynced = false;
      if (isSupabaseConfigured()) {
        try {
          await syncFullDatabaseToSupabase(restoredDb);
          supabaseSynced = true;
        } catch (err) {
          if (!isSupabaseRlsError(err)) throw err;
        }
      }

      res.json({
        success: true,
        supabaseSynced,
        db: restoredDb,
        message: supabaseSynced
          ? 'Cadangan lengkap seluruh user & berkas berhasil dipulihkan dan disinkronkan ke Supabase.'
          : 'Cadangan lengkap seluruh user & berkas berhasil dipulihkan ke server & workspace.',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal memulihkan cadangan data.';
      res.status(500).json({ success: false, message: msg });
    }
  });

  // Database Sync Endpoints (Supabase when configured)
  app.get('/api/db/state', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      if (!isSupabaseConfigured()) {
        res.json({ configured: false, db: null });
        return;
      }
      const db = await fetchSupabaseDatabase();
      if (!db) {
        res.json({ configured: true, db: null });
        return;
      }
      const scoped = scopeDatabaseForUser(db, req.authUser!.ID_User, req.authUser!.Role);
      res.json({ configured: true, db: scoped });
    } catch (error) {
      if (isSupabaseRlsError(error)) {
        console.warn('Supabase GET /api/db/state fallback (RLS policy): using local storage state.');
        res.json({
          configured: true,
          db: null,
          rlsBlocked: true,
          warning:
            'Kebijakan RLS Supabase memblokir baca/tulis untuk kunci saat ini. Data tetap aman di penyimpanan lokal.',
        });
        return;
      }
      console.error('Supabase fetch error:', error);
      res.status(500).json({ configured: true, error: 'Gagal memuat data dari Supabase.' });
    }
  });

  app.put('/api/db/state', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      const body = req.body as { db?: EkinerjaDatabase };
      if (
        req.authUser?.Role === 'Admin' &&
        body?.db?.settings?.MONTHLY_PRICE_IDR !== undefined
      ) {
        setServerMonthlyPriceIdr(body.db.settings.MONTHLY_PRICE_IDR);
      }
      if (!isSupabaseConfigured()) {
        res.json({ configured: false, saved: false });
        return;
      }
      if (
        !body?.db ||
        !Array.isArray(body.db.users) ||
        !Array.isArray(body.db.rhk) ||
        !Array.isArray(body.db.realisasi) ||
        !body.db.settings
      ) {
        res.status(400).json({ configured: true, error: 'Format data tidak valid.' });
        return;
      }
      const syncedAt = new Date().toISOString();
      const dbWithSyncTime: EkinerjaDatabase = {
        ...body.db,
        settings: {
          ...body.db.settings,
          SUPABASE_LAST_SYNC_AT: syncedAt,
        },
      };
      if (req.authUser?.Role === 'Admin') {
        await syncFullDatabaseToSupabase(dbWithSyncTime, req.authUser.ID_User);
      } else {
        await syncScopedUserDataToSupabase(req.authUser!.ID_User, dbWithSyncTime);
      }
      res.json({ configured: true, saved: true, syncedAt });
    } catch (error) {
      if (isSupabaseRlsError(error)) {
        console.warn('Supabase PUT /api/db/state fallback (RLS policy): saved locally only.');
        res.json({
          configured: true,
          saved: false,
          rlsBlocked: true,
          warning:
            'Penyimpanan cloud Supabase diblokir oleh kebijakan RLS untuk Publishable/Anon Key. Data tetap tersimpan di lokal.',
        });
        return;
      }
      console.error('Supabase sync error:', error);
      res.status(500).json({ configured: true, error: 'Gagal menyimpan data ke Supabase.' });
    }
  });

  // Supabase Configuration, Diagnostics, Manual Sync & SQL Schema Endpoints
  app.get('/api/supabase/status', requireAuthSession, async (_req: AuthedRequest, res) => {
    try {
      const [diagnostics, schemaSql] = await Promise.all([
        getSupabaseConnectionDiagnostics(),
        readSchemaSql(),
      ]);
      res.json({ success: true, ...diagnostics, schemaSql });
    } catch (error) {
      console.error('Supabase status error:', error);
      res.status(500).json({
        success: false,
        configured: isSupabaseConfigured(),
        connected: false,
        writeAllowed: false,
        rlsBlocked: false,
        schemaUpToDate: false,
        missingColumns: [],
        maskedHost: '',
        hasServiceRoleKey: false,
        hasAnonKey: false,
        tablesStatus: {},
        message: 'Gagal memeriksa status koneksi Supabase.',
        schemaSql: await readSchemaSql(),
      });
    }
  });

  app.post('/api/supabase/push', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      if (!isSupabaseConfigured()) {
        res.status(400).json({
          success: false,
          message:
            'Kredensial Supabase belum diatur pada Secrets server (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY).',
        });
        return;
      }
      const body = req.body as { db?: EkinerjaDatabase };
      if (
        !body?.db ||
        !Array.isArray(body.db.users) ||
        !Array.isArray(body.db.rhk) ||
        !Array.isArray(body.db.realisasi) ||
        !body.db.settings
      ) {
        res.status(400).json({ success: false, message: 'Format data sinkronisasi tidak valid.' });
        return;
      }
      const syncedAt = new Date().toISOString();
      const dbWithSyncTime: EkinerjaDatabase = {
        ...body.db,
        settings: {
          ...body.db.settings,
          SUPABASE_LAST_SYNC_AT: syncedAt,
        },
      };
      if (req.authUser?.Role === 'Admin') {
        await syncFullDatabaseToSupabase(dbWithSyncTime, req.authUser.ID_User);
      } else {
        await syncScopedUserDataToSupabase(req.authUser!.ID_User, dbWithSyncTime);
      }
      const diagnostics = await getSupabaseConnectionDiagnostics();
      res.json({
        success: true,
        syncedAt,
        diagnostics,
        message:
          req.authUser?.Role === 'Admin'
            ? 'Seluruh data workspace berhasil disinkronkan ke Supabase.'
            : 'Seluruh data kinerja Anda berhasil disinkronkan ke Supabase.',
      });
    } catch (error) {
      const msg = isSupabaseRlsError(error)
        ? 'Penulisan ke Supabase ditolak oleh kebijakan Row Level Security (RLS) karena server menggunakan Publishable/Anon Key. Salin & jalankan Skrip SQL Pembuka Akses RLS di SQL Editor Supabase.'
        : error instanceof Error
          ? error.message
          : 'Gagal mendorong data ke Supabase.';
      res.status(isSupabaseRlsError(error) ? 403 : 500).json({ success: false, message: msg });
    }
  });

  app.post('/api/supabase/pull', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      if (!isSupabaseConfigured()) {
        res.status(400).json({
          success: false,
          message:
            'Kredensial Supabase belum diatur pada Secrets server (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY).',
        });
        return;
      }
      const db = await fetchSupabaseDatabase();
      if (!db) {
        res.status(400).json({ success: false, message: 'Data Supabase tidak tersedia.' });
        return;
      }
      const scoped = scopeDatabaseForUser(db, req.authUser!.ID_User, req.authUser!.Role);
      const diagnostics = await getSupabaseConnectionDiagnostics();
      res.json({
        success: true,
        db: scoped,
        diagnostics,
        syncedAt: new Date().toISOString(),
        message: 'Data terbaru berhasil ditarik dari Supabase ke workspace.',
      });
    } catch (error) {
      const msg = isSupabaseRlsError(error)
        ? 'Pembacaan/inisialisasi Supabase diblokir oleh kebijakan Row Level Security (RLS). Tambahkan SUPABASE_SERVICE_ROLE_KEY atau sesuaikan kebijakan RLS pada tabel Supabase Anda.'
        : error instanceof Error
          ? error.message
          : 'Gagal mengambil data dari Supabase.';
      res.status(isSupabaseRlsError(error) ? 403 : 500).json({ success: false, message: msg });
    }
  });

  // Orders, Invoices, Billing & Messaging Endpoints
  app.get('/api/orders', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('orders-list');
      const user = req.authUser!;
      const orders = user.Role === 'Admin' ? listAllOrders() : listOrdersForUser(user.ID_User);
      res.json({ success: true, orders });
    } catch (error) {
      console.error('Fetch orders error:', error);
      res.status(500).json({ success: false, message: 'Gagal memuat daftar tagihan dan invoice.' });
    }
  });

  app.post('/api/orders', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('orders-create');
      const user = req.authUser!;
      const body = req.body as { durationMonths?: number };
      const order = createOrderInvoice({
        user,
        durationMonths: Number(body?.durationMonths || 1),
        monthlyPriceIdr: getServerMonthlyPriceIdr(),
      });
      await upsertOrderToSupabase(order);
      const orders = user.Role === 'Admin' ? listAllOrders() : listOrdersForUser(user.ID_User);
      res.json({ success: true, order, orders });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal membuat pesanan dan invoice.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.patch('/api/orders/:id/confirm-payment', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('orders-confirm');
      const user = req.authUser!;
      const body = req.body as { metodeBayar?: string; buktiCatatan?: string };
      const order = confirmOrderPayment({
        idOrder: req.params.id,
        actorUser: user,
        metodeBayar: body?.metodeBayar || '',
        buktiCatatan: body?.buktiCatatan || '',
      });
      await upsertOrderToSupabase(order);
      const orders = user.Role === 'Admin' ? listAllOrders() : listOrdersForUser(user.ID_User);
      res.json({ success: true, order, orders });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengonfirmasi pembayaran.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.patch('/api/orders/:id/cancel', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('orders-cancel');
      const user = req.authUser!;
      const order = cancelOrderInvoice({ idOrder: req.params.id, actorUser: user });
      await upsertOrderToSupabase(order);
      const orders = user.Role === 'Admin' ? listAllOrders() : listOrdersForUser(user.ID_User);
      res.json({ success: true, order, orders });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal membatalkan invoice.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.patch('/api/admin/orders/:id/mark-paid', requireAdminSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('orders-mark-paid');
      const { order, extendedUser } = markOrderPaid(req.params.id);
      await upsertOrderToSupabase(order);
      if (extendedUser) {
        await upsertSingleUserToSupabase(extendedUser);
      }
      res.json({
        success: true,
        order,
        orders: listAllOrders(),
        users: listAllUsers(),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal memverifikasi pelunasan.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.get('/api/messages', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('messages-list');
      const user = req.authUser!;
      const messages =
        user.Role === 'Admin'
          ? listAllMessages()
          : listMessagesForUser(user.ID_User, user.Username);
      res.json({ success: true, messages });
    } catch (error) {
      console.error('Fetch messages error:', error);
      res.status(500).json({ success: false, message: 'Gagal memuat riwayat pesan Admin.' });
    }
  });

  app.post('/api/messages', requireAuthSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('messages-create');
      const user = req.authUser!;
      const body = req.body as {
        kategori?: string;
        subjek?: string;
        isiPesan?: string;
        idOrderTerkait?: string;
      };
      const message = createAuthenticatedMessage({
        user,
        kategori: body?.kategori,
        subjek: body?.subjek || '',
        isiPesan: body?.isiPesan || '',
        idOrderTerkait: body?.idOrderTerkait,
      });
      await upsertMessageToSupabase(message);
      const messages =
        user.Role === 'Admin'
          ? listAllMessages()
          : listMessagesForUser(user.ID_User, user.Username);
      res.json({ success: true, messageItem: message, messages });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengirim pesan ke Admin.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.post('/api/messages/public', async (req, res) => {
    try {
      await tryHydrateFromSupabase('public-message');
      const body = req.body as {
        username?: string;
        namaPengirim?: string;
        kategori?: string;
        subjek?: string;
        isiPesan?: string;
      };
      const created = createPublicSupportMessage({
        username: body?.username || '',
        namaPengirim: body?.namaPengirim || '',
        kategori: body?.kategori || 'Perpanjangan',
        subjek: body?.subjek || '',
        isiPesan: body?.isiPesan || '',
      });
      await upsertMessageToSupabase(created);
      res.json({
        success: true,
        message: 'Pesan Anda telah terkirim ke Admin Office. Silakan pantau balasan dari pengelola.',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengirim pesan ke Admin Office.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.patch('/api/admin/messages/:id/reply', requireAdminSession, async (req: AuthedRequest, res) => {
    try {
      await tryHydrateFromSupabase('messages-reply');
      const adminUser = req.authUser!;
      const body = req.body as { balasanAdmin?: string };
      const updated = replyAdminMessage({
        idPesan: req.params.id,
        adminUser,
        balasanAdmin: body?.balasanAdmin || '',
      });
      await upsertMessageToSupabase(updated);
      res.json({
        success: true,
        messageItem: updated,
        messages: listAllMessages(),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal membalas pesan pengguna.';
      res.status(400).json({ success: false, message: msg });
    }
  });

  app.post('/api/auth/verify-user-status', async (req, res) => {
    const { idUser } = req.body as { idUser?: string };
    if (!idUser) {
      res.status(400).json({ allowed: false });
      return;
    }
    await tryHydrateFromSupabase('verify-user-status');
    const rec = findUserById(idUser);
    if (!rec) {
      res.json({ allowed: true });
      return;
    }
    res.json(checkAccountSubscriptionStatus(rec.profile));
  });

  // AI Endpoints (Academic, Formal, Interactive Indonesian)
  app.post('/api/ai/generate-narasi', async (req, res) => {
    try {
      const { keyword, rhkList } = req.body as {
        keyword?: string;
        rhkList?: RhkCandidate[];
      };

      if (!keyword || !keyword.trim()) {
        res.status(400).json({ success: false, message: 'Kata kunci kegiatan wajib diisi.' });
        return;
      }

      const ai = getGeminiClient();
      const daftarRhkText = (rhkList || [])
        .map(
          (r, idx) =>
            `- ID_RHK: "${r.ID_RHK}" | RHK ${idx + 1}: "${r.Rencana_Hasil_Kerja}" | Rencana Aksi: "${r.Rencana_Aksi || '-'}"`,
        )
        .join('\n');

      const prompt = `Anda adalah Analis Kinerja Kepegawaian ASN dan Tata Kelola SKP Akademis-Profesional.
Kata Kunci Kegiatan: "${keyword.trim()}"

Daftar Master RHK & Rencana Aksi Pegawai:
${daftarRhkText || '- Belum ada daftar RHK'}

Tugas Anda:
1. Pilih SATU "id_rhk" dari daftar di atas yang paling relevan dengan kata kunci kegiatan tersebut (jika daftar kosong, kembalikan "").
2. Buat "judul" kegiatan yang ringkas, akademis, dan baku dalam bahasa Indonesia.
3. Susun "deskripsi" kegiatan satu paragraf padat bergaya akademis, formal, objektif, sesuai EYD, diawali kata kerja aktif (contoh: "Melaksanakan...") yang menyelaraskan kata kunci kegiatan, RHK terpilih, serta dampak akuntabelnya terhadap Rencana Aksi tanpa tanda bintang markdown.`;

      const response = await generateGeminiWithRetry(ai, {
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              id_rhk: { type: Type.STRING, description: 'ID_RHK paling relevan dari daftar' },
              judul: { type: Type.STRING, description: 'Judul kegiatan formal singkat' },
              deskripsi: {
                type: Type.STRING,
                description: 'Satu paragraf narasi akademis formal kegiatan berawalan kata kerja aktif',
              },
            },
            required: ['id_rhk', 'judul', 'deskripsi'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      res.json({ success: true, mode: 'gemini', data: parsed });
    } catch (error) {
      const formatted = formatGeminiFriendlyError(error);
      res.status(formatted.statusCode).json({
        success: false,
        code: formatted.statusCode,
        retryable: formatted.isTransientOverload,
        message: formatted.userMessage,
      });
    }
  });

  app.post('/api/ai/analyze-evidence', async (req, res) => {
    try {
      const { imageDataUrl, keywordHint, rhkList } = req.body as {
        imageDataUrl?: string;
        keywordHint?: string;
        rhkList?: RhkCandidate[];
      };

      if (!imageDataUrl || !imageDataUrl.includes(',')) {
        res.status(400).json({ success: false, message: 'Data foto bukti dukung tidak valid.' });
        return;
      }

      const ai = getGeminiClient();
      const [meta, base64Clean] = imageDataUrl.split(',');
      const mimeMatch = meta.match(/:(.*?);/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

      const daftarRhkText = (rhkList || [])
        .map(
          (r, idx) =>
            `- ID_RHK: "${r.ID_RHK}" | RHK ${idx + 1}: "${r.Rencana_Hasil_Kerja}" | Rencana Aksi: "${r.Rencana_Aksi || '-'}"`,
        )
        .join('\n');

      const prompt = `Analisis foto bukti dukung kegiatan pegawai ini (termasuk membaca watermark waktu/tanggal seperti Timemark/GPS Camera, suasana kegiatan, atau teks dokumen) dan gabungkan dengan kata kunci pengguna: "${keywordHint?.trim() || 'Sesuai isi foto'}".

Daftar Master RHK & Rencana Aksi Pegawai:
${daftarRhkText || '- Belum ada daftar RHK'}

Tugas Anda:
1. Tentukan "id_rhk" dari daftar Master RHK di atas yang paling sesuai dengan isi foto dan kata kunci kegiatan.
2. Ekstrak tanggal pada foto/watermark dalam format YYYY-MM-DD (jika tidak terlihat jelas, isi string kosong "").
3. Ekstrak rentang jam kegiatan berdasarkan waktu di foto/watermark dalam format "HH.MM s/d HH.MM" (misal jika foto pukul 08.43, estimasi durasi 30 menit menjadi "08.43 s/d 09.13").
4. Tentukan shift kerja berdasarkan jam tersebut: "Pagi" (07.00-15.30), "Siang" (15.00-23.00), atau "Malam" (23.00-07.00).
5. Buat "judul" kegiatan singkat berdasarkan foto dan kata kunci.
6. Buat "deskripsi" kegiatan satu paragraf padat bergaya akademis, formal, objektif, baku (EYD), diawali kata kerja aktif yang menyelaraskan isi foto, kata kunci, RHK terpilih, dan Rencana Aksi-nya tanpa markdown.`;

      const response = await generateGeminiWithRetry(ai, {
        contents: {
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: base64Clean } },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              id_rhk: { type: Type.STRING },
              judul: { type: Type.STRING },
              tanggal: { type: Type.STRING },
              jam: { type: Type.STRING },
              shift: { type: Type.STRING, enum: ['Pagi', 'Siang', 'Malam'] },
              kuantitas: { type: Type.INTEGER },
              deskripsi: { type: Type.STRING },
            },
            required: ['id_rhk', 'judul', 'tanggal', 'jam', 'shift', 'kuantitas', 'deskripsi'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      res.json({ success: true, mode: 'gemini-vision', data: parsed });
    } catch (error) {
      const formatted = formatGeminiFriendlyError(error);
      res.status(formatted.statusCode).json({
        success: false,
        code: formatted.statusCode,
        retryable: formatted.isTransientOverload,
        message: formatted.userMessage,
      });
    }
  });

  app.post('/api/ai/match-kinerja', async (req, res) => {
    try {
      const {
        keyword,
        dataPendukungText,
        existingDeskripsi,
        deskripsiStyle,
        images,
        attachment,
        rhkList,
      } = req.body as {
        keyword?: string;
        dataPendukungText?: string;
        existingDeskripsi?: string;
        deskripsiStyle?: 'singkat' | 'lengkap';
        images?: string[];
        attachment?: {
          fileName?: string;
          fileType?: 'image' | 'pdf' | 'word' | 'excel';
          mimeType?: string;
          base64Data?: string;
          summaryText?: string;
        } | null;
        rhkList?: RhkCandidate[];
      };

      const validImages = (Array.isArray(images) ? images : [])
        .filter((s): s is string => typeof s === 'string' && s.startsWith('data:image/') && s.includes(','))
        .slice(0, 3);

      let attachmentText = attachment?.summaryText ? String(attachment.summaryText).trim() : '';
      let attachmentInline: { mimeType: string; data: string } | null = null;

      if (attachment?.base64Data && attachment.base64Data.includes(',')) {
        const [meta, cleanBase64] = attachment.base64Data.split(',');
        const mimeMatch = meta.match(/:(.*?);/);
        const resolvedMime = attachment.mimeType || (mimeMatch ? mimeMatch[1] : 'application/octet-stream');

        if (attachment.fileType === 'word') {
          const buffer = Buffer.from(cleanBase64, 'base64');
          try {
            const wordOut = await mammoth.extractRawText({ buffer });
            attachmentText = (wordOut.value || '').trim().slice(0, 12000);
          } catch {
            attachmentText = attachmentText || 'Dokumen Word terlampir.';
          }
        } else if (attachment.fileType === 'pdf' || attachment.fileType === 'image') {
          attachmentInline = {
            mimeType:
              attachment.fileType === 'pdf'
                ? 'application/pdf'
                : resolvedMime.startsWith('image/')
                  ? resolvedMime
                  : 'image/jpeg',
            data: cleanBase64,
          };
        }
      }

      if (
        !String(keyword || '').trim() &&
        !String(dataPendukungText || '').trim() &&
        !String(existingDeskripsi || '').trim() &&
        !validImages.length &&
        !attachmentText &&
        !attachmentInline
      ) {
        res.status(400).json({
          success: false,
          message:
            'Masukkan kata kunci, catatan data pendukung, dokumen, atau foto kegiatan terlebih dahulu agar AI dapat membaca dan mencocokkannya.',
        });
        return;
      }

      const ai = getGeminiClient();
      const daftarRhkText = buildRhkPromptSection(rhkList || []);
      const targetStyle = deskripsiStyle === 'singkat' ? 'singkat' : 'lengkap';

      const styleInstruction =
        targetStyle === 'singkat'
          ? 'Susun "deskripsi" dalam 1 kalimat ringkas-padat yang formal, sistematis, berawalan kata kerja aktif ("Melaksanakan..."/"Menyusun..."/"Melakukan..."), menggabungkan inti kegiatan, data/fakta kunci yang terbaca, serta relevansinya terhadap RHK terpilih.'
          : 'Susun "deskripsi" dalam narasi resmi ASN berbahasa Indonesia baku (EYD) tanpa markdown (* atau #), sistematis dan terstruktur yang mencakup secara mengalir: (1) pelaksanaan kegiatan utama beserta rincian data/fakta yang terbaca, (2) kesesuaian metode pelaksanaan dengan Rencana Aksi RHK terpilih, dan (3) hasil/luaran terukur yang terdokumentasi secara akuntabel.';

      const prompt = `Anda adalah Analis Kinerja Pegawai ASN & Spesialis Tata Kelola SKP Digital.
Tugas Anda adalah MEMBACA seluruh data masukan (kata kunci, catatan data pendukung, foto bukti/watermark waktu-lokasi jika ada, serta isi dokumen lampiran), lalu MENCOCOKKANNYA secara akurat ke Master RHK Pegawai dan menyusun deskripsi kinerja yang sistematis, terstruktur, dan matching.

Data Masukan Pengguna:
- Kata Kunci / Judul Awal: "${String(keyword || '').trim() || '(Belum diisi — baca dari foto/data pendukung)'}"
- Catatan / Data Pendukung Input: "${String(dataPendukungText || '').trim() || '-'}"
- Draf Deskripsi Saat Ini: "${String(existingDeskripsi || '').trim() || '-'}"
- Lampiran Berkas Input: "${attachment?.fileName ? `${attachment.fileName} (${attachment.fileType || 'dokumen'})` : 'Tidak ada'}"
- Ekstraksi Teks/Data Berkas: """${attachmentText.slice(0, 6000) || '-'}"""
- Jumlah Foto Bukti Terlampir: ${validImages.length} foto

Daftar Master RHK & Rencana Aksi Pegawai:
${daftarRhkText}

Instruksi Keluaran JSON:
1. "id_rhk": Pilih SATU ID_RHK yang paling sesuai (matching) dengan substansi kegiatan & data di atas (kosongkan "" hanya jika daftar RHK kosong).
2. "match_score": Bilangan bulat 0-100 yang menunjukkan tingkat kecocokan data/kegiatan dengan RHK terpilih.
3. "alasan_pencocokan": 1-2 kalimat singkat yang menjelaskan alasan pencocokan antara data masukan/foto/dokumen dengan RHK & Rencana Aksi terpilih.
4. "judul": Judul kegiatan yang baku, jelas, formal, dan ringkas.
5. "deskripsi": ${styleInstruction}
6. "tanggal": Jika ada tanggal kegiatan yang terbaca jelas pada foto watermark/dokumen, tuliskan dalam format YYYY-MM-DD (jika tidak ada, wajib isi string kosong "").
7. "jam": Jika ada rentang waktu yang terbaca jelas (misal pukul 08.43 di foto), estimasikan dalam format "HH.MM s/d HH.MM" (jika tidak ada, wajib isi string kosong "").
8. "shift": Jika jam terbaca, isi salah satu "Pagi" (07.00-15.30), "Siang" (15.00-23.00), "Malam" (23.00-07.00), atau "Di Luar Shift"; jika tidak terbaca, wajib isi string kosong "".
9. "kuantitas": Estimasi bilangan bulat >= 1 berdasarkan jumlah luaran/kegiatan yang terbaca dari data (default 1).`;

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        { text: prompt },
      ];

      for (const dataUrl of validImages) {
        const [meta, cleanBase64] = dataUrl.split(',');
        const mimeMatch = meta.match(/:(.*?);/);
        parts.push({
          inlineData: {
            mimeType: mimeMatch ? mimeMatch[1] : 'image/jpeg',
            data: cleanBase64,
          },
        });
      }

      if (attachmentInline) {
        parts.push({ inlineData: attachmentInline });
      }

      const response = await generateGeminiWithRetry(ai, {
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              id_rhk: { type: Type.STRING },
              match_score: { type: Type.INTEGER },
              alasan_pencocokan: { type: Type.STRING },
              judul: { type: Type.STRING },
              deskripsi: { type: Type.STRING },
              tanggal: { type: Type.STRING },
              jam: { type: Type.STRING },
              shift: { type: Type.STRING },
              kuantitas: { type: Type.INTEGER },
            },
            required: [
              'id_rhk',
              'match_score',
              'alasan_pencocokan',
              'judul',
              'deskripsi',
              'tanggal',
              'jam',
              'shift',
              'kuantitas',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const normalized = parseAiMatchSingleResponse(
        rawText,
        (rhkList || []) as MasterRHK[],
        `${keyword || ''} ${dataPendukungText || ''}`,
      );
      res.json({ success: true, mode: 'gemini', data: normalized });
    } catch (error) {
      const formatted = formatGeminiFriendlyError(error);
      res.status(formatted.statusCode).json({
        success: false,
        code: formatted.statusCode,
        retryable: formatted.isTransientOverload,
        message: formatted.userMessage,
      });
    }
  });

  app.post('/api/ai/match-bulk-kinerja', async (req, res) => {
    try {
      const { rows, dataPendukungText, rhkList } = req.body as {
        rows?: Array<{
          id: string;
          judul?: string;
          deskripsi?: string;
          deskripsiStyle?: 'singkat' | 'lengkap';
          rhkId?: string;
          imagePreview?: string;
        }>;
        dataPendukungText?: string;
        rhkList?: RhkCandidate[];
      };

      const validRows = (Array.isArray(rows) ? rows : []).filter(
        (r) => String(r?.judul || '').trim() || String(r?.deskripsi || '').trim() || r?.imagePreview,
      );
      if (!validRows.length) {
        res.status(400).json({
          success: false,
          message: 'Lengkapi minimal 1 baris kegiatan masal (judul, deskripsi, atau foto) untuk dianalisis AI.',
        });
        return;
      }

      const ai = getGeminiClient();
      const daftarRhkText = buildRhkPromptSection(rhkList || []);
      const rowsText = validRows
        .map(
          (r, i) =>
            `${i + 1}. row_id="${r.id}" | gaya_deskripsi="${r.deskripsiStyle === 'singkat' ? 'singkat (1 kalimat formal padat)' : 'lengkap (sistematis & terstruktur)'}" | judul="${String(r.judul || '').trim()}" | draf_deskripsi="${String(r.deskripsi || '').trim() || '-'}" | foto_terlampir=${r.imagePreview ? 'Ya' : 'Tidak'}`,
        )
        .join('\n');

      const prompt = `Anda adalah Analis Kinerja ASN & Spesialis SKP Digital.
Bacalah seluruh daftar kegiatan masal berikut beserta konteks data pendukung tambahan, cocokkan masing-masing ke Master RHK paling relevan, dan susun deskripsi yang sistematis, terstruktur, formal EYD tanpa markdown.

Konteks Data Tambahan (Jika Ada):
"${String(dataPendukungText || '').trim() || '-'}"

Daftar Master RHK & Rencana Aksi Pegawai:
${daftarRhkText}

Daftar Baris Kegiatan Masal:
${rowsText}

Tugas untuk setiap row_id:
- Kembalikan "row_id" persis sama dengan input.
- Pilih "id_rhk" yang paling matching dari Daftar Master RHK di atas.
- Beri "match_score" (0-100) dan "alasan_pencocokan" singkat (1 kalimat).
- Perbaiki "judul" menjadi judul kegiatan formal baku.
- Susun "deskripsi" sesuai "gaya_deskripsi" baris tersebut: sistematis, terstruktur, berawalan kata kerja aktif ("Melaksanakan..."), menyelaraskan kegiatan dengan RHK dan Rencana Aksi tanpa simbol markdown.`;

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        { text: prompt },
      ];
      for (const r of validRows.slice(0, 4)) {
        if (r.imagePreview && r.imagePreview.startsWith('data:image/') && r.imagePreview.includes(',')) {
          const [meta, cleanBase64] = r.imagePreview.split(',');
          const mimeMatch = meta.match(/:(.*?);/);
          parts.push({
            text: `Foto bukti untuk row_id="${r.id}":`,
          });
          parts.push({
            inlineData: {
              mimeType: mimeMatch ? mimeMatch[1] : 'image/jpeg',
              data: cleanBase64,
            },
          });
        }
      }

      const response = await generateGeminiWithRetry(ai, {
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    row_id: { type: Type.STRING },
                    id_rhk: { type: Type.STRING },
                    match_score: { type: Type.INTEGER },
                    alasan_pencocokan: { type: Type.STRING },
                    judul: { type: Type.STRING },
                    deskripsi: { type: Type.STRING },
                  },
                  required: ['row_id', 'id_rhk', 'match_score', 'alasan_pencocokan', 'judul', 'deskripsi'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const matchedItems = parseAiMatchBulkResponse(
        rawText,
        (rhkList || []) as MasterRHK[],
        validRows.map((r) => ({ id: r.id, judul: String(r.judul || '') })),
      );
      res.json({ success: true, mode: 'gemini', data: { items: matchedItems } });
    } catch (error) {
      const formatted = formatGeminiFriendlyError(error);
      res.status(formatted.statusCode).json({
        success: false,
        code: formatted.statusCode,
        retryable: formatted.isTransientOverload,
        message: formatted.userMessage,
      });
    }
  });

  app.post('/api/ai/analyze-attachment', async (req, res) => {
    try {
      const { fileName, fileType, mimeType, base64Data, excelSummaryText } = req.body as {
        fileName?: string;
        fileType?: 'image' | 'excel' | 'pdf' | 'word';
        mimeType?: string;
        base64Data?: string;
        excelSummaryText?: string;
      };

      if (!fileName || !fileType) {
        res.status(400).json({ success: false, message: 'Informasi berkas lampiran tidak lengkap.' });
        return;
      }

      let extractedWordText = '';
      if (fileType === 'word') {
        if (!base64Data) {
          res.status(400).json({ success: false, message: 'Data berkas Word kosong.' });
          return;
        }
        const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
        const buffer = Buffer.from(cleanBase64, 'base64');
        try {
          const result = await mammoth.extractRawText({ buffer });
          extractedWordText = (result.value || '').trim();
        } catch {
          extractedWordText = buffer.toString('utf8').replace(/[^\x20-\x7E\n\r\t]/g, ' ').trim();
        }
        if (!extractedWordText) {
          res.status(400).json({
            success: false,
            message: 'Teks pada dokumen Word tidak terbaca. Gunakan format .docx.',
          });
          return;
        }
      }

      const apiKey = getValidGeminiKey();
      if (apiKey) {
        try {
          const ai = getGeminiClient();
          const baseInstruction = `Anda adalah Analis Akademis dan Evaluasi Kinerja Instansi. Bacalah konten dokumen/berkas berjudul "${fileName}" (jenis: ${fileType.toUpperCase()}) secara cermat lalu susun analisis ilmiah-formal dalam Bahasa Indonesia baku sesuai EYD tanpa markdown.`;

          let contents:
            | string
            | { parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> };

          if (fileType === 'image' || fileType === 'pdf') {
            if (!base64Data) {
              res.status(400).json({ success: false, message: 'Data berkas PDF/Gambar kosong.' });
              return;
            }
            const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
            const resolvedMime =
              mimeType || (fileType === 'pdf' ? 'application/pdf' : 'image/jpeg');
            contents = {
              parts: [
                {
                  text: `${baseInstruction}\n\nTugas:\n1. "ringkasanAkademis": Susun 1-2 paragraf analisis deskriptif akademis yang menjelaskan isi, konteks, data utama, serta signifikansi berkas ini.\n2. "temuanUtama": Daftar 3-5 poin temuan/fakta penting yang teridentifikasi di dalam berkas.\n3. "rekomendasi": Satu paragraf rekomendasi tindak lanjut atau kesimpulan evaluatif formal.`,
                },
                { inlineData: { mimeType: resolvedMime, data: cleanBase64 } },
              ],
            };
          } else if (fileType === 'word') {
            contents = `${baseInstruction}\n\nTeks Dokumen Word:\n"""\n${extractedWordText.slice(0, 18000)}\n"""\n\nTugas:\n1. "ringkasanAkademis": Susun 1-2 paragraf analisis deskriptif akademis yang menginterpretasikan substansi dokumen ini.\n2. "temuanUtama": Daftar 3-5 poin temuan utama dari dokumen.\n3. "rekomendasi": Satu paragraf rekomendasi atau implikasi tindak lanjut formal.`;
          } else {
            contents = `${baseInstruction}\n\nData Statistik Excel:\n${excelSummaryText || '-'}\n\nTugas:\n1. "ringkasanAkademis": Susun 1-2 paragraf analisis kuantitatif dan akademis berdasarkan statistik Excel di atas.\n2. "temuanUtama": Daftar 3-5 poin temuan kuantitatif atau kecenderungan utama.\n3. "rekomendasi": Satu paragraf rekomendasi strategis berbasis data.`;
          }

          const aiCall = generateGeminiWithRetry(ai, {
            contents,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  ringkasanAkademis: { type: Type.STRING },
                  temuanUtama: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  rekomendasi: { type: Type.STRING },
                },
                required: ['ringkasanAkademis', 'temuanUtama', 'rekomendasi'],
              },
            },
          });

          const response = await Promise.race([
            aiCall,
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Gemini timeout')), 14000),
            ),
          ]);

          const parsed = JSON.parse((response.text ?? '').trim());
          res.json({ success: true, mode: 'gemini', data: parsed });
          return;
        } catch {
          // Fall through to structured local academic synthesis below
        }
      }

      if (fileType === 'word') {
        const snippet = extractedWordText.slice(0, 420).replace(/\s+/g, ' ');
        const lines = extractedWordText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 10)
          .slice(0, 4);
        res.json({
          success: true,
          mode: 'local-extractor',
          data: {
            ringkasanAkademis: `Berdasarkan pembacaan substansi dokumen Word "${fileName}", teks dokumen memuat uraian administratif yang terstruktur (${extractedWordText.split(/\s+/).length} kata). Cuplikan inti naskah menyatakan: "${snippet}${extractedWordText.length > 420 ? '...' : ''}".`,
            temuanUtama: lines.length
              ? lines
              : [`Dokumen Word "${fileName}" berhasil diekstraksi dan diverifikasi sebagai bukti dukung tertulis.`],
            rekomendasi:
              'Dokumen naskah tertulis ini layak dilampirkan pada bagian akhir laporan kinerja sebagai referensi akuntabilitas kegiatan.',
          },
        });
        return;
      }

      if (fileType === 'excel') {
        res.json({
          success: true,
          mode: 'local-extractor',
          data: {
            ringkasanAkademis:
              excelSummaryText ||
              `Berkas tabulasi "${fileName}" telah dianalisis dan divalidasi secara kuantitatif.`,
            temuanUtama: [
              `Seluruh entri tabulasi pada berkas "${fileName}" telah direkapitulasi ke dalam tabel statistik kuantitatif.`,
              'Data numerik dapat dijadikan indikator pendukung capaian target SKP.',
            ],
            rekomendasi:
              'Gunakan rekapitulasi statistik pada lampiran akhir ini sebagai dasar evaluasi capaian kinerja periodik.',
          },
        });
        return;
      }

      res.json({
        success: true,
        mode: 'local-metadata',
        data: {
          ringkasanAkademis: `Berkas pendukung berformat ${fileType.toUpperCase()} berjudul "${fileName}" telah berhasil diverifikasi dan diarsipkan pada lampiran halaman akhir laporan kinerja harian.`,
          temuanUtama: [
            `Berkas "${fileName}" teridentifikasi dengan format resmi ${fileType.toUpperCase()}.`,
            'Dokumen siap disajikan sebagai bagian akhir laporan kinerja terpadu.',
          ],
          rekomendasi:
            'Pertahankan pengarsipan dokumen pendukung pada akhir laporan guna menjamin keabsahan evidensi pelaksanaan tugas.',
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menganalisis lampiran dokumen.';
      res.status(500).json({ success: false, message: msg });
    }
  });

  return app;
}
