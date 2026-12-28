// src/components/LineStatusDonut.jsx
// Ukuran donut dikembalikan ke sweet spot 200/130 (bukan 240/160 yang
// sempat dicoba - kegedean, apalagi di DashboardPmLineWeeklyPage yang render
// DUA donut bersebelahan di grid 2 kolom). Angka tengah & legend tetap
// diperbesar dari versi awal (30->40 angka, gap legend dilonggarin) supaya
// tetap terasa "berisi" tanpa bikin panel jadi ketinggian. Dipakai di 3
// halaman: DashboardPage, DashboardPmPartPage, DashboardPmLineWeeklyPage.
const DOT_CLASS = {
  ok: 'bg-ok',
  monitor: 'bg-monitor',
  warn: 'bg-warn',
  so: 'bg-so',
  danger: 'bg-danger',
};

// Default 3 segmen (Line). Halaman PM Part mengirim `segments` sendiri (4 status).
function LineStatusDonut({ healthy = 0, warning = 0, critical = 0, segments, totalLabel = 'Total Line' }) {
  const rows = segments ?? [
    { color: 'ok', label: 'Normal', value: healthy },
    { color: 'warn', label: 'PM Upcoming', value: warning },
    { color: 'danger', label: 'PM Due', value: critical },
  ];
  const total = rows.reduce((sum, r) => sum + r.value, 0);

  let start = 0;
  const stops = rows.map((r) => {
    const end = start + (total > 0 ? (r.value / total) * 100 : 0);
    const stop = `var(--${r.color}) ${start}% ${end}%`;
    start = end;
    return stop;
  });
  const gradient = `conic-gradient(${stops.join(', ')})`;

  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
      <div
        className="flex h-[200px] w-[200px] shrink-0 items-center justify-center rounded-full"
        style={{ background: total > 0 ? gradient : 'var(--panel-3)' }}
      >
        <div className="flex h-[130px] w-[130px] flex-col items-center justify-center rounded-full bg-card">
          <div className="font-[var(--font-display)] text-[40px] font-semibold leading-none tracking-tight">
            {total}
          </div>
          <div className="mt-2 text-[12px] text-[var(--text-faint)]">{totalLabel}</div>
        </div>
      </div>

      <div className="flex flex-col gap-3.5">
        {rows.map((r) => (
          <StatusRow key={r.label} color={r.color} label={r.label} value={r.value} />
        ))}
      </div>
    </div>
  );
}

function StatusRow({ color, label, value }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT_CLASS[color]}`} />
      <span className="min-w-[130px] text-[14px] text-muted-foreground">{label}</span>
      <span className="font-[var(--font-display)] text-[20px] font-semibold leading-none">{value}</span>
    </div>
  );
}

export default LineStatusDonut;
