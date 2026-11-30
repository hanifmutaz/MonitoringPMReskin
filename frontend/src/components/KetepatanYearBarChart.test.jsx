// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import KetepatanYearBarChart from './KetepatanYearBarChart.jsx';

afterEach(cleanup);

const cell = (percentage, total) => ({ percentage, total, on_time_count: total ? Math.round((total * (percentage ?? 0)) / 100) : 0 });
const EMPTY = cell(null, 0);

// Jan-Des 2026, dilihat dari Maret: Jan-Mar punya data, Apr-Des di luar periode (future).
function makeByMonth({ withData = true } = {}) {
  return Array.from({ length: 12 }, (_, i) => {
    const month = `2026-${String(i + 1).padStart(2, '0')}`;
    const future = i > 2;
    if (!withData || future) return { month, future, part: EMPTY, monthly: EMPTY, weekly: EMPTY };
    return {
      month,
      future,
      part: cell(100, 2),
      monthly: i === 1 ? EMPTY : cell(i === 0 ? 100 : 80, 4), // Februari: Monthly tanpa event -> tanpa batang
      weekly: cell(95.5, 20),
    };
  });
}

const barPaths = (container) => [...container.querySelectorAll('path')].filter((p) => p.getAttribute('fill')?.startsWith('var(--chart-'));

describe('KetepatanYearBarChart', () => {
  test('legend 3 seri ada, batang hanya untuk bulan yang punya event (3+2+3 = 8 batang)', () => {
    const { container } = render(<KetepatanYearBarChart byMonth={makeByMonth()} selectedMonth="2026-03" />);
    expect(screen.getAllByText('PM Part').length).toBeGreaterThan(0);
    expect(screen.getAllByText('PM Monthly').length).toBeGreaterThan(0);
    expect(screen.getAllByText('PM Weekly').length).toBeGreaterThan(0);
    // Jan 3, Feb 2 (Monthly kosong), Mar 3; Apr-Des di luar periode
    expect(barPaths(container)).toHaveLength(8);
  });

  test('label persen tampil di atas batang', () => {
    render(<KetepatanYearBarChart byMonth={makeByMonth()} selectedMonth="2026-03" />);
    expect(screen.getAllByText('95.5%', { selector: 'text' })).toHaveLength(3); // Weekly Jan-Mar
    expect(screen.getAllByText('80%', { selector: 'text' })).toHaveLength(1); // Monthly Maret
    expect(screen.getAllByText('100%', { selector: 'text' }).length).toBeGreaterThanOrEqual(4);
  });

  test('label sumbu X memuat 12 bulan Jan-Des', () => {
    render(<KetepatanYearBarChart byMonth={makeByMonth()} selectedMonth="2026-03" />);
    ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'].forEach((m) => {
      expect(screen.getAllByText(m, { selector: 'text' })).toHaveLength(1);
    });
  });

  test('keyboard: panah kanan memunculkan tooltip, bulan tanpa event ditulis "tanpa event"', () => {
    const { container } = render(<KetepatanYearBarChart byMonth={makeByMonth()} selectedMonth="2026-03" />);
    const svg = container.querySelector('svg[role="group"]');
    fireEvent.keyDown(svg, { key: 'ArrowRight' });
    expect(screen.getByRole('status').textContent).toContain('Januari 2026');
    fireEvent.keyDown(svg, { key: 'ArrowRight' });
    expect(screen.getByRole('status').textContent).toContain('Februari 2026');
    expect(screen.getByRole('status').textContent).toContain('tanpa event');
    fireEvent.keyDown(svg, { key: 'Escape' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('tanpa data sama sekali: pesan kosong, tidak ada batang, tidak crash', () => {
    const { container } = render(<KetepatanYearBarChart byMonth={makeByMonth({ withData: false })} selectedMonth="2026-03" />);
    expect(screen.getByText('Belum ada event PM di periode ini')).toBeTruthy();
    expect(barPaths(container)).toHaveLength(0);
  });
});
