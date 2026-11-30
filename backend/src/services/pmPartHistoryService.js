// src/services/pmPartHistoryService.js
//
// Efek "update tgl_pasang_terakhir pada parts terkait" (03_API_SPECIFICATION.md
// §7) TIDAK butuh UPDATE eksplisit ke kolom `parts` — karena skema final
// (04_DATABASE_SCHEMA.sql + query kunci Master Document Bagian 3) menghitung
// "Tgl Pasang Terakhir" secara live lewat MAX(tgl_ganti) dari pm_part_history,
// bukan kolom cache terpisah. Insert row baru ke pm_part_history SUDAH CUKUP
// untuk membuat efek itu terjadi otomatis di query PM Part berikutnya.

const db = require('../config/db');
const pmPartHistoryQueries = require('../sql/pmPartHistoryQueries');
const inventoryService = require('./inventoryService');
const { recordAudit } = require('../utils/auditLog');
const dateUtils = require('../utils/dateUtils');
const settingsService = require('./settingsService');
const { clampFrom } = require('../utils/ketepatanStart');
const AppError = require('../utils/AppError');
const jenisQueries = require('../sql/jenisPenggantianQueries');
const { resolveLateFields, resolveLateFieldsOnEdit } = require('../utils/alasanTelat');

async function listHistory({ lineId, partId, jenis, dateFrom, dateTo, page, limit }) {
  const pageNum = Number(page) > 0 ? Number(page) : 1;
  const limitNum = Number(limit) > 0 ? Number(limit) : 20;
  return pmPartHistoryQueries.findAll({ lineId, partId, jenis, dateFrom, dateTo, page: pageNum, limit: limitNum });
}

/**
 * Fungsi MURNI (tanpa DB) yang nentuin ketepatan PM Part, dipisah dari
 * createHistory() supaya bisa di-unit-test langsung (sama pola dengan
 * determineHelperUpdate() di pmLineHistoryService.js).
 *
 * Jenis yang counts_in_ketepatan = false (mis. BROKEN, AUS - lihat master
 * jenis_penggantian) dikecualikan (null): part gagal/aus di luar jadwal itu
 * soal reliabilitas part, bukan soal ketepatan operator menjalankan PM.
 *
 * @param {boolean} countsInKetepatan - flag dari master jenis_penggantian
 * @param {number} counterSaatDiganti
 * @param {number} targetShot
 * @returns {boolean|null}
 */
function determineOnTime(countsInKetepatan, counterSaatDiganti, targetShot) {
  if (!countsInKetepatan) return null;
  return Number(counterSaatDiganti) <= Number(targetShot);
}

// Efek "kurangin stock inventory" (fitur scan barcode Drawing No dari iPad,
// lihat permission pm_part.submit) DISENGAJA cuma jalan kalau Part-nya
// SUDAH di-link ke Inventory Item (parts.inventory_item_id NOT NULL).
// Kalau belum di-link, submit TETAP boleh jalan (riwayat PM tetap penting
// dicatat walau stock belum ke-setup) - cuma stock-nya gak berkurang,
// ditandain di response lewat `stock` supaya frontend bisa kasih notice ke
// operator, BUKAN silent (biar ketauan part ini perlu di-link nanti).
// 1 penggantian part = 1 unit terpakai dari stock (qty selalu 1, bukan
// dari input form - operator gak input qty di form PM Part).
async function applyStockDeduction(part, historyId, userId, client) {
  if (!part.inventory_item_id) {
    return { deducted: false, reason: 'NOT_LINKED' };
  }

  const updatedItem = await inventoryService.adjustStock(
    part.inventory_item_id,
    {
      movement_type: 'STOCK_OUT',
      qty: 1,
      note: `Auto: penggantian PM Part (Drawing No ${part.drawing_no})`,
    },
    userId,
    { refType: 'pm_part_history', refId: historyId, runner: client }
  );

  return { deducted: true, current_stock: updatedItem.current_stock };
}

async function createHistory(data, userId) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const part = await pmPartHistoryQueries.findPartForHistory(data.part_id, client);
    if (part === null) {
      throw AppError.badRequest('Validasi gagal', { part_id: 'Part tidak ditemukan' });
    }

    const jenis = await jenisQueries.findByCode(data.jenis_penggantian, client);
    if (!jenis || !jenis.is_active) {
      throw AppError.badRequest('Validasi gagal', { jenis_penggantian: 'Jenis Penggantian tidak valid atau sudah nonaktif' });
    }

    const onTime = determineOnTime(jenis.counts_in_ketepatan, data.counter_saat_diganti, part.target_shot);
    // Part yang diganti melewati target shot (telat) WAJIB disertai alasan + action pencegahan; throw
    // sebelum insert -> transaksi di-rollback.
    const lateFields = resolveLateFields(onTime, data);
    const created = await pmPartHistoryQueries.create(
      { ...data, user_id: userId, on_time: onTime, ...lateFields },
      client
    );

    const stock = await applyStockDeduction(part, created.id, userId, client);

    await recordAudit(
      {
        tableName: 'pm_part_history',
        recordId: created.id,
        action: 'CREATE',
        oldValue: null,
        newValue: created,
        userId,
      },
      client
    );

    await client.query('COMMIT');
    return { ...created, stock };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Edit history PM Part: hanya Remark, PIC, dan Alasan Telat. Counter/tanggal/jenis/ketepatan
 * tidak disentuh (menentukan counter wear & KPI). Perubahan dicatat di audit log.
 */
async function updateHistory(id, data, userId) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const before = await pmPartHistoryQueries.findById(id, client);
    if (!before) throw AppError.notFound('Riwayat penggantian tidak ditemukan');

    const next = {
      remark: data.remark.trim(),
      pic_name: data.pic_name !== undefined ? data.pic_name.trim() : before.pic_name,
      ...resolveLateFieldsOnEdit(before.on_time, before, data),
    };
    await pmPartHistoryQueries.updateEditable(id, next, client);
    const after = await pmPartHistoryQueries.findById(id, client);

    await recordAudit(
      {
        tableName: 'pm_part_history',
        recordId: id,
        action: 'UPDATE',
        oldValue: {
          remark: before.remark,
          pic_name: before.pic_name,
          alasan_telat: before.alasan_telat,
          action_pencegahan: before.action_pencegahan,
        },
        newValue: next,
        userId,
        actionDetail: 'Edit remark/PIC/alasan telat/action pencegahan history PM Part',
      },
      client
    );

    await client.query('COMMIT');
    return after;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

function toPercentage(total, onTimeCount) {
  if (!total) return null; // belum ada data yang bisa dihitung tahun ini
  return Math.round((onTimeCount / total) * 1000) / 10; // 1 desimal
}

// --- Ketepatan PM Part, tahun berjalan (lihat migration 1700000012000) ---

// period: 'year' (default, tahun berjalan) | 'month' (bulan kalender berjalan, WIB).
async function getKetepatanSummary({ period = 'year' } = {}) {
  const startDate = await settingsService.getSetting('ketepatan_start_date');
  const range =
    period === 'month'
      ? { dateFrom: clampFrom(dateUtils.startOfMonthString(), startDate), dateTo: dateUtils.endOfMonthString() }
      : { dateFrom: clampFrom(dateUtils.startOfYearString(), startDate) };
  const row = await pmPartHistoryQueries.getKetepatanOverall(range);
  const total = Number(row.total);
  const onTimeCount = Number(row.on_time_count);
  return { total, on_time_count: onTimeCount, percentage: toPercentage(total, onTimeCount) };
}

// period: 'year' (default, tahun berjalan) | 'month' (bulan kalender berjalan, WIB).
// range {from, to} (opsional, inklusif) = periode lampau (backdate); kalau diisi, period diabaikan.
async function getKetepatanPerLine({ period = 'year', range } = {}) {
  const periodFrom = range ? range.from : period === 'month' ? dateUtils.startOfMonthString() : dateUtils.startOfYearString();
  const dateFrom = clampFrom(periodFrom, await settingsService.getSetting('ketepatan_start_date'));
  const rows = await pmPartHistoryQueries.getKetepatanPerLine(range ? { dateFrom, dateTo: range.to } : { dateFrom });
  return rows.map((r) => {
    const total = Number(r.total);
    const onTimeCount = Number(r.on_time_count);
    return {
      line_id: r.line_id,
      line_name: r.line_name,
      total,
      on_time_count: onTimeCount,
      percentage: toPercentage(total, onTimeCount),
    };
  });
}

// Ketepatan per bulan kalender untuk rentang tanggal APA PUN (inklusif) -> Map 'YYYY-MM' -> {total, on_time_count, percentage}.
// Dasar fitur backdate Dashboard Management. Awal rentang dipotong ketepatan_start_date.
// Bulan tanpa event tidak ada di Map (pemanggil yang mengisi kosongnya).
async function getKetepatanByMonthRange({ from, to }) {
  const startDate = await settingsService.getSetting('ketepatan_start_date');
  const rows = await pmPartHistoryQueries.getKetepatanByMonth({
    dateFrom: clampFrom(from, startDate),
    dateTo: to,
  });
  const result = new Map();
  for (const r of rows) {
    const total = Number(r.total);
    const onTimeCount = Number(r.on_time_count);
    result.set(r.month, { total, on_time_count: onTimeCount, percentage: toPercentage(total, onTimeCount) });
  }
  return result;
}

// Tren N bulan terakhir (termasuk bulan ini) -> Map 'YYYY-MM' -> {total, on_time_count, percentage}.
async function getKetepatanMonthlyTrend(months = 6) {
  return getKetepatanByMonthRange({
    from: dateUtils.startOfMonthString(-(months - 1)),
    to: dateUtils.endOfMonthString(),
  });
}

module.exports = {
  getKetepatanByMonthRange,
  getKetepatanMonthlyTrend,
  listHistory,
  createHistory,
  updateHistory,
  determineOnTime,
  getKetepatanSummary,
  getKetepatanPerLine,
};
