// src/sql/pmPartHistoryQueries.js
const db = require('../config/db');

const LIST_SELECT = `
  SELECT
    h.id, h.part_id, p.line_id, l.line_name, p.jig_name, p.drawing_no, p.part_name,
    h.tgl_ganti, h.shift, h.counter_saat_diganti, h.jenis_penggantian, h.remark, h.pic_name,
    h.on_time, h.alasan_telat, h.action_pencegahan, h.user_id, u.full_name AS user_full_name, h.created_at
  FROM pm_part_history h
  JOIN parts p ON p.id = h.part_id
  JOIN lines l ON l.id = p.line_id
  JOIN users u ON u.id = h.user_id
`;

function buildWhere({ lineId, partId, jenis, dateFrom, dateTo } = {}) {
  const conditions = ['h.deleted_at IS NULL'];
  const params = [];

  if (lineId) {
    params.push(lineId);
    conditions.push(`p.line_id = $${params.length}`);
  }
  if (partId) {
    params.push(partId);
    conditions.push(`h.part_id = $${params.length}`);
  }
  if (jenis) {
    params.push(jenis);
    conditions.push(`h.jenis_penggantian = $${params.length}`);
  }
  if (dateFrom) {
    params.push(dateFrom);
    conditions.push(`h.tgl_ganti >= $${params.length}`);
  }
  if (dateTo) {
    params.push(dateTo);
    conditions.push(`h.tgl_ganti <= $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return { where, params };
}

async function findAll({ lineId, partId, jenis, dateFrom, dateTo, page = 1, limit = 20 } = {}, runner = db) {
  const { where, params } = buildWhere({ lineId, partId, jenis, dateFrom, dateTo });
  const offset = (page - 1) * limit;

  const itemsResult = await runner.query(
    `${LIST_SELECT} ${where} ORDER BY h.tgl_ganti DESC, h.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2
    }`,
    [...params, limit, offset]
  );

  const countResult = await runner.query(
    `SELECT COUNT(*)::int AS total FROM pm_part_history h JOIN parts p ON p.id = h.part_id ${where}`,
    params
  );

  return { items: itemsResult.rows, total: countResult.rows[0].total, page, limit };
}

/**
 * Semua baris yang cocok filter (tanpa pagination) buat export. `maxRows`
 * dipakai untuk ambil cap+1 supaya pemanggil bisa tahu kalau datanya kelebihan.
 * Label jenis diambil dari master jenis_penggantian (fallback ke kode).
 */
async function findAllForExport({ lineId, partId, jenis, dateFrom, dateTo, maxRows } = {}, runner = db) {
  const { where, params } = buildWhere({ lineId, partId, jenis, dateFrom, dateTo });
  const limitSql = maxRows ? ` LIMIT ${Number(maxRows)}` : '';
  const result = await runner.query(
    `SELECT h.id, l.line_name, p.jig_name, p.drawing_no, p.part_name,
            h.tgl_ganti, h.shift, h.counter_saat_diganti,
            h.jenis_penggantian, COALESCE(j.label, h.jenis_penggantian) AS jenis_label,
            h.pic_name, h.on_time, h.alasan_telat, h.action_pencegahan, h.remark, u.full_name AS user_full_name, h.created_at
     FROM pm_part_history h
     JOIN parts p ON p.id = h.part_id
     JOIN lines l ON l.id = p.line_id
     JOIN users u ON u.id = h.user_id
     LEFT JOIN jenis_penggantian j ON j.code = h.jenis_penggantian
     ${where}
     ORDER BY h.tgl_ganti DESC, h.id DESC${limitSql}`,
    params
  );
  return result.rows;
}

async function partExists(partId, runner = db) {
  const result = await runner.query(`SELECT id FROM parts WHERE id = $1`, [partId]);
  return !!result.rows[0];
}

/** Ambil target_shot part - dibutuhkan buat nentuin ketepatan (counter_saat_diganti vs target_shot) sebelum insert history. */
async function findPartTargetShot(partId, runner = db) {
  const result = await runner.query(`SELECT target_shot FROM parts WHERE id = $1`, [partId]);
  return result.rows[0] ? Number(result.rows[0].target_shot) : null;
}

// Ambil target_shot SEKALIGUS inventory_item_id + drawing_no - dipakai
// createHistory() buat nentuin ketepatan DAN apakah part ini perlu
// dikurangin stock inventory-nya (kalau sudah di-link). 1 query, dijalanin
// di client transaksi yang sama biar konsisten sama findPartTargetShot.
async function findPartForHistory(partId, runner = db) {
  const result = await runner.query(
    `SELECT target_shot, inventory_item_id, drawing_no FROM parts WHERE id = $1`,
    [partId]
  );
  if (!result.rows[0]) return null;
  return {
    target_shot: Number(result.rows[0].target_shot),
    inventory_item_id: result.rows[0].inventory_item_id,
    drawing_no: result.rows[0].drawing_no,
  };
}

async function create(data, runner = db) {
  const result = await runner.query(
    `INSERT INTO pm_part_history (part_id, tgl_ganti, shift, counter_saat_diganti, jenis_penggantian, remark, pic_name, user_id, on_time, alasan_telat, action_pencegahan)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id, part_id, tgl_ganti, shift, counter_saat_diganti, jenis_penggantian, remark, pic_name, user_id, on_time, alasan_telat, action_pencegahan, created_at`,
    [
      data.part_id,
      data.tgl_ganti,
      data.shift ?? null,
      data.counter_saat_diganti,
      data.jenis_penggantian,
      data.remark ?? null,
      data.pic_name,
      data.user_id,
      data.on_time,
      data.alasan_telat ?? null,
      data.action_pencegahan ?? null,
    ]
  );
  return result.rows[0];
}

// 1 baris history (bentuk sama dengan list) - belum dihapus. null kalau tidak ada.
async function findById(id, runner = db) {
  const result = await runner.query(`${LIST_SELECT} WHERE h.id = $1 AND h.deleted_at IS NULL`, [id]);
  return result.rows[0] || null;
}

// Edit terbatas: hanya remark, pic_name, alasan_telat, action_pencegahan (kolom lain sengaja tidak tersentuh).
async function updateEditable(id, { remark, pic_name, alasan_telat, action_pencegahan }, runner = db) {
  const result = await runner.query(
    `UPDATE pm_part_history
     SET remark = $2, pic_name = $3, alasan_telat = $4, action_pencegahan = $5
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id`,
    [id, remark, pic_name, alasan_telat, action_pencegahan ?? null]
  );
  return result.rowCount > 0;
}

// PM Part yang dinilai telat (on_time = FALSE) untuk semua Part di 1 Line sejak dateFrom
// (sampai dateTo inklusif kalau diisi).
async function findLateEventsByLine({ lineId, dateFrom, dateTo }, runner = db) {
  const params = [lineId, dateFrom];
  let dateToSql = '';
  if (dateTo) {
    params.push(dateTo);
    dateToSql = ` AND h.tgl_ganti <= $${params.length}`;
  }
  const result = await runner.query(
    `SELECT h.id, h.tgl_ganti, h.counter_saat_diganti, h.pic_name, h.remark, h.alasan_telat, h.action_pencegahan,
            p.part_name, p.drawing_no, p.target_shot
     FROM pm_part_history h
     JOIN parts p ON p.id = h.part_id
     WHERE p.line_id = $1 AND h.on_time = FALSE AND h.deleted_at IS NULL AND h.tgl_ganti >= $2${dateToSql}
     ORDER BY h.tgl_ganti DESC, h.id DESC`,
    params
  );
  return result.rows;
}

// --- Ketepatan PM Part (lihat pmPartHistoryService.js buat definisi on_time) ---

// dateTo OPSIONAL (inklusif). Tanpa dateTo = dari dateFrom sampai sekarang.
async function getKetepatanOverall({ dateFrom, dateTo }, runner = db) {
  const params = [dateFrom];
  let dateToSql = '';
  if (dateTo) {
    params.push(dateTo);
    dateToSql = ` AND tgl_ganti <= $${params.length}`;
  }
  const result = await runner.query(
    `SELECT
       COUNT(*) FILTER (WHERE on_time IS NOT NULL) AS total,
       COUNT(*) FILTER (WHERE on_time = TRUE) AS on_time_count
     FROM pm_part_history
     WHERE tgl_ganti >= $1${dateToSql} AND deleted_at IS NULL`,
    params
  );
  return result.rows[0];
}

// Ketepatan PM Part per bulan kalender (key 'YYYY-MM' dari tgl_ganti).
async function getKetepatanByMonth({ dateFrom, dateTo }, runner = db) {
  const result = await runner.query(
    `SELECT
       to_char(tgl_ganti, 'YYYY-MM') AS month,
       COUNT(*) FILTER (WHERE on_time IS NOT NULL) AS total,
       COUNT(*) FILTER (WHERE on_time = TRUE) AS on_time_count
     FROM pm_part_history
     WHERE tgl_ganti >= $1 AND tgl_ganti <= $2 AND deleted_at IS NULL
     GROUP BY 1
     ORDER BY 1 ASC`,
    [dateFrom, dateTo]
  );
  return result.rows;
}

// dateTo OPSIONAL (inklusif) - wajib diisi buat periode lampau (backdate).
async function getKetepatanPerLine({ dateFrom, dateTo }, runner = db) {
  const params = [dateFrom];
  let dateToSql = '';
  if (dateTo) {
    params.push(dateTo);
    dateToSql = ` AND h.tgl_ganti <= $${params.length}`;
  }
  const result = await runner.query(
    `SELECT
       p.line_id,
       l.line_name,
       COUNT(*) FILTER (WHERE h.on_time IS NOT NULL) AS total,
       COUNT(*) FILTER (WHERE h.on_time = TRUE) AS on_time_count
     FROM pm_part_history h
     JOIN parts p ON p.id = h.part_id
     JOIN lines l ON l.id = p.line_id
     WHERE h.tgl_ganti >= $1${dateToSql} AND h.deleted_at IS NULL
     GROUP BY p.line_id, l.line_name
     ORDER BY l.line_name ASC`,
    params
  );
  return result.rows;
}

module.exports = {
  findById,
  updateEditable,
  findLateEventsByLine,
  findAllForExport,
  findPartForHistory,
  findAll,
  partExists,
  findPartTargetShot,
  create,
  getKetepatanOverall,
  getKetepatanByMonth,
  getKetepatanPerLine,
};