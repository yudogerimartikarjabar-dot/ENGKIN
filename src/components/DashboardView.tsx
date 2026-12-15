import React, { useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  ClipboardList,
  Download,
  Pencil,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { AppTab, MasterRHK, RealisasiKinerja, UserProfile } from '../types/ekinerja';
import {
  aggregateMonthlyCounts,
  canAccessMenu,
  computeRhkProgress,
  formatTanggalIndoShort,
  getLocalTodayIso,
  getRealisasiPhotos,
  sortRealisasiSequentially,
} from '../utils/ekinerjaLogic';
import { MonthlyChart } from './MonthlyChart';
import { DailyWorkBanner } from './DailyWorkBanner';
import {
  SelectedRecommendationPayload,
  UnrealizedRhkAlertPanel,
} from './UnrealizedRhkAlertPanel';

interface DashboardViewProps {
  currentUser: UserProfile;
  rhkList: MasterRHK[];
  realisasiList: RealisasiKinerja[];
  onSwitchTab: (tab: AppTab) => void;
  onOpenBulkInput?: () => void;
  onRefresh: () => void;
  onEditRealisasi: (item: RealisasiKinerja) => void;
  onDeleteRealisasi: (idLaporan: string) => void;
  onApplyRecommendation: (payload: SelectedRecommendationPayload) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  rhkList,
  realisasiList,
  onSwitchTab,
  onOpenBulkInput,
  onRefresh,
  onEditRealisasi,
  onDeleteRealisasi,
  onApplyRecommendation,
}) => {
  const canInput = canAccessMenu(currentUser, 'input');
  const canLaporan = canAccessMenu(currentUser, 'laporan');
  const visibleRhk = rhkList.filter((r) => r.ID_User === currentUser.ID_User);
  const visibleLap = sortRealisasiSequentially(
    realisasiList.filter((l) => l.ID_User === currentUser.ID_User),
  );

  const todayIso = getLocalTodayIso();
  const [monitorDate, setMonitorDate] = useState<string>(() => {
    const hasToday = visibleLap.some((l) => l.Tanggal === todayIso);
    if (hasToday || !visibleLap.length) return todayIso;
    return visibleLap[visibleLap.length - 1].Tanggal;
  });

  const todayCount = visibleLap.filter((l) => l.Tanggal === monitorDate).length;

  const avgCapaian = visibleRhk.length
    ? Math.round(
        visibleRhk.reduce((acc, rhk) => acc + computeRhkProgress(rhk, visibleLap).percentage, 0) /
          visibleRhk.length,
      )
    : 0;

  const monthlyCounts = aggregateMonthlyCounts(visibleLap);
  const sequentialItems = visibleLap.slice(-10);

  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-slate-900 p-6 sm:p-7 text-white border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{todayFormatted}</span>
              <span aria-hidden="true">·</span>
              <span>{currentUser.Unit_Kerja}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-balance">
              Selamat Bertugas, {currentUser.Nama_Lengkap}
            </h2>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              Dokumentasikan setiap realisasi kegiatan secara berurutan guna memenuhi standar beban kerja 8 jam harian lintas RHK, dilengkapi analisis data pendukung dan ekspor dokumen resmi.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            {currentUser.Role === 'Admin' && (
              <button
                type="button"
                onClick={() => onSwitchTab('admin')}
                className="bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Kelola Akun &amp; Sewa</span>
              </button>
            )}
            {canInput && (
              <>
                <button
                  type="button"
                  onClick={() => onSwitchTab('input')}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Catat Kegiatan</span>
                </button>
                {onOpenBulkInput && (
                  <button
                    type="button"
                    data-testid="btn-hero-input-masal"
                    onClick={onOpenBulkInput}
                    className="bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <ClipboardList className="w-4 h-4" aria-hidden="true" />
                    <span>Input Masal</span>
                  </button>
                )}
              </>
            )}
            {canLaporan && (
              <button
                type="button"
                onClick={() => onSwitchTab('laporan')}
                className="bg-blue-700 hover:bg-blue-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Unduh Laporan</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              className="bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Segarkan</span>
            </button>
          </div>
        </div>
      </section>

      {/* 8-Hour Daily Work Progress & Deficit Reminder */}
      <DailyWorkBanner
        userId={currentUser.ID_User}
        realisasiList={realisasiList}
        selectedDate={monitorDate}
        onDateChange={setMonitorDate}
        onQuickAddActivity={canInput ? () => onSwitchTab('input') : undefined}
      />

      {/* Unrealized RHK Notification & Sekolah Rakyat Keasramaan Recommendations */}
      <UnrealizedRhkAlertPanel
        userId={currentUser.ID_User}
        rhkList={rhkList}
        realisasiList={realisasiList}
        referenceDateIso={monitorDate}
        onSelectRecommendation={canInput ? onApplyRecommendation : undefined}
      />

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Ringkasan statistik kinerja">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Target RHK</span>
            <Target className="w-4 h-4 text-blue-900" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p
              data-testid="stat-total-rhk"
              className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900"
            >
              {visibleRhk.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Utama · Tambahan</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Total Kegiatan</span>
            <ClipboardList className="w-4 h-4 text-blue-900" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p
              data-testid="stat-total-laporan"
              className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900"
            >
              {visibleLap.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Terekap Berurutan</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Kegiatan Tanggal Ini</span>
            <BadgeCheck className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p
              data-testid="stat-hari-ini"
              className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700"
            >
              {todayCount}
            </p>
            <p className="text-xs text-emerald-700 mt-1">{formatTanggalIndoShort(monitorDate)}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Capaian RHK</span>
            <TrendingUp className="w-4 h-4 text-blue-900" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p
              data-testid="stat-capaian"
              className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-blue-900"
            >
              {avgCapaian}%
            </p>
            <p className="text-xs text-slate-500 mt-1">Rata-Rata Target</p>
          </div>
        </div>
      </section>

      {/* Chart + Sequential Activity Timeline */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 lg:col-span-2">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Tren Realisasi Kegiatan Bulanan</h3>
              <p className="text-xs text-slate-500 mt-0.5">Akumulasi volume luaran kinerja per bulan</p>
            </div>
            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0">Tahun 2026</span>
          </div>
          <MonthlyChart counts={monthlyCounts} />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Rekap Berurutan</h3>
              <p className="text-[11px] text-slate-500">Urutan kronologis pelaksanaan</p>
            </div>
            {canLaporan && (
              <button
                type="button"
                onClick={() => onSwitchTab('laporan')}
                className="text-xs font-bold text-blue-900 hover:underline cursor-pointer"
              >
                Lihat Laporan
              </button>
            )}
          </div>

          {!sequentialItems.length ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-xl bg-slate-50 border border-dashed border-slate-200">
              <p className="text-xs font-semibold text-slate-600">Belum ada kegiatan tercatat</p>
              {canInput && (
                <button
                  type="button"
                  onClick={() => onSwitchTab('input')}
                  className="mt-3 text-xs font-bold text-blue-900 hover:underline cursor-pointer"
                >
                  Catat Kegiatan Pertama
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-y-auto max-h-72 pr-1">
              {sequentialItems.map((item, idx) => (
                <div key={item.ID_Laporan} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 line-clamp-1">
                      <span className="font-mono text-blue-900 mr-1.5">#{idx + 1}</span>
                      {item.Judul_Kegiatan}
                    </p>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold bg-emerald-50 border-emerald-200 text-emerald-700">
                        <BadgeCheck className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                        <span>{item.Status_Verifikasi}</span>
                      </span>
                      {canInput && (
                        <button
                          type="button"
                          data-testid={`btn-edit-realisasi-${item.ID_Laporan}`}
                          onClick={() => onEditRealisasi(item)}
                          aria-label={`Edit kegiatan ${item.Judul_Kegiatan}`}
                          className="p-1 rounded-md text-slate-500 hover:text-blue-900 hover:bg-blue-50 transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteRealisasi(item.ID_Laporan)}
                        aria-label={`Hapus kegiatan ${item.Judul_Kegiatan}`}
                        className="p-1 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {formatTanggalIndoShort(item.Tanggal)} · {item.Jam_Kegiatan || '-'} ·{' '}
                    {item.Shift_Kerja === 'Di Luar Shift'
                      ? 'Di Luar Shift'
                      : `Shift ${item.Shift_Kerja}`}{' '}
                    · Vol: {item.Kuantitas_Realisasi}
                    {getRealisasiPhotos(item).length > 0
                      ? ` · ${getRealisasiPhotos(item).length} Foto`
                      : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
