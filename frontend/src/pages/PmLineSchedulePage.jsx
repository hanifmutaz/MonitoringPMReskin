// src/pages/PmLineSchedulePage.jsx
//
// Jadwal PM 1 Bulan (submenu PM Monthly and Weekly, route /pm-line/schedule).
// Proyeksi 30 hari ke depan dari GET /pm-line/schedule (lihat backend utils/pmSchedule.js):
//   - kejadian pertama = estimasi PM di Monitoring (telat -> hari ini)
//   - berikutnya = + siklus (cap Monthly / hari Weekly), asumsi Line running penuh tiap hari
// Default PM Monthly (permintaan user); bisa pindah ke Weekly / Semua.
// Tampilan Kalender (layar lebar) dan Daftar (selalu tersedia, default di HP).
import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import 'dayjs/locale/id';
import { AlertTriangle, CalendarDays, Info, List } from 'lucide-react';
import { usePageHeader } from '../contexts/PageHeaderContext';
import { usePmLineSchedule } from '../hooks/usePmLineStatus';
import { useWorkCalendar } from '../hooks/useWorkCalendar';
import { Card, CardHeader, CardTitle } from '../components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Input } from '../components/ui/input';
import { Skeleton } from '../components/ui/skeleton';
import { EmptyState } from '../components/ui/empty-state';
import { Button } from '../components/ui/button';
import { formatDate } from '../utils/formatDate';

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MAX_CHIPS = 4;

// Gaya chip per kondisi. Status (telat/danger/warning) selalu disertai teks di Daftar & tooltip,
// jadi warna bukan satu-satunya pembawa arti.
function chipTone(item) {
  if (item.kind === 'OVERDUE') return 'bg-danger-dim text-danger border-danger/30';
  if (item.kind === 'BELUM_PM') return 'bg-warn-dim text-warn border-warn/30';
  if (item.kind === 'PROYEKSI') return 'bg-transparent text-muted-foreground border-dashed border-border';
  if (item.status === 'DANGER') return 'bg-danger-dim text-danger border-danger/20';
  if (item.status === 'WARNING') return 'bg-warn-dim text-warn border-warn/20';
  return 'bg-[var(--accent-dim)] text-foreground border-[var(--accent)]/25';
}

function kindText(item) {
  if (item.kind === 'OVERDUE') return `Terlambat ${Number(item.telat_hari).toLocaleString('id-ID')} hari, kerjakan hari ini`;
  if (item.kind === 'BELUM_PM') return 'Belum pernah PM, kerjakan secepatnya';
  if (item.kind === 'PROYEKSI') return 'Proyeksi siklus berikutnya';
  if (item.status === 'DANGER') return `PM Due (sisa ${item.sisa_hari} hari)`;
  if (item.status === 'WARNING') return `PM Upcoming (sisa ${item.sisa_hari} hari)`;
  return `Sesuai siklus (sisa ${item.sisa_hari} hari)`;
}

const shortJenis = (j) => (j === 'WEEKLY' ? 'W' : 'M');

function Stat({ label, value, tone = 'text-foreground' }) {
  return (
    <div className="min-w-[130px] flex-1 rounded-xl border border-border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 font-[var(--font-display)] text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}

function Chip({ item, showJenis }) {
  return (
    <span
      className={`flex items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-tight ${chipTone(item)}`}
      title={`${item.line_name} · ${item.label} · ${kindText(item)}`}
    >
      {showJenis && <span className="font-[var(--font-mono)] text-[10px] opacity-70">{shortJenis(item.jenis_pm)}</span>}
      <span className="truncate">{item.line_name}</span>
    </span>
  );
}

function Legend() {
  const rows = [
    { cls: 'bg-danger-dim border-danger/30', text: 'Terlambat (hari ini)' },
    { cls: 'bg-warn-dim border-warn/30', text: 'Belum pernah PM / mendekati jatuh tempo' },
    { cls: 'bg-[var(--accent-dim)] border-[var(--accent)]/25', text: 'Jadwal sesuai siklus' },
    { cls: 'border-dashed border-border', text: 'Proyeksi siklus berikutnya' },
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Keterangan warna">
      {rows.map((r) => (
        <span key={r.text} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className={`inline-block h-3 w-4 rounded border ${r.cls}`} aria-hidden="true" />
          {r.text}
        </span>
      ))}
    </div>
  );
}

function CalendarView({ start, end, byDate, selected, onSelect, showJenis, todayStr }) {
  const { holidays } = useWorkCalendar();
  // Grid mulai Senin sebelum/tepat `start`, berakhir Minggu setelah/tepat `end`.
  const first = dayjs(start);
  const gridStart = first.subtract((first.day() + 6) % 7, 'day');
  const last = dayjs(end);
  const gridEnd = last.add((7 - last.day()) % 7, 'day');
  const cells = [];
  for (let d = gridStart; !d.isAfter(gridEnd); d = d.add(1, 'day')) cells.push(d);

  return (
    <div className="overflow-x-auto" role="region" aria-label="Kalender jadwal PM" tabIndex="0">
      <div className="grid min-w-[760px] grid-cols-7 gap-1.5">
        {WEEKDAYS.map((w) => (
          <div key={w} className="px-1 pb-1 text-center font-[var(--font-mono)] text-[11px] uppercase tracking-[0.5px] text-[var(--text-faint)]">{w}</div>
        ))}
        {cells.map((d) => {
          const key = d.format('YYYY-MM-DD');
          const inRange = key >= start && key <= end;
          const items = byDate.get(key) || [];
          const isToday = key === todayStr;
          const isSel = key === selected;
          const showMonth = d.date() === 1 || key === start;
          if (!inRange) {
            return <div key={key} className="min-h-[104px] rounded-lg bg-[var(--panel-2)]/40" aria-hidden="true" />;
          }
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(isSel ? null : key)}
              aria-pressed={isSel}
              aria-label={`${d.locale('id').format('dddd, D MMMM YYYY')}: ${items.length} jadwal PM`}
              className={`flex min-h-[104px] flex-col gap-1 rounded-lg border p-1.5 text-left transition-colors hover:bg-[var(--panel-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isSel ? 'border-[var(--accent)] bg-[var(--panel-2)]' : 'border-border bg-card'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs tabular-nums ${isToday ? 'rounded-full bg-[var(--accent)] px-1.5 font-semibold text-white' : 'font-medium text-muted-foreground'}`}>
                  {d.date()}
                  {showMonth && !isToday ? ` ${d.locale('id').format('MMM')}` : ''}
                </span>
                {holidays.has(key) && <span className="text-[10px] font-semibold text-danger" title={holidays.get(key) || 'Libur'}>Libur</span>}
                {items.length > 0 && <span className="text-[10px] tabular-nums text-[var(--text-faint)]">{items.length}</span>}
              </div>
              {items.slice(0, MAX_CHIPS).map((it) => (
                <Chip key={`${it.line_id}-${it.jenis_pm}-${it.date}`} item={it} showJenis={showJenis} />
              ))}
              {items.length > MAX_CHIPS && <span className="px-1 text-[11px] font-medium text-[var(--accent)]">+{items.length - MAX_CHIPS} lagi</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ListView({ groups, todayStr }) {
  if (groups.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">Tidak ada jadwal PM yang cocok.</p>;
  return (
    <div className="flex flex-col gap-4">
      {groups.map(([date, items]) => (
        <section key={date} aria-label={`Jadwal ${formatDate(date)}`}>
          <h3 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
            {dayjs(date).locale('id').format('dddd, D MMMM YYYY')}
            {date === todayStr && <span className="rounded-full bg-[var(--accent-dim)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">Hari ini</span>}
            <span className="text-xs font-normal text-muted-foreground">· {items.length} PM</span>
          </h3>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[560px] border-collapse">
              <thead>
                <tr className="bg-[var(--panel-2)]">
                  {['Line', 'Jenis PM', 'Keterangan', 'PM Terakhir'].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2 text-left font-[var(--font-mono)] text-[11px] uppercase tracking-[0.5px] text-[var(--text-faint)]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={`${it.line_id}-${it.jenis_pm}`} className="border-t border-[var(--border-soft)]">
                    <td className="px-3 py-2 text-[13px] font-medium">{it.line_name}</td>
                    <td className="px-3 py-2 text-[13px]">{it.label}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded-md border px-2 py-0.5 text-xs ${chipTone(it)}`}>{kindText(it)}</span>
                    </td>
                    <td className="px-3 py-2 font-[var(--font-mono)] text-xs text-muted-foreground">{it.tgl_pm_terakhir ? formatDate(it.tgl_pm_terakhir) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function PmLineSchedulePage() {
  usePageHeader({ title: 'Jadwal PM 1 Bulan' });
  const [jenis, setJenis] = useState('MONTHLY');
  const [view, setView] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'calendar'));
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);

  const { data, isLoading, isError, refetch } = usePmLineSchedule({ days: 30, ...(jenis === 'ALL' ? {} : { jenis }) });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.items ?? []).filter((it) => !q || it.line_name.toLowerCase().includes(q));
  }, [data, search]);

  const byDate = useMemo(() => {
    const m = new Map();
    for (const it of filtered) {
      if (!m.has(it.date)) m.set(it.date, []);
      m.get(it.date).push(it);
    }
    return m;
  }, [filtered]);

  const todayStr = data?.start;
  const weekEnd = todayStr ? dayjs(todayStr).add(6, 'day').format('YYYY-MM-DD') : null;
  const stats = {
    total: filtered.length,
    today: filtered.filter((it) => it.date === todayStr).length,
    overdue: filtered.filter((it) => it.kind === 'OVERDUE' || it.kind === 'BELUM_PM').length,
    week: weekEnd ? filtered.filter((it) => it.date <= weekEnd).length : 0,
    lines: new Set(filtered.map((it) => it.line_id)).size,
  };

  const listGroups = [...byDate.entries()].filter(([d]) => view === 'list' || !selected || d === selected);
  const jenisLabel = jenis === 'MONTHLY' ? 'PM Monthly' : jenis === 'WEEKLY' ? 'PM Weekly' : 'PM Monthly & Weekly';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={jenis} onValueChange={(v) => { setJenis(v); setSelected(null); }}>
          <TabsList aria-label="Jenis PM">
            <TabsTrigger value="MONTHLY">PM Monthly</TabsTrigger>
            <TabsTrigger value="WEEKLY">PM Weekly</TabsTrigger>
            <TabsTrigger value="ALL">Semua</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari Line..."
            aria-label="Cari Line"
            className="w-48"
          />
          <Tabs value={view} onValueChange={(v) => { setView(v); setSelected(null); }}>
            <TabsList aria-label="Tampilan">
              <TabsTrigger value="calendar" className="gap-1.5"><CalendarDays size={14} /> Kalender</TabsTrigger>
              <TabsTrigger value="list" className="gap-1.5"><List size={14} /> Daftar</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {isError && !data && (
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          title="Gagal memuat jadwal PM"
          description="Terjadi kesalahan saat memuat jadwal."
          action={<Button type="button" size="sm" variant="outline" onClick={() => refetch()}>Coba Lagi</Button>}
        />
      )}

      {isLoading && (
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[74px] flex-1 rounded-xl" />)}</div>
          <Skeleton className="h-[480px] rounded-xl" />
        </div>
      )}

      {data && (
        <>
          <div className="flex flex-wrap gap-3">
            <Stat label={`Total jadwal ${jenisLabel}`} value={stats.total} />
            <Stat label="Harus dikerjakan hari ini" value={stats.today} tone={stats.today ? 'text-warn' : 'text-foreground'} />
            <Stat label="Terlambat / belum pernah PM" value={stats.overdue} tone={stats.overdue ? 'text-danger' : 'text-foreground'} />
            <Stat label="7 hari ke depan" value={stats.week} />
          </div>

          <Card>
            <CardHeader className="flex-wrap gap-2">
              <div>
                <CardTitle>Jadwal {jenisLabel}</CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatDate(data.start)} – {formatDate(data.end)} · {stats.lines} Line · siklus{' '}
                  {jenis !== 'WEEKLY' && <>Monthly {data.cycle_days.MONTHLY} hari</>}
                  {jenis === 'ALL' && ', '}
                  {jenis !== 'MONTHLY' && <>Weekly {data.cycle_days.WEEKLY} hari</>}
                </p>
              </div>
              <Legend />
            </CardHeader>

            {view === 'calendar' ? (
              <>
                <CalendarView
                  start={data.start}
                  end={data.end}
                  byDate={byDate}
                  selected={selected}
                  onSelect={setSelected}
                  showJenis={jenis === 'ALL'}
                  todayStr={todayStr}
                />
                {selected && (
                  <div className="mt-5 border-t border-border pt-4">
                    <ListView groups={listGroups} todayStr={todayStr} />
                  </div>
                )}
                {!selected && <p className="mt-3 text-xs text-[var(--text-faint)]">Klik tanggal untuk melihat detail jadwal hari itu.</p>}
              </>
            ) : (
              <ListView groups={listGroups} todayStr={todayStr} />
            )}
          </Card>

          <div className="flex items-start gap-2 rounded-lg border border-border bg-[var(--panel-2)] px-3.5 py-2.5 text-xs text-muted-foreground" role="note">
            <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Jadwal pertama tiap Line = estimasi di Monitoring (sisa poin). Jadwal berikutnya adalah proyeksi dengan asumsi Line
              running penuh setiap hari dan PM dikerjakan tepat di tanggalnya; Line yang libur akan bergeser mundur.
              {data.idle_lines.length > 0 && (
                <>
                  {' '}<strong className="font-semibold text-foreground">{data.idle_lines.length} Line tidak running</strong> tidak dijadwalkan
                  ({data.idle_lines.map((l) => l.line_name).join(', ')}), lihat menu Cleaning Line Tidak Running.
                </>
              )}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export default PmLineSchedulePage;
