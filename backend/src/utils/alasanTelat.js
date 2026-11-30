// src/utils/alasanTelat.js
//
// Aturan alasan keterlambatan PM (dipakai PM Line dan PM Part):
// wajib (min. 5 karakter) kalau PM dinilai telat (on_time = false); kalau
// tepat waktu atau dikecualikan dari ketepatan (null), alasan yang terkirim
// diabaikan dan disimpan null.

const AppError = require('./AppError');

const MIN_LENGTH = 5;
const MAX_LENGTH = 500;

/**
 * @param {boolean|null} onTime
 * @param {string|undefined|null} alasan
 * @returns {string|null}
 */
function resolveAlasanTelat(onTime, alasan) {
  if (onTime !== false) return null;
  const trimmed = typeof alasan === 'string' ? alasan.trim() : '';
  if (trimmed.length < MIN_LENGTH) {
    throw AppError.badRequest('Validasi gagal', {
      alasan_telat: `PM ini terlambat, alasan keterlambatan wajib diisi (minimal ${MIN_LENGTH} karakter)`,
    });
  }
  return trimmed;
}

/**
 * Alasan telat saat EDIT history. Baris yang tidak telat tidak berubah. Baris telat:
 * alasan tidak dikirim = tetap; dikirim = tetap harus valid (tidak bisa dikosongkan).
 * @param {boolean|null} onTime - ketepatan baris itu (tidak berubah saat edit)
 * @param {string|null|undefined} existing - alasan yang tersimpan sekarang
 * @param {string|null|undefined} incoming - alasan dari request (undefined = tidak diubah)
 * @returns {string|null}
 */
function resolveAlasanTelatOnEdit(onTime, existing, incoming) {
  if (onTime !== false) return existing ?? null;
  if (incoming === undefined) return existing ?? null;
  return resolveAlasanTelat(onTime, incoming);
}

/** Validasi bentuk (opsional) di validator: kalau diisi harus string <= MAX_LENGTH. */
function validateAlasanTelatShape(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return 'Alasan keterlambatan harus berupa teks';
  if (value.length > MAX_LENGTH) return `Alasan keterlambatan maksimal ${MAX_LENGTH} karakter`;
  return null;
}

// ---------------------------------------------------------------------------
// Action pencegahan (supaya keterlambatan tidak terulang). Aturannya sama dengan
// alasan telat: wajib (min. 5 karakter) hanya kalau PM dinilai telat.
// resolveLateFields / resolveLateFieldsOnEdit memeriksa KEDUA field sekaligus supaya
// operator dapat semua pesan error dalam satu kali submit.
// ---------------------------------------------------------------------------

const FIELD_LABELS = {
  alasan_telat: 'alasan keterlambatan',
  action_pencegahan: 'action pencegahan (agar tidak terulang)',
};

function checkRequired(field, value, errors) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length < MIN_LENGTH) {
    errors[field] = `PM ini terlambat, ${FIELD_LABELS[field]} wajib diisi (minimal ${MIN_LENGTH} karakter)`;
    return null;
  }
  return trimmed;
}

/**
 * Alasan telat + action pencegahan saat CREATE history.
 * @param {boolean|null} onTime
 * @param {{alasan_telat?: string|null, action_pencegahan?: string|null}} data
 * @returns {{alasan_telat: string|null, action_pencegahan: string|null}}
 */
function resolveLateFields(onTime, data = {}) {
  if (onTime !== false) return { alasan_telat: null, action_pencegahan: null };
  const errors = {};
  const out = {
    alasan_telat: checkRequired('alasan_telat', data.alasan_telat, errors),
    action_pencegahan: checkRequired('action_pencegahan', data.action_pencegahan, errors),
  };
  if (Object.keys(errors).length) throw AppError.badRequest('Validasi gagal', errors);
  return out;
}

/**
 * Saat EDIT history. Baris tidak telat: nilai tersimpan tidak berubah. Baris telat: field yang
 * tidak dikirim (undefined) tetap; yang dikirim harus valid (tidak bisa dikosongkan).
 * @param {boolean|null} onTime
 * @param {{alasan_telat?: string|null, action_pencegahan?: string|null}} existing
 * @param {{alasan_telat?: string|null, action_pencegahan?: string|null}} incoming
 */
function resolveLateFieldsOnEdit(onTime, existing = {}, incoming = {}) {
  const out = {
    alasan_telat: existing.alasan_telat ?? null,
    action_pencegahan: existing.action_pencegahan ?? null,
  };
  if (onTime !== false) return out;
  const errors = {};
  for (const field of ['alasan_telat', 'action_pencegahan']) {
    if (incoming[field] === undefined) continue;
    out[field] = checkRequired(field, incoming[field], errors);
  }
  if (Object.keys(errors).length) throw AppError.badRequest('Validasi gagal', errors);
  return out;
}

/** Validasi bentuk action pencegahan (opsional) di validator. */
function validateActionPencegahanShape(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return 'Action pencegahan harus berupa teks';
  if (value.length > MAX_LENGTH) return `Action pencegahan maksimal ${MAX_LENGTH} karakter`;
  return null;
}

module.exports = {
  resolveAlasanTelat,
  resolveAlasanTelatOnEdit,
  validateAlasanTelatShape,
  resolveLateFields,
  resolveLateFieldsOnEdit,
  validateActionPencegahanShape,
  MIN_LENGTH,
  MAX_LENGTH,
};
