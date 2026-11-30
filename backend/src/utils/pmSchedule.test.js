const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { buildPmSchedule, addDays } = require('./pmSchedule');

const base = {
  line_id: 1,
  line_name: 'L1',
  tgl_pm_monthly_terakhir: '2026-11-10',
  sisa_hari_monthly: 9.5,
  estimasi_pm_monthly: '2026-12-09',
  status_monthly: 'OK',
  tgl_pm_weekly_terakhir: '2026-11-28',
  sisa_hari_weekly: 4,
  estimasi_pm_weekly: '2026-12-04',
  status_weekly: 'WARNING',
};
const opts = { todayStr: '2026-11-30', days: 30, monthlyCap: 26, weeklyCap: 6 };

describe('addDays', () => {
  test('lintas bulan & tahun', () => {
    assert.equal(addDays('2026-11-30', 1), '2026-12-01');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  });
});

describe('buildPmSchedule', () => {
  test('horizon 30 hari: hari ini .. +29', () => {
    const r = buildPmSchedule([], opts);
    assert.equal(r.start, '2026-11-30');
    assert.equal(r.end, '2026-12-29');
  });

  test('monthly: estimasi lalu berulang tiap cap hari (di luar horizon tidak masuk)', () => {
    const r = buildPmSchedule([base], { ...opts, jenis: ['MONTHLY'] });
    assert.deepEqual(r.items.map((i) => i.date), ['2026-12-09']);
    assert.equal(r.items[0].kind, 'JADWAL');
  });

  test('weekly berulang', () => {
    const r = buildPmSchedule([base], { ...opts, jenis: ['WEEKLY'] });
    assert.deepEqual(r.items.map((i) => i.date), ['2026-12-04', '2026-12-10', '2026-12-16', '2026-12-22', '2026-12-28']);
    assert.equal(r.items[1].kind, 'PROYEKSI');
  });

  test('overdue -> hari ini dengan telat_hari', () => {
    const r = buildPmSchedule([{ ...base, sisa_hari_monthly: -2.5, status_monthly: 'OVERDUE' }], { ...opts, jenis: ['MONTHLY'] });
    assert.equal(r.items[0].date, '2026-11-30');
    assert.equal(r.items[0].kind, 'OVERDUE');
    assert.equal(r.items[0].telat_hari, 2.5);
    assert.equal(r.items[1].date, '2026-12-26');
  });

  test('belum pernah PM -> BELUM_PM hari ini', () => {
    const r = buildPmSchedule([{ ...base, tgl_pm_monthly_terakhir: null, sisa_hari_monthly: null }], { ...opts, jenis: ['MONTHLY'] });
    assert.equal(r.items[0].kind, 'BELUM_PM');
    assert.equal(r.items[0].date, '2026-11-30');
  });

  test('line idle dipisah, tidak diproyeksikan', () => {
    const r = buildPmSchedule([base], { ...opts, idleLineNames: new Set(['L1']) });
    assert.equal(r.items.length, 0);
    assert.deepEqual(r.idle_lines, [{ line_id: 1, line_name: 'L1' }]);
  });
});
