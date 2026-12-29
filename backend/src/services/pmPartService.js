// src/services/pmPartService.js
//
// Implementasi formula MASTER DOCUMENT Bagian 2.A — TIDAK DIUBAH:
//   1. Counter Saat Ini   = SUM cross-CL sejak Tgl Pasang Terakhir (SQL layer)
//                           (+ counter_awal kalau Part pakai offset awal monitoring)
//   2. Sisa Shot          = Target Shot - Counter Saat Ini
//   3. Pemakaian/Hari     = rata-rata gabungan Output Actual per hari
//                           (diturunkan dari Counter / jumlah hari sejak
//                           Tgl Pasang Terakhir — karena Counter sudah
//                           merupakan SUM gabungan semua CL No yang share
//                           part itu, lihat Bagian 2.A poin 1 & 3)
//   4. Estimasi Tanggal PM = Hari ini + (Sisa Shot / Pemakaian per Hari)
//   5. Status (threshold dari app_settings, BUKAN hardcode — Dev Rules §18):
//        Sisa Shot <= danger_multiplier  * Pemakaian/Hari -> PM_SO
//        Sisa Shot <  warning_multiplier * Pemakaian/Hari -> MONITOR
//        Sisa Shot <= 0 -> PM_DUE (mengalahkan dua aturan di atas)
//        selain itu -> OK
//   6. Hasil % (wear_percentage) = Counter / Target Shot * 100

const pmPartQueries = require('../sql/pmPartQueries');
const pmPartStatusSnapshotQueries = require('../sql/pmPartStatusSnapshotQueries');
const clMappingQueries = require('../sql/clMappingQueries');
const partSupplierQueries = require('../sql/partSupplierQueries');
const settingsService = require('./settingsService');
const pmPartHistoryService = require('./pmPartHistoryService');
const dateUtils = require('../utils/dateUtils');
const AppError = require('../utils/AppError');
const { nextWorkDay } = require('../utils/workCalendar');
const workCalendarService = require('./workCalendarService');

function computeMetrics(row, thresholds) {
  const targetShot = Number(row.target_shot);
  const counter = Number(row.counter);
  const remainingShot = targetShot - counter;

  // Pemakaian/Hari dihitung dari produksi NYATA saja. Kalau Part pakai
  // counter_awal (offset posisi awal saat mulai monitoring), offset itu
  // dikeluarkan dulu dan hari dihitung sejak counter_awal_tanggal
  // (row.usage_start_date), supaya usage/hari tidak membengkak oleh shot lama.
  // Row tanpa field baru (mis. test lama) tetap jalan: offset 0, hari dari last_tgl_ganti.
  const counterAwalApplied = Number(row.counter_awal_applied) || 0;
  const usageCounter = counter - counterAwalApplied;
  const daysSinceInstall = dateUtils.daysSince(row.usage_start_date || row.last_tgl_ganti);
  const usagePerDay =
    daysSinceInstall && daysSinceInstall > 0 ? usageCounter / daysSinceInstall : 0;

  let status = 'OK';
  let estimatedPmDate = null;

  if (usagePerDay > 0) {
    if (remainingShot <= thresholds.danger * usagePerDay) {
      status = 'PM_SO';
    } else if (remainingShot < thresholds.warning * usagePerDay) {
      status = 'MONITOR';
    }
    estimatedPmDate = dateUtils.addDaysToToday(Math.max(remainingShot, 0) / usagePerDay);
  }
  // Sudah mencapai batas PM: berlaku juga untuk part tanpa data pemakaian.
  if (remainingShot <= 0) {
    status = 'PM_DUE';
    estimatedPmDate = estimatedPmDate || dateUtils.todayString();
  }

  // Estimasi tidak boleh jatuh di hari libur: geser ke hari kerja berikutnya (tidak ada produksi saat libur).
  if (estimatedPmDate) estimatedPmDate = nextWorkDay(estimatedPmDate, thresholds.holidays);

  const wearPercentage = targetShot > 0 ? Math.round((counter / targetShot) * 100) : 0;

  return {
    part_id: row.part_id,
    line_id: row.line_id,
    line_name: row.line_name,
    jig_name: row.jig_name,
    drawing_no: row.drawing_no,
    part_name: row.part_name,
    counter,
    counter_awal: counterAwalApplied,
    target_shot: targetShot,
    remaining_shot: remainingShot,
    usage_per_day: Math.round(usagePerDay * 100) / 100,
    estimated_pm_date: estimatedPmDate,
    status,
    wear_percentage: wearPercentage,
    // "Pesen kemana" - Supplier yang ditandai utama buat part ini (null
    // kalau belum ada/belum ditandai). Diikutkan di sini (bukan cuma di
    // detail) karena justru paling kepake pas lagi liat Monitoring dan part
    // udah PM SO/DUE - operator langsung tau kontak siapa tanpa buka halaman lain.
    primary_supplier_name: row.primary_supplier_name || null,
    // Field baru (additive, tidak mengubah field lain) - dibutuhkan
    // pmPartSnapshotService buat nyimpen last_tgl_ganti ke
    // pm_part_status_snapshot tanpa query ulang row.last_tgl_ganti.
    // Ikut ke response API listPmPart/getPmPartDetail juga (harmless).
    last_tgl_ganti: row.last_tgl_ganti || null,
  };
}

async function getThresholds() {
  const settings = await settingsService.getSettings(['pm_part_danger_multiplier', 'pm_part_warning_multiplier']);
  return {
    holidays: await workCalendarService.getHolidaySet(),
    danger: settings.pm_part_danger_multiplier,
    warning: settings.pm_part_warning_multiplier,
  };
}

async function getAllComputedMetrics({ lineId, search } = {}) {
  const thresholds = await getThresholds();
  const rows = await pmPartQueries.findAllWithCounter({ lineId, search });
  return rows.map((row) => computeMetrics(row, thresholds));
}

async function listPmPart({ lineId, status, search, page, limit }) {
  const pageNum = Number(page) > 0 ? Number(page) : 1;
  const limitNum = Number(limit) > 0 ? Number(limit) : 20;
  const offset = (pageNum - 1) * limitNum;

  if (!status) {
    const thresholds = await getThresholds();
    const [rows, total] = await Promise.all([
      // Monitoring PM Part: pemakaian tertinggi di paling atas.
      pmPartQueries.findAllWithCounter({ lineId, search, limit: limitNum, offset, orderBy: 'wear_desc' }),
      pmPartQueries.countAll({ lineId, search }),
    ]);
    const items = rows.map((row) => computeMetrics(row, thresholds));
    return { items, total, page: pageNum, limit: limitNum };
  }

  // Filter status: baca dari pm_part_status_snapshot (di-refresh scheduled
  // job, lihat pmPartSnapshotService.js & migration 1700000021000), BUKAN
  // compute-all + filter di JS lagi (TECHNICAL_DEBT.md #1 - itu makan ~8,7
  // detik/request begitu production_cache sudah jutaan row, diukur
  // langsung). Konsekuensi: status di jalur ini bisa telat maksimal 1
  // interval sync (default 30 menit) - trade-off yang sama seperti
  // akumulasi_poin_monthly (ADR 006). Kalau butuh status yang benar-benar
  // real-time per detik, pakai jalur tanpa filter status lalu filter
  // manual di client - itu di luar scope perf fix ini.
  const statusUpper = status.toUpperCase();
  const [rows, total] = await Promise.all([
    pmPartStatusSnapshotQueries.findByStatus({ status: statusUpper, lineId, search, limit: limitNum, offset }),
    pmPartStatusSnapshotQueries.countByStatus({ status: statusUpper, lineId, search }),
  ]);

  const items = rows.map((row) => ({
    part_id: row.part_id,
    line_id: row.line_id,
    line_name: row.line_name,
    jig_name: row.jig_name,
    drawing_no: row.drawing_no,
    part_name: row.part_name,
    counter: Number(row.counter),
    target_shot: Number(row.target_shot),
    remaining_shot: Number(row.remaining_shot),
    usage_per_day: Number(row.usage_per_day),
    estimated_pm_date: dateUtils.formatDate(row.estimated_pm_date),
    status: row.status,
    wear_percentage: row.wear_percentage,
    primary_supplier_name: row.primary_supplier_name || null,
    last_tgl_ganti: row.last_tgl_ganti || null,
  }));

  return { items, total, page: pageNum, limit: limitNum };
}

async function getPmPartDetail(partId) {
  const thresholds = await getThresholds();
  const row = await pmPartQueries.findOneWithCounter(partId);
  if (!row) {
    throw AppError.notFound('Part tidak ditemukan');
  }

  const metrics = computeMetrics(row, thresholds);
  const clMappings = await clMappingQueries.findByPartId(partId);
  const suppliers = await partSupplierQueries.findByPartId(partId);
  const recentHistory = await pmPartQueries.findRecentHistory(partId, 5);

  return {
    ...metrics,
    cl_mapping: clMappings,
    suppliers,
    recent_history: recentHistory.map((h) => ({
      id: h.id,
      tgl_ganti: dateUtils.formatDate(h.tgl_ganti),
      shift: h.shift,
      counter_saat_diganti: Number(h.counter_saat_diganti),
      jenis_penggantian: h.jenis_penggantian,
      remark: h.remark,
      user_full_name: h.user_full_name,
    })),
  };
}

// Ketepatan PM Part per Line (tahun berjalan) - dipakai halaman Monitoring
// PM Part yang list-nya per-part, jadi butuh ringkasan per-Line terpisah
// (lihat pmPartHistoryService.js buat definisi ketepatan on_time).
async function getKetepatanPerLine() {
  return pmPartHistoryService.getKetepatanPerLine();
}

module.exports = { listPmPart, getPmPartDetail, getAllComputedMetrics, computeMetrics, getKetepatanPerLine };