import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Search,
  Sparkles,
} from 'lucide-react';
import { MasterRHK, RealisasiKinerja, ShiftKerja } from '../types/ekinerja';
import { analyzeUnrealizedRhks, UnrealizedRhkItem } from '../utils/ekinerjaLogic';
import {
  ASRAMA_CATEGORIES,
  AsramaActivityRecommendation,
  AsramaCategory,
  filterAsramaRecommendations,
  getRecommendationsForRhk,
} from '../utils/asramaRecommendations';

export interface SelectedRecommendationPayload {
  rhkId?: string;
  judul: string;
  deskripsi: string;
  durasiMenit: number;
  shift: ShiftKerja;
}

interface UnrealizedRhkAlertPanelProps {
  userId: string;
  rhkList: MasterRHK[];
  realisasiList: RealisasiKinerja[];
  referenceDateIso?: string;
  compact?: boolean;
  onSelectRecommendation?: (payload: SelectedRecommendationPayload) => void;
}

export const UnrealizedRhkAlertPanel: React.FC<UnrealizedRhkAlertPanelProps> = ({
  userId,
  rhkList,
  realisasiList,
  referenceDateIso,
  compact = false,
  onSelectRecommendation,
}) => {
  const analysis = useMemo(
    () => analyzeUnrealizedRhks(rhkList, realisasiList, userId, referenceDateIso),
    [rhkList, realisasiList, userId, referenceDateIso],
  );

  const [showAllAsramaBank, setShowAllAsramaBank] = useState(!compact);
  const [selectedCategory, setSelectedCategory] = useState<AsramaCategory | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedRhkId, setFocusedRhkId] = useState<string>(() => analysis.attentionItems[0]?.rhk.ID_RHK || '');

  const focusedItem: UnrealizedRhkItem | undefined =
    analysis.attentionItems.find((i) => i.rhk.ID_RHK === focusedRhkId) || analysis.attentionItems[0];

  const matchedRecommendations = useMemo(() => {
    if (!focusedItem) return [];
    return getRecommendationsForRhk(focusedItem.rhk, 6);
  }, [focusedItem]);

  const filteredBank = useMemo(
    () => filterAsramaRecommendations(selectedCategory, searchQuery),
    [selectedCategory, searchQuery],
  );

  const handleApply = (rec: AsramaActivityRecommendation, targetRhkId?: string) => {
    if (!onSelectRecommendation) return;
    onSelectRecommendation({
      rhkId: targetRhkId || focusedItem?.rhk.ID_RHK || rhkList.find((r) => r.ID_User === userId)?.ID_RHK,
      judul: rec.judul,
      deskripsi: rec.deskripsi,
      durasiMenit: rec.durasiMenit,
      shift: rec.shift,
    });
  };

  if (!analysis.totalRhk) {
    return null;
  }

  return (
    <section
      data-testid="unrealized-rhk-alert-panel"
      aria-label="Notifikasi RHK Belum Terealisasi dan Rekomendasi Kegiatan Keasramaan"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
    >
      {/* Top Notification Summary */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              analysis.incompleteCount > 0
                ? 'bg-amber-100 text-amber-800'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {analysis.incompleteCount > 0 ? (
              <BellRing className="w-5 h-5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              {analysis.incompleteCount > 0
                ? `Notifikasi RHK: ${analysis.incompleteCount} dari ${analysis.totalRhk} RHK Memerlukan Realisasi`
                : 'Seluruh Target RHK Telah Terealisasi'}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              {analysis.zeroRealizationCount > 0
                ? `${analysis.zeroRealizationCount} RHK belum memiliki realisasi sama sekali (0 kegiatan). Pilih rekomendasi kegiatan keasramaan & pengasuhan Sekolah Rakyat di bawah untuk melengkapi laporan.`
                : analysis.noMonthlyActivityCount > 0
                  ? `${analysis.noMonthlyActivityCount} RHK belum memiliki laporan kegiatan pada bulan berjalan.`
                  : 'Pertahankan konsistensi pelaporan keasramaan dan pengasuhan harian Anda.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="btn-toggle-asrama-bank"
          onClick={() => setShowAllAsramaBank((prev) => !prev)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center gap-1.5 self-start shrink-0 cursor-pointer transition"
        >
          <Lightbulb className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
          <span>
            {showAllAsramaBank
              ? 'Tutup Bank Kegiatan Keasramaan'
              : `Lihat ${ASRAMA_CATEGORIES.length} Kategori Rekomendasi Sekolah Rakyat`}
          </span>
          {showAllAsramaBank ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Unrealized / Incomplete RHK Cards */}
      {analysis.attentionItems.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs font-bold text-slate-700">
            Daftar RHK Belum Terealisasi / Belum Penuh Target (Klik RHK untuk lihat saran khusus):
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {analysis.attentionItems.map((item) => {
              const isSelected = focusedItem?.rhk.ID_RHK === item.rhk.ID_RHK;
              const isZero = item.status === 'belum_sama_sekali';
              return (
                <button
                  key={item.rhk.ID_RHK}
                  type="button"
                  data-testid={`unrealized-rhk-item-${item.rhkNumber}`}
                  onClick={() => setFocusedRhkId(item.rhk.ID_RHK)}
                  className={`text-left rounded-xl p-3.5 border transition cursor-pointer flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'border-blue-900 bg-blue-50/70'
                      : isZero
                        ? 'border-amber-300 bg-amber-50/60 hover:bg-amber-50'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span className="text-slate-900">
                        RHK {item.rhkNumber} · {item.rhk.Jenis_RHK}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          isZero ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        <span>{item.percentage}%</span>
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                      {item.rhk.Rencana_Hasil_Kerja}
                    </p>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-600 flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                    <span>{item.statusLabel}</span>
                    <span className="font-mono tabular-nums">
                      {item.realized}/{item.target}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Targeted Recommendations for the Focused Unrealized RHK */}
      {focusedItem && matchedRecommendations.length > 0 && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-blue-900" aria-hidden="true" />
                <span>
                  Rekomendasi Contoh Kegiatan untuk RHK {focusedItem.rhkNumber} (
                  {focusedItem.statusLabel})
                </span>
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                Target RHK: {focusedItem.rhk.Rencana_Hasil_Kerja}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {matchedRecommendations.slice(0, compact ? 3 : 6).map((rec) => (
              <article
                key={rec.id}
                className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-blue-900">
                    {rec.category} · Shift {rec.shift} · {rec.durasiMenit} mnt
                  </p>
                  <h4 className="text-xs font-extrabold text-slate-900 leading-snug">
                    {rec.judul}
                  </h4>
                  <p className="text-[11px] text-slate-600 line-clamp-3 leading-relaxed">
                    {rec.deskripsi}
                  </p>
                </div>
                {onSelectRecommendation && (
                  <button
                    type="button"
                    data-testid={`use-rec-${rec.id}`}
                    onClick={() => handleApply(rec, focusedItem.rhk.ID_RHK)}
                    className="w-full py-1.5 px-3 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    Gunakan Contoh untuk RHK {focusedItem.rhkNumber}
                  </button>
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Full Catalog of Sekolah Rakyat Keasramaan & Pengasuhan Recommendations */}
      {showAllAsramaBank && (
        <div
          data-testid="sekolah-rakyat-recommendation-bank"
          className="pt-2 border-t border-slate-200 space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-extrabold text-slate-900">
                Bank Contoh &amp; Rekomendasi Kegiatan Keasramaan &amp; Pengasuhan Sekolah Rakyat
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {filteredBank.length} contoh kegiatan terstruktur — klik Gunakan Contoh untuk langsung mengisi formulir kinerja harian.
              </p>
            </div>

            <div className="relative w-full md:w-72">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari contoh kegiatan keasramaan Sekolah Rakyat"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kegiatan (makan, konseling, apel, malam)..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter kategori kegiatan asrama">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer border ${
                selectedCategory === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Semua Kategori
            </button>
            {ASRAMA_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer border ${
                  selectedCategory === cat
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto pr-1">
            {filteredBank.map((rec) => (
              <article
                key={rec.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {rec.category} · Shift {rec.shift} · {rec.durasiMenit} mnt
                  </p>
                  <h5 className="text-xs font-extrabold text-slate-900 leading-snug">{rec.judul}</h5>
                  <p className="text-[11px] text-slate-600 leading-relaxed line-clamp-3">
                    {rec.deskripsi}
                  </p>
                </div>
                {onSelectRecommendation && (
                  <button
                    type="button"
                    onClick={() => handleApply(rec)}
                    className="w-full py-1.5 px-3 rounded-lg border border-blue-900 text-blue-900 hover:bg-blue-900 hover:text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    Gunakan Kegiatan Ini
                  </button>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
