import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, PlusCircle } from 'lucide-react';
import { RealisasiKinerja } from '../types/ekinerja';
import { computeDailyWorkSummary, formatTanggalIndoShort } from '../utils/ekinerjaLogic';

interface DailyWorkBannerProps {
  userId: string;
  realisasiList: RealisasiKinerja[];
  selectedDate: string;
  onDateChange?: (nextDate: string) => void;
  onQuickAddActivity?: () => void;
}

export const DailyWorkBanner: React.FC<DailyWorkBannerProps> = ({
  userId,
  realisasiList,
  selectedDate,
  onDateChange,
  onQuickAddActivity,
}) => {
  const summary = computeDailyWorkSummary(realisasiList, userId, selectedDate, 480);

  return (
    <section
      data-testid="daily-work-banner"
      aria-label="Pemantauan beban kerja harian 8 jam"
      className={`rounded-2xl border p-4 sm:p-5 transition ${
        summary.isComplete
          ? 'bg-emerald-50/70 border-emerald-200'
          : 'bg-amber-50/80 border-amber-300'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              summary.isComplete
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-600 text-white'
            }`}
          >
            {summary.isComplete ? (
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                Pemantauan Jam Kerja Harian (Target 8 Jam)
              </h3>
              <span className="text-xs font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">
                {formatTanggalIndoShort(selectedDate)}
              </span>
            </div>
            {summary.isComplete ? (
              <p className="text-xs font-semibold text-emerald-900">
                Akumulasi jam kerja terpenuhi: <span className="font-mono font-extrabold">{summary.totalHoursText}</span> dari target 8 jam ({summary.activitiesCount} kegiatan lintas {summary.rhkCount || 1} RHK).
              </p>
            ) : (
              <p data-testid="daily-deficit-warning" className="text-xs font-semibold text-amber-950">
                Pengingat Jam Kerja: Tercatat <span className="font-mono font-extrabold">{summary.totalHoursText}</span> dari target 8 jam ({summary.activitiesCount} kegiatan · {summary.rhkCount} RHK) —{' '}
                <span className="font-extrabold underline decoration-amber-600">
                  Kurang {summary.remainingHoursText}
                </span>
                .
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {onDateChange && (
            <label className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800">
              <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span className="sr-only">Pilih Tanggal Evaluasi 8 Jam</span>
              <input
                type="date"
                aria-label="Pilih tanggal rekap harian 8 jam"
                value={selectedDate}
                onChange={(e) => onDateChange(e.target.value)}
                className="font-mono text-xs bg-transparent focus:outline-none"
              />
            </label>
          )}

          {!summary.isComplete && onQuickAddActivity && (
            <button
              type="button"
              onClick={onQuickAddActivity}
              className="bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition"
            >
              <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lengkapi Jam Kerja</span>
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar 8 Jam (480 menit) */}
      <div className="mt-3.5 space-y-1">
        <div className="flex justify-between text-[11px] font-bold font-mono tabular-nums text-slate-700">
          <span>Progres Akumulasi Harian: {summary.totalMinutes} / 480 menit</span>
          <span>{summary.progressPercent}%</span>
        </div>
        <div className="w-full h-2.5 bg-white/90 rounded-full overflow-hidden border border-slate-200">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              summary.isComplete ? 'bg-emerald-600' : 'bg-amber-600'
            }`}
            style={{ width: `${summary.progressPercent}%` }}
          />
        </div>
      </div>
    </section>
  );
};
