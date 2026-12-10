import React from 'react';

interface MonthlyChartProps {
  counts: number[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export const MonthlyChart: React.FC<MonthlyChartProps> = ({ counts }) => {
  const maxVal = Math.max(4, ...counts);

  return (
    <div className="w-full" aria-label="Grafik tren realisasi kegiatan bulanan">
      <div className="grid grid-cols-12 gap-2 sm:gap-3 items-end h-56 pt-6 pb-2 border-b border-slate-200">
        {MONTHS.map((label, idx) => {
          const val = counts[idx] || 0;
          const heightPct = Math.round((val / maxVal) * 100);
          return (
            <div key={label} className="flex flex-col items-center justify-end h-full group">
              <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-600 mb-1.5 opacity-90">
                {val > 0 ? val : ''}
              </span>
              <div className="w-full max-w-[28px] bg-slate-100 rounded-t-md h-40 flex items-end overflow-hidden">
                <div
                  className="w-full bg-blue-900 group-hover:bg-blue-700 rounded-t-md transition-all duration-300"
                  style={{ height: `${val > 0 ? Math.max(8, heightPct) : 0}%` }}
                  title={`${label}: ${val} output`}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-12 gap-2 sm:gap-3 pt-2">
        {MONTHS.map((label) => (
          <div key={label} className="text-center text-[11px] font-semibold text-slate-500">
            {label}
          </div>
        ))}
      </div>
    </div>
  );
};
