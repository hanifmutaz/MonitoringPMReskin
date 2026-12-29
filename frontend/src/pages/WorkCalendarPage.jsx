// Kalender Kerja: tandai hari libur. Jadwal PM, estimasi PM Part, dan hitungan Line tidak running
// hanya memakai hari kerja. Klik tanggal = libur/kerja; ada tombol massal dan input rentang.
import { useState } from 'react';
import dayjs from 'dayjs';
import 'dayjs/locale/id';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { usePageHeader } from '../contexts/PageHeaderContext';
import { useSaveHolidays, useWorkCalendar } from '../hooks/useWorkCalendar';
import { Button } from '../components/ui/button';
import { Card, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';

const ISO = 'YYYY-MM-DD';
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MAX_RANGE = 370;

function datesBetween(from, to) {
  const dates = [];
  for (let d = dayjs(from); !d.isAfter(dayjs(to)) && dates.length <= MAX_RANGE; d = d.add(1, 'day')) dates.push(d.format(ISO));
  return dates;
}

function WorkCalendarPage() {
  usePageHeader({ title: 'Kalender Kerja' });
  const { holidays, isLoading, isError, refetch } = useWorkCalendar();
  const save = useSaveHolidays();
  const [month, setMonth] = useState(() => dayjs().startOf('month'));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');

  const days = Array.from({ length: month.daysInMonth() }, (_, i) => month.add(i, 'day'));
  const blanks = (month.day() + 6) % 7; // grid mulai Senin
  const holidayCount = days.filter((d) => holidays.has(d.format(ISO))).length;
  const range = from && to && from <= to ? datesBetween(from, to) : [];
  const rangeValid = range.length > 0 && range.length <= MAX_RANGE;
  const busy = save.isPending || isLoading || isError;

  const set = (dates, libur) => {
    if (dates.length) save.mutate({ dates, libur, keterangan: libur ? note : undefined });
  };
  const weekdayOfMonth = (dow) => days.filter((d) => d.day() === dow).map((d) => d.format(ISO));

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        Klik tanggal untuk menandai libur (klik lagi untuk kembali jadi hari kerja). Tanggal libur tidak dapat jadwal PM
        dan tidak dihitung sebagai Line tidak running.
      </p>

      {(isError || save.isError) && (
        <div className="rounded-lg border border-danger/30 bg-danger-dim px-3.5 py-2.5 text-sm text-danger" role="alert">
          {isError ? 'Gagal memuat kalender.' : 'Gagal menyimpan. Coba lagi.'}{' '}
          {isError && <button type="button" className="underline" onClick={() => refetch()}>Muat ulang</button>}
        </div>
      )}

      <Card>
        <CardHeader className="flex-wrap gap-2">
          <CardTitle>{month.locale('id').format('MMMM YYYY')} · {days.length - holidayCount} hari kerja</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="icon" variant="outline" aria-label="Bulan sebelumnya" onClick={() => setMonth(month.subtract(1, 'month'))}><ChevronLeft size={16} /></Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setMonth(dayjs().startOf('month'))}>Bulan ini</Button>
            <Button type="button" size="icon" variant="outline" aria-label="Bulan berikutnya" onClick={() => setMonth(month.add(1, 'month'))}><ChevronRight size={16} /></Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => set(weekdayOfMonth(6), true)}>Liburkan semua Sabtu</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => set(weekdayOfMonth(0), true)}>Liburkan semua Minggu</Button>
          </div>
        </CardHeader>
        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((w) => <div key={w} className="text-center text-xs text-[var(--text-faint)]">{w}</div>)}
          {Array.from({ length: blanks }, (_, i) => <div key={`b${i}`} />)}
          {days.map((d) => {
            const iso = d.format(ISO);
            const libur = holidays.has(iso);
            return (
              <button
                key={iso}
                type="button"
                disabled={busy}
                aria-pressed={libur}
                aria-label={`${d.locale('id').format('dddd, D MMMM YYYY')}: ${libur ? 'libur' : 'hari kerja'}`}
                onClick={() => set([iso], !libur)}
                className={`flex min-h-[68px] min-w-0 cursor-pointer flex-col rounded-lg border p-1.5 text-left transition-colors disabled:cursor-wait ${
                  libur ? 'border-danger/40 bg-danger-dim text-danger' : 'border-border bg-card hover:bg-[var(--panel-2)]'
                } ${iso === dayjs().format(ISO) ? 'ring-2 ring-[var(--accent)]' : ''}`}
              >
                <span className="text-sm font-semibold tabular-nums">{d.date()}</span>
                {libur && <span className="truncate text-xs">{holidays.get(iso) || 'Libur'}</span>}
              </button>
            );
          })}
        </div>
      </Card>

      <Card>
        <CardHeader><CardTitle>Libur panjang (rentang tanggal)</CardTitle></CardHeader>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">Dari<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">Sampai<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">Keterangan (opsional)<Input value={note} maxLength={150} onChange={(e) => setNote(e.target.value)} placeholder="mis. Libur akhir tahun" /></label>
          <Button type="button" disabled={busy || !rangeValid} onClick={() => set(range, true)}>Tandai libur</Button>
          <Button type="button" variant="outline" disabled={busy || !rangeValid} onClick={() => set(range, false)}>Jadikan hari kerja</Button>
        </div>
      </Card>
    </div>
  );
}

export default WorkCalendarPage;
