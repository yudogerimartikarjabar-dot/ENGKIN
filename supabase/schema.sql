-- ============================================================================
-- Skema Tabel & Migrasi Supabase untuk E-Kinerja & SKP Digital (Versi Terbaru)
-- Aman dijalankan ulang (Idempotent) pada SQL Editor Supabase tanpa menghapus data lama.
-- Mencakup: 8 Tabel Utama, Isolasi user_settings & allowed_menus, Multi-Foto (foto_list),
-- Multi-Drive, Geotag Kamera, Indeks Performa, RLS Policies, dan Reload Schema Cache.
-- ============================================================================

-- 1. PEMBUATAN 8 TABEL UTAMA
CREATE TABLE IF NOT EXISTS public.ekinerja_users (
  id_user TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  nama_lengkap TEXT NOT NULL,
  nip TEXT NOT NULL,
  jabatan TEXT NOT NULL,
  unit_kerja TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Pegawai',
  email TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL DEFAULT '2027-01-10',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  paket_sewa TEXT NOT NULL DEFAULT 'Bulanan',
  allowed_menus JSONB DEFAULT NULL,
  google_drive_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_drive_id TEXT NOT NULL DEFAULT '',
  user_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ekinerja_rhk (
  id_rhk TEXT PRIMARY KEY,
  id_user TEXT NOT NULL REFERENCES public.ekinerja_users(id_user) ON DELETE CASCADE,
  periode_tahun INTEGER NOT NULL DEFAULT 2026,
  jenis_rhk TEXT NOT NULL DEFAULT 'Utama',
  rencana_hasil_kerja TEXT NOT NULL,
  rencana_aksi TEXT NOT NULL DEFAULT '',
  target_kuantitas INTEGER NOT NULL DEFAULT 1,
  satuan TEXT NOT NULL DEFAULT 'Laporan',
  analisis_excel_json TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ekinerja_realisasi (
  id_laporan TEXT PRIMARY KEY,
  id_user TEXT NOT NULL REFERENCES public.ekinerja_users(id_user) ON DELETE CASCADE,
  id_rhk TEXT NOT NULL REFERENCES public.ekinerja_rhk(id_rhk) ON DELETE CASCADE,
  tanggal TEXT NOT NULL,
  judul_kegiatan TEXT NOT NULL,
  deskripsi_ai TEXT NOT NULL DEFAULT '',
  kuantitas_realisasi INTEGER NOT NULL DEFAULT 1,
  link_bukti TEXT NOT NULL DEFAULT '',
  foto_base64_atau_url TEXT NOT NULL DEFAULT '',
  foto_list JSONB NOT NULL DEFAULT '[]'::jsonb,
  status_verifikasi TEXT NOT NULL DEFAULT 'Selesai',
  jam_kegiatan TEXT NOT NULL DEFAULT '',
  shift_kerja TEXT NOT NULL DEFAULT 'Pagi',
  urutan INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ekinerja_attachments (
  id_lampiran TEXT PRIMARY KEY,
  id_user TEXT NOT NULL REFERENCES public.ekinerja_users(id_user) ON DELETE CASCADE,
  id_rhk TEXT NOT NULL DEFAULT '',
  tanggal TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT '',
  ringkasan_akademis TEXT NOT NULL DEFAULT '',
  temuan_utama JSONB NOT NULL DEFAULT '[]'::jsonb,
  rekomendasi TEXT NOT NULL DEFAULT '',
  preview_data_url TEXT NOT NULL DEFAULT '',
  excel_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ekinerja_finalized_reports (
  id_final TEXT PRIMARY KEY,
  id_user TEXT NOT NULL REFERENCES public.ekinerja_users(id_user) ON DELETE CASCADE,
  title TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  rhk_label TEXT NOT NULL,
  total_menit_kerja INTEGER NOT NULL DEFAULT 0,
  drive_target_label TEXT NOT NULL DEFAULT '',
  drive_folder_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ekinerja_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  nama_instansi TEXT NOT NULL,
  alamat_kop TEXT NOT NULL DEFAULT '',
  judul_laporan TEXT NOT NULL,
  logo_kiri_base64 TEXT NOT NULL DEFAULT '',
  logo_kanan_base64 TEXT NOT NULL DEFAULT '',
  tempat_ttd TEXT NOT NULL DEFAULT 'Kabupaten Bandung',
  paper_size TEXT NOT NULL DEFAULT 'A4',
  paper_orientation TEXT NOT NULL DEFAULT 'portrait',
  paper_margin_mm INTEGER NOT NULL DEFAULT 15,
  office_contact_name TEXT NOT NULL DEFAULT 'Office E-Kinerja Digital',
  office_contact_phone TEXT NOT NULL DEFAULT '0812-3456-7890',
  office_contact_email TEXT NOT NULL DEFAULT 'office@ekinerja-digital.id',
  payment_bank_name TEXT NOT NULL DEFAULT 'Bank Syariah Indonesia (BSI) / BRI',
  payment_account_number TEXT NOT NULL DEFAULT '7190-2244-8810',
  payment_account_holder TEXT NOT NULL DEFAULT 'Office E-Kinerja Digital',
  payment_ewallet TEXT NOT NULL DEFAULT 'QRIS / DANA / GoPay: 0812-3456-7890',
  payment_notes TEXT NOT NULL DEFAULT '',
  monthly_price_idr INTEGER NOT NULL DEFAULT 50000,
  supabase_auto_sync BOOLEAN NOT NULL DEFAULT TRUE,
  supabase_last_sync_at TEXT NOT NULL DEFAULT '',
  geotag_logo_base64 TEXT NOT NULL DEFAULT '',
  geotag_label TEXT NOT NULL DEFAULT 'Sekolah Rakyat Terintegrasi 16 Bandung',
  geotag_position TEXT NOT NULL DEFAULT 'bottom-left',
  geotag_show_logo BOOLEAN NOT NULL DEFAULT TRUE,
  geotag_show_coords BOOLEAN NOT NULL DEFAULT TRUE,
  geotag_show_timestamp BOOLEAN NOT NULL DEFAULT TRUE,
  google_drive_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_drive_id TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ekinerja_orders (
  id_order TEXT PRIMARY KEY,
  nomor_invoice TEXT UNIQUE NOT NULL,
  id_user TEXT NOT NULL REFERENCES public.ekinerja_users(id_user) ON DELETE CASCADE,
  username TEXT NOT NULL,
  nama_pemesan TEXT NOT NULL,
  unit_kerja TEXT NOT NULL DEFAULT '',
  paket_sewa TEXT NOT NULL,
  durasi_bulan INTEGER NOT NULL DEFAULT 1,
  harga_satuan INTEGER NOT NULL DEFAULT 50000,
  total_tagihan INTEGER NOT NULL DEFAULT 50000,
  status_pembayaran TEXT NOT NULL DEFAULT 'Belum Dibayar',
  tanggal_order TEXT NOT NULL,
  jatuh_tempo TEXT NOT NULL,
  metode_bayar TEXT NOT NULL DEFAULT '',
  bukti_catatan TEXT NOT NULL DEFAULT '',
  tanggal_bayar TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ekinerja_messages (
  id_pesan TEXT PRIMARY KEY,
  id_user TEXT NOT NULL,
  username TEXT NOT NULL,
  nama_pengirim TEXT NOT NULL,
  kategori TEXT NOT NULL DEFAULT 'Umum',
  subjek TEXT NOT NULL,
  isi_pesan TEXT NOT NULL,
  id_order_terkait TEXT NOT NULL DEFAULT '',
  balasan_admin TEXT NOT NULL DEFAULT '',
  dibalas_oleh TEXT NOT NULL DEFAULT '',
  dibalas_pada TEXT NOT NULL DEFAULT '',
  status_pesan TEXT NOT NULL DEFAULT 'Terkirim',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. MIGRASI / PENYESUAIAN KOLOM BARU PADA SELURUH 8 TABEL (Aman dijalankan ulang)
-- ============================================================================
ALTER TABLE public.ekinerja_users
  ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'Pegawai',
  ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS expires_at TEXT NOT NULL DEFAULT '2027-01-10',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS paket_sewa TEXT NOT NULL DEFAULT 'Bulanan',
  ADD COLUMN IF NOT EXISTS allowed_menus JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS google_drive_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS active_drive_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS user_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.ekinerja_rhk
  ADD COLUMN IF NOT EXISTS periode_tahun INTEGER NOT NULL DEFAULT 2026,
  ADD COLUMN IF NOT EXISTS jenis_rhk TEXT NOT NULL DEFAULT 'Utama',
  ADD COLUMN IF NOT EXISTS rencana_aksi TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_kuantitas INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS satuan TEXT NOT NULL DEFAULT 'Laporan',
  ADD COLUMN IF NOT EXISTS analisis_excel_json TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.ekinerja_realisasi
  ADD COLUMN IF NOT EXISTS deskripsi_ai TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS kuantitas_realisasi INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS link_bukti TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS foto_base64_atau_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS foto_list JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status_verifikasi TEXT NOT NULL DEFAULT 'Selesai',
  ADD COLUMN IF NOT EXISTS jam_kegiatan TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS shift_kerja TEXT NOT NULL DEFAULT 'Pagi',
  ADD COLUMN IF NOT EXISTS urutan INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.ekinerja_attachments
  ADD COLUMN IF NOT EXISTS id_rhk TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS mime_type TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ringkasan_akademis TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS temuan_utama JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rekomendasi TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS preview_data_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS excel_data JSONB,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.ekinerja_finalized_reports
  ADD COLUMN IF NOT EXISTS total_menit_kerja INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS drive_target_label TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS drive_folder_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.ekinerja_settings
  ADD COLUMN IF NOT EXISTS alamat_kop TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS logo_kiri_base64 TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS logo_kanan_base64 TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tempat_ttd TEXT NOT NULL DEFAULT 'Kabupaten Bandung',
  ADD COLUMN IF NOT EXISTS paper_size TEXT NOT NULL DEFAULT 'A4',
  ADD COLUMN IF NOT EXISTS paper_orientation TEXT NOT NULL DEFAULT 'portrait',
  ADD COLUMN IF NOT EXISTS paper_margin_mm INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS office_contact_name TEXT NOT NULL DEFAULT 'Office E-Kinerja Digital',
  ADD COLUMN IF NOT EXISTS office_contact_phone TEXT NOT NULL DEFAULT '0812-3456-7890',
  ADD COLUMN IF NOT EXISTS office_contact_email TEXT NOT NULL DEFAULT 'office@ekinerja-digital.id',
  ADD COLUMN IF NOT EXISTS payment_bank_name TEXT NOT NULL DEFAULT 'Bank Syariah Indonesia (BSI) / BRI',
  ADD COLUMN IF NOT EXISTS payment_account_number TEXT NOT NULL DEFAULT '7190-2244-8810',
  ADD COLUMN IF NOT EXISTS payment_account_holder TEXT NOT NULL DEFAULT 'Office E-Kinerja Digital',
  ADD COLUMN IF NOT EXISTS payment_ewallet TEXT NOT NULL DEFAULT 'QRIS / DANA / GoPay: 0812-3456-7890',
  ADD COLUMN IF NOT EXISTS payment_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS monthly_price_idr INTEGER NOT NULL DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS supabase_auto_sync BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS supabase_last_sync_at TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS geotag_logo_base64 TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS geotag_label TEXT NOT NULL DEFAULT 'Sekolah Rakyat Terintegrasi 16 Bandung',
  ADD COLUMN IF NOT EXISTS geotag_position TEXT NOT NULL DEFAULT 'bottom-left',
  ADD COLUMN IF NOT EXISTS geotag_show_logo BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS geotag_show_coords BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS geotag_show_timestamp BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS google_drive_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS active_drive_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.ekinerja_orders
  ADD COLUMN IF NOT EXISTS unit_kerja TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS metode_bayar TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS bukti_catatan TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tanggal_bayar TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.ekinerja_messages
  ADD COLUMN IF NOT EXISTS id_order_terkait TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS balasan_admin TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS dibalas_oleh TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS dibalas_pada TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS status_pesan TEXT NOT NULL DEFAULT 'Terkirim',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Normalisasi aman data lama (tidak menghapus data apa pun)
UPDATE public.ekinerja_users
SET user_settings = '{}'::jsonb
WHERE user_settings IS NULL;

UPDATE public.ekinerja_users
SET google_drive_links = '[]'::jsonb
WHERE google_drive_links IS NULL;

UPDATE public.ekinerja_realisasi
SET foto_list = jsonb_build_array(foto_base64_atau_url)
WHERE (foto_list IS NULL OR foto_list = '[]'::jsonb)
  AND COALESCE(foto_base64_atau_url, '') <> '';

-- ============================================================================
-- 3. INDEKS PERFORMA KUERI
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_ekinerja_users_username ON public.ekinerja_users(username);
CREATE INDEX IF NOT EXISTS idx_ekinerja_rhk_user ON public.ekinerja_rhk(id_user);
CREATE INDEX IF NOT EXISTS idx_ekinerja_realisasi_user_rhk ON public.ekinerja_realisasi(id_user, id_rhk);
CREATE INDEX IF NOT EXISTS idx_ekinerja_realisasi_tanggal ON public.ekinerja_realisasi(id_user, tanggal);
CREATE INDEX IF NOT EXISTS idx_ekinerja_attachments_user ON public.ekinerja_attachments(id_user);
CREATE INDEX IF NOT EXISTS idx_ekinerja_finalized_user ON public.ekinerja_finalized_reports(id_user, tanggal);
CREATE INDEX IF NOT EXISTS idx_ekinerja_orders_user ON public.ekinerja_orders(id_user);
CREATE INDEX IF NOT EXISTS idx_ekinerja_orders_invoice ON public.ekinerja_orders(nomor_invoice);
CREATE INDEX IF NOT EXISTS idx_ekinerja_messages_user ON public.ekinerja_messages(id_user);

-- ============================================================================
-- 4. IZIN AKSES & KEBIJAKAN RLS (Wajib dijalankan agar Publishable/Anon Key bisa baca & tulis)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated;

ALTER TABLE public.ekinerja_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ekinerja_app_access_users" ON public.ekinerja_users;
CREATE POLICY "ekinerja_app_access_users" ON public.ekinerja_users
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.ekinerja_rhk ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ekinerja_app_access_rhk" ON public.ekinerja_rhk;
CREATE POLICY "ekinerja_app_access_rhk" ON public.ekinerja_rhk
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.ekinerja_realisasi ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ekinerja_app_access_realisasi" ON public.ekinerja_realisasi;
CREATE POLICY "ekinerja_app_access_realisasi" ON public.ekinerja_realisasi
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.ekinerja_attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ekinerja_app_access_attachments" ON public.ekinerja_attachments;
CREATE POLICY "ekinerja_app_access_attachments" ON public.ekinerja_attachments
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.ekinerja_finalized_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ekinerja_app_access_finalized" ON public.ekinerja_finalized_reports;
CREATE POLICY "ekinerja_app_access_finalized" ON public.ekinerja_finalized_reports
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.ekinerja_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ekinerja_app_access_orders" ON public.ekinerja_orders;
CREATE POLICY "ekinerja_app_access_orders" ON public.ekinerja_orders
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.ekinerja_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ekinerja_app_access_messages" ON public.ekinerja_messages;
CREATE POLICY "ekinerja_app_access_messages" ON public.ekinerja_messages
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.ekinerja_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ekinerja_app_access_settings" ON public.ekinerja_settings;
CREATE POLICY "ekinerja_app_access_settings" ON public.ekinerja_settings
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ============================================================================
-- 5. SEGARKAN CACHE SKEMA API POSTGREST SEGERA SETELAH MIGRASI
-- ============================================================================
NOTIFY pgrst, 'reload schema';
