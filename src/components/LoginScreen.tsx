import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Lock,
  Mail,
  MessageSquarePlus,
  Phone,
  Send,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { InstansiSettings, UserProfile } from '../types/ekinerja';

interface LoginScreenProps {
  settings: InstansiSettings;
  onLoginSuccess: (user: UserProfile, token: string) => void;
  onBootstrapAdminSuccess: (user: UserProfile, token: string) => void;
}

interface ExpiredNotice {
  code: 'SUBSCRIPTION_EXPIRED' | 'ACCOUNT_DISABLED';
  expiresAt?: string;
  message: string;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  settings,
  onLoginSuccess,
  onBootstrapAdminSuccess,
}) => {
  const [hasAdmin, setHasAdmin] = useState<boolean>(true);
  const [checkingStatus, setCheckingStatus] = useState<boolean>(true);
  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [namaAdmin, setNamaAdmin] = useState('Administrator Office');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expiredNotice, setExpiredNotice] = useState<ExpiredNotice | null>(null);

  const [showPublicMessage, setShowPublicMessage] = useState(false);
  const [pubNama, setPubNama] = useState('');
  const [pubSubjek, setPubSubjek] = useState('Permohonan Perpanjangan Masa Sewa Akun');
  const [pubIsi, setPubIsi] = useState('');
  const [pubSending, setPubSending] = useState(false);
  const [pubFeedback, setPubFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const parseSafeJson = async <T,>(res: Response): Promise<{ parsed: T | null; rawText: string }> => {
    const rawText = await res.text();
    if (!rawText) return { parsed: null, rawText: '' };
    try {
      return { parsed: JSON.parse(rawText) as T, rawText };
    } catch {
      return { parsed: null, rawText };
    }
  };

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/bootstrap-status')
      .then(async (res) => {
        const { parsed } = await parseSafeJson<{ hasAdmin?: boolean }>(res);
        return parsed || {};
      })
      .then((data: { hasAdmin?: boolean }) => {
        if (!active) return;
        const adminExists = Boolean(data.hasAdmin);
        setHasAdmin(adminExists);
        if (!adminExists) {
          setMode('bootstrap');
          setUsername('admin');
        }
      })
      .catch(() => {
        if (active) setHasAdmin(true);
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setExpiredNotice(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const { parsed } = await parseSafeJson<{
        success?: boolean;
        user?: UserProfile;
        token?: string;
        code?: 'SUBSCRIPTION_EXPIRED' | 'ACCOUNT_DISABLED';
        expiresAt?: string;
        message?: string;
      }>(res);

      if (!parsed) {
        setErrorMsg(
          `Server autentikasi merespons tidak valid (HTTP ${res.status}). Pastikan endpoint /api aktif atau muat ulang halaman.`,
        );
        return;
      }

      if (res.status === 403 && parsed.code) {
        setExpiredNotice({
          code: parsed.code,
          expiresAt: parsed.expiresAt,
          message:
            parsed.message ||
            'Masa aktif akun telah berakhir. Hubungi Office untuk perpanjangan.',
        });
        return;
      }

      if (!res.ok || !parsed.success || !parsed.user || !parsed.token) {
        setErrorMsg(parsed.message || 'Gagal masuk. Periksa username dan kata sandi.');
        return;
      }

      onLoginSuccess(parsed.user, parsed.token);
    } catch {
      setErrorMsg('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setExpiredNotice(null);

    try {
      const res = await fetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim() || 'admin',
          password,
          namaLengkap: namaAdmin.trim() || 'Administrator Office',
        }),
      });
      const { parsed } = await parseSafeJson<{
        success?: boolean;
        user?: UserProfile;
        token?: string;
        message?: string;
      }>(res);

      if (!parsed) {
        setErrorMsg(
          `Server aktivasi Admin merespons tidak valid (HTTP ${res.status}). Pastikan endpoint /api aktif.`,
        );
        return;
      }

      if (!res.ok || !parsed.success || !parsed.user || !parsed.token) {
        setErrorMsg(parsed.message || 'Gagal mengaktifkan akun Admin.');
        return;
      }

      onBootstrapAdminSuccess(parsed.user, parsed.token);
    } catch {
      setErrorMsg('Tidak dapat terhubung ke server untuk aktivasi Admin.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendPublicMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setPubSending(true);
    setPubFeedback(null);
    try {
      const res = await fetch('/api/messages/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim() || 'pengguna',
          namaPengirim: pubNama.trim() || username.trim(),
          kategori: 'Perpanjangan',
          subjek: pubSubjek.trim(),
          isiPesan: pubIsi.trim(),
        }),
      });
      const { parsed } = await parseSafeJson<{ success?: boolean; message?: string }>(res);
      if (!parsed) {
        setPubFeedback({
          ok: false,
          text: `Server merespons tidak valid (HTTP ${res.status}).`,
        });
        return;
      }
      if (!res.ok || !parsed.success) {
        setPubFeedback({ ok: false, text: parsed.message || 'Gagal mengirim pesan ke Admin.' });
        return;
      }
      setPubFeedback({
        ok: true,
        text: parsed.message || 'Pesan Anda terkirim ke Admin Office.',
      });
      setPubIsi('');
    } catch {
      setPubFeedback({ ok: false, text: 'Tidak dapat menghubungi server untuk mengirim pesan.' });
    } finally {
      setPubSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-5 bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
        {/* Brand & Academic Overview Panel */}
        <section className="lg:col-span-2 bg-slate-900 text-white p-7 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-blue-800 border border-blue-700 flex items-center justify-center shrink-0">
                <FileCheck2 className="w-6 h-6 text-white" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold tracking-tight">E-Kinerja Digital</h1>
                <p className="text-xs text-slate-300">Sistem Pelaporan SKP &amp; Analisis Data</p>
              </div>
            </div>

            <div className="space-y-2.5">
              <h2 className="text-xl font-extrabold leading-snug text-balance">
                Dokumentasi Kinerja Terpadu, Formal, dan Akuntabel
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Platform pelaporan capaian harian berstandar 8 jam kerja dengan penyusunan narasi akademis, pengurutan kronologis otomatis, analisis dokumen pendukung (Gambar, Excel, PDF, Word), serta ekspor dokumen siap cetak.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-800/80 border border-slate-700 p-4 space-y-2 text-xs text-slate-200">
            <p className="font-bold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Layanan Pelanggan &amp; Sewa Akun</span>
            </p>
            <p className="text-slate-300">
              {settings.OFFICE_CONTACT_NAME || 'Office E-Kinerja Digital'}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300 font-mono">
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3 h-3" aria-hidden="true" />
                {settings.OFFICE_CONTACT_PHONE || '0812-3456-7890'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3 h-3" aria-hidden="true" />
                {settings.OFFICE_CONTACT_EMAIL || 'office@ekinerja-digital.id'}
              </span>
            </div>
          </div>
        </section>

        {/* Auth Form Panel */}
        <section className="lg:col-span-3 p-7 sm:p-9 flex flex-col justify-center space-y-5">
          {!checkingStatus && !hasAdmin && (
            <div className="flex gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setMode('bootstrap');
                  setErrorMsg(null);
                  setExpiredNotice(null);
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  mode === 'bootstrap'
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Aktivasi Admin Pertama</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setExpiredNotice(null);
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  mode === 'login'
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Masuk Pengguna</span>
              </button>
            </div>
          )}

          {mode === 'bootstrap' && !hasAdmin ? (
            <form onSubmit={handleBootstrapAdmin} className="space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Aktivasi Akun Administrator Pertama
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Tetapkan akun pengelola utama (Office Admin) untuk mengelola akun pengguna dan masa aktif sewa bulanan.
                </p>
              </div>

              <div>
                <label htmlFor="bootNama" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nama Lengkap Admin
                </label>
                <input
                  id="bootNama"
                  type="text"
                  required
                  value={namaAdmin}
                  onChange={(e) => setNamaAdmin(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>

              <div>
                <label htmlFor="bootUser" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Username Admin
                </label>
                <input
                  id="bootUser"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>

              <div>
                <label htmlFor="bootPass" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Kata Sandi Baru (Minimal 6 Karakter)
                </label>
                <input
                  id="bootPass"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi pengelola..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>{loading ? 'Mengaktifkan...' : 'Aktifkan Admin & Masuk'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmitLogin} className="space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Masuk ke Portal E-Kinerja
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Gunakan akun terdaftar (Pegawai atau Admin Office) untuk mengakses workspace kinerja Anda.
                </p>
              </div>

              {expiredNotice && (
                <div
                  role="alert"
                  data-testid="subscription-expired-notice"
                  className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-2 text-xs text-amber-950"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-extrabold text-sm text-amber-950">
                        {expiredNotice.code === 'SUBSCRIPTION_EXPIRED'
                          ? 'Masa Aktif Sewa Akun Telah Berakhir'
                          : 'Akun Sedang Dinonaktifkan'}
                      </p>
                      <p className="leading-relaxed">{expiredNotice.message}</p>
                      <p className="font-semibold text-emerald-800">
                        Seluruh data laporan harian, Master RHK, dan lampiran Anda tetap tersimpan aman dan tidak terhapus.
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-amber-200 text-[11px] space-y-1">
                    <p className="font-bold">
                      Hubungi {settings.OFFICE_CONTACT_NAME || 'Office E-Kinerja Digital'}:
                    </p>
                    <p className="font-mono">
                      Telp/WA: {settings.OFFICE_CONTACT_PHONE || '0812-3456-7890'} · Email:{' '}
                      {settings.OFFICE_CONTACT_EMAIL || 'office@ekinerja-digital.id'}
                    </p>
                    <p>
                      Rekening Pembayaran: {settings.PAYMENT_BANK_NAME || 'Bank BRI / Mandiri'} (
                      <span className="font-mono font-bold">
                        {settings.PAYMENT_ACCOUNT_NUMBER || '0123-01-004567-50-8'}
                      </span>{' '}
                      a.n. {settings.PAYMENT_ACCOUNT_HOLDER || 'Office E-Kinerja Digital'})
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowPublicMessage(true)}
                      className="mt-1 inline-flex items-center gap-1.5 bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg cursor-pointer transition"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kirim Pesan Perpanjangan ke Admin</span>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="loginUsername" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Username
                </label>
                <input
                  id="loginUsername"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>

              <div>
                <label htmlFor="loginPassword" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Kata Sandi
                </label>
                <input
                  id="loginPassword"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>{loading ? 'Memverifikasi...' : 'Masuk ke Aplikasi'}</span>
              </button>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  Butuh perpanjangan sewa atau bantuan akun?
                </span>
                <button
                  type="button"
                  data-testid="toggle-public-admin-message"
                  onClick={() => {
                    setShowPublicMessage((prev) => !prev);
                    setPubFeedback(null);
                  }}
                  className="text-xs font-bold text-blue-900 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showPublicMessage ? 'Tutup Form Pesan' : 'Kirim Pesan ke Admin'}</span>
                </button>
              </div>
            </form>
          )}

          {showPublicMessage && (
            <form
              onSubmit={handleSendPublicMessage}
              data-testid="public-admin-message-form"
              className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3"
            >
              <p className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <MessageSquarePlus className="w-4 h-4 text-blue-900" aria-hidden="true" />
                <span>Kirim Pesan Langsung ke Admin Office</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username Akun Anda"
                  aria-label="Username Akun"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  required
                  value={pubNama}
                  onChange={(e) => setPubNama(e.target.value)}
                  placeholder="Nama Lengkap Anda"
                  aria-label="Nama Lengkap Pengirim"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                />
              </div>
              <input
                type="text"
                required
                value={pubSubjek}
                onChange={(e) => setPubSubjek(e.target.value)}
                placeholder="Subjek Pesan"
                aria-label="Subjek Pesan ke Admin"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
              />
              <textarea
                rows={2}
                required
                value={pubIsi}
                onChange={(e) => setPubIsi(e.target.value)}
                placeholder="Tuliskan pesan perpanjangan sewa, bukti transfer, atau kendala akun..."
                aria-label="Isi Pesan ke Admin"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
              />

              {pubFeedback && (
                <div
                  role="status"
                  className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                    pubFeedback.ok
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border border-rose-200 text-rose-800'
                  }`}
                >
                  {pubFeedback.ok && <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  <span>{pubFeedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={pubSending}
                className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold py-2 px-4 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{pubSending ? 'Mengirim...' : 'Kirim Pesan ke Admin Office'}</span>
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
