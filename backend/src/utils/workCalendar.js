// Fungsi MURNI kalender kerja. `holidays` = Set 'YYYY-MM-DD' (hari libur).

const MAX_STEPS = 3660; // pengaman loop (10 tahun)

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Tanggal itu sendiri kalau hari kerja, kalau libur maju ke hari kerja berikutnya. */
function nextWorkDay(dateStr, holidays = new Set()) {
  let date = dateStr;
  for (let i = 0; i < MAX_STEPS && holidays.has(date); i += 1) date = addDays(date, 1);
  return date;
}

/** Tanggal setelah `count` hari kerja dari dateStr. count 0 = hari kerja pertama mulai dateStr. */
function addWorkDays(dateStr, count, holidays = new Set()) {
  let date = dateStr;
  let left = count;
  for (let i = 0; i < MAX_STEPS && left > 0; i += 1) {
    date = addDays(date, 1);
    if (!holidays.has(date)) left -= 1;
  }
  return nextWorkDay(date, holidays);
}

/** Jumlah hari kerja di rentang (from, to] - from tidak ikut, to ikut. */
function countWorkDays(from, to, holidays = new Set()) {
  let count = 0;
  for (let date = addDays(from, 1), i = 0; date <= to && i < MAX_STEPS; date = addDays(date, 1), i += 1) {
    if (!holidays.has(date)) count += 1;
  }
  return count;
}

module.exports = { addDays, nextWorkDay, addWorkDays, countWorkDays };
