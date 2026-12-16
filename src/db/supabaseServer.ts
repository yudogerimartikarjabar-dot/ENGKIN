import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AdminMessage,
  AnalyzedAttachment,
  AppMenuKey,
  EkinerjaDatabase,
  FinalizedReportRecord,
  GeotagPosition,
  GoogleDriveTarget,
  InstansiSettings,
  MasterRHK,
  OrderInvoice,
  PaperOrientation,
  PaperSize,
  RealisasiKinerja,
  ShiftKerja,
  UserInstansiSettings,
  UserProfile,
} from '../types/ekinerja.ts';
import { INITIAL_EKINERJA_DB } from '../utils/seedData.ts';
import {
  buildMergedSettingsDriveLinks,
  buildRealisasiPhotoFields,
  classifySupabaseSchemaColumnError,
  classifySupabaseWriteProbeError,
  getRealisasiPhotos,
  maskSupabaseHost,
  prepareSupabaseUserRows,
  sanitizeAllowedMenus,
  sanitizeUserSettings,
  SUPABASE_SCHEMA_TABLES,
  type SupabaseUserUpsertRow,
} from '../utils/ekinerjaLogic.ts';
import {
  findUserById,
  getUserPasswordHash,
  hydrateAuthUsersFromList,
  hydrateSingleAuthUser,
  listAllUsers,
  markUserSyncedToRemote,
} from './authServer.ts';
import {
  getServerMonthlyPriceIdr,
  hydrateBillingFromSupabase,
  setServerMonthlyPriceIdr,
} from './billingServer.ts';

const DEFAULT_SUPABASE_URL = 'https://dbgizeeuacwwxnfvhlup.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_597f8JkjiaudDkKjhFN0hA_2S_CXuNh';

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL
  ).trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY
  ).trim();
  if (!url || !key) return null;
  return { url, key };
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const sig = `${cfg.url}::${cfg.key.slice(0, 12)}`;
  if (!cachedClient || cachedConfigKey !== sig) {
    cachedClient = createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedConfigKey = sig;
  }
  return cachedClient;
}

let supabaseWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueSupabaseWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = supabaseWriteQueue.then(task, task);
  supabaseWriteQueue = next.catch(() => {});
  return next;
}

interface DbUserRow {
  id_user: string;
  username?: string;
  password_hash?: string;
  nama_lengkap: string;
  nip: string;
  jabatan: string;
  unit_kerja: string;
  role?: 'Admin' | 'Pegawai';
  email?: string;
  expires_at?: string;
  is_active?: boolean;
  paket_sewa?: string;
  allowed_menus?: AppMenuKey[] | string | null;
  google_drive_links?: GoogleDriveTarget[] | string | null;
  active_drive_id?: string | null;
  user_settings?: UserInstansiSettings | string | null;
}

function parseJsonDriveLinks(raw: unknown): GoogleDriveTarget[] | undefined {
  if (!raw) return undefined;
  if (Array.isArray(raw)) return raw as GoogleDriveTarget[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as GoogleDriveTarget[];
    } catch {
      return undefined;
    }
  }
  return undefined;
}

async function upsertUsersRowsSafe(
  client: SupabaseClient,
  rows: SupabaseUserUpsertRow[],
): Promise<{ error: { code?: string; message: string } | null; usedFallback: boolean }> {
  if (!rows.length) return { error: null, usedFallback: false };
  const { error } = await client.from('ekinerja_users').upsert(rows);
  if (error && classifySupabaseSchemaColumnError(error.code, error.message)) {
    console.warn(
      'Supabase ekinerja_users belum memiliki kolom terbaru (allowed_menus/google_drive_links/user_settings). Jalankan skrip SQL terbaru:',
      error.message,
    );
    const coreRows = rows.map(
      ({
        allowed_menus: _am,
        google_drive_links: _gdl,
        active_drive_id: _adi,
        user_settings: _us,
        ...rest
      }) => rest,
    );
    const fallback = await client.from('ekinerja_users').upsert(coreRows);
    return { error: fallback.error, usedFallback: true };
  }
  return { error, usedFallback: false };
}

interface DbRhkRow {
  id_rhk: string;
  id_user: string;
  periode_tahun: number;
  jenis_rhk: 'Utama' | 'Tambahan';
  rencana_hasil_kerja: string;
  rencana_aksi: string;
  target_kuantitas: number;
  satuan: string;
  analisis_excel_json: string;
}

interface DbRealisasiRow {
  id_laporan: string;
  id_user: string;
  id_rhk: string;
  tanggal: string;
  judul_kegiatan: string;
  deskripsi_ai: string;
  kuantitas_realisasi: number;
  link_bukti: string;
  foto_base64_atau_url: string;
  foto_list?: string[] | string | null;
  status_verifikasi: string;
  jam_kegiatan: string;
  shift_kerja: ShiftKerja;
  urutan?: number;
  created_at?: string;
}

function parseJsonFotoList(raw: unknown, fallbackSingle?: string): string[] {
  const arr: string[] = [];
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === 'string' && v.trim()) arr.push(v.trim());
    }
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const v of parsed) {
          if (typeof v === 'string' && v.trim()) arr.push(v.trim());
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return getRealisasiPhotos({
    Foto_Base64_Atau_URL: fallbackSingle || '',
    Foto_List: arr,
  });
}

async function upsertRealisasiRowsSafe(
  client: SupabaseClient,
  rows: Array<{
    id_laporan: string;
    id_user: string;
    id_rhk: string;
    tanggal: string;
    judul_kegiatan: string;
    deskripsi_ai: string;
    kuantitas_realisasi: number;
    link_bukti: string;
    foto_base64_atau_url: string;
    foto_list: string[];
    status_verifikasi: string;
    jam_kegiatan: string;
    shift_kerja: ShiftKerja;
    urutan: number;
  }>,
) {
  if (!rows.length) return null;
  const { error } = await client.from('ekinerja_realisasi').upsert(rows);
  if (error && classifySupabaseSchemaColumnError(error.code, error.message)) {
    console.warn(
      'Supabase ekinerja_realisasi belum memiliki kolom foto_list. Jalankan skrip SQL terbaru:',
      error.message,
    );
    const coreRows = rows.map(({ foto_list: _fl, ...rest }) => rest);
    const fallback = await client.from('ekinerja_realisasi').upsert(coreRows);
    return fallback.error;
  }
  return error;
}

interface DbAttachmentRow {
  id_lampiran: string;
  id_user: string;
  id_rhk: string;
  tanggal: string;
  file_name: string;
  file_type: 'image' | 'excel' | 'pdf' | 'word';
  mime_type: string;
  ringkasan_akademis: string;
  temuan_utama: string[];
  rekomendasi: string;
  preview_data_url: string;
  excel_data: AnalyzedAttachment['Excel_Data'] | null;
  created_at: string;
}

interface DbFinalizedRow {
  id_final: string;
  id_user: string;
  title: string;
  tanggal: string;
  rhk_label: string;
  total_menit_kerja: number;
  drive_target_label?: string;
  drive_folder_url?: string;
  created_at: string;
}

interface DbSettingsRow {
  id: string;
  nama_instansi: string;
  alamat_kop: string;
  judul_laporan: string;
  logo_kiri_base64: string;
  logo_kanan_base64: string;
  tempat_ttd: string;
  paper_size: PaperSize;
  paper_orientation: PaperOrientation;
  paper_margin_mm: number;
  office_contact_name?: string;
  office_contact_phone?: string;
  office_contact_email?: string;
  payment_bank_name?: string;
  payment_account_number?: string;
  payment_account_holder?: string;
  payment_ewallet?: string;
  payment_notes?: string;
  monthly_price_idr?: number;
  supabase_auto_sync?: boolean;
  supabase_last_sync_at?: string;
  geotag_logo_base64?: string;
  geotag_label?: string;
  geotag_position?: GeotagPosition;
  geotag_show_logo?: boolean;
  geotag_show_coords?: boolean;
  geotag_show_timestamp?: boolean;
  google_drive_links?: GoogleDriveTarget[] | string | null;
  active_drive_id?: string;
}

interface DbOrderRow {
  id_order: string;
  nomor_invoice: string;
  id_user: string;
  username: string;
  nama_pemesan: string;
  unit_kerja: string;
  paket_sewa: string;
  durasi_bulan: number;
  harga_satuan: number;
  total_tagihan: number;
  status_pembayaran: OrderInvoice['Status_Pembayaran'];
  tanggal_order: string;
  jatuh_tempo: string;
  metode_bayar?: string;
  bukti_catatan?: string;
  tanggal_bayar?: string;
  created_at: string;
}

interface DbMessageRow {
  id_pesan: string;
  id_user: string;
  username: string;
  nama_pengirim: string;
  kategori: AdminMessage['Kategori'];
  subjek: string;
  isi_pesan: string;
  id_order_terkait?: string;
  balasan_admin?: string;
  dibalas_oleh?: string;
  dibalas_pada?: string;
  status_pesan: 'Terkirim' | 'Dibalas';
  created_at: string;
}

async function upsertSettingsRowSafe(client: SupabaseClient, s: InstansiSettings) {
  const corePayload = {
    id: 'default',
    nama_instansi: s.NAMA_INSTANSI,
    alamat_kop: s.ALAMAT_KOP,
    judul_laporan: s.JUDUL_LAPORAN,
    logo_kiri_base64: s.LOGO_KIRI_BASE64 || '',
    logo_kanan_base64: s.LOGO_KANAN_BASE64 || '',
    tempat_ttd: s.TEMPAT_TTD,
    paper_size: s.PAPER_SIZE || 'A4',
    paper_orientation: s.PAPER_ORIENTATION || 'portrait',
    paper_margin_mm: s.PAPER_MARGIN_MM ?? 15,
    office_contact_name: s.OFFICE_CONTACT_NAME || 'Office E-Kinerja Digital',
    office_contact_phone: s.OFFICE_CONTACT_PHONE || '0812-3456-7890',
    office_contact_email: s.OFFICE_CONTACT_EMAIL || 'office@ekinerja-digital.id',
    payment_bank_name: s.PAYMENT_BANK_NAME || 'Bank BRI / Bank Mandiri',
    payment_account_number: s.PAYMENT_ACCOUNT_NUMBER || '0123-01-004567-50-8',
    payment_account_holder: s.PAYMENT_ACCOUNT_HOLDER || 'Office E-Kinerja Digital',
    payment_ewallet: s.PAYMENT_EWALLET || 'QRIS / DANA / OVO (0812-3456-7890)',
    payment_notes: s.PAYMENT_NOTES || '',
    monthly_price_idr: s.MONTHLY_PRICE_IDR ?? 50000,
    updated_at: new Date().toISOString(),
  };

  const cleanExtended = {
    ...corePayload,
    supabase_auto_sync: s.SUPABASE_AUTO_SYNC ?? true,
    supabase_last_sync_at: s.SUPABASE_LAST_SYNC_AT || '',
    geotag_logo_base64: s.GEOTAG_LOGO_BASE64 || '',
    geotag_label: s.GEOTAG_LABEL || 'Sekolah Rakyat Terintegrasi 16 Bandung',
    geotag_position: s.GEOTAG_POSITION || 'bottom-left',
    geotag_show_logo: s.GEOTAG_SHOW_LOGO ?? true,
    geotag_show_coords: s.GEOTAG_SHOW_COORDS ?? true,
    geotag_show_timestamp: s.GEOTAG_SHOW_TIMESTAMP ?? true,
    google_drive_links: s.GOOGLE_DRIVE_LINKS || [],
    active_drive_id: s.ACTIVE_DRIVE_ID || '',
  };

  const { error } = await client.from('ekinerja_settings').upsert(cleanExtended);
  if (error && classifySupabaseSchemaColumnError(error.code, error.message)) {
    console.warn(
      'Supabase ekinerja_settings belum memiliki kolom terbaru (geotag/drive). Jalankan skrip SQL terbaru agar seluruh kolom tersimpan:',
      error.message,
    );
    const fallback = await client.from('ekinerja_settings').upsert(corePayload);
    return fallback.error;
  }
  return error;
}

async function upsertFinalizedReportsSafe(
  client: SupabaseClient,
  reports: FinalizedReportRecord[],
) {
  const extendedRows = reports.map((f) => ({
    id_final: f.ID_Final,
    id_user: f.ID_User,
    title: f.Title,
    tanggal: f.Tanggal,
    rhk_label: f.RHK_Label,
    total_menit_kerja: f.Total_Menit_Kerja,
    drive_target_label: f.Drive_Target_Label || '',
    drive_folder_url: f.Drive_Folder_Url || '',
  }));

  const { error } = await client.from('ekinerja_finalized_reports').upsert(extendedRows);
  if (error && classifySupabaseSchemaColumnError(error.code, error.message)) {
    console.warn(
      'Supabase ekinerja_finalized_reports belum memiliki kolom drive_target_label/drive_folder_url. Jalankan skrip SQL terbaru:',
      error.message,
    );
    const coreRows = reports.map((f) => ({
      id_final: f.ID_Final,
      id_user: f.ID_User,
      title: f.Title,
      tanggal: f.Tanggal,
      rhk_label: f.RHK_Label,
      total_menit_kerja: f.Total_Menit_Kerja,
    }));
    const fallback = await client.from('ekinerja_finalized_reports').upsert(coreRows);
    return fallback.error;
  }
  return error;
}

export async function seedSupabaseDatabase(client: SupabaseClient): Promise<EkinerjaDatabase> {
  const seed = structuredClone(INITIAL_EKINERJA_DB);
  const memUsers = listAllUsers();
  const { rows: seedUserRows } = prepareSupabaseUserRows({
    serverUsers: memUsers,
    clientUsers: seed.users,
    getPasswordHash: getUserPasswordHash,
  });
  const seedUsers: UserProfile[] = seedUserRows.map((row) => ({
    ID_User: row.id_user,
    Username: row.username,
    Nama_Lengkap: row.nama_lengkap,
    NIP: row.nip,
    Jabatan: row.jabatan,
    Unit_Kerja: row.unit_kerja,
    Role: row.role,
    Email: row.email,
    Expires_At: row.expires_at,
    Is_Active: row.is_active,
    Paket_Sewa: row.paket_sewa,
    Allowed_Menus: row.allowed_menus ?? undefined,
    Google_Drive_Links: row.google_drive_links,
    Active_Drive_Id: row.active_drive_id,
    User_Settings: sanitizeUserSettings(row.user_settings),
    Nama_Penilai: '',
    NIP_Penilai: '',
    Jabatan_Penilai: '',
  }));

  const { error: uErr } = await upsertUsersRowsSafe(client, seedUserRows);
  if (uErr) throw new Error('Gagal menyimpan data pengguna awal ke Supabase.', { cause: uErr });

  if (seed.rhk.length) {
    const { error: rErr } = await client.from('ekinerja_rhk').upsert(
      seed.rhk.map((r) => ({
        id_rhk: r.ID_RHK,
        id_user: r.ID_User,
        periode_tahun: r.Periode_Tahun,
        jenis_rhk: r.Jenis_RHK,
        rencana_hasil_kerja: r.Rencana_Hasil_Kerja,
        rencana_aksi: r.Rencana_Aksi,
        target_kuantitas: r.Target_Kuantitas,
        satuan: r.Satuan,
        analisis_excel_json: r.Analisis_Excel_JSON || '',
      })),
    );
    if (rErr) throw new Error('Gagal menyimpan data RHK awal ke Supabase.', { cause: rErr });
  }

  if (seed.realisasi.length) {
    const lErr = await upsertRealisasiRowsSafe(
      client,
      seed.realisasi.map((l) => {
        const pf = buildRealisasiPhotoFields(getRealisasiPhotos(l));
        return {
          id_laporan: l.ID_Laporan,
          id_user: l.ID_User,
          id_rhk: l.ID_RHK,
          tanggal: l.Tanggal,
          judul_kegiatan: l.Judul_Kegiatan,
          deskripsi_ai: l.Deskripsi_AI,
          kuantitas_realisasi: l.Kuantitas_Realisasi,
          link_bukti: l.Link_Bukti || '',
          foto_base64_atau_url: pf.Foto_Base64_Atau_URL,
          foto_list: pf.Foto_List,
          status_verifikasi: l.Status_Verifikasi,
          jam_kegiatan: l.Jam_Kegiatan || '',
          shift_kerja: l.Shift_Kerja,
          urutan: l.Urutan ?? 1,
        };
      }),
    );
    if (lErr) throw new Error('Gagal menyimpan data realisasi awal ke Supabase.', { cause: lErr });
  }

  const s = seed.settings;
  const sErr = await upsertSettingsRowSafe(client, s);
  if (sErr) throw new Error('Gagal menyimpan pengaturan awal ke Supabase.', { cause: sErr });

  if (seed.orders?.length) {
    const { error: oErr } = await client.from('ekinerja_orders').upsert(
      seed.orders.map((o) => ({
        id_order: o.ID_Order,
        nomor_invoice: o.Nomor_Invoice,
        id_user: o.ID_User,
        username: o.Username,
        nama_pemesan: o.Nama_Pemesan,
        unit_kerja: o.Unit_Kerja,
        paket_sewa: o.Paket_Sewa,
        durasi_bulan: o.Durasi_Bulan,
        harga_satuan: o.Harga_Satuan,
        total_tagihan: o.Total_Tagihan,
        status_pembayaran: o.Status_Pembayaran,
        tanggal_order: o.Tanggal_Order,
        jatuh_tempo: o.Jatuh_Tempo,
        metode_bayar: o.Metode_Bayar || '',
        bukti_catatan: o.Bukti_Catatan || '',
        tanggal_bayar: o.Tanggal_Bayar || '',
      })),
    );
    if (oErr) throw new Error('Gagal menyimpan tagihan awal ke Supabase.', { cause: oErr });
  }

  seed.users = seedUsers;
  hydrateAuthUsersFromList(seedUsers);
  hydrateBillingFromSupabase({
    orders: seed.orders,
    messages: seed.messages,
    monthlyPriceIdr: seed.settings.MONTHLY_PRICE_IDR,
  });

  return seed;
}

export async function fetchSupabaseDatabase(): Promise<EkinerjaDatabase | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const [usersRes, rhkRes, realisasiRes, attachRes, finalRes, ordersRes, msgRes, settingsRes] =
    await Promise.all([
      client.from('ekinerja_users').select('*'),
      client.from('ekinerja_rhk').select('*').order('id_rhk', { ascending: true }),
      client
        .from('ekinerja_realisasi')
        .select('*')
        .order('tanggal', { ascending: true })
        .order('urutan', { ascending: true }),
      client.from('ekinerja_attachments').select('*').order('created_at', { ascending: true }),
      client.from('ekinerja_finalized_reports').select('*').order('created_at', { ascending: false }),
      client.from('ekinerja_orders').select('*').order('created_at', { ascending: false }),
      client.from('ekinerja_messages').select('*').order('created_at', { ascending: false }),
      client.from('ekinerja_settings').select('*').eq('id', 'default').maybeSingle(),
    ]);

  const firstErr =
    usersRes.error ||
    rhkRes.error ||
    realisasiRes.error ||
    attachRes.error ||
    finalRes.error ||
    ordersRes.error ||
    msgRes.error ||
    settingsRes.error;
  if (firstErr) {
    throw new Error('Gagal membaca data dari Supabase.', { cause: firstErr });
  }

  const userRows = (usersRes.data || []) as DbUserRow[];
  if (!userRows.length) {
    return seedSupabaseDatabase(client);
  }

  const hasAllowedMenusCol = userRows.some((u) =>
    Object.prototype.hasOwnProperty.call(u, 'allowed_menus'),
  );
  const hasUserSettingsCol = userRows.some((u) =>
    Object.prototype.hasOwnProperty.call(u, 'user_settings'),
  );
  const hasDriveLinksCol = userRows.some((u) =>
    Object.prototype.hasOwnProperty.call(u, 'google_drive_links'),
  );
  const hasActiveDriveCol = userRows.some((u) =>
    Object.prototype.hasOwnProperty.call(u, 'active_drive_id'),
  );

  const hashesById: Record<string, string> = {};
  const parsedUsers: UserProfile[] = userRows.map((u) => {
    if (u.password_hash) hashesById[u.id_user] = u.password_hash;
    return {
      ID_User: u.id_user,
      Username: u.username || u.id_user.toLowerCase(),
      Nama_Lengkap: u.nama_lengkap,
      NIP: u.nip,
      Jabatan: u.jabatan,
      Unit_Kerja: u.unit_kerja,
      Role: u.role === 'Admin' ? 'Admin' : 'Pegawai',
      Email: u.email || '',
      Expires_At: u.expires_at || '2027-01-10',
      Is_Active: u.is_active ?? true,
      Paket_Sewa: u.paket_sewa || 'Bulanan',
      Allowed_Menus: sanitizeAllowedMenus(u.allowed_menus),
      Google_Drive_Links: parseJsonDriveLinks(u.google_drive_links),
      Active_Drive_Id: u.active_drive_id || '',
      User_Settings: sanitizeUserSettings(u.user_settings),
      Nama_Penilai: '',
      NIP_Penilai: '',
      Jabatan_Penilai: '',
    };
  });

  hydrateAuthUsersFromList(parsedUsers, hashesById, {
    preserveMissingAllowedMenus: !hasAllowedMenusCol,
    preserveMissingUserSettings: !hasUserSettingsCol,
    preserveMissingDriveLinks: !hasDriveLinksCol,
    preserveMissingActiveDriveId: !hasActiveDriveCol,
  });

  const hydratedById = new Map(listAllUsers().map((u) => [u.ID_User, u]));
  const users: UserProfile[] = parsedUsers.map((u) => hydratedById.get(u.ID_User) || u);

  const rhk: MasterRHK[] = ((rhkRes.data || []) as DbRhkRow[]).map((r) => ({
    ID_RHK: r.id_rhk,
    ID_User: r.id_user,
    Periode_Tahun: Number(r.periode_tahun || 2026),
    Jenis_RHK: r.jenis_rhk === 'Tambahan' ? 'Tambahan' : 'Utama',
    Rencana_Hasil_Kerja: r.rencana_hasil_kerja,
    Rencana_Aksi: r.rencana_aksi,
    Target_Kuantitas: Number(r.target_kuantitas || 1),
    Satuan: r.satuan || 'Laporan',
    Analisis_Excel_JSON: r.analisis_excel_json || '',
  }));

  const realisasi: RealisasiKinerja[] = ((realisasiRes.data || []) as DbRealisasiRow[]).map((l) => {
    const photos = parseJsonFotoList(l.foto_list, l.foto_base64_atau_url);
    return {
      ID_Laporan: l.id_laporan,
      ID_User: l.id_user,
      ID_RHK: l.id_rhk,
      Tanggal: l.tanggal,
      Judul_Kegiatan: l.judul_kegiatan,
      Deskripsi_AI: l.deskripsi_ai,
      Kuantitas_Realisasi: Number(l.kuantitas_realisasi || 1),
      Link_Bukti: l.link_bukti || '',
      Foto_Base64_Atau_URL: photos[0] || l.foto_base64_atau_url || '',
      Foto_List: photos,
      Status_Verifikasi: 'Selesai',
      Catatan_Penilai: '',
      Jam_Kegiatan: l.jam_kegiatan || '',
      Shift_Kerja: l.shift_kerja || 'Pagi',
      Urutan: l.urutan ?? 1,
      Created_At: l.created_at,
    };
  });

  const attachments: AnalyzedAttachment[] = ((attachRes.data || []) as DbAttachmentRow[]).map(
    (a) => ({
      ID_Lampiran: a.id_lampiran,
      ID_User: a.id_user,
      ID_RHK: a.id_rhk || '',
      Tanggal: a.tanggal,
      File_Name: a.file_name,
      File_Type: a.file_type,
      Mime_Type: a.mime_type || '',
      Ringkasan_Akademis: a.ringkasan_akademis || '',
      Temuan_Utama: Array.isArray(a.temuan_utama) ? a.temuan_utama : [],
      Rekomendasi: a.rekomendasi || '',
      Preview_Data_URL: a.preview_data_url || '',
      Excel_Data: a.excel_data || undefined,
      Created_At: a.created_at,
    }),
  );

  const finalizedReports: FinalizedReportRecord[] = ((finalRes.data || []) as DbFinalizedRow[]).map(
    (f) => ({
      ID_Final: f.id_final,
      ID_User: f.id_user,
      Title: f.title,
      Tanggal: f.tanggal,
      RHK_Label: f.rhk_label,
      Total_Menit_Kerja: Number(f.total_menit_kerja || 0),
      Drive_Target_Label: f.drive_target_label || '',
      Drive_Folder_Url: f.drive_folder_url || '',
      Created_At: f.created_at,
    }),
  );

  const orders: OrderInvoice[] = ((ordersRes.data || []) as DbOrderRow[]).map((o) => ({
    ID_Order: o.id_order,
    Nomor_Invoice: o.nomor_invoice,
    ID_User: o.id_user,
    Username: o.username || '',
    Nama_Pemesan: o.nama_pemesan,
    Unit_Kerja: o.unit_kerja || '',
    Paket_Sewa: o.paket_sewa,
    Durasi_Bulan: Number(o.durasi_bulan || 1),
    Harga_Satuan: Number(o.harga_satuan || 50000),
    Total_Tagihan: Number(o.total_tagihan || 0),
    Status_Pembayaran: o.status_pembayaran || 'Belum Dibayar',
    Tanggal_Order: o.tanggal_order,
    Jatuh_Tempo: o.jatuh_tempo,
    Metode_Bayar: o.metode_bayar || '',
    Bukti_Catatan: o.bukti_catatan || '',
    Tanggal_Bayar: o.tanggal_bayar || '',
    Created_At: o.created_at,
  }));

  const messages: AdminMessage[] = ((msgRes.data || []) as DbMessageRow[]).map((m) => ({
    ID_Pesan: m.id_pesan,
    ID_User: m.id_user,
    Username: m.username || '',
    Nama_Pengirim: m.nama_pengirim,
    Kategori: m.kategori || 'Umum',
    Subjek: m.subjek,
    Isi_Pesan: m.isi_pesan,
    ID_Order_Terkait: m.id_order_terkait || '',
    Balasan_Admin: m.balasan_admin || '',
    Dibalas_Oleh: m.dibalas_oleh || '',
    Dibalas_Pada: m.dibalas_pada || '',
    Status_Pesan: m.status_pesan === 'Dibalas' ? 'Dibalas' : 'Terkirim',
    Created_At: m.created_at,
  }));

  const sRow = settingsRes.data as DbSettingsRow | null;
  let parsedDriveLinks: GoogleDriveTarget[] | undefined;
  if (sRow?.google_drive_links) {
    if (Array.isArray(sRow.google_drive_links)) {
      parsedDriveLinks = sRow.google_drive_links;
    } else if (typeof sRow.google_drive_links === 'string') {
      try {
        const arr = JSON.parse(sRow.google_drive_links);
        if (Array.isArray(arr)) parsedDriveLinks = arr;
      } catch {
        // ignore invalid json
      }
    }
  }

  const settings: InstansiSettings = sRow
    ? {
        NAMA_INSTANSI: sRow.nama_instansi,
        ALAMAT_KOP: sRow.alamat_kop,
        JUDUL_LAPORAN: sRow.judul_laporan,
        LOGO_KIRI_BASE64: sRow.logo_kiri_base64 || '',
        LOGO_KANAN_BASE64: sRow.logo_kanan_base64 || '',
        TEMPAT_TTD: sRow.tempat_ttd,
        PAPER_SIZE: sRow.paper_size || 'A4',
        PAPER_ORIENTATION: sRow.paper_orientation || 'portrait',
        PAPER_MARGIN_MM: Number(sRow.paper_margin_mm ?? 15),
        OFFICE_CONTACT_NAME: sRow.office_contact_name || 'Office E-Kinerja Digital',
        OFFICE_CONTACT_PHONE: sRow.office_contact_phone || '0812-3456-7890',
        OFFICE_CONTACT_EMAIL: sRow.office_contact_email || 'office@ekinerja-digital.id',
        PAYMENT_BANK_NAME: sRow.payment_bank_name || 'Bank BRI / Bank Mandiri',
        PAYMENT_ACCOUNT_NUMBER: sRow.payment_account_number || '0123-01-004567-50-8',
        PAYMENT_ACCOUNT_HOLDER: sRow.payment_account_holder || 'Office E-Kinerja Digital',
        PAYMENT_EWALLET: sRow.payment_ewallet || 'QRIS / DANA / OVO (0812-3456-7890)',
        PAYMENT_NOTES: sRow.payment_notes || '',
        MONTHLY_PRICE_IDR: Number(sRow.monthly_price_idr ?? 50000),
        SUPABASE_AUTO_SYNC: sRow.supabase_auto_sync ?? true,
        SUPABASE_LAST_SYNC_AT: sRow.supabase_last_sync_at || '',
        GEOTAG_LOGO_BASE64: sRow.geotag_logo_base64 || '',
        GEOTAG_LABEL: sRow.geotag_label || INITIAL_EKINERJA_DB.settings.GEOTAG_LABEL,
        GEOTAG_POSITION: sRow.geotag_position || 'bottom-left',
        GEOTAG_SHOW_LOGO: sRow.geotag_show_logo ?? true,
        GEOTAG_SHOW_COORDS: sRow.geotag_show_coords ?? true,
        GEOTAG_SHOW_TIMESTAMP: sRow.geotag_show_timestamp ?? true,
        GOOGLE_DRIVE_LINKS:
          parsedDriveLinks && parsedDriveLinks.length
            ? parsedDriveLinks
            : INITIAL_EKINERJA_DB.settings.GOOGLE_DRIVE_LINKS,
        ACTIVE_DRIVE_ID: sRow.active_drive_id || INITIAL_EKINERJA_DB.settings.ACTIVE_DRIVE_ID || '',
      }
    : structuredClone(INITIAL_EKINERJA_DB.settings);

  hydrateBillingFromSupabase({
    orders,
    messages,
    monthlyPriceIdr: settings.MONTHLY_PRICE_IDR,
  });

  return { users, rhk, realisasi, attachments, finalizedReports, orders, messages, settings };
}

export async function syncFullDatabaseToSupabase(
  db: EkinerjaDatabase,
  actorUserId?: string,
): Promise<void> {
  return enqueueSupabaseWrite(async () => {
    const client = getSupabaseClient();
    if (!client) return;

    const remoteUsersRes = await client
      .from('ekinerja_users')
      .select('id_user, username, password_hash');
    const remoteExisting =
      !remoteUsersRes.error && Array.isArray(remoteUsersRes.data) ? remoteUsersRes.data : [];

    const { rows: userUpsertRows, validUserIds, idRemap } = prepareSupabaseUserRows({
      serverUsers: listAllUsers(),
      clientUsers: db.users,
      actorUserId,
      remoteExisting,
      getPasswordHash: getUserPasswordHash,
    });

    if (userUpsertRows.length) {
      const { error, usedFallback } = await upsertUsersRowsSafe(client, userUpsertRows);
      if (error) {
        console.error('Supabase ekinerja_users upsert error detail:', error);
        throw new Error('Gagal menyimpan pengguna ke Supabase.', { cause: error });
      }
      if (!usedFallback) {
        for (const r of userUpsertRows) {
          markUserSyncedToRemote(r.id_user, { menusSynced: true, settingsSynced: true });
        }
      }
    }

    const resolveUserId = (rawId: string): string => {
      const remapped = idRemap[rawId] || rawId;
      if (validUserIds.has(remapped)) return remapped;
      return userUpsertRows[0]?.id_user || remapped;
    };

    const s = db.settings;
    setServerMonthlyPriceIdr(s.MONTHLY_PRICE_IDR);
    const sErr = await upsertSettingsRowSafe(client, s);
    if (sErr) throw new Error('Gagal menyimpan pengaturan ke Supabase.', { cause: sErr });

    const validRhkIds = new Set<string>();
    const rhkRows = db.rhk
      .filter((r) => Boolean(r?.ID_RHK))
      .map((r) => {
        validRhkIds.add(r.ID_RHK);
        return {
          id_rhk: r.ID_RHK,
          id_user: resolveUserId(r.ID_User),
          periode_tahun: Number(r.Periode_Tahun) || 2026,
          jenis_rhk: r.Jenis_RHK === 'Tambahan' ? 'Tambahan' : 'Utama',
          rencana_hasil_kerja: r.Rencana_Hasil_Kerja || 'Rencana Hasil Kerja',
          rencana_aksi: r.Rencana_Aksi || '',
          target_kuantitas: Number(r.Target_Kuantitas) || 1,
          satuan: r.Satuan || 'Laporan',
          analisis_excel_json: r.Analisis_Excel_JSON || '',
        };
      });

    if (rhkRows.length) {
      const { error: rUpErr } = await client.from('ekinerja_rhk').upsert(rhkRows);
      if (rUpErr) throw new Error('Gagal menyinkronkan RHK ke Supabase.', { cause: rUpErr });
    }

    const existingRhkRes = await client.from('ekinerja_rhk').select('id_rhk');
    if (!existingRhkRes.error && existingRhkRes.data) {
      const toDelete = existingRhkRes.data
        .map((row: { id_rhk: string }) => row.id_rhk)
        .filter((id) => !validRhkIds.has(id));
      if (toDelete.length) {
        const { error: delRhkErr } = await client.from('ekinerja_rhk').delete().in('id_rhk', toDelete);
        if (delRhkErr) throw new Error('Gagal menghapus RHK lama di Supabase.', { cause: delRhkErr });
      }
    }

    const realisasiRows = db.realisasi
      .filter((l) => Boolean(l?.ID_Laporan) && validRhkIds.has(l.ID_RHK))
      .map((l) => {
        const pf = buildRealisasiPhotoFields(getRealisasiPhotos(l));
        return {
          id_laporan: l.ID_Laporan,
          id_user: resolveUserId(l.ID_User),
          id_rhk: l.ID_RHK,
          tanggal: l.Tanggal || new Date().toISOString().slice(0, 10),
          judul_kegiatan: l.Judul_Kegiatan || 'Kegiatan Harian',
          deskripsi_ai: l.Deskripsi_AI || '',
          kuantitas_realisasi: Number(l.Kuantitas_Realisasi) || 1,
          link_bukti: l.Link_Bukti || '',
          foto_base64_atau_url: pf.Foto_Base64_Atau_URL,
          foto_list: pf.Foto_List,
          status_verifikasi: l.Status_Verifikasi || 'Selesai',
          jam_kegiatan: l.Jam_Kegiatan || '',
          shift_kerja: l.Shift_Kerja || 'Pagi',
          urutan: Number(l.Urutan ?? 1) || 1,
        };
      });

    if (realisasiRows.length) {
      const lUpErr = await upsertRealisasiRowsSafe(client, realisasiRows);
      if (lUpErr) throw new Error('Gagal menyinkronkan realisasi ke Supabase.', { cause: lUpErr });
    }

    const existingLapRes = await client.from('ekinerja_realisasi').select('id_laporan');
    if (!existingLapRes.error && existingLapRes.data) {
      const validLapIds = new Set(realisasiRows.map((l) => l.id_laporan));
      const toDeleteLap = existingLapRes.data
        .map((row: { id_laporan: string }) => row.id_laporan)
        .filter((id) => !validLapIds.has(id));
      if (toDeleteLap.length) {
        const { error: delLapErr } = await client
          .from('ekinerja_realisasi')
          .delete()
          .in('id_laporan', toDeleteLap);
        if (delLapErr) {
          throw new Error('Gagal menghapus realisasi lama di Supabase.', { cause: delLapErr });
        }
      }
    }

    if (db.attachments?.length) {
      const { error: aUpErr } = await client.from('ekinerja_attachments').upsert(
        db.attachments.map((a) => ({
          id_lampiran: a.ID_Lampiran,
          id_user: resolveUserId(a.ID_User),
          id_rhk: a.ID_RHK || '',
          tanggal: a.Tanggal || '',
          file_name: a.File_Name || 'dokumen',
          file_type: a.File_Type || 'image',
          mime_type: a.Mime_Type || '',
          ringkasan_akademis: a.Ringkasan_Akademis || '',
          temuan_utama: Array.isArray(a.Temuan_Utama) ? a.Temuan_Utama : [],
          rekomendasi: a.Rekomendasi || '',
          preview_data_url: a.Preview_Data_URL || '',
          excel_data: a.Excel_Data || null,
        })),
      );
      if (aUpErr) throw new Error('Gagal menyinkronkan lampiran ke Supabase.', { cause: aUpErr });
    }

    const existingAttRes = await client.from('ekinerja_attachments').select('id_lampiran');
    if (!existingAttRes.error && existingAttRes.data) {
      const validAttIds = new Set((db.attachments || []).map((a) => a.ID_Lampiran));
      const toDeleteAtt = existingAttRes.data
        .map((row: { id_lampiran: string }) => row.id_lampiran)
        .filter((id) => !validAttIds.has(id));
      if (toDeleteAtt.length) {
        const { error: delAttErr } = await client
          .from('ekinerja_attachments')
          .delete()
          .in('id_lampiran', toDeleteAtt);
        if (delAttErr) {
          throw new Error('Gagal menghapus lampiran lama di Supabase.', { cause: delAttErr });
        }
      }
    }

    if (db.finalizedReports?.length) {
      const fUpErr = await upsertFinalizedReportsSafe(
        client,
        db.finalizedReports.map((f) => ({ ...f, ID_User: resolveUserId(f.ID_User) })),
      );
      if (fUpErr) throw new Error('Gagal menyinkronkan arsip final ke Supabase.', { cause: fUpErr });
    }

    const existingFinRes = await client.from('ekinerja_finalized_reports').select('id_final');
    if (!existingFinRes.error && existingFinRes.data) {
      const validFinIds = new Set((db.finalizedReports || []).map((f) => f.ID_Final));
      const toDeleteFin = existingFinRes.data
        .map((row: { id_final: string }) => row.id_final)
        .filter((id) => !validFinIds.has(id));
      if (toDeleteFin.length) {
        const { error: delFinErr } = await client
          .from('ekinerja_finalized_reports')
          .delete()
          .in('id_final', toDeleteFin);
        if (delFinErr) {
          throw new Error('Gagal menghapus arsip final lama di Supabase.', { cause: delFinErr });
        }
      }
    }

    if (db.orders?.length) {
      const { error: oUpErr } = await client.from('ekinerja_orders').upsert(
        db.orders.map((o) => ({
          id_order: o.ID_Order,
          nomor_invoice: o.Nomor_Invoice,
          id_user: resolveUserId(o.ID_User),
          username: o.Username || '',
          nama_pemesan: o.Nama_Pemesan || '',
          unit_kerja: o.Unit_Kerja || '',
          paket_sewa: o.Paket_Sewa || 'Bulanan',
          durasi_bulan: Number(o.Durasi_Bulan) || 1,
          harga_satuan: Number(o.Harga_Satuan) || 50000,
          total_tagihan: Number(o.Total_Tagihan) || 0,
          status_pembayaran: o.Status_Pembayaran || 'Belum Dibayar',
          tanggal_order: o.Tanggal_Order || '',
          jatuh_tempo: o.Jatuh_Tempo || '',
          metode_bayar: o.Metode_Bayar || '',
          bukti_catatan: o.Bukti_Catatan || '',
          tanggal_bayar: o.Tanggal_Bayar || '',
        })),
      );
      if (oUpErr) throw new Error('Gagal menyinkronkan pesanan/invoice ke Supabase.', { cause: oUpErr });
    }

    if (db.messages?.length) {
      const { error: mUpErr } = await client.from('ekinerja_messages').upsert(
        db.messages.map((m) => ({
          id_pesan: m.ID_Pesan,
          id_user: m.ID_User || '',
          username: m.Username || '',
          nama_pengirim: m.Nama_Pengirim || '',
          kategori: m.Kategori || 'Umum',
          subjek: m.Subjek || 'Pesan',
          isi_pesan: m.Isi_Pesan || '',
          id_order_terkait: m.ID_Order_Terkait || '',
          balasan_admin: m.Balasan_Admin || '',
          dibalas_oleh: m.Dibalas_Oleh || '',
          dibalas_pada: m.Dibalas_Pada || '',
          status_pesan: m.Status_Pesan || 'Terkirim',
        })),
      );
      if (mUpErr) throw new Error('Gagal menyinkronkan pesan ke Supabase.', { cause: mUpErr });
    }
  });
}

export async function upsertOrderToSupabase(order: OrderInvoice): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('ekinerja_orders').upsert({
    id_order: order.ID_Order,
    nomor_invoice: order.Nomor_Invoice,
    id_user: order.ID_User,
    username: order.Username,
    nama_pemesan: order.Nama_Pemesan,
    unit_kerja: order.Unit_Kerja,
    paket_sewa: order.Paket_Sewa,
    durasi_bulan: order.Durasi_Bulan,
    harga_satuan: order.Harga_Satuan,
    total_tagihan: order.Total_Tagihan,
    status_pembayaran: order.Status_Pembayaran,
    tanggal_order: order.Tanggal_Order,
    jatuh_tempo: order.Jatuh_Tempo,
    metode_bayar: order.Metode_Bayar || '',
    bukti_catatan: order.Bukti_Catatan || '',
    tanggal_bayar: order.Tanggal_Bayar || '',
  });
  if (error) console.warn('Supabase upsert order warning:', error.message);
}

export async function upsertMessageToSupabase(message: AdminMessage): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('ekinerja_messages').upsert({
    id_pesan: message.ID_Pesan,
    id_user: message.ID_User,
    username: message.Username,
    nama_pengirim: message.Nama_Pengirim,
    kategori: message.Kategori,
    subjek: message.Subjek,
    isi_pesan: message.Isi_Pesan,
    id_order_terkait: message.ID_Order_Terkait || '',
    balasan_admin: message.Balasan_Admin || '',
    dibalas_oleh: message.Dibalas_Oleh || '',
    dibalas_pada: message.Dibalas_Pada || '',
    status_pesan: message.Status_Pesan,
  });
  if (error) console.warn('Supabase upsert message warning:', error.message);
}

export async function upsertSingleUserToSupabase(user: UserProfile): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  let hash = getUserPasswordHash(user.ID_User);
  if (!hash) {
    const existing = await client
      .from('ekinerja_users')
      .select('password_hash')
      .eq('id_user', user.ID_User)
      .maybeSingle();
    if (!existing.error && existing.data?.password_hash) {
      hash = String(existing.data.password_hash);
    }
  }
  const cleanUsername = String(user.Username || user.ID_User)
    .trim()
    .toLowerCase();
  const row: SupabaseUserUpsertRow = {
    id_user: user.ID_User,
    username: cleanUsername || user.ID_User.toLowerCase(),
    password_hash: hash || '',
    nama_lengkap: String(user.Nama_Lengkap || cleanUsername || 'Pengguna').trim(),
    nip: String(user.NIP ?? ''),
    jabatan: String(user.Jabatan ?? ''),
    unit_kerja: String(user.Unit_Kerja ?? ''),
    role: user.Role === 'Admin' ? 'Admin' : 'Pegawai',
    email: String(user.Email ?? ''),
    expires_at: String(user.Expires_At || '2027-01-10'),
    is_active: user.Is_Active ?? true,
    paket_sewa: String(user.Paket_Sewa || 'Bulanan'),
    allowed_menus: sanitizeAllowedMenus(user.Allowed_Menus) ?? null,
    google_drive_links: Array.isArray(user.Google_Drive_Links) ? user.Google_Drive_Links : [],
    active_drive_id: String(user.Active_Drive_Id || ''),
    user_settings: sanitizeUserSettings(user.User_Settings) || {},
    updated_at: new Date().toISOString(),
  };
  const { error, usedFallback } = await upsertUsersRowsSafe(client, [row]);
  if (error) {
    console.warn('Supabase upsert user warning:', error.message);
  } else if (!usedFallback) {
    markUserSyncedToRemote(user.ID_User, { menusSynced: true, settingsSynced: true });
  }
}

export async function deleteUserFromSupabase(idUser: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('ekinerja_users').delete().eq('id_user', idUser);
  if (error) console.warn('Supabase delete user warning:', error.message);
}

export async function syncScopedUserDataToSupabase(
  idUser: string,
  db: EkinerjaDatabase,
): Promise<void> {
  return enqueueSupabaseWrite(async () => {
    const client = getSupabaseClient();
    if (!client) return;

    const serverAuth = findUserById(idUser);
    const dbUser = db.users.find((u) => u.ID_User === idUser);
    const effectiveUser = serverAuth?.profile || dbUser;
    if (effectiveUser) {
      let hash = getUserPasswordHash(idUser);
      if (!hash) {
        const existing = await client
          .from('ekinerja_users')
          .select('password_hash')
          .eq('id_user', idUser)
          .maybeSingle();
        if (!existing.error && existing.data?.password_hash) {
          hash = String(existing.data.password_hash);
        }
      }
      const cleanUsername = String(effectiveUser.Username || idUser)
        .trim()
        .toLowerCase();
      const userDriveLinks = Array.isArray(dbUser?.Google_Drive_Links)
        ? dbUser.Google_Drive_Links
        : Array.isArray(effectiveUser.Google_Drive_Links)
          ? effectiveUser.Google_Drive_Links
          : [];
      const mergedUserSettings = sanitizeUserSettings(
        dbUser?.User_Settings !== undefined ? dbUser.User_Settings : effectiveUser.User_Settings,
      );
      const userRow: SupabaseUserUpsertRow = {
        id_user: idUser,
        username: cleanUsername || idUser.toLowerCase(),
        password_hash: hash || '',
        nama_lengkap: String(dbUser?.Nama_Lengkap || effectiveUser.Nama_Lengkap || cleanUsername).trim(),
        nip: String(dbUser?.NIP ?? effectiveUser.NIP ?? ''),
        jabatan: String(dbUser?.Jabatan ?? effectiveUser.Jabatan ?? ''),
        unit_kerja: String(dbUser?.Unit_Kerja ?? effectiveUser.Unit_Kerja ?? ''),
        role: effectiveUser.Role === 'Admin' ? 'Admin' : 'Pegawai',
        email: String(dbUser?.Email !== undefined ? dbUser.Email : effectiveUser.Email || ''),
        expires_at: String(effectiveUser.Expires_At || '2027-01-10'),
        is_active: effectiveUser.Is_Active ?? true,
        paket_sewa: String(effectiveUser.Paket_Sewa || 'Bulanan'),
        allowed_menus: sanitizeAllowedMenus(effectiveUser.Allowed_Menus) ?? null,
        google_drive_links: userDriveLinks,
        active_drive_id: String(
          dbUser?.Active_Drive_Id !== undefined
            ? dbUser.Active_Drive_Id
            : effectiveUser.Active_Drive_Id || '',
        ),
        user_settings: mergedUserSettings || {},
        updated_at: new Date().toISOString(),
      };
      hydrateSingleAuthUser({
        ...effectiveUser,
        Nama_Lengkap: userRow.nama_lengkap,
        NIP: userRow.nip,
        Jabatan: userRow.jabatan,
        Unit_Kerja: userRow.unit_kerja,
        Email: userRow.email,
        Google_Drive_Links: userDriveLinks,
        Active_Drive_Id: userRow.active_drive_id,
        User_Settings: mergedUserSettings,
      });
      const { error, usedFallback } = await upsertUsersRowsSafe(client, [userRow]);
      if (error) throw new Error('Gagal menyinkronkan profil pengguna ke Supabase.', { cause: error });
      if (!usedFallback) {
        markUserSyncedToRemote(idUser, { settingsSynced: true });
      }
    }

    if (effectiveUser?.Role === 'Admin') {
      const remoteSettingsRes = await client
        .from('ekinerja_settings')
        .select('google_drive_links, active_drive_id')
        .eq('id', 'default')
        .maybeSingle();
      const remoteDriveLinks = !remoteSettingsRes.error
        ? parseJsonDriveLinks(remoteSettingsRes.data?.google_drive_links) || []
        : [];
      const ownDriveLinks = Array.isArray(dbUser?.Google_Drive_Links)
        ? dbUser.Google_Drive_Links
        : (db.settings.GOOGLE_DRIVE_LINKS || []).filter((d) => d.ownerUserId === idUser);
      const mergedDriveLinks = buildMergedSettingsDriveLinks(
        idUser,
        ownDriveLinks,
        remoteDriveLinks,
        true,
      );

      const scopedSettings: InstansiSettings = {
        ...db.settings,
        GOOGLE_DRIVE_LINKS: mergedDriveLinks,
        ACTIVE_DRIVE_ID: db.settings.ACTIVE_DRIVE_ID,
        MONTHLY_PRICE_IDR: getServerMonthlyPriceIdr(),
      };
      const sErr = await upsertSettingsRowSafe(client, scopedSettings);
      if (sErr) throw new Error('Gagal menyinkronkan pengaturan ke Supabase.', { cause: sErr });
    }

    const ownRhk = db.rhk.filter((r) => r.ID_User === idUser);
    if (ownRhk.length) {
      const { error } = await client.from('ekinerja_rhk').upsert(
        ownRhk.map((r) => ({
          id_rhk: r.ID_RHK,
          id_user: idUser,
          periode_tahun: r.Periode_Tahun,
          jenis_rhk: r.Jenis_RHK,
          rencana_hasil_kerja: r.Rencana_Hasil_Kerja,
          rencana_aksi: r.Rencana_Aksi,
          target_kuantitas: r.Target_Kuantitas,
          satuan: r.Satuan,
          analisis_excel_json: r.Analisis_Excel_JSON || '',
        })),
      );
      if (error) throw new Error('Gagal menyinkronkan RHK ke Supabase.', { cause: error });
    }

    const existingRhk = await client.from('ekinerja_rhk').select('id_rhk').eq('id_user', idUser);
    if (!existingRhk.error && existingRhk.data) {
      const validIds = new Set(ownRhk.map((r) => r.ID_RHK));
      const toDelete = existingRhk.data
        .map((row: { id_rhk: string }) => row.id_rhk)
        .filter((id) => !validIds.has(id));
      if (toDelete.length) {
        const { error: delErr } = await client
          .from('ekinerja_rhk')
          .delete()
          .eq('id_user', idUser)
          .in('id_rhk', toDelete);
        if (delErr) throw new Error('Gagal menghapus RHK lama di Supabase.', { cause: delErr });
      }
    }

    const ownLap = db.realisasi.filter((l) => l.ID_User === idUser);
    if (ownLap.length) {
      const lErr = await upsertRealisasiRowsSafe(
        client,
        ownLap.map((l) => {
          const pf = buildRealisasiPhotoFields(getRealisasiPhotos(l));
          return {
            id_laporan: l.ID_Laporan,
            id_user: idUser,
            id_rhk: l.ID_RHK,
            tanggal: l.Tanggal,
            judul_kegiatan: l.Judul_Kegiatan,
            deskripsi_ai: l.Deskripsi_AI,
            kuantitas_realisasi: l.Kuantitas_Realisasi,
            link_bukti: l.Link_Bukti || '',
            foto_base64_atau_url: pf.Foto_Base64_Atau_URL,
            foto_list: pf.Foto_List,
            status_verifikasi: l.Status_Verifikasi,
            jam_kegiatan: l.Jam_Kegiatan || '',
            shift_kerja: l.Shift_Kerja,
            urutan: l.Urutan ?? 1,
          };
        }),
      );
      if (lErr) throw new Error('Gagal menyinkronkan realisasi ke Supabase.', { cause: lErr });
    }

    const existingLap = await client
      .from('ekinerja_realisasi')
      .select('id_laporan')
      .eq('id_user', idUser);
    if (!existingLap.error && existingLap.data) {
      const validLapIds = new Set(ownLap.map((l) => l.ID_Laporan));
      const toDeleteLap = existingLap.data
        .map((row: { id_laporan: string }) => row.id_laporan)
        .filter((id) => !validLapIds.has(id));
      if (toDeleteLap.length) {
        const { error: delLapErr } = await client
          .from('ekinerja_realisasi')
          .delete()
          .eq('id_user', idUser)
          .in('id_laporan', toDeleteLap);
        if (delLapErr) {
          throw new Error('Gagal menghapus realisasi lama di Supabase.', { cause: delLapErr });
        }
      }
    }

    const ownAttachments = (db.attachments || []).filter((a) => a.ID_User === idUser);
    if (ownAttachments.length) {
      const { error: aErr } = await client.from('ekinerja_attachments').upsert(
        ownAttachments.map((a) => ({
          id_lampiran: a.ID_Lampiran,
          id_user: idUser,
          id_rhk: a.ID_RHK || '',
          tanggal: a.Tanggal,
          file_name: a.File_Name,
          file_type: a.File_Type,
          mime_type: a.Mime_Type || '',
          ringkasan_akademis: a.Ringkasan_Akademis,
          temuan_utama: a.Temuan_Utama,
          rekomendasi: a.Rekomendasi,
          preview_data_url: a.Preview_Data_URL || '',
          excel_data: a.Excel_Data || null,
        })),
      );
      if (aErr) throw new Error('Gagal menyinkronkan lampiran dokumen ke Supabase.', { cause: aErr });
    }

    const existingAtt = await client
      .from('ekinerja_attachments')
      .select('id_lampiran')
      .eq('id_user', idUser);
    if (!existingAtt.error && existingAtt.data) {
      const validAttIds = new Set(ownAttachments.map((a) => a.ID_Lampiran));
      const toDeleteAtt = existingAtt.data
        .map((row: { id_lampiran: string }) => row.id_lampiran)
        .filter((id) => !validAttIds.has(id));
      if (toDeleteAtt.length) {
        const { error: delAttErr } = await client
          .from('ekinerja_attachments')
          .delete()
          .eq('id_user', idUser)
          .in('id_lampiran', toDeleteAtt);
        if (delAttErr) {
          throw new Error('Gagal menghapus lampiran lama di Supabase.', { cause: delAttErr });
        }
      }
    }

    const ownFinalized = (db.finalizedReports || []).filter((f) => f.ID_User === idUser);
    if (ownFinalized.length) {
      const fErr = await upsertFinalizedReportsSafe(
        client,
        ownFinalized.map((f) => ({ ...f, ID_User: idUser })),
      );
      if (fErr) throw new Error('Gagal menyinkronkan riwayat laporan final ke Supabase.', { cause: fErr });
    }

    const existingFin = await client
      .from('ekinerja_finalized_reports')
      .select('id_final')
      .eq('id_user', idUser);
    if (!existingFin.error && existingFin.data) {
      const validFinIds = new Set(ownFinalized.map((f) => f.ID_Final));
      const toDeleteFin = existingFin.data
        .map((row: { id_final: string }) => row.id_final)
        .filter((id) => !validFinIds.has(id));
      if (toDeleteFin.length) {
        const { error: delFinErr } = await client
          .from('ekinerja_finalized_reports')
          .delete()
          .eq('id_user', idUser)
          .in('id_final', toDeleteFin);
        if (delFinErr) {
          throw new Error('Gagal menghapus riwayat laporan lama di Supabase.', { cause: delFinErr });
        }
      }
    }
  });
}

export function isSupabaseRlsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; cause?: unknown };
  if (classifySupabaseWriteProbeError(e.code, e.message).rlsBlocked) return true;
  if (e.cause && typeof e.cause === 'object') {
    const c = e.cause as { code?: string; message?: string };
    if (classifySupabaseWriteProbeError(c.code, c.message).rlsBlocked) return true;
  }
  return false;
}

export interface SupabaseDiagnosticsResult {
  configured: boolean;
  connected: boolean;
  writeAllowed: boolean;
  rlsBlocked: boolean;
  schemaUpToDate: boolean;
  missingColumns: string[];
  maskedHost: string;
  hasServiceRoleKey: boolean;
  hasAnonKey: boolean;
  tablesStatus: Record<string, { exists: boolean; count: number | null }>;
  message: string;
}

export async function getSupabaseConnectionDiagnostics(): Promise<SupabaseDiagnosticsResult> {
  const cfg = getSupabaseConfig();
  const url = cfg?.url || '';
  const hasServiceRoleKey = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());
  const hasAnonKey = Boolean(
    (
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      DEFAULT_SUPABASE_PUBLISHABLE_KEY
    ).trim(),
  );
  const client = getSupabaseClient();

  if (!client || !url) {
    return {
      configured: false,
      connected: false,
      writeAllowed: false,
      rlsBlocked: false,
      schemaUpToDate: false,
      missingColumns: [],
      maskedHost: '',
      hasServiceRoleKey,
      hasAnonKey,
      tablesStatus: {},
      message:
        'Variabel SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY (atau SUPABASE_ANON_KEY) belum diatur pada Secrets / Environment Server.',
    };
  }

  const tablesStatus: Record<string, { exists: boolean; count: number | null }> = {};
  let anyTableOk = false;
  let lastErrorMsg = '';

  await Promise.all(
    SUPABASE_SCHEMA_TABLES.map(async (tbl) => {
      try {
        const { count, error } = await client
          .from(tbl.tableName)
          .select('*', { count: 'exact', head: true });
        if (error) {
          tablesStatus[tbl.tableName] = { exists: false, count: null };
          lastErrorMsg = error.message;
        } else {
          anyTableOk = true;
          tablesStatus[tbl.tableName] = { exists: true, count: count ?? 0 };
        }
      } catch (err) {
        tablesStatus[tbl.tableName] = { exists: false, count: null };
        if (err instanceof Error) lastErrorMsg = err.message;
      }
    }),
  );

  const missingCount = SUPABASE_SCHEMA_TABLES.filter(
    (t) => !tablesStatus[t.tableName]?.exists,
  ).length;

  let writeAllowed = false;
  let rlsBlocked = false;
  const missingColumns: string[] = [];

  if (missingCount === 0) {
    try {
      const [settingsProbe, rhkProbe] = await Promise.all([
        client.from('ekinerja_settings').insert({ id: '__diag_probe__' }),
        client.from('ekinerja_rhk').insert({ id_rhk: '__diag_probe__' }),
      ]);
      const p1 = classifySupabaseWriteProbeError(settingsProbe.error?.code, settingsProbe.error?.message);
      const p2 = classifySupabaseWriteProbeError(rhkProbe.error?.code, rhkProbe.error?.message);
      rlsBlocked = p1.rlsBlocked || p2.rlsBlocked;
      writeAllowed = !rlsBlocked && p1.writeAllowed && p2.writeAllowed;
    } catch {
      writeAllowed = false;
    }

    const [
      colSettingsProbe,
      colFinalProbe,
      colUsersProbe,
      colRealisasiProbe,
      colRhkProbe,
      colAttachProbe,
      colOrdersProbe,
      colMsgProbe,
    ] = await Promise.all([
      client
        .from('ekinerja_settings')
        .select('geotag_label, geotag_logo_base64, google_drive_links, active_drive_id, supabase_auto_sync, paper_size, office_contact_name, payment_bank_name, monthly_price_idr')
        .limit(1),
      client
        .from('ekinerja_finalized_reports')
        .select('drive_target_label, drive_folder_url')
        .limit(1),
      client
        .from('ekinerja_users')
        .select('allowed_menus, google_drive_links, active_drive_id, user_settings')
        .limit(1),
      client
        .from('ekinerja_realisasi')
        .select('foto_list, jam_kegiatan, shift_kerja, urutan')
        .limit(1),
      client
        .from('ekinerja_rhk')
        .select('analisis_excel_json, rencana_aksi')
        .limit(1),
      client
        .from('ekinerja_attachments')
        .select('id_rhk, mime_type, temuan_utama, excel_data')
        .limit(1),
      client
        .from('ekinerja_orders')
        .select('unit_kerja, metode_bayar, bukti_catatan, tanggal_bayar')
        .limit(1),
      client
        .from('ekinerja_messages')
        .select('id_order_terkait, balasan_admin, dibalas_oleh, status_pesan')
        .limit(1),
    ]);
    if (
      colSettingsProbe.error &&
      classifySupabaseSchemaColumnError(colSettingsProbe.error.code, colSettingsProbe.error.message)
    ) {
      missingColumns.push('ekinerja_settings (geotag/drive/paper/billing)');
    }
    if (
      colFinalProbe.error &&
      classifySupabaseSchemaColumnError(colFinalProbe.error.code, colFinalProbe.error.message)
    ) {
      missingColumns.push('ekinerja_finalized_reports (drive_target_label/drive_folder_url)');
    }
    if (
      colUsersProbe.error &&
      classifySupabaseSchemaColumnError(colUsersProbe.error.code, colUsersProbe.error.message)
    ) {
      missingColumns.push('ekinerja_users (allowed_menus/google_drive_links/user_settings)');
    }
    if (
      colRealisasiProbe.error &&
      classifySupabaseSchemaColumnError(colRealisasiProbe.error.code, colRealisasiProbe.error.message)
    ) {
      missingColumns.push('ekinerja_realisasi (foto_list/jam_kegiatan/shift_kerja/urutan)');
    }
    if (
      colRhkProbe.error &&
      classifySupabaseSchemaColumnError(colRhkProbe.error.code, colRhkProbe.error.message)
    ) {
      missingColumns.push('ekinerja_rhk (analisis_excel_json/rencana_aksi)');
    }
    if (
      colAttachProbe.error &&
      classifySupabaseSchemaColumnError(colAttachProbe.error.code, colAttachProbe.error.message)
    ) {
      missingColumns.push('ekinerja_attachments (id_rhk/mime_type/temuan_utama/excel_data)');
    }
    if (
      colOrdersProbe.error &&
      classifySupabaseSchemaColumnError(colOrdersProbe.error.code, colOrdersProbe.error.message)
    ) {
      missingColumns.push('ekinerja_orders (unit_kerja/metode_bayar/bukti_catatan/tanggal_bayar)');
    }
    if (
      colMsgProbe.error &&
      classifySupabaseSchemaColumnError(colMsgProbe.error.code, colMsgProbe.error.message)
    ) {
      missingColumns.push('ekinerja_messages (id_order_terkait/balasan_admin/status_pesan)');
    }
  }

  const schemaUpToDate = missingCount === 0 && missingColumns.length === 0;

  let message = `Koneksi ke host Supabase tidak dapat membaca tabel (${lastErrorMsg || 'periksa URL/Key atau jalankan Skrip SQL'}).`;
  if (missingCount === 0 && writeAllowed && schemaUpToDate) {
    message = 'Terhubung ke Supabase. Seluruh 8 tabel & kolom terbaru siap baca & tulis.';
  } else if (missingCount === 0 && writeAllowed && !schemaUpToDate) {
    message = `Terhubung ke Supabase dan penulisan aktif, namun kolom terbaru belum dimigrasi (${missingColumns.join(', ')}). Jalankan skrip SQL terbaru di SQL Editor Supabase.`;
  } else if (missingCount === 0 && rlsBlocked) {
    message =
      'Terhubung ke Supabase (8/8 tabel ditemukan), namun kebijakan Row Level Security (RLS) memblokir penulisan untuk Publishable/Anon Key. Salin & jalankan Skrip SQL Pembuka Akses RLS di SQL Editor Supabase.';
  } else if (anyTableOk) {
    message = `Terhubung ke Supabase, namun ${missingCount} tabel belum tersedia. Jalankan skrip SQL skema di SQL Editor Supabase.`;
  }

  return {
    configured: true,
    connected: anyTableOk,
    writeAllowed,
    rlsBlocked,
    schemaUpToDate,
    missingColumns,
    maskedHost: maskSupabaseHost(url),
    hasServiceRoleKey,
    hasAnonKey,
    tablesStatus,
    message,
  };
}
