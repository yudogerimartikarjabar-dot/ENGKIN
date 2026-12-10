import type {
  AdminMessage,
  MessageCategory,
  OrderInvoice,
  UserProfile,
} from '../types/ekinerja.ts';
import {
  calculatePackageInvoicePricing,
  computeDueDateIso,
  generateInvoiceNumber,
} from '../utils/ekinerjaLogic.ts';
import { INITIAL_EKINERJA_DB } from '../utils/seedData.ts';
import { findUserById, findUserByUsername, updateManagedUser } from './authServer.ts';

const memoryOrders = new Map<string, OrderInvoice>();
const memoryMessages = new Map<string, AdminMessage>();
let billingInitializedFromSeed = false;
let serverMonthlyPriceIdr = INITIAL_EKINERJA_DB.settings.MONTHLY_PRICE_IDR ?? 50000;

function ensureBillingSeeded() {
  if (billingInitializedFromSeed) return;
  billingInitializedFromSeed = true;
  if (memoryOrders.size === 0 && INITIAL_EKINERJA_DB.orders?.length) {
    for (const order of INITIAL_EKINERJA_DB.orders) {
      memoryOrders.set(order.ID_Order, structuredClone(order));
    }
  }
  if (memoryMessages.size === 0 && INITIAL_EKINERJA_DB.messages?.length) {
    for (const msg of INITIAL_EKINERJA_DB.messages) {
      memoryMessages.set(msg.ID_Pesan, structuredClone(msg));
    }
  }
}

export function setServerMonthlyPriceIdr(price?: number): void {
  if (price !== undefined && Number.isFinite(Number(price)) && Number(price) >= 1000) {
    serverMonthlyPriceIdr = Math.round(Number(price));
  }
}

export function getServerMonthlyPriceIdr(): number {
  return serverMonthlyPriceIdr;
}

export function hydrateBillingFromSupabase(params: {
  orders?: OrderInvoice[];
  messages?: AdminMessage[];
  monthlyPriceIdr?: number;
}): void {
  billingInitializedFromSeed = true;
  if (params.monthlyPriceIdr !== undefined) {
    setServerMonthlyPriceIdr(params.monthlyPriceIdr);
  }
  if (Array.isArray(params.orders)) {
    memoryOrders.clear();
    for (const o of params.orders) {
      memoryOrders.set(o.ID_Order, { ...o });
    }
  }
  if (Array.isArray(params.messages)) {
    memoryMessages.clear();
    for (const m of params.messages) {
      memoryMessages.set(m.ID_Pesan, { ...m });
    }
  }
}

export function listAllOrders(): OrderInvoice[] {
  ensureBillingSeeded();
  return Array.from(memoryOrders.values())
    .map((o) => ({ ...o }))
    .sort((a, b) => String(b.Created_At || '').localeCompare(String(a.Created_At || '')));
}

export function listOrdersForUser(idUser: string): OrderInvoice[] {
  return listAllOrders().filter((o) => o.ID_User === idUser);
}

export function createOrderInvoice(params: {
  user: UserProfile;
  durationMonths: number;
  monthlyPriceIdr?: number;
}): OrderInvoice {
  ensureBillingSeeded();
  const months = Math.max(1, Math.min(24, Math.round(Number(params.durationMonths) || 1)));
  const unitPrice =
    params.monthlyPriceIdr && Number(params.monthlyPriceIdr) >= 1000
      ? Math.round(Number(params.monthlyPriceIdr))
      : serverMonthlyPriceIdr;

  const pricing = calculatePackageInvoicePricing(months, unitPrice);
  const todayIso = new Date().toISOString().slice(0, 10);
  const dueDateIso = computeDueDateIso(todayIso, 3);

  const sameDayCount = Array.from(memoryOrders.values()).filter(
    (o) => o.Tanggal_Order === todayIso,
  ).length;
  const invoiceNo = generateInvoiceNumber(todayIso, sameDayCount + 1);
  const idOrder = `ORD-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

  const order: OrderInvoice = {
    ID_Order: idOrder,
    Nomor_Invoice: invoiceNo,
    ID_User: params.user.ID_User,
    Username: params.user.Username,
    Nama_Pemesan: params.user.Nama_Lengkap,
    Unit_Kerja: params.user.Unit_Kerja,
    Paket_Sewa: pricing.packageLabel,
    Durasi_Bulan: pricing.durationMonths,
    Harga_Satuan: pricing.monthlyRate,
    Total_Tagihan: pricing.totalAmount,
    Status_Pembayaran: 'Belum Dibayar',
    Tanggal_Order: todayIso,
    Jatuh_Tempo: dueDateIso,
    Created_At: new Date().toISOString(),
  };

  memoryOrders.set(order.ID_Order, order);
  return { ...order };
}

export function confirmOrderPayment(params: {
  idOrder: string;
  actorUser: UserProfile;
  metodeBayar: string;
  buktiCatatan: string;
}): OrderInvoice {
  ensureBillingSeeded();
  const existing = memoryOrders.get(params.idOrder);
  if (!existing) {
    throw new Error('Invoice / tagihan tidak ditemukan.');
  }
  if (existing.ID_User !== params.actorUser.ID_User && params.actorUser.Role !== 'Admin') {
    throw new Error('Anda tidak memiliki akses untuk mengonfirmasi tagihan ini.');
  }
  if (existing.Status_Pembayaran === 'Lunas') {
    throw new Error('Tagihan ini sudah berstatus Lunas.');
  }
  if (existing.Status_Pembayaran === 'Dibatalkan') {
    throw new Error('Tagihan yang sudah dibatalkan tidak dapat dikonfirmasi.');
  }

  const metode = String(params.metodeBayar || '').trim().slice(0, 80);
  const catatan = String(params.buktiCatatan || '').trim().slice(0, 400);
  if (!metode) {
    throw new Error('Pilih atau isi metode pembayaran terlebih dahulu.');
  }

  const updated: OrderInvoice = {
    ...existing,
    Status_Pembayaran: 'Menunggu Verifikasi',
    Metode_Bayar: metode,
    Bukti_Catatan: catatan || 'Konfirmasi pembayaran dikirim oleh pengguna.',
    Tanggal_Bayar: new Date().toISOString().slice(0, 10),
  };

  memoryOrders.set(updated.ID_Order, updated);
  return { ...updated };
}

export function markOrderPaid(idOrder: string): {
  order: OrderInvoice;
  extendedUser: UserProfile | null;
} {
  ensureBillingSeeded();
  const existing = memoryOrders.get(idOrder);
  if (!existing) {
    throw new Error('Invoice tidak ditemukan.');
  }
  if (existing.Status_Pembayaran === 'Dibatalkan') {
    throw new Error('Invoice yang dibatalkan tidak dapat diselesaikan.');
  }

  const wasAlreadyPaid = existing.Status_Pembayaran === 'Lunas';
  const updated: OrderInvoice = {
    ...existing,
    Status_Pembayaran: 'Lunas',
    Metode_Bayar: existing.Metode_Bayar || 'Verifikasi Admin Office',
    Tanggal_Bayar: existing.Tanggal_Bayar || new Date().toISOString().slice(0, 10),
  };
  memoryOrders.set(updated.ID_Order, updated);

  let extendedUser: UserProfile | null = null;
  if (!wasAlreadyPaid && findUserById(existing.ID_User)) {
    const res = updateManagedUser(existing.ID_User, {
      extendMonths: existing.Durasi_Bulan,
      isActive: true,
      paketSewa: existing.Paket_Sewa,
    });
    extendedUser = res.profile;
  }

  return { order: { ...updated }, extendedUser };
}

export function cancelOrderInvoice(params: {
  idOrder: string;
  actorUser: UserProfile;
}): OrderInvoice {
  ensureBillingSeeded();
  const existing = memoryOrders.get(params.idOrder);
  if (!existing) {
    throw new Error('Invoice tidak ditemukan.');
  }
  if (existing.ID_User !== params.actorUser.ID_User && params.actorUser.Role !== 'Admin') {
    throw new Error('Anda tidak berhak membatalkan invoice ini.');
  }
  if (existing.Status_Pembayaran === 'Lunas') {
    throw new Error('Invoice yang sudah Lunas tidak dapat dibatalkan.');
  }
  const updated: OrderInvoice = {
    ...existing,
    Status_Pembayaran: 'Dibatalkan',
  };
  memoryOrders.set(updated.ID_Order, updated);
  return { ...updated };
}

export function listAllMessages(): AdminMessage[] {
  ensureBillingSeeded();
  return Array.from(memoryMessages.values())
    .map((m) => ({ ...m }))
    .sort((a, b) => String(b.Created_At || '').localeCompare(String(a.Created_At || '')));
}

export function listMessagesForUser(idUser: string, username?: string): AdminMessage[] {
  const cleanUser = (username || '').trim().toLowerCase();
  return listAllMessages().filter(
    (m) =>
      m.ID_User === idUser ||
      (cleanUser && m.Username.trim().toLowerCase() === cleanUser),
  );
}

const VALID_CATEGORIES = new Set<MessageCategory>([
  'Perpanjangan',
  'Tagihan',
  'Bantuan Teknis',
  'Umum',
]);

function normalizeCategory(raw?: string): MessageCategory {
  if (raw && VALID_CATEGORIES.has(raw as MessageCategory)) {
    return raw as MessageCategory;
  }
  return 'Umum';
}

export function createAuthenticatedMessage(params: {
  user: UserProfile;
  kategori?: string;
  subjek: string;
  isiPesan: string;
  idOrderTerkait?: string;
}): AdminMessage {
  ensureBillingSeeded();
  const subjek = String(params.subjek || '').trim().slice(0, 160);
  const isiPesan = String(params.isiPesan || '').trim().slice(0, 2000);

  if (!subjek || !isiPesan) {
    throw new Error('Subjek dan isi pesan ke Admin wajib diisi.');
  }

  let linkedOrderId: string | undefined;
  if (params.idOrderTerkait) {
    const ord = memoryOrders.get(params.idOrderTerkait);
    if (ord && (ord.ID_User === params.user.ID_User || params.user.Role === 'Admin')) {
      linkedOrderId = ord.ID_Order;
    }
  }

  const msg: AdminMessage = {
    ID_Pesan: `MSG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    ID_User: params.user.ID_User,
    Username: params.user.Username,
    Nama_Pengirim: params.user.Nama_Lengkap,
    Kategori: normalizeCategory(params.kategori),
    Subjek: subjek,
    Isi_Pesan: isiPesan,
    ID_Order_Terkait: linkedOrderId,
    Status_Pesan: 'Terkirim',
    Created_At: new Date().toISOString(),
  };

  memoryMessages.set(msg.ID_Pesan, msg);
  return { ...msg };
}

export function createPublicSupportMessage(params: {
  username: string;
  namaPengirim: string;
  kategori?: string;
  subjek: string;
  isiPesan: string;
}): AdminMessage {
  ensureBillingSeeded();
  const cleanUsername = String(params.username || '').trim().toLowerCase().slice(0, 80);
  const namaPengirim = String(params.namaPengirim || '').trim().slice(0, 120);
  const subjek = String(params.subjek || '').trim().slice(0, 160);
  const isiPesan = String(params.isiPesan || '').trim().slice(0, 2000);

  if (!cleanUsername || !subjek || !isiPesan) {
    throw new Error('Username, subjek, dan isi pesan ke Admin wajib diisi.');
  }

  const matchedUser = findUserByUsername(cleanUsername);
  const msg: AdminMessage = {
    ID_Pesan: `MSG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    ID_User: matchedUser ? matchedUser.profile.ID_User : `PUBLIC-${cleanUsername}`,
    Username: cleanUsername,
    Nama_Pengirim: namaPengirim || matchedUser?.profile.Nama_Lengkap || cleanUsername,
    Kategori: normalizeCategory(params.kategori || 'Perpanjangan'),
    Subjek: subjek,
    Isi_Pesan: isiPesan,
    Status_Pesan: 'Terkirim',
    Created_At: new Date().toISOString(),
  };

  memoryMessages.set(msg.ID_Pesan, msg);
  return { ...msg };
}

export function replyAdminMessage(params: {
  idPesan: string;
  adminUser: UserProfile;
  balasanAdmin: string;
}): AdminMessage {
  ensureBillingSeeded();
  const existing = memoryMessages.get(params.idPesan);
  if (!existing) {
    throw new Error('Pesan tidak ditemukan.');
  }
  const replyText = String(params.balasanAdmin || '').trim().slice(0, 2000);
  if (!replyText) {
    throw new Error('Isi balasan Admin wajib diisi.');
  }

  const updated: AdminMessage = {
    ...existing,
    Balasan_Admin: replyText,
    Dibalas_Oleh: params.adminUser.Nama_Lengkap,
    Dibalas_Pada: new Date().toISOString(),
    Status_Pesan: 'Dibalas',
  };
  memoryMessages.set(updated.ID_Pesan, updated);
  return { ...updated };
}
