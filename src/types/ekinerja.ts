export type UserRole = 'Admin' | 'Pegawai';

export type ShiftKerja = 'Pagi' | 'Siang' | 'Malam' | 'Di Luar Shift';

export type JenisRhk = 'Utama' | 'Tambahan';

export type StatusVerifikasi = 'Selesai' | 'Tercatat' | 'Disetujui';

export type AppMenuKey =
  | 'dashboard'
  | 'rhk'
  | 'input'
  | 'laporan'
  | 'layanan'
  | 'supabase'
  | 'pengaturan'
  | 'drive_config';

export interface UserInstansiSettings {
  NAMA_INSTANSI?: string;
  ALAMAT_KOP?: string;
  JUDUL_LAPORAN?: string;
  LOGO_KIRI_BASE64?: string;
  LOGO_KANAN_BASE64?: string;
  TEMPAT_TTD?: string;
  PAPER_SIZE?: PaperSize;
  PAPER_ORIENTATION?: PaperOrientation;
  PAPER_MARGIN_MM?: number;
  GEOTAG_LOGO_BASE64?: string;
  GEOTAG_LABEL?: string;
  GEOTAG_POSITION?: GeotagPosition;
  GEOTAG_SHOW_LOGO?: boolean;
  GEOTAG_SHOW_COORDS?: boolean;
  GEOTAG_SHOW_TIMESTAMP?: boolean;
}

export interface UserProfile {
  ID_User: string;
  Username: string;
  Nama_Lengkap: string;
  NIP: string;
  Jabatan: string;
  Unit_Kerja: string;
  Role: UserRole;
  Email?: string;
  Expires_At?: string; // YYYY-MM-DD
  Is_Active?: boolean;
  Paket_Sewa?: string;
  Allowed_Menus?: AppMenuKey[];
  Google_Drive_Links?: GoogleDriveTarget[];
  Active_Drive_Id?: string;
  User_Settings?: UserInstansiSettings;
  Nama_Penilai: string;
  NIP_Penilai: string;
  Jabatan_Penilai: string;
}

export interface ExcelNumericStat {
  kolom: string;
  total: number;
  rataRata: number;
  maksimum: number;
  minimum: number;
}

export interface ExcelCategoryStat {
  kolom: string;
  ringkasan: string;
}

export interface ExcelAnalysisData {
  fileName: string;
  sheetName: string;
  analyzedAt: string;
  totalRows: number;
  headers: string[];
  numericStats: ExcelNumericStat[];
  categoryStats: ExcelCategoryStat[];
  insight: string;
  sampleRows: Record<string, string | number>[];
}

export type AttachmentKind = 'image' | 'excel' | 'pdf' | 'word';

export interface AnalyzedAttachment {
  ID_Lampiran: string;
  ID_User: string;
  ID_RHK?: string;
  Tanggal: string; // YYYY-MM-DD
  File_Name: string;
  File_Type: AttachmentKind;
  Mime_Type: string;
  Ringkasan_Akademis: string;
  Temuan_Utama: string[];
  Rekomendasi: string;
  Preview_Data_URL?: string;
  Excel_Data?: ExcelAnalysisData;
  Created_At: string;
}

export interface FinalizedReportRecord {
  ID_Final: string;
  ID_User: string;
  Title: string;
  Tanggal: string;
  RHK_Label: string;
  Total_Menit_Kerja: number;
  Drive_Target_Label?: string;
  Drive_Folder_Url?: string;
  Created_At: string;
}

export type GeotagPosition = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';

export interface GoogleDriveTarget {
  id: string;
  label: string;
  folderUrl: string;
  scheduleNote?: string;
  lastSentAt?: string;
  lastSentTitle?: string;
  lastUploadedFileUrl?: string;
  ownerUserId?: string;
}

export interface MasterRHK {
  ID_RHK: string;
  ID_User: string;
  Periode_Tahun: number;
  Jenis_RHK: JenisRhk;
  Rencana_Hasil_Kerja: string;
  Rencana_Aksi: string;
  Target_Kuantitas: number;
  Satuan: string;
  Analisis_Excel_JSON: string;
}

export interface RealisasiKinerja {
  ID_Laporan: string;
  ID_User: string;
  ID_RHK: string;
  Tanggal: string;
  Judul_Kegiatan: string;
  Deskripsi_AI: string;
  Kuantitas_Realisasi: number;
  Link_Bukti: string;
  Foto_Base64_Atau_URL: string;
  Foto_List?: string[];
  Status_Verifikasi: StatusVerifikasi;
  Catatan_Penilai: string;
  Jam_Kegiatan: string;
  Shift_Kerja: ShiftKerja;
  Urutan?: number;
  Created_At?: string;
}

export type PaperSize = 'A4' | 'F4' | 'Letter';

export type PaperOrientation = 'portrait' | 'landscape';

export type InvoiceStatus = 'Belum Dibayar' | 'Menunggu Verifikasi' | 'Lunas' | 'Dibatalkan';

export interface OrderInvoice {
  ID_Order: string;
  Nomor_Invoice: string;
  ID_User: string;
  Username: string;
  Nama_Pemesan: string;
  Unit_Kerja: string;
  Paket_Sewa: string;
  Durasi_Bulan: number;
  Harga_Satuan: number;
  Total_Tagihan: number;
  Status_Pembayaran: InvoiceStatus;
  Tanggal_Order: string; // YYYY-MM-DD
  Jatuh_Tempo: string; // YYYY-MM-DD
  Metode_Bayar?: string;
  Bukti_Catatan?: string;
  Tanggal_Bayar?: string;
  Created_At: string;
}

export type MessageCategory = 'Perpanjangan' | 'Tagihan' | 'Bantuan Teknis' | 'Umum';

export interface AdminMessage {
  ID_Pesan: string;
  ID_User: string;
  Username: string;
  Nama_Pengirim: string;
  Kategori: MessageCategory;
  Subjek: string;
  Isi_Pesan: string;
  ID_Order_Terkait?: string;
  Balasan_Admin?: string;
  Dibalas_Oleh?: string;
  Dibalas_Pada?: string;
  Status_Pesan: 'Terkirim' | 'Dibalas';
  Created_At: string;
}

export interface InstansiSettings {
  NAMA_INSTANSI: string;
  ALAMAT_KOP: string;
  JUDUL_LAPORAN: string;
  LOGO_KIRI_BASE64: string;
  LOGO_KANAN_BASE64: string;
  TEMPAT_TTD: string;
  PAPER_SIZE?: PaperSize;
  PAPER_ORIENTATION?: PaperOrientation;
  PAPER_MARGIN_MM?: number;
  OFFICE_CONTACT_NAME?: string;
  OFFICE_CONTACT_PHONE?: string;
  OFFICE_CONTACT_EMAIL?: string;
  PAYMENT_BANK_NAME?: string;
  PAYMENT_ACCOUNT_NUMBER?: string;
  PAYMENT_ACCOUNT_HOLDER?: string;
  PAYMENT_EWALLET?: string;
  PAYMENT_NOTES?: string;
  MONTHLY_PRICE_IDR?: number;
  SUPABASE_AUTO_SYNC?: boolean;
  SUPABASE_LAST_SYNC_AT?: string;
  GEOTAG_LOGO_BASE64?: string;
  GEOTAG_LABEL?: string;
  GEOTAG_POSITION?: GeotagPosition;
  GEOTAG_SHOW_LOGO?: boolean;
  GEOTAG_SHOW_COORDS?: boolean;
  GEOTAG_SHOW_TIMESTAMP?: boolean;
  GOOGLE_DRIVE_LINKS?: GoogleDriveTarget[];
  ACTIVE_DRIVE_ID?: string;
}

export interface SupabaseTableSummary {
  tableName: string;
  label: string;
  localCount: number;
  remoteCount: number | null;
  tableExists: boolean | null;
}

export interface EkinerjaDatabase {
  users: UserProfile[];
  rhk: MasterRHK[];
  realisasi: RealisasiKinerja[];
  attachments: AnalyzedAttachment[];
  finalizedReports: FinalizedReportRecord[];
  orders: OrderInvoice[];
  messages: AdminMessage[];
  settings: InstansiSettings;
}

export type AppTab =
  | 'dashboard'
  | 'rhk'
  | 'input'
  | 'laporan'
  | 'layanan'
  | 'supabase'
  | 'pengaturan'
  | 'admin';
