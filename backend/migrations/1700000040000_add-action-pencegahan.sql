-- 1700000040000_add-action-pencegahan.sql
--
-- Action pencegahan (supaya keterlambatan tidak terulang) untuk PM yang dinilai telat.
-- Pasangan dari alasan_telat: alasan = KENAPA telat, action = APA yang dilakukan supaya
-- tidak terulang. Aturannya sama: wajib (min. 5 karakter) hanya saat on_time = FALSE,
-- ditegakkan di service (lihat utils/alasanTelat.js -> resolveLateFields).
--
-- Nullable: PM tepat waktu, jenis yang dikecualikan, dan data lama (sebelum kolom ini ada)
-- tidak punya action. Baris telat lama bisa dilengkapi lewat Edit history.

ALTER TABLE pm_part_history ADD COLUMN action_pencegahan TEXT;
COMMENT ON COLUMN pm_part_history.action_pencegahan IS
  'Action pencegahan agar keterlambatan PM Part tidak terulang. Wajib diisi saat on_time = FALSE; NULL untuk PM tepat waktu, jenis yang dikecualikan, dan data lama.';

ALTER TABLE pm_monthly_history ADD COLUMN action_pencegahan TEXT;
COMMENT ON COLUMN pm_monthly_history.action_pencegahan IS
  'Action pencegahan agar keterlambatan PM Monthly/Weekly tidak terulang. Wajib diisi saat on_time = FALSE; NULL untuk PM tepat waktu dan data lama.';
