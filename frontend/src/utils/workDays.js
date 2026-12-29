import dayjs from 'dayjs';

const ISO = 'YYYY-MM-DD';
const MAX_SCAN = 400;

/** N hari kerja pertama mulai dari `from` (ikut dihitung kalau hari kerja). `holidays` punya .has(iso). */
export function nextWorkDays(count, holidays, from = dayjs()) {
  const days = [];
  for (let i = 0; days.length < count && i < MAX_SCAN; i += 1) {
    const d = from.add(i, 'day');
    if (!holidays.has(d.format(ISO))) days.push(d);
  }
  return days;
}

/** Jumlah hari kerja setelah `from` sampai `to` (tanggal 'YYYY-MM-DD'). */
export function workDaysUntil(to, holidays, from = dayjs()) {
  let count = 0;
  let d = from.startOf('day');
  for (let i = 0; i < MAX_SCAN && d.format(ISO) < to; i += 1) {
    d = d.add(1, 'day');
    if (!holidays.has(d.format(ISO))) count += 1;
  }
  return count;
}
