-- Status PM Part jadi 4 level: OK (Normal), MONITOR, PM_SO, PM_DUE.
ALTER TABLE pm_part_status_snapshot DROP CONSTRAINT IF EXISTS pm_part_status_snapshot_status_check;
UPDATE pm_part_status_snapshot SET status = CASE
    WHEN status = 'WARNING' THEN 'MONITOR'
    WHEN status = 'DANGER' AND remaining_shot <= 0 THEN 'PM_DUE'
    WHEN status = 'DANGER' THEN 'PM_SO'
    ELSE status END;
ALTER TABLE pm_part_status_snapshot ADD CONSTRAINT pm_part_status_snapshot_status_check
    CHECK (status IN ('OK','MONITOR','PM_SO','PM_DUE'));

UPDATE app_settings SET description = 'Sisa Shot <= (x * Pemakaian/Hari) -> PM SO' WHERE key = 'pm_part_danger_multiplier';
UPDATE app_settings SET description = 'Sisa Shot < (x * Pemakaian/Hari) -> MONITOR' WHERE key = 'pm_part_warning_multiplier';
UPDATE app_settings SET description = 'Sisa Hari Monthly <= ini -> PM DUE' WHERE key = 'pm_monthly_danger_days';
UPDATE app_settings SET description = 'Sisa Hari Monthly < ini -> PM UPCOMING' WHERE key = 'pm_monthly_warning_days';
UPDATE app_settings SET description = 'Sisa Hari Weekly <= ini -> PM DUE' WHERE key = 'pm_weekly_danger_days';
UPDATE app_settings SET description = 'Sisa Hari Weekly < ini -> PM UPCOMING' WHERE key = 'pm_weekly_warning_days';
