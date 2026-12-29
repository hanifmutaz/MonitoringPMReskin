-- Kalender Kerja: daftar tanggal LIBUR. Tanggal yang tidak ada di sini = hari kerja.
CREATE TABLE IF NOT EXISTS work_holidays (
    tanggal DATE PRIMARY KEY,
    keterangan VARCHAR(150),
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Data Ketepatan PM baru valid mulai Oktober 2026. Hanya diisi kalau belum pernah diatur.
UPDATE app_settings SET value = '2026-10-01' WHERE key = 'ketepatan_start_date' AND value = '';
