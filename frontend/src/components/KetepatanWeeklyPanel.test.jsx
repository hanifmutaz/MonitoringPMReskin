// @vitest-environment jsdom
import { describe, test, expect, afterEach, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const hook = vi.fn();
vi.mock('../hooks/useDashboardExtras', () => ({ useDashboardKetepatanWeekly: (...a) => hook(...a) }));

import KetepatanWeeklyPanel from './KetepatanWeeklyPanel.jsx';

const wk = (index, from, to, total, onTime, future = false) => ({
  index, from, to, future, weekly: { total, on_time_count: onTime, percentage: total ? Math.round((onTime / total) * 1000) / 10 : null },
});
const DATA = {
  month: '2026-11', current_month: '2026-11', before_start: false,
  by_week: [wk(1, '2026-11-01', '2026-11-01', 2, 2), wk(2, '2026-11-02', '2026-11-08', 10, 9), wk(3, '2026-11-09', '2026-11-15', 0, 0, true)],
};

beforeEach(() => hook.mockReset());
afterEach(cleanup);

describe('KetepatanWeeklyPanel', () => {
  test('menampilkan judul bulan, filter ringkas, dan minggu yang sudah berjalan saja (future disembunyikan)', () => {
    hook.mockReturnValue({ data: DATA, isError: false, isPlaceholderData: false, refetch: vi.fn() });
    render(<KetepatanWeeklyPanel currentMonth="2026-11" />);
    expect(screen.getByRole('heading', { name: 'Ketepatan PM Weekly per Minggu (November 2026)' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Pilih bulan breakdown mingguan' }).value).toBe('2026-11');
    expect(screen.getByText('Minggu 1', { selector: 'text' })).toBeTruthy();
    expect(screen.getByText('Minggu 2', { selector: 'text' })).toBeTruthy();
    expect(screen.queryByText('Minggu 3')).toBeNull(); // future: tidak di grafik maupun tabel
    expect(hook).toHaveBeenLastCalledWith(undefined); // bulan berjalan = tanpa param month (auto-refresh)
  });

  test('ganti bulan lewat dropdown meminta data bulan itu; panah berikutnya mati di bulan berjalan; pilih bulan ini kembali ke undefined', () => {
    hook.mockReturnValue({ data: DATA, isError: false, isPlaceholderData: false, refetch: vi.fn() });
    render(<KetepatanWeeklyPanel currentMonth="2026-11" />);
    expect(screen.getByRole('button', { name: 'Bulan berikutnya' }).disabled).toBe(true);

    fireEvent.change(screen.getByRole('combobox', { name: 'Pilih bulan breakdown mingguan' }), { target: { value: '2026-10' } });
    expect(hook).toHaveBeenLastCalledWith('2026-10');
    expect(screen.getByRole('button', { name: 'Bulan berikutnya' }).disabled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Bulan sebelumnya' }));
    expect(hook).toHaveBeenLastCalledWith('2026-09');

    fireEvent.change(screen.getByRole('combobox', { name: 'Pilih bulan breakdown mingguan' }), { target: { value: '2026-11' } });
    expect(hook).toHaveBeenLastCalledWith(undefined);
  });

  test('gagal memuat: pesan + tombol Coba Lagi, filter tetap ada; loading: skeleton', () => {
    const refetch = vi.fn();
    hook.mockReturnValue({ data: undefined, isError: true, isPlaceholderData: false, refetch });
    const { unmount } = render(<KetepatanWeeklyPanel currentMonth="2026-11" />);
    expect(screen.getByText('Gagal memuat breakdown mingguan')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Pilih bulan breakdown mingguan' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Coba Lagi' }));
    expect(refetch).toHaveBeenCalled();
    unmount();

    hook.mockReturnValue({ data: undefined, isError: false, isPlaceholderData: false, refetch });
    render(<KetepatanWeeklyPanel currentMonth="2026-11" />);
    expect(screen.queryByText('Gagal memuat breakdown mingguan')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Pilih bulan breakdown mingguan' })).toBeTruthy();
  });
});
