const dashboardQueries = require('../sql/dashboardQueries');
const pmPartService = require('./pmPartService');
const pmLineService = require('./pmLineService');
const pmPartHistoryService = require('./pmPartHistoryService');
const pmLineHistoryService = require('./pmLineHistoryService');
const settingsService = require('./settingsService');
const dateUtils = require('../utils/dateUtils');
const ketepatanPeriod = require('../utils/ketepatanPeriod');
const lineIdleService = require('./lineIdleService');
const workCalendarService = require('./workCalendarService');
const { nextWorkDay, addWorkDays } = require('../utils/workCalendar');

const DASHBOARD_CACHE_TTL_MS = 5000;
const cache = new Map();

function getCached(key, computeFn) {
  const now = Date.now();
  const entry = cache.get(key);
  if (entry && entry.expiresAt > now) {
    return entry.promise;
  }

  const promise = computeFn();
  cache.set(key, { promise, expiresAt: now + DASHBOARD_CACHE_TTL_MS });
  promise.catch(() => cache.delete(key));
  return promise;
}

function getCachedPartMetrics() {
  return getCached('partMetrics', () => pmPartService.getAllComputedMetrics());
}

function getCachedLineStatuses() {
  return getCached('lineStatuses', () => pmLineService.getPmLineStatus({}));
}

function clearCache() {
  cache.clear();
}

// OVERDUE = poin Line sudah melewati cap (hanya muncul di status Line Monthly/Weekly).
const STATUS_RANK = { OK: 0, WARNING: 1, DANGER: 2, OVERDUE: 3 };
const needsAttention = (p) => p.status !== 'OK';

function worstStatus(a, b) {
  return STATUS_RANK[a] >= STATUS_RANK[b] ? a : b;
}

const KETEPATAN_TREND_MONTHS = 6;

const EMPTY_KETEPATAN = { total: 0, on_time_count: 0, percentage: null };

function pickKetepatan(r) {
  return { percentage: r.percentage ?? null, total: r.total ?? 0 };
}

// Tren ketepatan N bulan terakhir (urut lama -> baru, SELALU N entri: bulan
// tanpa event diisi percentage null biar grafik/tabel gak bolong urutannya).
// Part dihitung dari tgl_ganti, Monthly/Weekly dari tgl_input.
async function getKetepatanTrend(months = KETEPATAN_TREND_MONTHS) {
  const [partTrend, lineTrend] = await Promise.all([
    pmPartHistoryService.getKetepatanMonthlyTrend(months),
    pmLineHistoryService.getKetepatanMonthlyTrend(months),
  ]);

  const firstMonth = ketepatanPeriod.startMonthOf(await settingsService.getSetting('ketepatan_start_date'));
  const result = [];
  for (let offset = -(months - 1); offset <= 0; offset += 1) {
    const month = dateUtils.monthKey(offset);
    if (firstMonth && month < firstMonth) continue;
    const part = partTrend.get(month) || EMPTY_KETEPATAN;
    const line = lineTrend.get(month) || { monthly: EMPTY_KETEPATAN, weekly: EMPTY_KETEPATAN };
    result.push({
      month,
      part: pickKetepatan(part),
      monthly: pickKetepatan(line.monthly),
      weekly: pickKetepatan(line.weekly),
    });
  }
  return result;
}

// Ketepatan per jenis untuk 1 bulan kalender berjalan + tahun berjalan.
// Dipakai halaman "Dashboard PM Part", "Dashboard PM Monthly and Weekly" dan Mode TV
// (juga ikut terkirim ke Internal lewat multiSiteService, karena memanggil fungsi yang sama).
async function getPartKetepatan() {
  const [tahun, bulan] = await Promise.all([
    pmPartHistoryService.getKetepatanSummary(),
    pmPartHistoryService.getKetepatanSummary({ period: 'month' }),
  ]);
  return {
    month: dateUtils.monthKey(0),
    part: { bulan_ini: pickKetepatan(bulan), tahun_ini: pickKetepatan(tahun) },
  };
}

async function getLineKetepatan() {
  const [tahun, bulan] = await Promise.all([
    pmLineHistoryService.getKetepatanSummary(),
    pmLineHistoryService.getKetepatanSummary({ period: 'month' }),
  ]);
  return {
    month: dateUtils.monthKey(0),
    monthly: { bulan_ini: pickKetepatan(bulan.monthly), tahun_ini: pickKetepatan(tahun.monthly) },
    weekly: { bulan_ini: pickKetepatan(bulan.weekly), tahun_ini: pickKetepatan(tahun.weekly) },
  };
}

async function getSummary() {
  const [
    partMetrics,
    lineStatuses,
    totalParts,
    activeLines,
    ketepatanPart,
    ketepatanLine,
    ketepatanPartMonth,
    ketepatanLineMonth,
    ketepatanTrend,
  ] = await Promise.all([
    getCachedPartMetrics(),
    getCachedLineStatuses(),
    dashboardQueries.countAllParts(),
    dashboardQueries.countActiveLines(),
    // Ketepatan PM (tahun berjalan, lihat migration 1700000012000) - angka
    // akumulasi ringkas buat Dashboard, breakdown per-Line-nya sendiri ada
    // di halaman Monitoring (pmLineService.getPmLineStatus / pmPartService.getKetepatanPerLine).
    pmPartHistoryService.getKetepatanSummary(),
    pmLineHistoryService.getKetepatanSummary(),
    // Ketepatan BULAN INI (bulan kalender WIB) + tren 6 bulan terakhir.
    pmPartHistoryService.getKetepatanSummary({ period: 'month' }),
    pmLineHistoryService.getKetepatanSummary({ period: 'month' }),
    getKetepatanTrend(),
  ]);

  const statusCounts = { OK: 0, MONITOR: 0, PM_SO: 0, PM_DUE: 0 };
  for (const p of partMetrics) statusCounts[p.status] += 1;

  const lineBuckets = { OK: 0, WARNING: 0, DANGER: 0, OVERDUE: 0 };
  for (const l of lineStatuses) {
    const worst = worstStatus(l.status_monthly, l.status_weekly);
    lineBuckets[worst] += 1;
  }

  return {
    total_parts: totalParts,
    status_ok: statusCounts.OK,
    status_monitor: statusCounts.MONITOR,
    status_so: statusCounts.PM_SO,
    status_due: statusCounts.PM_DUE,
    status_urgent: statusCounts.PM_SO + statusCounts.PM_DUE,
    active_lines: activeLines,
    lines_healthy: lineBuckets.OK,
    lines_warning: lineBuckets.WARNING,
    // Line kritis = Danger + Overdue (Overdue adalah kondisi yang lebih parah dari Danger).
    lines_critical: lineBuckets.DANGER + lineBuckets.OVERDUE,
    lines_overdue: lineBuckets.OVERDUE,
    // Line yang perlu PM hari ini (sisa poin <= batas setting) tapi belum overdue.
    lines_pm_today: lineStatuses.filter((l) => l.perlu_pm_hari_ini_monthly || l.perlu_pm_hari_ini_weekly).length,
    ketepatan_pm_part_percentage: ketepatanPart.percentage,
    ketepatan_pm_part_total: ketepatanPart.total,
    ketepatan_pm_monthly_percentage: ketepatanLine.monthly.percentage,
    ketepatan_pm_monthly_total: ketepatanLine.monthly.total,
    ketepatan_pm_weekly_percentage: ketepatanLine.weekly.percentage,
    ketepatan_pm_weekly_total: ketepatanLine.weekly.total,
    // Per bulan (bulan kalender berjalan). Field baru - frontend wajib tahan
    // kalau undefined (site remote yang belum di-upgrade).
    ketepatan_bulan_ini: {
      month: dateUtils.monthKey(0),
      part: pickKetepatan(ketepatanPartMonth),
      monthly: pickKetepatan(ketepatanLineMonth.monthly),
      weekly: pickKetepatan(ketepatanLineMonth.weekly),
    },
    ketepatan_trend: ketepatanTrend,
  };
}

async function getAttention() {
  const limit = (await settingsService.getSetting('dashboard_upcoming_pm_limit')) || 10;
  const partMetrics = await getCachedPartMetrics();

  return partMetrics
    .filter(needsAttention)
    .sort((a, b) => a.remaining_shot - b.remaining_shot)
    .slice(0, limit);
}

const UPCOMING_WINDOW_DAYS = 7; // sesuai 05_UI_UX_SPECIFICATION.md §4.5 (Gantt Timeline 7 hari ke depan)

// Jendela jadwal = hari kerja pertama mulai hari ini + 7 HARI KERJA berikutnya.
function withinUpcomingWindow(dateStr, holidays) {
  if (!dateStr) return false;
  const todayStr = dateUtils.todayString();
  const windowEndStr = addWorkDays(nextWorkDay(todayStr, holidays), UPCOMING_WINDOW_DAYS, holidays);
  return dateStr >= todayStr && dateStr <= windowEndStr;
}

async function getUpcoming() {
  const [partMetrics, lineStatuses, idleLineNames, holidays] = await Promise.all([
    getCachedPartMetrics(),
    getCachedLineStatuses(),
    lineIdleService.getIdleLineNameSet(),
    workCalendarService.getHolidaySet(),
  ]);

  const items = [];

  // Line yang tidak running (tanpa output >= idle_min_days) TIDAK masuk jadwal: tidak ada
  // yang bisa dijadwalkan selama Line mati. PM yang sudah terlambat tetap tampil di panel
  // "Line Terlambat" (lateLineService), jadi tidak hilang dari pantauan.
  for (const p of partMetrics) {
    if (idleLineNames.has(p.line_name)) continue;
    if (withinUpcomingWindow(p.estimated_pm_date, holidays)) {
      items.push({
        type: 'PM_PART',
        line_name: p.line_name,
        label: p.part_name,
        estimated_date: p.estimated_pm_date,
        status: p.status,
      });
    }
  }

  for (const l of lineStatuses) {
    if (idleLineNames.has(l.line_name)) continue;
    if (l.sisa_hari_monthly !== null) {
      // estimasi_pm_monthly sudah dibulatkan KE BAWAH (PM hanya bisa di jeda antar-shift),
      // jadi sisa 0,5 hari -> hari ini, bukan besok. Fallback hitung sendiri kalau tidak ada.
      const estDate = l.estimasi_pm_monthly || addWorkDays(dateUtils.todayString(), Math.floor(Math.max(l.sisa_hari_monthly, 0)), holidays);
      if (withinUpcomingWindow(estDate, holidays)) {
        items.push({
          type: 'PM_LINE_MONTHLY',
          line_name: l.line_name,
          label: 'PM Monthly',
          estimated_date: estDate,
          status: l.status_monthly,
          perlu_pm_hari_ini: Boolean(l.perlu_pm_hari_ini_monthly),
        });
      }
    }
    if (l.sisa_hari_weekly !== null) {
      const estDate = l.estimasi_pm_weekly || addWorkDays(dateUtils.todayString(), Math.floor(Math.max(l.sisa_hari_weekly, 0)), holidays);
      if (withinUpcomingWindow(estDate, holidays)) {
        items.push({
          type: 'PM_LINE_WEEKLY',
          line_name: l.line_name,
          label: 'PM Weekly',
          estimated_date: estDate,
          status: l.status_weekly,
          perlu_pm_hari_ini: Boolean(l.perlu_pm_hari_ini_weekly),
        });
      }
    }
  }

  items.sort((a, b) => (a.estimated_date > b.estimated_date ? 1 : -1));
  return items;
}

async function getSyncStatus() {
  const row = await dashboardQueries.getLastSyncInfo();
  if (!row || !row.last_synced_at) {
    return { last_synced_at: null, status: 'fail', rows_synced: 0 };
  }
  return {
    last_synced_at: row.last_synced_at,
    status: 'success',
    rows_synced: row.rows_synced || 0,
  };
}

// Ranking Line dengan ketepatan PM paling rendah tahun ini (gabungan Part +
// Monthly + Weekly, ambil nilai TERBURUK per Line) - buat manager langsung
// tau Line mana yang perlu ditegur/dibantu tanpa harus buka 2 halaman
// Monitoring terpisah dan bandingin manual satu-satu.
const KETEPATAN_ATTENTION_LIMIT = 5;

// Gabungkan ketepatan per Line dari PM Part + Monthly + Weekly jadi 1 baris per Line,
// lengkap dengan nilai TERBURUK-nya (dan jenis PM mana yang terburuk).
function mergeKetepatanPerLine(partPerLine, linePerLine) {
  const merged = new Map();
  const upsert = (lineId, lineName) => {
    if (!merged.has(lineId)) {
      merged.set(lineId, {
        line_id: lineId,
        line_name: lineName,
        part_percentage: null,
        monthly_percentage: null,
        weekly_percentage: null,
      });
    }
    return merged.get(lineId);
  };

  for (const p of partPerLine) {
    upsert(p.line_id, p.line_name).part_percentage = p.percentage;
  }
  for (const l of linePerLine) {
    const row = upsert(l.line_id, l.line_name);
    row.monthly_percentage = l.monthly.percentage;
    row.weekly_percentage = l.weekly.percentage;
  }

  return Array.from(merged.values()).map((row) => {
    const candidates = [
      { label: 'PM Part', value: row.part_percentage },
      { label: 'PM Monthly', value: row.monthly_percentage },
      { label: 'PM Weekly', value: row.weekly_percentage },
    ].filter((c) => c.value !== null && c.value !== undefined);
    if (candidates.length === 0) return { ...row, worst_percentage: null, worst_label: null };
    const worst = candidates.reduce((a, b) => (b.value < a.value ? b : a));
    return { ...row, worst_percentage: worst.value, worst_label: worst.label };
  });
}

async function getKetepatanAttention() {
  const [partPerLine, linePerLine] = await Promise.all([
    pmPartHistoryService.getKetepatanPerLine(),
    pmLineHistoryService.getKetepatanPerLine(),
  ]);

  return mergeKetepatanPerLine(partPerLine, linePerLine)
    .filter((row) => row.worst_percentage !== null)
    .sort((a, b) => a.worst_percentage - b.worst_percentage)
    .slice(0, KETEPATAN_ATTENTION_LIMIT)
    .map(({ worst_label, ...row }) => row); // bentuk respons lama tidak berubah
}

// SEMUA Line yang ketepatan PM-nya di bawah 100% (nilai terburuk dari Part/Monthly/Weekly),
// terburuk dulu. Dipakai panel "Prioritas Hari Ini" (Mode TV) dan Dashboard.
//   period 'month' = bulan kalender berjalan (default, selaras tile "Ketepatan PM Bulan Ini")
//   period 'year'  = tahun berjalan
// Line tanpa event PM di periode itu tidak muncul (belum ada yang bisa dinilai, bukan 0%).
//
// month ('YYYY-MM', opsional) = BACKDATE: 'month' -> bulan itu, 'year' -> tahun dari bulan itu, dibatasi
// sampai akhir periodenya (bukan sampai sekarang). Tanpa month = perilaku lama (bulan/tahun berjalan).
async function getKetepatanBelowTarget({ period = 'month', month } = {}) {
  const safePeriod = period === 'year' ? 'year' : 'month';
  const query = month ? { period: safePeriod, range: ketepatanPeriod.rangeOf(safePeriod, month) } : { period: safePeriod };
  const [partPerLine, linePerLine] = await Promise.all([
    pmPartHistoryService.getKetepatanPerLine(query),
    pmLineHistoryService.getKetepatanPerLine(query),
  ]);

  const items = mergeKetepatanPerLine(partPerLine, linePerLine)
    .filter((row) => row.worst_percentage !== null && row.worst_percentage < 100)
    .sort((a, b) => a.worst_percentage - b.worst_percentage || a.line_name.localeCompare(b.line_name));

  return month ? { period: safePeriod, month, items } : { period: safePeriod, items };
}

// --- Ketepatan PM berbasis periode (Dashboard Management, bisa BACKDATE) ---

const EMPTY_CELL = { total: 0, on_time_count: 0, percentage: null };

function ketepatanCell(c) {
  return c ? { total: c.total ?? 0, on_time_count: c.on_time_count ?? 0, percentage: c.percentage ?? null } : { ...EMPTY_CELL };
}

function percentageOf(total, onTimeCount) {
  if (!total) return null; // tanpa event = belum bisa dinilai (bukan 0%)
  return Math.round((onTimeCount / total) * 1000) / 10;
}

// Jumlahkan sel ketepatan beberapa bulan jadi 1 sel (dipakai untuk total tahun, supaya
// angka kartu tahun SELALU sama dengan jumlah bar di chart per bulan).
function sumKetepatanCells(cells) {
  const total = cells.reduce((acc, c) => acc + c.total, 0);
  const onTime = cells.reduce((acc, c) => acc + c.on_time_count, 0);
  return { total, on_time_count: onTime, percentage: percentageOf(total, onTime) };
}

function rowForMonth(month, partMap, lineMap) {
  const line = lineMap.get(month);
  return {
    month,
    part: ketepatanCell(partMap.get(month)),
    monthly: ketepatanCell(line?.monthly),
    weekly: ketepatanCell(line?.weekly),
  };
}

/**
 * Semua data blok Ketepatan PM untuk 1 bulan acuan (default bulan ini; boleh bulan lampau):
 * kartu bulan, kartu tahun, chart 12 bulan, tren 6 bulan (berakhir di bulan acuan), dan daftar
 * Line < 100% (bulan + tahun). Angka kartu bulan/tahun diturunkan dari data per-bulan yang sama
 * dengan chart, jadi tidak mungkin berbeda dengan yang tampil di grafik.
 *
 * Seluruh halaman "per kondisi bulan terpilih": tahun = year-to-date (1 Jan s/d akhir bulan terpilih), dan
 * bulan SESUDAH bulan terpilih ditandai `future` (bolong di chart) walau datanya sudah ada, supaya melihat
 * Maret 2026 menampilkan Jan-Mar 2026 persis seperti saat itu.
 *
 * @param {{month?: string}} p  month 'YYYY-MM' (sudah divalidasi pemanggil, tidak di masa depan)
 */
async function getKetepatanDashboard({ month } = {}) {
  const currentMonth = dateUtils.monthKey(0);
  const selected = month || currentMonth;
  const year = ketepatanPeriod.yearOf(selected);
  const yearMonths = ketepatanPeriod.monthsOfYear(year);
  const trendKeys = ketepatanPeriod.trendMonths(selected, KETEPATAN_TREND_MONTHS);
  const yearRange = ketepatanPeriod.rangeOf('year', selected);
  const trendRange = { from: ketepatanPeriod.monthStart(trendKeys[0]), to: ketepatanPeriod.monthEnd(selected) };

  const [partYear, lineYear, partTrend, lineTrend, belowMonth, belowYear, startDateRaw] = await Promise.all([
    pmPartHistoryService.getKetepatanByMonthRange(yearRange),
    pmLineHistoryService.getKetepatanByMonthRange(yearRange),
    pmPartHistoryService.getKetepatanByMonthRange(trendRange),
    pmLineHistoryService.getKetepatanByMonthRange(trendRange),
    getKetepatanBelowTarget({ period: 'month', month: selected }),
    getKetepatanBelowTarget({ period: 'year', month: selected }),
    settingsService.getSetting('ketepatan_start_date'),
  ]);

  const startDate = typeof startDateRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDateRaw) ? startDateRaw : null;

  // future = di luar periode terpilih (setelah bulan acuan). Datanya tidak dipakai sama sekali.
  const byMonth = yearMonths.map((m) => (m > selected
    ? { month: m, part: ketepatanCell(null), monthly: ketepatanCell(null), weekly: ketepatanCell(null), future: true }
    : { ...rowForMonth(m, partYear, lineYear), future: false }));
  const selectedRow = byMonth.find((r) => r.month === selected);
  const ytd = byMonth.filter((r) => !r.future);

  return {
    month: selected,
    year,
    current_month: currentMonth,
    is_current: selected === currentMonth,
    start_date: startDate,
    bulan: {
      before_start: ketepatanPeriod.isBeforeStartDate(ketepatanPeriod.monthEnd(selected), startDate),
      part: selectedRow.part,
      monthly: selectedRow.monthly,
      weekly: selectedRow.weekly,
    },
    tahun: {
      before_start: ketepatanPeriod.isBeforeStartDate(yearRange.to, startDate),
      part: sumKetepatanCells(ytd.map((r) => r.part)),
      monthly: sumKetepatanCells(ytd.map((r) => r.monthly)),
      weekly: sumKetepatanCells(ytd.map((r) => r.weekly)),
    },
    // Bulan sebelum ketepatan_start_date tidak dikirim sama sekali (tidak ditampilkan di chart).
    by_month: byMonth.filter((r) => !startDate || r.month >= startDate.slice(0, 7)),
    trend: trendKeys.filter((m) => !startDate || m >= startDate.slice(0, 7)).map((m) => rowForMonth(m, partTrend, lineTrend)),
    below_target: { bulan: belowMonth.items, tahun: belowYear.items },
  };
}

/**
 * Breakdown ketepatan PM WEEKLY per minggu untuk 1 bulan (Senin-Minggu, dipotong batas bulan). Dipisah dari
 * getKetepatanDashboard karena kartunya punya filter bulan sendiri (tidak ikut periode global).
 * Minggu yang belum dimulai (setelah hari ini) ditandai `future` dan dikosongkan, bukan 0%.
 *
 * @param {{month?: string}} p  month 'YYYY-MM' (sudah divalidasi pemanggil, tidak di masa depan); kosong = bulan ini
 */
async function getKetepatanWeekly({ month } = {}) {
  const currentMonth = dateUtils.monthKey(0);
  const selected = month || currentMonth;
  const [weeklyDays, startDateRaw] = await Promise.all([
    pmLineHistoryService.getKetepatanWeeklyByDay(ketepatanPeriod.rangeOf('month', selected)),
    settingsService.getSetting('ketepatan_start_date'),
  ]);
  const startDate = typeof startDateRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDateRaw) ? startDateRaw : null;

  const today = dateUtils.todayString();
  const byWeek = ketepatanPeriod.weeksOfMonth(selected).map((w) => {
    const future = w.from > today;
    const inWeek = weeklyDays.filter((d) => d.day >= w.from && d.day <= w.to);
    const weekly = future ? ketepatanCell(null) : sumKetepatanCells(inWeek.map((d) => ketepatanCell(d)));
    return { index: w.index, from: w.from, to: w.to, future, weekly };
  });

  return {
    month: selected,
    current_month: currentMonth,
    before_start: ketepatanPeriod.isBeforeStartDate(ketepatanPeriod.monthEnd(selected), startDate),
    start_date: startDate,
    by_week: byWeek,
  };
}

// --- Dashboard khusus per domain (dipisah dari getSummary/getAttention yang
// nyampur Part + Line, buat halaman "Dashboard PM Part" & "Dashboard PM
// Monthly and Weekly" yang masing-masing cuma nampilin domainnya sendiri) ---

async function getPartSummary() {
  const [partMetrics, ketepatan] = await Promise.all([getCachedPartMetrics(), getPartKetepatan()]);

  const statusCounts = { OK: 0, MONITOR: 0, PM_SO: 0, PM_DUE: 0 };
  for (const p of partMetrics) statusCounts[p.status] += 1;

  const perLine = {};
  for (const p of partMetrics) {
    if (!perLine[p.line_name]) perLine[p.line_name] = { line_name: p.line_name, OK: 0, MONITOR: 0, PM_SO: 0, PM_DUE: 0 };
    perLine[p.line_name][p.status] += 1;
  }

  const topAttention = partMetrics
    .filter(needsAttention)
    .sort((a, b) => a.remaining_shot - b.remaining_shot)
    .slice(0, 10);

  // Part dengan sisa shot paling sedikit (maks 50), APA PUN statusnya (OK ikut). Dipakai
  // mode TV supaya panel "Top 10" tetap terisi walau belum ada Warning/Danger.
  // top_attention (cuma Warning/Danger) tetap dipertahankan buat CriticalAlertsPanel.
  const topLowestShot = [...partMetrics]
    .filter((p) => Number.isFinite(p.remaining_shot))
    .sort((a, b) => a.remaining_shot - b.remaining_shot)
    .slice(0, 50); // frontend TV yang memotong sesuai pilihan jumlah baris

  return {
    total_parts: partMetrics.length,
    status_ok: statusCounts.OK,
    status_monitor: statusCounts.MONITOR,
    status_so: statusCounts.PM_SO,
    status_due: statusCounts.PM_DUE,
    status_urgent: statusCounts.PM_SO + statusCounts.PM_DUE,
    per_line: Object.values(perLine).sort((a, b) => b.PM_DUE - a.PM_DUE || b.PM_SO - a.PM_SO || b.MONITOR - a.MONITOR),
    top_attention: topAttention,
    top_lowest_shot: topLowestShot,
    // Field baru - frontend wajib tahan kalau undefined (site remote belum di-upgrade).
    ketepatan,
  };
}

async function getLineSummary() {
  const [lineStatuses, ketepatan] = await Promise.all([getCachedLineStatuses(), getLineKetepatan()]);

  const monthlyBuckets = { OK: 0, WARNING: 0, DANGER: 0, OVERDUE: 0 };
  const weeklyBuckets = { OK: 0, WARNING: 0, DANGER: 0, OVERDUE: 0 };
  for (const l of lineStatuses) {
    monthlyBuckets[l.status_monthly] += 1;
    weeklyBuckets[l.status_weekly] += 1;
  }

  const attention = lineStatuses
    .filter((l) => l.status_monthly !== 'OK' || l.status_weekly !== 'OK')
    .sort((a, b) => STATUS_RANK[worstStatus(b.status_monthly, b.status_weekly)] - STATUS_RANK[worstStatus(a.status_monthly, a.status_weekly)]);

  return {
    total_lines: lineStatuses.length,
    monthly: monthlyBuckets,
    weekly: weeklyBuckets,
    attention,
    // Field baru - frontend wajib tahan kalau undefined (site remote belum di-upgrade).
    ketepatan,
  };
}

module.exports = {
  clearCache,
  getCachedPartMetrics,
  getCachedLineStatuses,
  getSummary,
  getAttention,
  getUpcoming,
  getSyncStatus,
  getPartSummary,
  getLineSummary,
  getKetepatanAttention,
  getKetepatanBelowTarget,
  getKetepatanDashboard,
  getKetepatanWeekly,
  getKetepatanTrend,
};
