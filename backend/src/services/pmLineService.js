// src/services/pmLineService.js
//
// Formula MASTER DOCUMENT Bagian 2.B (Monthly) — TIDAK DIUBAH. Bagian 2.C
// (Weekly) DIUBAH sejak migration 1700000019000 (diminta eksplisit lewat
// chat) dari "murni kalender" menjadi BERBASIS AKUMULASI POIN, pola yang
// sama persis dengan Monthly:
//
//   Weekly (berbasis akumulasi poin, di-cap - SAMA POLA dengan Monthly):
//     Sisa Hari Weekly  = pm_weekly_total_days (dipakai sebagai cap poin) - akumulasi_poin_weekly
//     Estimasi PM Weekly = Hari Ini + Sisa Hari Weekly
//     Status: < 0 -> OVERDUE, <= pm_weekly_danger_days -> DANGER, < pm_weekly_warning_days -> WARNING, else OK
//
//   Monthly (berbasis akumulasi poin, di-cap):
//     Sisa Hari Monthly = pm_monthly_point_cap - akumulasi_poin_monthly
//     Estimasi PM Monthly = Hari Ini + Sisa Hari Monthly
//     Status: < 0 -> OVERDUE, <= pm_monthly_danger_days -> DANGER, < pm_monthly_warning_days -> WARNING, else OK
//
//   OVERDUE = poin sudah MELEWATI cap (Sisa Hari negatif). Sisa Hari tepat 0
//   (jatuh tempo hari ini / toleransi jam batas) tetap DANGER.
//
//   perlu_pm_hari_ini: 0 <= Sisa Hari <= pm_today_point_threshold (default 0,5).
//   PM hanya boleh di luar jam Line running, jadi kalau sisa poin lebih kecil
//   dari poin yang bisa terkumpul di hari berikutnya, PM harus dimajukan ke
//   hari ini supaya poin tidak berubah jadi minus.
//
// CATATAN: akumulasi_poin_monthly & akumulasi_poin_weekly di sini DIBACA APA
// ADANYA dari cache pm_monthly_helper. Job yang MENAMBAH poin keduanya
// (berdasarkan "berapa kali Line running per hari", Line yang TIDAK RUNNING
// di suatu hari TIDAK menambah poin - jadi TIDAK ADA pengurangan sisa hari)
// ada di services/pmMonthlyAccrualService.js, dijalankan otomatis lewat
// jobs/conmasSyncJob.js (cron) setelah struktur data ConMas
// (production_cache per slot/shift) dikonfirmasi tersedia — lihat
// PROJECT_SCOPE.md untuk riwayat status Fase 3.

const pmLineQueries = require('../sql/pmLineQueries');
const settingsService = require('./settingsService');
const pmLineHistoryService = require('./pmLineHistoryService');
const dateUtils = require('../utils/dateUtils');
const AppError = require('../utils/AppError');
const { buildPmSchedule } = require('../utils/pmSchedule');
const { addWorkDays } = require('../utils/workCalendar');
const workCalendarService = require('./workCalendarService');
const db = require('../config/db');
const { recordAudit } = require('../utils/auditLog');
const pmMonthlyAccrualService = require('./pmMonthlyAccrualService');
const pmWeeklyAccrualService = require('./pmWeeklyAccrualService');
const { isWithinPmCutoff, isToleranceApplicable } = require('../utils/pmOnTimeRule');

async function getThresholds() {
  const s = await settingsService.getSettings([
    'pm_monthly_point_cap',
    'pm_monthly_danger_days',
    'pm_monthly_warning_days',
    'pm_weekly_total_days',
    'pm_weekly_danger_days',
    'pm_weekly_warning_days',
    'pm_ontime_cutoff_time',
    'pm_today_point_threshold',
  ]);
  return {
    holidays: await workCalendarService.getHolidaySet(),
    monthlyCap: s.pm_monthly_point_cap,
    monthlyDangerDays: s.pm_monthly_danger_days,
    monthlyWarningDays: s.pm_monthly_warning_days,
    weeklyTotalDays: s.pm_weekly_total_days,
    weeklyDangerDays: s.pm_weekly_danger_days,
    weeklyWarningDays: s.pm_weekly_warning_days,
    cutoffTime: s.pm_ontime_cutoff_time,
    // null/undefined (migration belum jalan) -> 0,5 (default = satu shift)
    todayThreshold: s.pm_today_point_threshold === undefined || s.pm_today_point_threshold === null ? 0.5 : s.pm_today_point_threshold,
  };
}

function statusFromRemainingDays(remainingDays, dangerDays, warningDays) {
  if (remainingDays === null) return 'DANGER'; // belum pernah PM sama sekali -> butuh perhatian
  if (remainingDays < 0) return 'OVERDUE'; // poin sudah melewati cap
  if (remainingDays <= dangerDays) return 'DANGER';
  if (remainingDays < warningDays) return 'WARNING';
  return 'OK';
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Satu siklus (Monthly ATAU Weekly): Sisa Hari, Status, toleransi, estimasi.
 *
 * Sisa Hari dihitung dari poin MENTAH (tanpa cap) kalau tersedia, jadi bisa
 * NEGATIF = sudah lewat jatuh tempo (telat). Sebelumnya dipakai poin ter-cap
 * sehingga sisa hari mentok 0 dan "jatuh tempo hari ini" tidak bisa dibedakan
 * dari "sudah telat" - padahal penilaian ketepatan memakai poin mentah.
 *
 * Toleransi jam batas (pm_ontime_cutoff_time): kalau cap baru terlewati di hari
 * terakhir yang dihitung dan sekarang masih sebelum jam batas, PM yang disubmit
 * sekarang dinilai TEPAT WAKTU -> ditampilkan sebagai jatuh tempo (0), bukan telat.
 */
function computeCycle({ lastDate, cappedPoints, raw, rawPrev, cap, dangerDays, warningDays, cutoffTime, nowHHMM, todayThreshold = 0.5, holidays }) {
  if (!lastDate) {
    return { sisaHari: null, status: 'DANGER', toleransi: false, estimasi: null, perluHariIni: false };
  }
  const rawNum = raw === null || raw === undefined ? null : Number(raw);
  const effectivePoints = rawNum !== null ? rawNum : cappedPoints;
  const toleransi = isToleranceApplicable({
    raw: rawNum,
    rawPrev: rawPrev === null || rawPrev === undefined ? null : Number(rawPrev),
    cap,
    withinCutoff: isWithinPmCutoff(nowHHMM, cutoffTime),
  });
  const sisaHari = toleransi ? 0 : round1(cap - effectivePoints);
  return {
    sisaHari,
    status: statusFromRemainingDays(sisaHari, dangerDays, warningDays),
    // Belum overdue tapi sisa poin <= batas (default 0,5) -> PM harus hari ini.
    perluHariIni: sisaHari >= 0 && sisaHari <= todayThreshold,
    toleransi,
    // Estimasi tanggal PM = hari ini + FLOOR(sisa hari) HARI KERJA (Kalender Kerja; sudah lewat/hari ini -> hari ini,
    // atau hari kerja berikutnya kalau hari ini libur).
    // Dibulatkan ke BAWAH karena PM hanya bisa dilakukan di jeda antar-shift, dan 1 hari
    // penuh Line running = +1 poin. Kalau sisa < 1 hari (mis. poin 6,5 dari cap 7), jendela
    // PM berikutnya sudah akan melewati cap -> PM harus dimajukan ke hari ini.
    // Asumsi Line running penuh tiap hari; Line yang sering libur akan lebih mundur.
    estimasi: addWorkDays(dateUtils.todayString(), Math.floor(Math.max(sisaHari, 0)), holidays),
  };
}

function computeLineStatus(row, thresholds, nowHHMM = dateUtils.nowTimeString()) {
  const akumulasiPoinWeekly = Number(row.akumulasi_poin_weekly) || 0;
  const akumulasiPoin = Number(row.akumulasi_poin_monthly) || 0;

  const weekly = computeCycle({
    lastDate: row.tgl_pm_weekly_terakhir,
    cappedPoints: akumulasiPoinWeekly,
    raw: row.akumulasi_poin_weekly_raw,
    rawPrev: row.akumulasi_poin_weekly_raw_prev,
    cap: thresholds.weeklyTotalDays,
    dangerDays: thresholds.weeklyDangerDays,
    warningDays: thresholds.weeklyWarningDays,
    cutoffTime: thresholds.cutoffTime,
    nowHHMM,
    todayThreshold: thresholds.todayThreshold,
    holidays: thresholds.holidays,
  });
  const monthly = computeCycle({
    lastDate: row.tgl_pm_monthly_terakhir,
    cappedPoints: akumulasiPoin,
    raw: row.akumulasi_poin_monthly_raw,
    rawPrev: row.akumulasi_poin_monthly_raw_prev,
    cap: thresholds.monthlyCap,
    dangerDays: thresholds.monthlyDangerDays,
    warningDays: thresholds.monthlyWarningDays,
    cutoffTime: thresholds.cutoffTime,
    nowHHMM,
    todayThreshold: thresholds.todayThreshold,
    holidays: thresholds.holidays,
  });

  const rawOrCapped = (raw, capped) => (raw === null || raw === undefined ? capped : round1(Number(raw)));

  return {
    line_id: row.line_id,
    line_name: row.line_name,
    tgl_pm_monthly_terakhir: dateUtils.formatDate(row.tgl_pm_monthly_terakhir),
    akumulasi_poin_monthly: akumulasiPoin,
    akumulasi_poin_monthly_raw: rawOrCapped(row.akumulasi_poin_monthly_raw, akumulasiPoin),
    sisa_hari_monthly: monthly.sisaHari,
    status_monthly: monthly.status,
    estimasi_pm_monthly: monthly.estimasi,
    toleransi_monthly: monthly.toleransi,
    perlu_pm_hari_ini_monthly: monthly.perluHariIni,
    tgl_pm_weekly_terakhir: dateUtils.formatDate(row.tgl_pm_weekly_terakhir),
    akumulasi_poin_weekly: akumulasiPoinWeekly,
    akumulasi_poin_weekly_raw: rawOrCapped(row.akumulasi_poin_weekly_raw, akumulasiPoinWeekly),
    sisa_hari_weekly: weekly.sisaHari,
    status_weekly: weekly.status,
    estimasi_pm_weekly: weekly.estimasi,
    toleransi_weekly: weekly.toleransi,
    perlu_pm_hari_ini_weekly: weekly.perluHariIni,
    toleransi_sampai: thresholds.cutoffTime || null,
  };
}

async function getPmLineStatus({ lineId }) {
  const thresholds = await getThresholds();

  if (lineId) {
    const line = await pmLineQueries.findLineById(lineId);
    if (!line) throw AppError.notFound('Line tidak ditemukan');
    await pmLineQueries.ensureHelperExists(lineId);
  }

  const [rows, ketepatanPerLine] = await Promise.all([
    pmLineQueries.findAllStatus({ lineId }),
    // Ketepatan (tahun berjalan) - fitur terpisah dari status DANGER/WARNING/OK
    // di atas (formula Bagian 2.B/2.C TIDAK diubah), digabung di sini karena
    // hasilnya sama-sama "per Line" dan halaman Monitoring butuh keduanya
    // sekaligus dalam 1 baris tabel.
    pmLineHistoryService.getKetepatanPerLine(),
  ]);

  const ketepatanByLineId = new Map(ketepatanPerLine.map((k) => [k.line_id, k]));

  return rows.map((row) => {
    const status = computeLineStatus(row, thresholds);
    const ketepatan = ketepatanByLineId.get(row.line_id);
    return {
      ...status,
      ketepatan_monthly_percentage: ketepatan ? ketepatan.monthly.percentage : null,
      ketepatan_weekly_percentage: ketepatan ? ketepatan.weekly.percentage : null,
    };
  });
}

/**
 * Admin koreksi "Tgl PM Monthly/Weekly Terakhir" langsung dari Monitoring.
 * - Tulis ke pm_monthly_helper + audit log (tgl lama, tgl baru, alasan, siapa)
 *   dalam SATU transaksi.
 * - Setelah commit, poin akumulasi di-recompute dari baseline baru (job
 *   accrual idempotent). Kalau ConMas belum dikonfigurasi/error, tanggal
 *   tetap tersimpan tapi poin belum ikut - dilaporkan lewat `poin_recomputed`.
 * - Riwayat PM (pm_monthly_history) TIDAK diubah; ini koreksi baseline.
 */
async function updateLastPmDate({ lineId, jenisPm, tgl, alasan, userId }) {
  const client = await db.getClient();
  let helperAfter;
  try {
    await client.query('BEGIN');

    const line = await pmLineQueries.findLineById(lineId, client);
    if (!line) throw AppError.notFound('Line tidak ditemukan');

    await pmLineQueries.ensureHelperExists(lineId, client);
    const helperBefore = await pmLineQueries.findHelperByLine(lineId, client);

    const column = jenisPm === 'WEEKLY' ? 'tgl_pm_weekly_terakhir' : 'tgl_pm_monthly_terakhir';
    const tglLama = dateUtils.formatDate(helperBefore[column]);
    if (tglLama === tgl) {
      throw AppError.badRequest('Validasi gagal', { tgl: 'Tanggal sama dengan yang sekarang' });
    }

    // Edit tanggal manual: jam PM tidak diketahui -> cut dikosongkan (seluruh tanggal baseline dibuang).
    const cutColumn = jenisPm === 'WEEKLY' ? 'pm_weekly_baseline_shift_cut' : 'pm_monthly_baseline_shift_cut';
    helperAfter = await pmLineQueries.updateHelper(lineId, { [column]: tgl, [cutColumn]: null }, client);

    await recordAudit(
      {
        tableName: 'pm_monthly_helper',
        recordId: lineId,
        action: 'UPDATE',
        oldValue: { [column]: tglLama },
        newValue: { [column]: tgl },
        userId,
        actionDetail: `Koreksi ${column} Line ${line.line_name}: ${tglLama || '-'} -> ${tgl}. Alasan: ${alasan.trim()}`,
      },
      client
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  let recomputed = false;
  try {
    const accrual = jenisPm === 'WEEKLY' ? pmWeeklyAccrualService : pmMonthlyAccrualService;
    const result = await accrual.recomputeAllLines();
    recomputed = !result.skipped && !result.error;
  } catch (err) {
    recomputed = false;
  }

  const rows = await pmLineQueries.findAllStatus({ lineId });
  const thresholds = await getThresholds();
  return { ...computeLineStatus(rows[0] || helperAfter, thresholds), poin_recomputed: recomputed };
}

/**
 * Jadwal PM Monthly/Weekly N hari ke depan (default 30). Lihat utils/pmSchedule.js untuk aturan
 * proyeksi. Line tidak running tidak diproyeksikan (dikembalikan di idle_lines).
 */
async function getPmSchedule({ days = 30, jenis } = {}) {
  // require di dalam fungsi: lineIdleService tidak bergantung ke modul ini, tapi dijaga supaya
  // urutan load modul tidak pernah jadi circular.
  const lineIdleService = require('./lineIdleService');
  const [thresholds, statuses, idleLineNames] = await Promise.all([
    getThresholds(),
    getPmLineStatus({}),
    lineIdleService.getIdleLineNameSet(),
  ]);
  return buildPmSchedule(statuses, {
    todayStr: dateUtils.todayString(),
    days,
    monthlyCap: thresholds.monthlyCap,
    weeklyCap: thresholds.weeklyTotalDays,
    idleLineNames,
    jenis,
    holidays: thresholds.holidays,
  });
}

module.exports = { getPmLineStatus, computeLineStatus, getThresholds, statusFromRemainingDays, updateLastPmDate, getPmSchedule };