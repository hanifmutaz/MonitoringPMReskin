const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nextWorkDay, addWorkDays, countWorkDays } = require('./workCalendar');

// Contoh dari user: libur 31 Des - 4 Jan.
const LIBUR = new Set(['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']);

test('setelah tanggal 30 langsung tanggal 5', () => {
  assert.equal(addWorkDays('2026-12-30', 1, LIBUR), '2027-01-05');
  assert.equal(addWorkDays('2026-12-29', 1, LIBUR), '2026-12-30');
  assert.equal(addWorkDays('2026-12-29', 2, LIBUR), '2027-01-05');
});

test('hari ini libur -> jatuh ke hari kerja berikutnya', () => {
  assert.equal(addWorkDays('2027-01-01', 0, LIBUR), '2027-01-05');
  assert.equal(addWorkDays('2027-01-01', 1, LIBUR), '2027-01-05');
  assert.equal(nextWorkDay('2026-12-30', LIBUR), '2026-12-30');
});

test('tanpa libur = hari kalender biasa', () => {
  assert.equal(addWorkDays('2026-12-30', 3), '2027-01-02');
});

test('countWorkDays melewati libur', () => {
  assert.equal(countWorkDays('2026-12-29', '2027-01-06', LIBUR), 3);
  assert.equal(countWorkDays('2026-12-29', '2026-12-29', LIBUR), 0);
});

test('jadwal PM tidak pernah jatuh di hari libur', () => {
  const { buildPmSchedule } = require('./pmSchedule');
  const status = {
    line_id: 1, line_name: 'L1', sisa_hari_weekly: 1, status_weekly: 'DANGER',
    estimasi_pm_weekly: '2027-01-05', tgl_pm_weekly_terakhir: '2026-12-20',
  };
  const r = buildPmSchedule([status], { todayStr: '2026-12-30', monthlyCap: 30, weeklyCap: 7, jenis: ['WEEKLY'], holidays: LIBUR });
  assert.equal(r.items[0].date, '2027-01-05');
  assert.equal(r.items[1].date, '2027-01-12');
  assert.ok(r.items.every((i) => !LIBUR.has(i.date)));
});

test('hari libur tidak dihitung sebagai Line tidak running', () => {
  const { computeIdleStatus } = require('./lineIdle');
  const row = { last_run_date: '2026-12-30', created_date: '2025-01-01' };
  const cfg = { minDays: 7, intervalDays: 60 };
  assert.equal(computeIdleStatus(row, cfg, '2027-01-07', LIBUR).is_idle, false); // 3 hari kerja
  assert.equal(computeIdleStatus(row, cfg, '2027-01-07').is_idle, true);
});
