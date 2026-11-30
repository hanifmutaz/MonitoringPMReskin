// src/components/KetepatanBarChart.jsx
//
// Ketepatan PM sebagai grouped bar chart (pengganti kartu KPI persentase di Dashboard Management).
// Pola "plan vs actual": per jenis PM ada 2 batang berdampingan
//   - Total event   (batang terang)  = PM yang dinilai di periode itu
//   - Tepat waktu   (batang gelap)   = PM yang tepat waktu
// Selisih tinggi kedua batang = PM telat, dan persentase ketepatan tampil di atas grup.
//
// SVG manual (repo tidak punya library chart), aturan yang diikuti sama dengan KetepatanYearChart:
//  - satu sumbu Y (jumlah event), grid recessive, batang tipis dengan ujung data membulat 4px
//  - identitas seri tidak cuma warna: legend selalu ada + label teks persentase/telat di atas grup
//  - teks pakai token teks; tooltip per grup (hover/focus), tabel tersembunyi untuk pembaca layar
import { useId, useState } from 'react';
import { formatPct } from '../utils/ketepatanDashboard';

const W = 460;
const H = 250;
const M = { top: 40, right: 12, bottom: 30, left: 40 };
const PLOT_W = W - M.left - M.right;
const PLOT_H = H - M.top - M.bottom;
const DEFAULT_BAR_W = 30;
const BAR_GAP = 2; // jarak permukaan antar batang bersebelahan
const COLOR_TOTAL = 'color-mix(in srgb, var(--accent) 32%, var(--panel))';
const COLOR_ONTIME = 'var(--accent)';

/** Ticks "rapi" untuk jumlah event: 0..max dengan 3-5 langkah bilangan bulat. */
export function countTicks(maxValue) {
  if (!maxValue || maxValue <= 0) return [0, 1];
  const rough = maxValue / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough));
  const top = Math.ceil(maxValue / step) * step;
  const ticks = [];
  for (let t = 0; t <= top + 1e-9; t += step) ticks.push(Math.round(t * 10) / 10);
  return ticks;
}

/** Path batang dengan sudut atas membulat r, alas rata di baseline. */
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x} ${y + h} V${y + rr} Q${x} ${y} ${x + rr} ${y} H${x + w - rr} Q${x + w} ${y} ${x + w} ${y + rr} V${y + h} Z`;
}

function LegendSwatch({ color, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: color }} aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * @param {object} props
 * @param {string} props.title
 * @param {{key:string,label:string,caption:string,cell:{percentage:number|null,total:number,on_time_count:number}}[]} props.rows
 * @param {boolean} [props.beforeStart] periode di luar batas awal hitung ketepatan
 * @param {React.ReactNode} [props.titleAction] kontrol kecil di samping judul (mis. filter bulan)
 * @param {number} [props.barWidth] lebar tiap batang (px di viewBox); kecilkan kalau grupnya banyak (mis. 6 minggu)
 */
function KetepatanBarChart({ title, rows, beforeStart = false, barWidth = DEFAULT_BAR_W, titleAction = null }) {
  const BAR_W = barWidth;
  const uid = useId();
  const [hover, setHover] = useState(null);

  const data = rows.map((r) => {
    const total = beforeStart ? 0 : Number(r.cell?.total) || 0;
    const onTime = beforeStart ? 0 : Math.min(total, Number(r.cell?.on_time_count) || 0);
    return { ...r, total, onTime, late: total - onTime, pct: total ? r.cell.percentage : null };
  });
  const sumTotal = data.reduce((a, d) => a + d.total, 0);
  const sumOnTime = data.reduce((a, d) => a + d.onTime, 0);
  const ticks = countTicks(Math.max(0, ...data.map((d) => d.total)));
  const yMax = ticks[ticks.length - 1];
  const yOf = (v) => M.top + PLOT_H - (v / yMax) * PLOT_H;
  const step = PLOT_W / data.length;
  const cx = (i) => M.left + (i + 0.5) * step;

  let subtitle;
  if (beforeStart) subtitle = 'Di luar periode hitung (sebelum tanggal mulai ketepatan)';
  else if (sumTotal === 0) subtitle = 'Belum ada event PM di periode ini';
  else subtitle = `${sumTotal.toLocaleString('id-ID')} event · ${sumOnTime.toLocaleString('id-ID')} tepat waktu · ${(sumTotal - sumOnTime).toLocaleString('id-ID')} telat`;

  const hovered = hover !== null ? data[hover] : null;

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setHover((h) => (h === null ? 0 : Math.min(data.length - 1, h + 1))); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setHover((h) => (h === null ? data.length - 1 : Math.max(0, h - 1))); }
    else if (e.key === 'Escape') setHover(null);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h3 className="font-[var(--font-display)] text-[15px] font-semibold">{title}</h3>
            {titleAction}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1" aria-label="Legend">
          <LegendSwatch color={COLOR_TOTAL} label="Total event" />
          <LegendSwatch color={COLOR_ONTIME} label="Tepat waktu" />
        </div>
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
          <title id={`${uid}-t`}>{`${title}. ${subtitle}. Gunakan panah kiri dan kanan untuk membaca tiap jenis PM.`}</title>

          {hover !== null && (
            <rect x={M.left + hover * step + 4} y={M.top - 34} width={step - 8} height={PLOT_H + 34} rx={6} fill="var(--panel-2)" />
          )}

          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + PLOT_W} y1={yOf(t)} y2={yOf(t)} stroke="var(--border-soft)" strokeWidth="1" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text x={M.left - 8} y={yOf(t)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill="currentColor" className="tabular-nums">
                {t.toLocaleString('id-ID')}
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const xTotal = cx(i) - BAR_W - BAR_GAP / 2;
            const xOnTime = cx(i) + BAR_GAP / 2;
            const topY = yOf(d.total);
            return (
              <g key={d.key}>
                <path d={barPath(xTotal, topY, BAR_W, M.top + PLOT_H - topY)} fill={COLOR_TOTAL} />
                <path d={barPath(xOnTime, yOf(d.onTime), BAR_W, M.top + PLOT_H - yOf(d.onTime))} fill={COLOR_ONTIME} />
                {/* Label grup: persentase (+ jumlah telat kalau ada) */}
                <text x={cx(i)} y={Math.min(topY, M.top + PLOT_H) - 20} textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--text)" className="tabular-nums">
                  {d.pct === null ? '—' : formatPct(d.pct)}
                </text>
                <text x={cx(i)} y={Math.min(topY, M.top + PLOT_H) - 7} textAnchor="middle" fontSize="10.5" fill={d.late > 0 ? 'var(--danger)' : 'currentColor'}>
                  {d.total === 0 ? 'tanpa event' : d.late > 0 ? `${d.late} telat` : 'semua tepat'}
                </text>
                <text x={cx(i)} y={H - 9} textAnchor="middle" fontSize="12" fill="var(--text)">{d.label}</text>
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
            );
          })}
        </svg>

        {hovered && (
          <div
            role="status"
            className="pointer-events-none absolute top-1 z-10 w-56 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
            style={{
              left: `${(cx(hover) / W) * 100}%`,
              transform: hover >= data.length / 2 ? 'translateX(calc(-100% - 40px))' : 'translateX(40px)',
            }}
          >
            <div className="mb-1 font-semibold">{hovered.label}</div>
            <div className="flex justify-between gap-3 py-0.5"><span>Ketepatan</span><span className="font-semibold tabular-nums">{hovered.pct === null ? '—' : formatPct(hovered.pct)}</span></div>
            <div className="flex justify-between gap-3 py-0.5"><span>Total event</span><span className="tabular-nums">{hovered.total}</span></div>
            <div className="flex justify-between gap-3 py-0.5"><span>Tepat waktu</span><span className="tabular-nums">{hovered.onTime}</span></div>
            <div className="flex justify-between gap-3 py-0.5"><span>Telat</span><span className="tabular-nums">{hovered.late}</span></div>
            <div className="mt-1 border-t border-border pt-1 text-[11px] text-muted-foreground">{hovered.caption}</div>
          </div>
        )}
      </div>

      {/* Tabel untuk pembaca layar (identitas & angka tidak bergantung warna) */}
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr><th scope="col">Jenis PM</th><th scope="col">Ketepatan</th><th scope="col">Total event</th><th scope="col">Tepat waktu</th><th scope="col">Telat</th></tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.label}</th>
              <td>{d.pct === null ? '—' : formatPct(d.pct)}</td>
              <td>{d.total}</td>
              <td>{d.onTime}</td>
              <td>{d.late}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default KetepatanBarChart;
