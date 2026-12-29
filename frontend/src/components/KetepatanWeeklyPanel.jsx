// src/components/KetepatanWeeklyPanel.jsx
//
// Card "Ketepatan PM Weekly per Minggu": breakdown ketepatan PM Weekly per minggu (Senin-Minggu, dipotong batas
// bulan) untuk 1 bulan. Filter bulannya ADA DI DALAM card ini (ringkas: panah + dropdown "Nov 2026"), tidak ikut
// periode global di atas dashboard, jadi management bisa melihat minggu-minggu bulan lain tanpa menggeser chart
// per bulan.
import { useState } from 'react';
import { ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Skeleton } from './ui/skeleton';
import { EmptyState } from './ui/empty-state';
import KetepatanBarChart from './KetepatanBarChart';
import { useDashboardKetepatanWeekly } from '../hooks/useDashboardExtras';
import { monthLabel, shiftMonth, weekRangeLabel } from '../utils/ketepatanDashboard';

const MONTH_OPTIONS = 12; // 12 bulan terakhir, bulan ini paling atas

/** Filter bulan ringkas: [<] [Nov 2026 v] [>]. <select> native seperti KetepatanPeriodPicker (aksesibel, ringan). */
export function WeeklyMonthFilter({ month, currentMonth, minMonth = null, onChange }) {
  const options = Array.from({ length: MONTH_OPTIONS }, (_, i) => shiftMonth(currentMonth, -i))
    .filter((m) => !minMonth || m >= minMonth);
  if (!options.includes(month)) options.push(month);
  const oldest = options[options.length - 1];
  return (
    <div className="inline-flex items-center gap-1" role="group" aria-label="Filter bulan breakdown mingguan">
      <Button type="button" size="icon" variant="outline" className="h-8 w-8" aria-label="Bulan sebelumnya" disabled={month <= oldest} onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={14} />
      </Button>
      <select
        aria-label="Pilih bulan breakdown mingguan"
        value={month}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 min-w-[6.5rem] cursor-pointer rounded-md border border-border bg-card px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {options.map((m) => (
          <option key={m} value={m}>{monthLabel(m, 'short')}</option>
        ))}
      </select>
      <Button type="button" size="icon" variant="outline" className="h-8 w-8" aria-label="Bulan berikutnya" disabled={month >= currentMonth} onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight size={14} />
      </Button>
    </div>
  );
}

/** @param {{currentMonth: string}} props currentMonth 'YYYY-MM' (bulan berjalan, dari backend) */
function KetepatanWeeklyPanel({ currentMonth, minMonth }) {
  const [picked, setPicked] = useState(null); // null = bulan berjalan (auto-refresh)
  const month = picked ?? currentMonth;
  const query = useDashboardKetepatanWeekly(picked ?? undefined);
  const { data } = query;

  const handleChange = (next) => setPicked(next === currentMonth ? null : next);
  const filter = <WeeklyMonthFilter month={month} currentMonth={currentMonth} minMonth={minMonth} onChange={handleChange} />;
  const title = `Ketepatan PM Weekly per Minggu (${monthLabel(month)})`;

  if (!data && query.isError) {
    return (
      <Card className="h-full">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h3 className="font-[var(--font-display)] text-[15px] font-semibold">{title}</h3>
          {filter}
        </div>
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          className="border-0 py-8"
          title="Gagal memuat breakdown mingguan"
          description="Terjadi kesalahan saat memuat data per minggu. Kalau baru update, pastikan backend sudah ikut di-restart."
          action={<Button type="button" size="sm" variant="outline" onClick={() => query.refetch()}>Coba Lagi</Button>}
        />
      </Card>
    );
  }

  if (!data) {
    return (
      <Card className="h-full">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h3 className="font-[var(--font-display)] text-[15px] font-semibold">{title}</h3>
          {filter}
        </div>
        <Skeleton className="h-[250px] w-full" />
      </Card>
    );
  }

  const rows = data.by_week
    .filter((w) => !w.future)
    .map((w) => ({ key: `w${w.index}`, label: `Minggu ${w.index}`, caption: weekRangeLabel(w.from, w.to), cell: w.weekly }));

  return (
    <Card className={`h-full ${query.isPlaceholderData ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}>
      <KetepatanBarChart title={title} beforeStart={data.before_start} barWidth={24} rows={rows} titleAction={filter} />
    </Card>
  );
}

export default KetepatanWeeklyPanel;
