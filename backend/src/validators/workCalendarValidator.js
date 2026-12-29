const MAX_DATES = 370;

function isRealDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function validateSetHolidays(body) {
  const errors = {};
  const dates = body?.dates;
  if (!Array.isArray(dates) || dates.length === 0 || dates.length > MAX_DATES || !dates.every(isRealDate)) {
    errors.dates = `Isi 1 - ${MAX_DATES} tanggal berformat YYYY-MM-DD`;
  }
  if (typeof body?.libur !== 'boolean') errors.libur = 'libur wajib true/false';
  if (body?.keterangan !== undefined && body.keterangan !== null && (typeof body.keterangan !== 'string' || body.keterangan.length > 150)) {
    errors.keterangan = 'Keterangan maksimal 150 karakter';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

module.exports = { validateSetHolidays };
