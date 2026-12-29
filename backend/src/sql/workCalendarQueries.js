const db = require('../config/db');

async function findAll(runner = db) {
  const result = await runner.query(
    'SELECT tanggal::text AS tanggal, keterangan FROM work_holidays ORDER BY tanggal ASC'
  );
  return result.rows;
}

async function upsertMany({ dates, keterangan, userId }, runner = db) {
  await runner.query(
    `INSERT INTO work_holidays (tanggal, keterangan, user_id)
     SELECT d::date, $2, $3 FROM unnest($1::text[]) AS d
     ON CONFLICT (tanggal) DO UPDATE SET keterangan = EXCLUDED.keterangan, user_id = EXCLUDED.user_id`,
    [dates, keterangan, userId]
  );
}

async function deleteMany(dates, runner = db) {
  const result = await runner.query('DELETE FROM work_holidays WHERE tanggal = ANY($1::date[])', [dates]);
  return result.rowCount;
}

module.exports = { findAll, upsertMany, deleteMany };
