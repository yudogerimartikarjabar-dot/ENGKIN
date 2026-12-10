import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileText,
  Landmark,
  MailCheck,
  MessageSquarePlus,
  Receipt,
  Send,
  ShoppingBag,
  Wallet,
  X,
} from 'lucide-react';
import {
  AdminMessage,
  InstansiSettings,
  MessageCategory,
  OrderInvoice,
  UserProfile,
} from '../types/ekinerja';
import { getAuthHeaders } from '../services/ekinerjaStorage';
import {
  calculatePackageInvoicePricing,
  formatRupiah,
  formatTanggalIndoShort,
  RENTAL_PACKAGES,
  summarizeUserBills,
} from '../utils/ekinerjaLogic';
import { exportInvoicePdf } from '../utils/invoicePdfExport';

interface LayananBillingViewProps {
  currentUser: UserProfile;
  orders: OrderInvoice[];
  messages: AdminMessage[];
  settings: InstansiSettings;
  onOrdersSynced: (orders: OrderInvoice[]) => void;
  onMessagesSynced: (messages: AdminMessage[]) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

export const LayananBillingView: React.FC<LayananBillingViewProps> = ({
  currentUser,
  orders,
  messages,
  settings,
  onOrdersSynced,
  onMessagesSynced,
  onNotify,
}) => {
  const [selectedMonths, setSelectedMonths] = useState<number>(3);
  const [ordering, setOrdering] = useState(false);

  const [activeInvoice, setActiveInvoice] = useState<OrderInvoice | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string>('');
  const [metodeBayar, setMetodeBayar] = useState<string>('Transfer Bank');
  const [buktiCatatan, setBuktiCatatan] = useState<string>('');
  const [submittingConfirm, setSubmittingConfirm] = useState(false);

  const [msgKategori, setMsgKategori] = useState<MessageCategory>('Perpanjangan');
  const [msgOrderId, setMsgOrderId] = useState<string>('');
  const [msgSubjek, setMsgSubjek] = useState<string>('');
  const [msgIsi, setMsgIsi] = useState<string>('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const myOrders = useMemo(
    () =>
      currentUser.Role === 'Admin'
        ? orders
        : orders.filter((o) => o.ID_User === currentUser.ID_User),
    [orders, currentUser],
  );

  const myMessages = useMemo(
    () =>
      currentUser.Role === 'Admin'
        ? messages
        : messages.filter(
            (m) =>
              m.ID_User === currentUser.ID_User ||
              m.Username.toLowerCase() === currentUser.Username.toLowerCase(),
          ),
    [messages, currentUser],
  );

  const billsSummary = useMemo(() => summarizeUserBills(myOrders), [myOrders]);
  const monthlyRate = Number(settings.MONTHLY_PRICE_IDR ?? 50000);
  const selectedPricing = useMemo(
    () => calculatePackageInvoicePricing(selectedMonths, monthlyRate),
    [selectedMonths, monthlyRate],
  );

  const handleCopyRekening = async () => {
    const acc = settings.PAYMENT_ACCOUNT_NUMBER || '0123-01-004567-50-8';
    try {
      await navigator.clipboard.writeText(acc);
      onNotify(`Nomor rekening ${acc} disalin ke papan klip.`);
    } catch {
      onNotify(`Nomor rekening: ${acc}`);
    }
  };

  const handleCreateOrder = async () => {
    setOrdering(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ durationMonths: selectedMonths }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        order?: OrderInvoice;
        orders?: OrderInvoice[];
        message?: string;
      };
      if (!res.ok || !data.success || !data.order || !data.orders) {
        onNotify(data.message || 'Gagal menerbitkan invoice pemesanan.', true);
        return;
      }
      onOrdersSynced(data.orders);
      setActiveInvoice(data.order);
      setConfirmingOrderId(data.order.ID_Order);
      onNotify(`Invoice ${data.order.Nomor_Invoice} berhasil diterbitkan.`);
    } catch {
      onNotify('Tidak dapat terhubung ke server untuk membuat pesanan.', true);
    } finally {
      setOrdering(false);
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmingOrderId) return;
    setSubmittingConfirm(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(confirmingOrderId)}/confirm-payment`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          metodeBayar,
          buktiCatatan: buktiCatatan.trim(),
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        order?: OrderInvoice;
        orders?: OrderInvoice[];
        message?: string;
      };
      if (!res.ok || !data.success || !data.order || !data.orders) {
        onNotify(data.message || 'Gagal mengirim konfirmasi pembayaran.', true);
        return;
      }
      onOrdersSynced(data.orders);
      if (activeInvoice?.ID_Order === data.order.ID_Order) {
        setActiveInvoice(data.order);
      }
      setConfirmingOrderId('');
      setBuktiCatatan('');
      onNotify(
        `Konfirmasi pembayaran ${data.order.Nomor_Invoice} terkirim. Admin akan memverifikasi tagihan Anda.`,
      );
    } catch {
      onNotify('Gagal menghubungi server konfirmasi pembayaran.', true);
    } finally {
      setSubmittingConfirm(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgSubjek.trim() || !msgIsi.trim()) {
      onNotify('Subjek dan isi pesan ke Admin wajib diisi.', true);
      return;
    }
    setSendingMsg(true);
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          kategori: msgKategori,
          subjek: msgSubjek.trim(),
          isiPesan: msgIsi.trim(),
          idOrderTerkait: msgOrderId || undefined,
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        messages?: AdminMessage[];
        message?: string;
      };
      if (!res.ok || !data.success || !data.messages) {
        onNotify(data.message || 'Gagal mengirim pesan ke Admin.', true);
        return;
      }
      onMessagesSynced(data.messages);
      setMsgSubjek('');
      setMsgIsi('');
      setMsgOrderId('');
      onNotify('Pesan Anda berhasil dikirim ke Admin Office.');
    } catch {
      onNotify('Gagal menghubungi server untuk mengirim pesan.', true);
    } finally {
      setSendingMsg(false);
    }
  };

  const renderStatusBadge = (status: OrderInvoice['Status_Pembayaran']) => {
    if (status === 'Lunas') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          Lunas
        </span>
      );
    }
    if (status === 'Menunggu Verifikasi') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-bold">
          <Clock className="w-3 h-3" aria-hidden="true" />
          Menunggu Verifikasi
        </span>
      );
    }
    if (status === 'Dibatalkan') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-bold">
          Dibatalkan
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
        <Receipt className="w-3 h-3" aria-hidden="true" />
        Belum Dibayar
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            Pesan Admin, Invoice &amp; Tagihan Layanan
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Pesan paket perpanjangan sewa dengan penerbitan invoice otomatis, pantau daftar tagihan, lihat informasi rekening resmi, dan kirim pesan langsung ke Admin Office.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs shrink-0">
          <span className="text-slate-500 block">Masa Aktif Akun Anda</span>
          <span className="font-extrabold font-mono text-slate-900">
            {currentUser.Role === 'Admin'
              ? 'Administrator Office (Unlimited)'
              : currentUser.Expires_At
                ? `Berlaku s/d ${formatTanggalIndoShort(currentUser.Expires_At)}`
                : 'Aktif'}
          </span>
        </div>
      </div>

      {/* Ringkasan Tagihan */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-bold text-slate-500">Total Tagihan Belum Lunas</p>
          <p
            data-testid="billing-unpaid-total"
            className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 mt-2"
          >
            {formatRupiah(billsSummary.unpaidTotal)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {billsSummary.unpaidCount} belum dibayar · {billsSummary.pendingCount} menunggu verifikasi
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-bold text-slate-500">Invoice Lunas</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-2">
            {billsSummary.paidCount} Invoice
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Total terbayar {formatRupiah(billsSummary.paidTotal)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-bold text-slate-500">Tarif Layanan / Bulan</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-blue-900 mt-2">
            {formatRupiah(monthlyRate)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Tersedia diskon hingga 25% untuk paket tahunan
          </p>
        </div>
      </section>

      {/* Info Pembayaran Resmi + Pemesanan Paket Sewa */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Info Pembayaran Resmi */}
        <section
          aria-label="Informasi Pembayaran Resmi"
          className="bg-slate-900 text-white rounded-2xl p-6 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-700 pb-3">
              <Landmark className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-extrabold">Info Pembayaran Resmi</h3>
                <p className="text-[11px] text-slate-300">
                  Saluran transfer untuk pelunasan tagihan &amp; invoice
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-800 border border-slate-700 p-3.5 space-y-1.5">
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                Transfer Rekening Bank
              </p>
              <p className="text-sm font-extrabold text-white">
                {settings.PAYMENT_BANK_NAME || 'Bank BRI / Bank Mandiri'}
              </p>
              <div className="flex items-center justify-between gap-2 bg-slate-900/70 rounded-lg px-2.5 py-2 border border-slate-700">
                <span className="font-mono text-sm font-bold text-emerald-300">
                  {settings.PAYMENT_ACCOUNT_NUMBER || '0123-01-004567-50-8'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyRekening()}
                  className="text-[11px] font-bold bg-slate-700 hover:bg-slate-600 text-white px-2 py-1 rounded flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Salin</span>
                </button>
              </div>
              <p className="text-xs text-slate-300">
                a.n.{' '}
                <strong className="text-white">
                  {settings.PAYMENT_ACCOUNT_HOLDER || 'Office E-Kinerja Digital'}
                </strong>
              </p>
            </div>

            <div className="rounded-xl bg-slate-800 border border-slate-700 p-3.5 space-y-1">
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                QRIS &amp; E-Wallet
              </p>
              <p className="text-xs font-semibold text-white">
                {settings.PAYMENT_EWALLET || 'QRIS / DANA / OVO (0812-3456-7890)'}
              </p>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {settings.PAYMENT_NOTES ||
                'Cantumkan Nomor Invoice pada keterangan transfer, lalu kirim konfirmasi pada daftar Tagihan.'}
            </p>
          </div>

          <div className="pt-3 border-t border-slate-700 text-[11px] text-slate-300 flex items-start gap-2">
            <Building2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold text-white">
                {settings.OFFICE_CONTACT_NAME || 'Office E-Kinerja Digital'}
              </p>
              <p className="font-mono">
                {settings.OFFICE_CONTACT_PHONE || '0812-3456-7890'} ·{' '}
                {settings.OFFICE_CONTACT_EMAIL || 'office@ekinerja-digital.id'}
              </p>
            </div>
          </div>
        </section>

        {/* Pemesanan Paket Sewa & Penerbitan Invoice Otomatis */}
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-blue-900" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Pemesanan Paket Sewa &amp; Penerbitan Invoice
                </h3>
                <p className="text-xs text-slate-500">
                  Pilih durasi berlangganan untuk menerbitkan invoice resmi tagihan sewa akun Anda.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {RENTAL_PACKAGES.map((pkg) => {
              const calc = calculatePackageInvoicePricing(pkg.months, monthlyRate);
              const isSelected = selectedMonths === pkg.months;
              return (
                <button
                  key={pkg.months}
                  type="button"
                  data-testid={`package-option-${pkg.months}`}
                  onClick={() => setSelectedMonths(pkg.months)}
                  className={`text-left p-4 rounded-xl border transition cursor-pointer ${
                    isSelected
                      ? 'border-blue-900 bg-blue-50/70 ring-2 ring-blue-900/15'
                      : 'border-slate-200 hover:border-slate-300 bg-slate-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">{pkg.label}</span>
                    {pkg.discountPercent > 0 && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        Hemat {pkg.discountPercent}%
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-lg font-extrabold font-mono tabular-nums text-blue-900">
                      {formatRupiah(calc.totalAmount)}
                    </span>
                    {pkg.discountPercent > 0 && (
                      <span className="text-xs font-mono line-through text-slate-400">
                        {formatRupiah(calc.subtotal)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Setara {formatRupiah(Math.round(calc.totalAmount / pkg.months))} / bulan
                  </p>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs text-slate-500">Ringkasan Pesanan Terpilih</p>
              <p className="text-sm font-extrabold text-slate-900">
                {selectedPricing.packageLabel} · Total:{' '}
                <span className="text-blue-900 font-mono">
                  {formatRupiah(selectedPricing.totalAmount)}
                </span>
              </p>
              <p className="text-[11px] text-slate-500">
                Invoice resmi diterbitkan otomatis beserta nomor tagihan &amp; jatuh tempo pembayaran.
              </p>
            </div>
            <button
              type="button"
              disabled={ordering}
              onClick={() => void handleCreateOrder()}
              data-testid="btn-create-order-invoice"
              className="bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold px-5 py-3 rounded-xl flex items-center justify-center gap-2 shrink-0 cursor-pointer transition"
            >
              <Receipt className="w-4 h-4" aria-hidden="true" />
              <span>{ordering ? 'Menerbitkan...' : 'Pesan Paket & Terbitkan Invoice'}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Preview Invoice Aktif jika dipilih / baru diterbitkan */}
      {activeInvoice && (
        <section
          data-testid="active-invoice-preview"
          className="bg-white border-2 border-blue-900 rounded-2xl p-6 space-y-5 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-blue-900" aria-hidden="true" />
                  <span>Invoice {activeInvoice.Nomor_Invoice}</span>
                </h3>
                {renderStatusBadge(activeInvoice.Status_Pembayaran)}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Tanggal Order: {formatTanggalIndoShort(activeInvoice.Tanggal_Order)} · Jatuh Tempo:{' '}
                {formatTanggalIndoShort(activeInvoice.Jatuh_Tempo)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportInvoicePdf(activeInvoice, settings)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Invoice PDF</span>
              </button>
              <button
                type="button"
                aria-label="Tutup preview invoice"
                onClick={() => setActiveInvoice(null)}
                className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <p className="font-bold text-slate-500">Pemesan</p>
              <p className="font-extrabold text-slate-900">{activeInvoice.Nama_Pemesan}</p>
              <p className="text-slate-600">
                @{activeInvoice.Username} · {activeInvoice.Unit_Kerja || '-'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <p className="font-bold text-slate-500">Rincian Paket</p>
              <p className="font-extrabold text-slate-900">{activeInvoice.Paket_Sewa}</p>
              <p className="text-slate-600">
                {activeInvoice.Durasi_Bulan} Bulan × {formatRupiah(activeInvoice.Harga_Satuan)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-1">
              <p className="font-bold text-blue-900">Total Tagihan</p>
              <p className="text-xl font-extrabold font-mono text-blue-900">
                {formatRupiah(activeInvoice.Total_Tagihan)}
              </p>
              <p className="text-[11px] text-blue-800">
                Transfer ke {settings.PAYMENT_BANK_NAME || 'Bank BRI / Mandiri'}:{' '}
                <span className="font-mono font-bold">
                  {settings.PAYMENT_ACCOUNT_NUMBER || '0123-01-004567-50-8'}
                </span>
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Daftar Tagihan & Kirim Pesan ke Admin */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daftar Tagihan & Konfirmasi Pembayaran */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-blue-900" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Daftar Tagihan &amp; Invoice ({myOrders.length})
              </h3>
            </div>
          </div>

          {!myOrders.length ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Belum ada tagihan atau pesanan paket sewa. Silakan pilih paket di atas untuk menerbitkan invoice.
            </p>
          ) : (
            <div className="space-y-3">
              {myOrders.map((ord) => (
                <article
                  key={ord.ID_Order}
                  data-testid={`bill-row-${ord.Nomor_Invoice}`}
                  className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/50"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-slate-900">
                          {ord.Nomor_Invoice}
                        </span>
                        {renderStatusBadge(ord.Status_Pembayaran)}
                      </div>
                      <p className="text-xs font-bold text-slate-700 mt-1">{ord.Paket_Sewa}</p>
                      <p className="text-[11px] text-slate-500">
                        Order: {formatTanggalIndoShort(ord.Tanggal_Order)} · Jatuh Tempo:{' '}
                        {formatTanggalIndoShort(ord.Jatuh_Tempo)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold font-mono tabular-nums text-blue-900">
                        {formatRupiah(ord.Total_Tagihan)}
                      </p>
                      {ord.Metode_Bayar && (
                        <p className="text-[11px] text-slate-500">{ord.Metode_Bayar}</p>
                      )}
                    </div>
                  </div>

                  {ord.Bukti_Catatan && (
                    <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                      Catatan Bayar: {ord.Bukti_Catatan}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveInvoice(ord)}
                      className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Lihat Invoice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportInvoicePdf(ord, settings)}
                      className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>PDF</span>
                    </button>
                    {ord.Status_Pembayaran !== 'Lunas' && ord.Status_Pembayaran !== 'Dibatalkan' && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingOrderId(ord.ID_Order);
                          setMetodeBayar(ord.Metode_Bayar || 'Transfer Bank');
                        }}
                        className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white cursor-pointer ml-auto"
                      >
                        Konfirmasi Pembayaran
                      </button>
                    )}
                  </div>

                  {confirmingOrderId === ord.ID_Order && (
                    <form
                      onSubmit={handleConfirmPayment}
                      className="pt-3 mt-2 border-t border-slate-200 space-y-2.5"
                    >
                      <p className="text-xs font-extrabold text-slate-800">
                        Kirim Konfirmasi Pembayaran ({ord.Nomor_Invoice})
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          aria-label="Metode Pembayaran"
                          value={metodeBayar}
                          onChange={(e) => setMetodeBayar(e.target.value)}
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 font-semibold"
                        >
                          <option value="Transfer Bank">Transfer Bank</option>
                          <option value="QRIS / E-Wallet">QRIS / E-Wallet</option>
                          <option value="Tunai Office">Tunai Office</option>
                        </select>
                        <input
                          type="text"
                          required
                          value={buktiCatatan}
                          onChange={(e) => setBuktiCatatan(e.target.value)}
                          placeholder="Nama pengirim / No. Referensi transfer..."
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={submittingConfirm}
                          className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold px-3.5 py-2 rounded-lg cursor-pointer"
                        >
                          {submittingConfirm ? 'Mengirim...' : 'Kirim Konfirmasi Bayar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingOrderId('')}
                          className="text-xs font-bold text-slate-500 hover:text-slate-700 px-2 py-1.5 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Kirim Pesan ke Admin & Riwayat Balasan */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <MessageSquarePlus className="w-4 h-4 text-blue-900" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Kirim Pesan ke Admin Office
            </h3>
          </div>

          <form onSubmit={handleSendMessage} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="msgCat" className="block text-xs font-bold text-slate-700 mb-1">
                  Kategori Pesan
                </label>
                <select
                  id="msgCat"
                  value={msgKategori}
                  onChange={(e) => setMsgKategori(e.target.value as MessageCategory)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                >
                  <option value="Perpanjangan">Perpanjangan Masa Sewa</option>
                  <option value="Tagihan">Konfirmasi Tagihan &amp; Invoice</option>
                  <option value="Bantuan Teknis">Bantuan Teknis Aplikasi</option>
                  <option value="Umum">Pertanyaan Umum</option>
                </select>
              </div>
              <div>
                <label htmlFor="msgOrd" className="block text-xs font-bold text-slate-700 mb-1">
                  Terkait Invoice (Opsional)
                </label>
                <select
                  id="msgOrd"
                  value={msgOrderId}
                  onChange={(e) => setMsgOrderId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                >
                  <option value="">-- Tidak terkait invoice tertentu --</option>
                  {myOrders.map((o) => (
                    <option key={o.ID_Order} value={o.ID_Order}>
                      {o.Nomor_Invoice} ({formatRupiah(o.Total_Tagihan)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="msgSubjek" className="block text-xs font-bold text-slate-700 mb-1">
                Subjek Pesan
              </label>
              <input
                id="msgSubjek"
                type="text"
                required
                value={msgSubjek}
                onChange={(e) => setMsgSubjek(e.target.value)}
                placeholder="Misal: Mohon verifikasi transfer paket 3 bulan"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>

            <div>
              <label htmlFor="msgIsi" className="block text-xs font-bold text-slate-700 mb-1">
                Isi Pesan untuk Admin
              </label>
              <textarea
                id="msgIsi"
                rows={3}
                required
                value={msgIsi}
                onChange={(e) => setMsgIsi(e.target.value)}
                placeholder="Tuliskan pesan, permintaan perpanjangan, atau informasi transfer Anda..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>

            <button
              type="submit"
              disabled={sendingMsg}
              data-testid="btn-send-admin-message"
              className="w-full bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{sendingMsg ? 'Mengirim Pesan...' : 'Kirim Pesan ke Admin'}</span>
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <h4 className="text-xs font-extrabold text-slate-800">
              Riwayat Pesan &amp; Balasan Admin ({myMessages.length})
            </h4>
            {!myMessages.length ? (
              <p className="text-xs text-slate-500">Belum ada pesan yang dikirim ke Admin.</p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {myMessages.map((msg) => (
                  <article
                    key={msg.ID_Pesan}
                    data-testid={`user-message-${msg.ID_Pesan}`}
                    className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">{msg.Subjek}</p>
                        <p className="text-[11px] text-slate-500">
                          Kategori: {msg.Kategori} ·{' '}
                          {new Date(msg.Created_At).toLocaleDateString('id-ID')}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          msg.Status_Pesan === 'Dibalas'
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {msg.Status_Pesan}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{msg.Isi_Pesan}</p>
                    {msg.Balasan_Admin && (
                      <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 space-y-1">
                        <p className="text-[11px] font-extrabold text-emerald-900 flex items-center gap-1">
                          <MailCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Balasan {msg.Dibalas_Oleh || 'Admin Office'}:</span>
                        </p>
                        <p className="text-xs text-emerald-950">{msg.Balasan_Admin}</p>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
