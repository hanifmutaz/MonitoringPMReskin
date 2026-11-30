// src/components/KetepatanYearBarChart.jsx
//
// Ketepatan PM per bulan (Jan-Des tahun terpilih) sebagai grouped bar chart: tiap bulan punya 3 batang
// berdampingan (PM Part, PM Monthly, PM Weekly), tinggi batang = persen ketepatan (0-100%).
// Gaya mengikuti KetepatanBarChart (batang tipis, ujung atas membulat 4px, grid recessive).
//
//  - Bulan tanpa event / belum terjadi = TIDAK ADA batang (bukan 0%); tooltip menjelaskan alasannya.
//  - Warna seri = token --chart-1..3 (sama dengan KetepatanYearChart), identitas seri juga lewat legend,
//    label persen di atas tiap batang, tooltip per bulan, dan tabel tersembunyi untuk pembaca layar.
//  - Hover: sorot kolom bulan + tooltip; panah kiri/kanan di keyboard.
import { useId, useState } from 'react';
import { CHART_SERIES, formatPct, monthLabel } from '../utils/ketepatanDashboard';

const W = 840;
const H = 300;
const M = { top: 40, right: 12, bottom: 30, left: 44 };
const PLOT_W = W - M.left - M.right;
const PLOT_H = H - M.top - M.bottom;
const SERIES_COLOR = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)'];
const BAR_W = 15;
const BAR_GAP = 2;
const TICKS = [0, 25, 50, 75, 100];

/** Path batang dengan sudut atas membulat r, alas rata di baseline. */
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x} ${y + h} V${y + rr} Q${x} ${y} ${x + rr} ${y} H${x + w - rr} Q${x + w} ${y} ${x + w} ${y + rr} V${y + h} Z`;
}

function cellOf(row, key) {
  const c = row?.[key];
  if (row?.future || !c || !c.total) return null;
  return c;
}

function cellText(row, key) {
  if (row?.future) return '—';
  const c = cellOf(row, key);
  return c ? `${formatPct(c.percentage)} (${c.total} event)` : 'tanpa event';
}

function LegendSwatch({ color, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: color }} aria-hidden="true" />
      {label}
    </span>
  );
}

function KetepatanYearBarChart({ byMonth, selectedMonth }) {
  const uid = useId();
  const [hover, setHover] = useState(null);

  const count = byMonth.length;
  const step = PLOT_W / count;
  const cx = (i) => M.left + (i + 0.5) * step;
  const yOf = (v) => M.top + PLOT_H - (v / 100) * PLOT_H;
  const groupW = CHART_SERIES.length * BAR_W + (CHART_SERIES.length - 1) * BAR_GAP;
  const barX = (i, si) => cx(i) - groupW / 2 + si * (BAR_W + BAR_GAP);

  const hasAnyData = byMonth.some((row) => CHART_SERIES.some((s) => cellOf(row, s.key)));
  const selectedIndex = byMonth.findIndex((r) => r.month === selectedMonth);
  const hovered = hover !== null ? byMonth[hover] : null;

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setHover((h) => (h === null ? 0 : Math.min(count - 1, h + 1))); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setHover((h) => (h === null ? count - 1 : Math.max(0, h - 1))); }
    else if (e.key === 'Escape') setHover(null);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="Legend">
        {CHART_SERIES.map((s, i) => <LegendSwatch key={s.key} color={SERIES_COLOR[i]} label={s.label} />)}
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full select-none text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          role="group"
          aria-labelledby={`${uid}-t`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onBlur={() => setHover(null)}
          onMouseLeave={() => setHover(null)}
        >
          <title id={`${uid}-t`}>
            Ketepatan PM per bulan, tiga batang per bulan (Part, Monthly, Weekly). Gunakan panah kiri dan kanan untuk membaca tiap bulan.
          </title>

          {/* Bulan terpilih di-highlight tipis, bulan yang di-hover lebih tegas */}
          {selectedIndex >= 0 && (
            <rect x={M.left + selectedIndex * step + 2} y={M.top - 30} width={step - 4} height={PLOT_H + 30} rx={6} fill="var(--panel-2)" opacity={0.6} />
          )}
          {hover !== null && (
            <rect x={M.left + hover * step + 2} y={M.top - 30} width={step - 4} height={PLOT_H + 30} rx={6} fill="var(--panel-2)" />
          )}

          {/* Grid + label sumbu Y (persen) */}
          {TICKS.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + PLOT_W} y1={yOf(t)} y2={yOf(t)} stroke="var(--border-soft)" strokeWidth="1" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text x={M.left - 8} y={yOf(t)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill="currentColor" className="tabular-nums">{t}%</text>
            </g>
          ))}

          {!hasAnyData && (
            <text x={M.left + PLOT_W / 2} y={M.top + PLOT_H / 2} textAnchor="middle" fontSize="13" fill="currentColor">Belum ada event PM di periode ini</text>
          )}

          {byMonth.map((row, i) => (
            <g key={row.month}>
              {CHART_SERIES.map((s, si) => {
                const c = cellOf(row, s.key);
                if (!c) return null;
                const x = barX(i, si);
                const top = yOf(c.percentage);
                return (
                  <g key={s.key}>
                    <path d={barPath(x, top, BAR_W, M.top + PLOT_H - top)} fill={SERIES_COLOR[si]} />
                    {/* Label persen vertikal di atas batang supaya muat 3 batang per bulan */}
                    <text
                      transform={`translate(${x + BAR_W / 2 + 3.5} ${top - 5}) rotate(-90)`}
                      fontSize="10.5"
                      fill="var(--text)"
                      className="tabular-nums"
                    >
                      {formatPct(c.percentage)}
                    </text>
                  </g>
                );
              })}
              <text
                x={cx(i)}
                y={H - 9}
                textAnchor="middle"
                fontSize="12"
                fill="var(--text)"
                opacity={row.future ? 0.45 : 1}
                fontWeight={row.month === selectedMonth ? 700 : 400}
              >
                {monthLabel(row.month, 'name')}
              </text>
              <rect
                x={M.left + i * step}
                y={0}
                width={step}
                height={H}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseMove={() => setHover(i)}
              />
            </g>
          ))}
        </svg>

        {hovered && (
          <div
            role="status"
            className="pointer-events-none absolute top-1 z-10 w-56 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
            style={{
              left: `${(cx(hover) / W) * 100}%`,
              transform: hover >= count / 2 ? 'translateX(calc(-100% - 28px))' : 'translateX(28px)',
            }}
          >
            <div className="mb-1 font-semibold">{monthLabel(hovered.month)}{hovered.future ? ' (di luar periode)' : ''}</div>
            {CHART_SERIES.map((s, si) => (
              <div key={s.key} className="flex items-center justify-between gap-3 py-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: SERIES_COLOR[si] }} aria-hidden="true" />
                  {s.label}
                </span>
                <span className="tabular-nums">{cellText(hovered, s.key)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tabel untuk pembaca layar (angka tidak bergantung warna) */}
      <table className="sr-only">
        <caption>Ketepatan PM per bulan</caption>
        <thead>
          <tr><th scope="col">Bulan</th>{CHART_SERIES.map((s) => <th key={s.key} scope="col">{s.label}</th>)}</tr>
        </thead>
        <tbody>
          {byMonth.map((row) => (
            <tr key={row.month}>
              <th scope="row">{monthLabel(row.month)}</th>
              {CHART_SERIES.map((s) => <td key={s.key}>{cellText(row, s.key)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default KetepatanYearBarChart;
