// Kalender Kerja: hari libur dipakai jadwal PM, estimasi PM Part, dan hitungan Line tidak running.
const db = require('../config/db');
const workCalendarQueries = require('../sql/workCalendarQueries');
const { recordAudit } = require('../utils/auditLog');

function listHolidays() {
  return workCalendarQueries.findAll();
}

async function getHolidaySet() {
  const rows = await workCalendarQueries.findAll();
  return new Set(rows.map((r) => r.tanggal));
}

/** libur=true menandai tanggal sebagai libur, false mengembalikannya jadi hari kerja. */
async function setHolidays({ dates, libur, keterangan }, userId) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    if (libur) await workCalendarQueries.upsertMany({ dates, keterangan: keterangan || null, userId }, client);
    else await workCalendarQueries.deleteMany(dates, client);
    await recordAudit(
      {
        tableName: 'work_holidays',
        recordId: 0,
        action: libur ? 'CREATE' : 'DELETE',
        oldValue: libur ? null : { dates },
        newValue: libur ? { dates, keterangan: keterangan || null } : null,
        userId,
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
}

module.exports = { listHolidays, getHolidaySet, setHolidays };
