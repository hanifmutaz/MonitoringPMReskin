// src/utils/pmSchedule.js
//
// Proyeksi jadwal PM Monthly/Weekly N hari ke depan (default 30 hari = "1 bulan ke depan").
//
// Basis = status Line hasil pmLineService.computeLineStatus:
//   - kejadian PERTAMA = estimasi_pm_* (hari ini + FLOOR(sisa hari)); sudah telat -> hari ini (overdue)
//   - kejadian BERIKUTNYA = kejadian sebelumnya + FLOOR(cap) hari, diulang sampai lewat horizon.
//     Asumsinya sama dengan estimasi di Monitoring: Line running penuh tiap hari (1 hari = 1 poin)
//     dan PM dikerjakan tepat di tanggal jadwal (poin reset). Semua hitungan memakai HARI KERJA
//     (Kalender Kerja), jadi tanggal libur tidak pernah dapat jadwal.
//   - Line yang belum pernah PM (tanpa tanggal terakhir) -> 'BELUM_PM', dijadwalkan hari ini.
//   - Line tidak running (idle) tidak diproyeksikan; dikembalikan terpisah supaya tetap terlihat.
//
// Fungsi murni (tanpa DB/jam sistem) supaya mudah dites.

const { addDays, addWorkDays, nextWorkDay } = require('./workCalendar');

const JENIS = {
  MONTHLY: { sisa: 'sisa_hari_monthly', est: 'estimasi_pm_monthly', status: 'status_monthly', last: 'tgl_pm_monthly_terakhir', label: 'PM Monthly' },
  WEEKLY: { sisa: 'sisa_hari_weekly', est: 'estimasi_pm_weekly', status: 'status_weekly', last: 'tgl_pm_weekly_terakhir', label: 'PM Weekly' },
};

/**
 * @param {object[]} statuses - hasil getPmLineStatus
 * @param {object} opts
 * @param {string} opts.todayStr 'YYYY-MM-DD'
 * @param {number} [opts.days=30] panjang horizon (hari ini .. hari ini + days - 1)
 * @param {number} opts.monthlyCap siklus PM Monthly (hari)
 * @param {number} opts.weeklyCap siklus PM Weekly (hari)
 * @param {Set<string>} [opts.idleLineNames]
 * @param {Array<'MONTHLY'|'WEEKLY'>} [opts.jenis]
 */
function buildPmSchedule(statuses, { todayStr, days = 30, monthlyCap, weeklyCap, idleLineNames = new Set(), jenis = ['MONTHLY', 'WEEKLY'], holidays = new Set() }) {
  const endStr = addDays(todayStr, days - 1);
  const caps = { MONTHLY: Math.max(1, Math.floor(Number(monthlyCap) || 0)), WEEKLY: Math.max(1, Math.floor(Number(weeklyCap) || 0)) };
  const items = [];
  const idle = [];

  for (const s of statuses) {
    if (idleLineNames.has(s.line_name)) {
      idle.push({ line_id: s.line_id, line_name: s.line_name });
      continue;
    }
    for (const j of jenis) {
      const f = JENIS[j];
      const neverPm = !s[f.last];
      const sisa = s[f.sisa];
      let first;
      let kind;
      if (neverPm || sisa === null || sisa === undefined) {
        first = nextWorkDay(todayStr, holidays);
        kind = 'BELUM_PM';
      } else if (sisa < 0) {
        first = nextWorkDay(todayStr, holidays);
        kind = 'OVERDUE';
      } else {
        first = s[f.est] && s[f.est] >= todayStr ? s[f.est] : addWorkDays(todayStr, Math.floor(sisa), holidays);
        kind = 'JADWAL';
      }
      let date = first;
      let seq = 0;
      while (date <= endStr) {
        items.push({
          line_id: s.line_id,
          line_name: s.line_name,
          jenis_pm: j,
          label: f.label,
          date,
          // Kejadian pertama mewarisi kondisi Line saat ini; berikutnya murni proyeksi.
          kind: seq === 0 ? kind : 'PROYEKSI',
          status: seq === 0 ? s[f.status] : 'OK',
          sisa_hari: seq === 0 ? sisa ?? null : null,
          telat_hari: seq === 0 && kind === 'OVERDUE' ? Math.abs(sisa) : null,
          tgl_pm_terakhir: seq === 0 ? s[f.last] || null : null,
        });
        date = addWorkDays(date, caps[j], holidays); // siklus dihitung hari kerja
        seq += 1;
      }
    }
  }

  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.line_name.localeCompare(b.line_name) || a.jenis_pm.localeCompare(b.jenis_pm)));
  return { start: todayStr, end: endStr, days, cycle_days: caps, items, idle_lines: idle };
}

module.exports = { buildPmSchedule, addDays };
