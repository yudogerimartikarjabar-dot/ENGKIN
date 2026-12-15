import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type {
  AppMenuKey,
  GoogleDriveTarget,
  UserInstansiSettings,
  UserProfile,
} from '../types/ekinerja.ts';
import { INITIAL_EKINERJA_DB } from '../utils/seedData.ts';
import {
  addMonthsToIsoDate,
  checkAccountSubscriptionStatus,
  DEFAULT_PEGAWAI_MENUS,
  sanitizeAllowedMenus,
  sanitizeUserSettings,
} from '../utils/ekinerjaLogic.ts';

const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() ||
  crypto
    .createHash('sha256')
    .update(
      `${process.env.SUPABASE_URL || 'https://dbgizeeuacwwxnfvhlup.supabase.co'}::${process.env.SUPABASE_ANON_KEY || 'sb_publishable_597f8JkjiaudDkKjhFN0hA_2S_CXuNh'}::ekinerja-session-v1`,
    )
    .digest('hex');

type AuthHydratorFn = (context: string) => Promise<void>;
let authHydrator: AuthHydratorFn | null = null;
let authHydratedOnce = false;

export function setAuthHydrator(fn: AuthHydratorFn): void {
  authHydrator = fn;
}

interface StoredUserRecord {
  profile: UserProfile;
  passwordHash: string; // "salt:hexHash" via scrypt, empty if unclaimed
}

const memoryUsers = new Map<string, StoredUserRecord>();
const pendingMenuSyncIds = new Set<string>();
const pendingSettingsSyncIds = new Set<string>();
const deletedUserIds = new Set<string>();

export function markUserSyncedToRemote(
  idUser: string,
  opts?: { menusSynced?: boolean; settingsSynced?: boolean },
): void {
  if (!idUser) return;
  if (opts?.menusSynced) pendingMenuSyncIds.delete(idUser);
  if (opts?.settingsSynced) pendingSettingsSyncIds.delete(idUser);
}

export function resetPendingSyncMarkers(): void {
  pendingMenuSyncIds.clear();
  pendingSettingsSyncIds.clear();
  deletedUserIds.clear();
}

function ensureInitialSeedUsers() {
  if (memoryUsers.size > 0) return;
  for (const u of INITIAL_EKINERJA_DB.users) {
    memoryUsers.set(u.Username.toLowerCase(), {
      profile: {
        ...structuredClone(u),
        Allowed_Menus:
          u.Role === 'Admin'
            ? undefined
            : u.Allowed_Menus !== undefined
              ? u.Allowed_Menus
              : [...DEFAULT_PEGAWAI_MENUS],
      },
      passwordHash: '',
    });
  }
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, hexHash] = storedHash.split(':');
  if (!salt || !hexHash) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hexHash, 'hex');
  if (derivedBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, storedBuf);
}

export function signSessionToken(user: UserProfile): string {
  const payload = {
    uid: user.ID_User,
    username: user.Username,
    role: user.Role,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string,
): { uid: string; username: string; role: 'Admin' | 'Pegawai' } | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid: string;
      username: string;
      role: 'Admin' | 'Pegawai';
      exp: number;
    };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return { uid: parsed.uid, username: parsed.username, role: parsed.role };
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_NAME = 'ekinerja_session';

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const protoHeader = req.headers['x-forwarded-proto'];
  if (typeof protoHeader === 'string') {
    const first = protoHeader.split(',')[0]?.trim().toLowerCase();
    if (first === 'https') return true;
  }
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'Max-Age=86400',
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function extractSessionTokenFromRequest(
  req: Request,
  allowCookieFallback = true,
): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token) return token;
  }
  if (allowCookieFallback) {
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    if (cookieToken) return cookieToken.trim();
  }
  return null;
}

export function hydrateSingleAuthUser(profile: UserProfile): UserProfile {
  ensureInitialSeedUsers();
  const key = (profile.Username || profile.ID_User).trim().toLowerCase();
  const existing = findUserById(profile.ID_User) || memoryUsers.get(key);
  const nextProfile: UserProfile = {
    ...existing?.profile,
    ...profile,
    Allowed_Menus:
      profile.Role === 'Admin'
        ? undefined
        : profile.Allowed_Menus !== undefined
          ? sanitizeAllowedMenus(profile.Allowed_Menus)
          : existing?.profile?.Allowed_Menus,
    User_Settings:
      profile.User_Settings !== undefined
        ? sanitizeUserSettings(profile.User_Settings)
        : existing?.profile?.User_Settings,
  };
  pendingSettingsSyncIds.add(profile.ID_User);
  for (const [oldKey, rec] of memoryUsers.entries()) {
    if (rec.profile.ID_User === profile.ID_User && oldKey !== key) {
      memoryUsers.delete(oldKey);
    }
  }
  memoryUsers.set(key, {
    profile: nextProfile,
    passwordHash: existing?.passwordHash || '',
  });
  return nextProfile;
}

export function hasConfiguredAdmin(): boolean {
  ensureInitialSeedUsers();
  for (const record of memoryUsers.values()) {
    if (record.profile.Role === 'Admin' && record.passwordHash) {
      return true;
    }
  }
  return false;
}

export interface HydrateUsersOptions {
  preserveMissingAllowedMenus?: boolean;
  preserveMissingUserSettings?: boolean;
  preserveMissingDriveLinks?: boolean;
  preserveMissingActiveDriveId?: boolean;
  forceReplace?: boolean;
}

export function hydrateAuthUsersFromList(
  users: UserProfile[],
  hashesById?: Record<string, string>,
  opts?: HydrateUsersOptions,
): void {
  ensureInitialSeedUsers();
  if (opts?.forceReplace) {
    resetPendingSyncMarkers();
  }
  for (const u of users) {
    if (!u?.ID_User) continue;
    if (!opts?.forceReplace && deletedUserIds.has(u.ID_User)) continue;
    const key = (u.Username || u.ID_User).trim().toLowerCase();
    let carriedHash = hashesById?.[u.ID_User] || '';
    let prevById: UserProfile | undefined;
    for (const [oldKey, rec] of memoryUsers.entries()) {
      if (rec.profile.ID_User === u.ID_User) {
        prevById = rec.profile;
        if (!carriedHash && rec.passwordHash) {
          carriedHash = rec.passwordHash;
        }
        if (oldKey !== key) {
          memoryUsers.delete(oldKey);
        }
      }
    }
    const existing = memoryUsers.get(key);
    const prevProfile = prevById || existing?.profile;

    const keepLocalMenus =
      !opts?.forceReplace &&
      Boolean(prevProfile) &&
      (pendingMenuSyncIds.has(u.ID_User) || Boolean(opts?.preserveMissingAllowedMenus));
    const keepLocalSettings =
      !opts?.forceReplace &&
      Boolean(prevProfile) &&
      (pendingSettingsSyncIds.has(u.ID_User) || Boolean(opts?.preserveMissingUserSettings));
    const keepLocalDrive =
      !opts?.forceReplace &&
      Boolean(prevProfile) &&
      (pendingSettingsSyncIds.has(u.ID_User) || Boolean(opts?.preserveMissingDriveLinks));
    const keepLocalActiveDrive =
      !opts?.forceReplace &&
      Boolean(prevProfile) &&
      (pendingSettingsSyncIds.has(u.ID_User) || Boolean(opts?.preserveMissingActiveDriveId));

    const resolvedMenus =
      u.Role === 'Admin'
        ? undefined
        : keepLocalMenus && prevProfile?.Allowed_Menus !== undefined
          ? prevProfile.Allowed_Menus
          : u.Allowed_Menus !== undefined
            ? sanitizeAllowedMenus(u.Allowed_Menus)
            : prevProfile?.Allowed_Menus;

    const mergedProfile: UserProfile = {
      ...u,
      Nama_Lengkap:
        !opts?.forceReplace && pendingSettingsSyncIds.has(u.ID_User) && prevProfile?.Nama_Lengkap
          ? prevProfile.Nama_Lengkap
          : u.Nama_Lengkap,
      NIP:
        !opts?.forceReplace && pendingSettingsSyncIds.has(u.ID_User) && prevProfile?.NIP
          ? prevProfile.NIP
          : u.NIP,
      Jabatan:
        !opts?.forceReplace && pendingSettingsSyncIds.has(u.ID_User) && prevProfile?.Jabatan
          ? prevProfile.Jabatan
          : u.Jabatan,
      Unit_Kerja:
        !opts?.forceReplace && pendingSettingsSyncIds.has(u.ID_User) && prevProfile?.Unit_Kerja
          ? prevProfile.Unit_Kerja
          : u.Unit_Kerja,
      Email:
        !opts?.forceReplace && pendingSettingsSyncIds.has(u.ID_User) && prevProfile?.Email !== undefined
          ? prevProfile.Email
          : u.Email,
      Allowed_Menus: resolvedMenus,
      User_Settings:
        keepLocalSettings && prevProfile?.User_Settings !== undefined
          ? prevProfile.User_Settings
          : u.User_Settings,
      Google_Drive_Links:
        keepLocalDrive && prevProfile?.Google_Drive_Links !== undefined
          ? prevProfile.Google_Drive_Links
          : u.Google_Drive_Links,
      Active_Drive_Id:
        keepLocalActiveDrive && prevProfile?.Active_Drive_Id !== undefined
          ? prevProfile.Active_Drive_Id
          : u.Active_Drive_Id,
    };

    memoryUsers.set(key, {
      profile: mergedProfile,
      passwordHash: carriedHash || existing?.passwordHash || '',
    });
  }
}

export function listAllUsers(): UserProfile[] {
  ensureInitialSeedUsers();
  const byId = new Map<string, UserProfile>();
  for (const rec of memoryUsers.values()) {
    byId.set(rec.profile.ID_User, { ...rec.profile });
  }
  return Array.from(byId.values());
}

export function findUserByUsername(username: string): StoredUserRecord | null {
  ensureInitialSeedUsers();
  return memoryUsers.get(username.trim().toLowerCase()) || null;
}

export function findUserById(idUser: string): StoredUserRecord | null {
  ensureInitialSeedUsers();
  for (const rec of memoryUsers.values()) {
    if (rec.profile.ID_User === idUser) return rec;
  }
  return null;
}

export function bootstrapFirstAdmin(
  username: string,
  password: string,
  namaLengkap?: string,
): { profile: UserProfile; passwordHash: string } {
  ensureInitialSeedUsers();
  if (hasConfiguredAdmin()) {
    throw new Error('Akun Admin sudah diaktifkan sebelumnya.');
  }
  const cleanUser = username.trim().toLowerCase() || 'admin';
  const existingConflict = memoryUsers.get(cleanUser);
  if (existingConflict && existingConflict.profile.ID_User !== 'USR-ADMIN-01') {
    throw new Error(`Username "${cleanUser}" sudah digunakan oleh akun lain.`);
  }
  for (const [k, rec] of memoryUsers.entries()) {
    if (rec.profile.ID_User === 'USR-ADMIN-01') {
      memoryUsers.delete(k);
    }
  }
  const adminProfile: UserProfile = {
    ID_User: 'USR-ADMIN-01',
    Username: cleanUser,
    Nama_Lengkap: namaLengkap?.trim() || 'Administrator Office',
    NIP: '198001012010011001',
    Jabatan: 'Admin Pengelola Layanan',
    Unit_Kerja: 'Office E-Kinerja Digital',
    Role: 'Admin',
    Is_Active: true,
    Paket_Sewa: 'Administrator',
    Nama_Penilai: '',
    NIP_Penilai: '',
    Jabatan_Penilai: '',
  };
  const passwordHash = hashPasswordScrypt(password);
  memoryUsers.set(cleanUser, { profile: adminProfile, passwordHash });
  return { profile: adminProfile, passwordHash };
}

export function createManagedUser(input: {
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
}): { profile: UserProfile; passwordHash: string } {
  ensureInitialSeedUsers();
  const cleanUsername = input.username.trim().toLowerCase();
  if (!cleanUsername || cleanUsername.length < 3) {
    throw new Error('Username minimal 3 karakter.');
  }
  if (!input.password || input.password.length < 6) {
    throw new Error('Kata sandi minimal 6 karakter.');
  }
  if (memoryUsers.has(cleanUsername)) {
    throw new Error('Username sudah terdaftar.');
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const expiresAt =
    input.expiresAt && /^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)
      ? input.expiresAt
      : addMonthsToIsoDate(todayIso, Math.max(1, Number(input.durationMonths || 1)));

  const sanitizedMenus = sanitizeAllowedMenus(input.allowedMenus);
  const effectiveMenus = sanitizedMenus !== undefined ? sanitizedMenus : [...DEFAULT_PEGAWAI_MENUS];

  const profile: UserProfile = {
    ID_User: `USR-${Date.now().toString().slice(-6)}`,
    Username: cleanUsername,
    Nama_Lengkap: input.namaLengkap.trim(),
    NIP: input.nip.trim() || '-',
    Jabatan: input.jabatan.trim() || 'Pegawai',
    Unit_Kerja: input.unitKerja.trim() || 'Instansi Pengguna',
    Role: 'Pegawai',
    Email: input.email?.trim() || '',
    Expires_At: expiresAt,
    Is_Active: true,
    Paket_Sewa: input.paketSewa?.trim() || 'Bulanan',
    Allowed_Menus: effectiveMenus,
    Google_Drive_Links: [],
    Active_Drive_Id: '',
    Nama_Penilai: '',
    NIP_Penilai: '',
    Jabatan_Penilai: '',
  };

  const passwordHash = hashPasswordScrypt(input.password);
  deletedUserIds.delete(profile.ID_User);
  pendingMenuSyncIds.add(profile.ID_User);
  pendingSettingsSyncIds.add(profile.ID_User);
  memoryUsers.set(cleanUsername, { profile, passwordHash });
  return { profile, passwordHash };
}

export function updateManagedUser(
  idUser: string,
  patch: {
    namaLengkap?: string;
    nip?: string;
    jabatan?: string;
    unitKerja?: string;
    email?: string;
    expiresAt?: string;
    extendMonths?: number;
    isActive?: boolean;
    paketSewa?: string;
    allowedMenus?: AppMenuKey[] | null;
    googleDriveLinks?: GoogleDriveTarget[];
    activeDriveId?: string;
    userSettings?: UserInstansiSettings | null;
    newPassword?: string;
  },
): { profile: UserProfile; passwordHash?: string } {
  const existing = findUserById(idUser);
  if (!existing) {
    throw new Error('Akun pengguna tidak ditemukan.');
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  let nextExpiry = existing.profile.Expires_At || todayIso;

  if (patch.expiresAt && /^\d{4}-\d{2}-\d{2}$/.test(patch.expiresAt)) {
    nextExpiry = patch.expiresAt;
  } else if (patch.extendMonths && Number(patch.extendMonths) > 0) {
    const base = nextExpiry > todayIso ? nextExpiry : todayIso;
    nextExpiry = addMonthsToIsoDate(base, Number(patch.extendMonths));
  }

  let nextAllowedMenus = existing.profile.Allowed_Menus;
  if (existing.profile.Role === 'Admin') {
    nextAllowedMenus = undefined;
  } else if (patch.allowedMenus === null) {
    nextAllowedMenus = [...DEFAULT_PEGAWAI_MENUS];
    pendingMenuSyncIds.add(idUser);
  } else if (patch.allowedMenus !== undefined) {
    nextAllowedMenus = sanitizeAllowedMenus(patch.allowedMenus) ?? [];
    pendingMenuSyncIds.add(idUser);
  }

  if (
    patch.userSettings !== undefined ||
    patch.googleDriveLinks !== undefined ||
    patch.activeDriveId !== undefined ||
    patch.namaLengkap !== undefined ||
    patch.nip !== undefined ||
    patch.jabatan !== undefined ||
    patch.unitKerja !== undefined ||
    patch.email !== undefined
  ) {
    pendingSettingsSyncIds.add(idUser);
  }

  const updatedProfile: UserProfile = {
    ...existing.profile,
    Nama_Lengkap: patch.namaLengkap?.trim() || existing.profile.Nama_Lengkap,
    NIP: patch.nip?.trim() || existing.profile.NIP,
    Jabatan: patch.jabatan?.trim() || existing.profile.Jabatan,
    Unit_Kerja: patch.unitKerja?.trim() || existing.profile.Unit_Kerja,
    Email: patch.email !== undefined ? patch.email.trim() : existing.profile.Email,
    Expires_At: existing.profile.Role === 'Admin' ? undefined : nextExpiry,
    Is_Active: patch.isActive !== undefined ? patch.isActive : existing.profile.Is_Active,
    Paket_Sewa: patch.paketSewa?.trim() || existing.profile.Paket_Sewa,
    Allowed_Menus: nextAllowedMenus,
    Google_Drive_Links:
      patch.googleDriveLinks !== undefined
        ? patch.googleDriveLinks
        : existing.profile.Google_Drive_Links,
    Active_Drive_Id:
      patch.activeDriveId !== undefined
        ? patch.activeDriveId
        : existing.profile.Active_Drive_Id,
    User_Settings:
      patch.userSettings === null
        ? undefined
        : patch.userSettings !== undefined
          ? sanitizeUserSettings(patch.userSettings)
          : existing.profile.User_Settings,
  };

  const nextHash =
    patch.newPassword && patch.newPassword.length >= 6
      ? hashPasswordScrypt(patch.newPassword)
      : existing.passwordHash;

  memoryUsers.set(existing.profile.Username.toLowerCase(), {
    profile: updatedProfile,
    passwordHash: nextHash,
  });

  return {
    profile: updatedProfile,
    passwordHash: patch.newPassword && patch.newPassword.length >= 6 ? nextHash : undefined,
  };
}

export function deleteManagedUser(idUser: string): boolean {
  const existing = findUserById(idUser);
  if (!existing || existing.profile.Role === 'Admin') return false;
  deletedUserIds.add(idUser);
  pendingMenuSyncIds.delete(idUser);
  pendingSettingsSyncIds.delete(idUser);
  return memoryUsers.delete(existing.profile.Username.toLowerCase());
}

export function getUserPasswordHash(idUser: string): string {
  return findUserById(idUser)?.passwordHash || '';
}

export interface AuthedRequest extends Request {
  authUser?: UserProfile;
}

export async function requireAuthSession(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ success: false, message: 'Sesi login diperlukan.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const decoded = verifySessionToken(token);
  if (!decoded) {
    res.status(401).json({ success: false, message: 'Sesi telah berakhir atau tidak valid.' });
    return;
  }
  if (authHydrator && (!authHydratedOnce || !findUserById(decoded.uid))) {
    authHydratedOnce = true;
    try {
      await authHydrator('auth-session');
    } catch {
      // Fall back to in-memory seed/session cache
    }
  }
  const rec = findUserById(decoded.uid);
  if (!rec) {
    res.status(401).json({ success: false, message: 'Akun tidak ditemukan.' });
    return;
  }
  const sub = checkAccountSubscriptionStatus(rec.profile);
  if (!sub.allowed) {
    res.status(403).json({
      success: false,
      code: sub.expired ? 'SUBSCRIPTION_EXPIRED' : 'ACCOUNT_DISABLED',
      expiresAt: rec.profile.Expires_At,
      message: 'Masa aktif akun berakhir atau dinonaktifkan. Hubungi Office.',
    });
    return;
  }
  req.authUser = rec.profile;
  next();
}

export function requireAdminSession(req: AuthedRequest, res: Response, next: NextFunction): void {
  void requireAuthSession(req, res, () => {
    if (req.authUser?.Role !== 'Admin') {
      res.status(403).json({ success: false, message: 'Hanya Admin yang dapat mengakses fitur ini.' });
      return;
    }
    next();
  });
}
