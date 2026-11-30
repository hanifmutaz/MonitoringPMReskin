// src/pages/PmPartHistoryPage.jsx
// Reskin (checklist §3 item 5 "PM Part & PM Monthly/Weekly", batch susulan -
// menyusul PmLineHistoryPage.jsx yang jadi pattern acuan): `.form-select`/
// `.panel`/`.data-table`/`.error-state`/`.empty-state`/`.mono`/`.caption`/
// inline style lama dilepas total, diganti Tailwind + shadcn ui (Select).
// Data/logic (query, filter, pagination) TIDAK berubah sama sekali.
//
// Fase 1 polish (UI-CONSISTENCY-AUDIT.md):
// - A1/D3: kolom Tanggal sebelumnya render `{item.tgl_ganti}` MENTAH (ISO
//   string dari backend, mis. "2026-07-04T17:00:00.000Z"). Sekarang pakai
//   formatDate() -> "05 Jul 2026". Backend TIDAK diubah (ISO tetap format
//   transport yang benar) - ini murni presentational di FE.
// - A5: empty state "Belum ada riwayat penggantian." sebelumnya teks polos
//   di <div>. Sekarang pakai <EmptyState> primitive yang sudah dipakai di
//   seluruh app (icon + title), konsisten sama Dashboard/panel lain.
//
// Fase 2 polish (grup Monitoring, UI-CONSISTENCY-AUDIT.md §3):
// - Filter row (Select Line + Select Jenis) sebelumnya hand-rolled
//   `<div className="flex flex-wrap gap-2">`, beda dari FilterBar yang
//   dipakai PmPartMonitoringPage.jsx (`gap-3` + `items-center`). Sekarang
//   pakai <FilterBar> yang sama biar 1 bahasa layout filter se-grup
//   Monitoring. Nol behavior change - FilterBar cuma wrapper layout.
import { useState } from 'react';
import { Inbox, Pencil } from 'lucide-react';
import { usePageHeader } from '../contexts/PageHeaderContext';
import { usePmPartHistoryList, useUpdatePmPartHistory } from '../hooks/usePmPartHistory';
import { useLines } from '../hooks/useLines';
import LineCombobox from '../components/LineCombobox';
import ExportExcelButton from '../components/ExportExcelButton';
import { useRowSelection } from '../hooks/useRowSelection';
import { useBulkDeleteMutation } from '../hooks/useRecycleBin';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmDialogContext';
import { fetchPmPartHistoryList } from '../api/pmPartHistoryApi';
import Pagination from '../components/Pagination';
import OnTimeBadge from '../components/OnTimeBadge';
import BulkDeleteBar from '../components/BulkDeleteBar';
import SelectAllAcrossPagesBar from '../components/SelectAllAcrossPagesBar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { EmptyState } from '../components/ui/empty-state';
import { Button } from '../components/ui/button';
import HistoryEditModal from '../components/HistoryEditModal';
import { FilterBar } from '../components/data-display/FilterBar';
import { DateRangeFilter } from '../components/data-display/DateRangeFilter';
import { useJenisPenggantian } from '../hooks/useJenisPenggantian';
import { formatDate } from '../utils/formatDate';

const LIMIT = 20;

function PmPartHistoryPage() {
  const { filterOptions: jenisFilterOptions, labelOf: jenisLabel } = useJenisPenggantian();
  const [lineId, setLineId] = useState('all');
  const [jenis, setJenis] = useState('all');
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const [page, setPage] = useState(1);
  const [bulkError, setBulkError] = useState('');
  const [editing, setEditing] = useState(null);
  const confirm = useConfirm();

  usePageHeader({ title: 'History PM Part' });

  const { data: lines = [] } = useLines({ isActive: true });
  const params = {
    line_id: lineId === 'all' ? undefined : lineId,
    jenis: jenis === 'all' ? undefined : jenis,
    date_from: dateRange.from || undefined,
    date_to: dateRange.to || undefined,
    page,
    limit: LIMIT,
  };
  const { data, isLoading, isError } = usePmPartHistoryList(params);
  const pageIds = data?.items?.map((h) => h.id) ?? [];
  const selection = useRowSelection(pageIds);
  // Hapus massal = Recycle Bin engine, Admin-only di backend.
  const { isAdmin: canBulkDelete, hasPermission } = useAuth();
  // Edit Remark/PIC/Alasan Telat/Action Pencegahan: permission sama dengan input penggantian (pm_part.submit).
  const canEdit = hasPermission('pm_part.submit');
  const updateMutation = useUpdatePmPartHistory();
  // 'pm-part-history' - entity ini yang PALING KRITIS di antara 3 tabel
  // history: counter wear part dihitung LIVE dari MAX(tgl_ganti) tabel ini
  // (COUNTER_CTE di pmPartQueries.js, filter deleted_at IS NULL sudah
  // ditambahin di query-nya) - jadi hapus riwayat penggantian di sini bisa
  // langsung ngubah status "sudah waktunya ganti" part terkait. Wajar
  // dipakai buat testing (itu memang tujuannya), tapi Admin perlu ngerti
  // efek sampingnya - makanya dikasih peringatan eksplisit di confirm().
  const bulkDelete = useBulkDeleteMutation('pm-part-history');

  async function handleSelectAllMatching() {
    const all = await fetchPmPartHistoryList({ ...params, page: 1, limit: data.total });
    selection.selectIds(all.items.map((h) => h.id));
  }

  async function handleBulkDelete() {
    if (
      !(await confirm(
        `Hapus ${selection.selectedCount} riwayat penggantian part terpilih? Bisa direstore lewat Recycle Bin. PERHATIAN: counter wear part dihitung dari tanggal ganti terakhir di riwayat ini - menghapus riwayat bisa mengubah status "waktu ganti" part terkait.`
      ))
    )
      return;
    setBulkError('');
    try {
      await bulkDelete.mutateAsync(selection.selectedIds);
      selection.clear();
    } catch (err) {
      setBulkError(err.response?.data?.message || 'Gagal menghapus riwayat terpilih');
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        actions={
          <ExportExcelButton
            path="/pm-part-history/export"
            params={{ line_id: params.line_id, jenis: params.jenis, date_from: params.date_from, date_to: params.date_to }}
            fallbackName="history-pm-part.xlsx"
            disabled={data?.total === 0}
          />
        }
      >
        <LineCombobox
          value={lineId}
          onValueChange={(v) => {
            setLineId(v);
            setPage(1);
          }}
          lines={lines}
          allLabel="Semua Line"
          placeholder="Semua Line"
          className="w-[220px]"
          aria-label="Filter berdasarkan Line"
        />

        <Select
          value={jenis}
          onValueChange={(v) => {
            setJenis(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[180px]" aria-label="Filter berdasarkan Jenis">
            <SelectValue placeholder="Semua Jenis" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua Jenis</SelectItem>
            {jenisFilterOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <DateRangeFilter
          from={dateRange.from}
          to={dateRange.to}
          onChange={(range) => {
            setDateRange(range);
            setPage(1);
          }}
        />
      </FilterBar>

      <div className="rounded-xl border border-border bg-card p-4.5">
        {isError && (
          <div className="rounded-lg bg-[var(--danger-dim)] px-3 py-2 text-xs text-[var(--danger)]">
            Gagal memuat riwayat. Coba lagi.
          </div>
        )}

        {bulkError && (
          <div className="mb-3 rounded-lg bg-[var(--danger-dim)] px-3 py-2 text-xs text-[var(--danger)]">
            {bulkError}
          </div>
        )}

        {canBulkDelete && (

          <BulkDeleteBar
          count={selection.selectedCount}
          onDelete={handleBulkDelete}
          onClear={selection.clear}
          pending={bulkDelete.isPending}
          label="Riwayat"
        />

        )}

        {canBulkDelete && data && selection.allOnPageSelected && (
          <SelectAllAcrossPagesBar
            pageCount={pageIds.length}
            total={data.total}
            alreadySelectedAll={selection.selectedCount >= data.total}
            onSelectAll={handleSelectAllMatching}
          />
        )}

        {isLoading && !data && <div className="py-8 text-center text-sm text-[var(--text-faint)]">Memuat data...</div>}

        {data && data.items.length === 0 && (
          <EmptyState
            icon={Inbox}
            className="border-0 py-8"
            title="Belum ada riwayat penggantian"
            description="Riwayat penggantian part akan muncul di sini setelah ada input PM."
          />
        )}

        {data && data.items.length > 0 && (
          <>
            <div className="overflow-hidden rounded-xl border border-border">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-border">
                      {canBulkDelete && (
                        <th scope="col" className="w-[36px] px-2.5 py-2">
                          <input
                            type="checkbox"
                            checked={selection.allOnPageSelected}
                            ref={(el) => {
                              if (el) el.indeterminate = selection.someOnPageSelected && !selection.allOnPageSelected;
                            }}
                            onChange={selection.toggleAllOnPage}
                            aria-label="Pilih semua baris di halaman ini"
                            className="h-3.5 w-3.5 accent-[var(--accent)]"
                          />
                        </th>
                      )}
                      {['Tanggal', 'Line / Part', 'Shift', 'Counter', 'Jenis', 'PIC', 'Ketepatan', 'Alasan Telat', 'Action Pencegahan', 'Remark', 'Oleh', ...(canEdit ? ['Aksi'] : [])].map(
                        (h) => (
                          <th
                            key={h}
                            scope="col"
                            className="whitespace-nowrap px-2.5 py-2 text-left font-[var(--font-mono)] text-[11px] uppercase tracking-[0.5px] text-[var(--text-faint)]"
                          >
                            {h}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((item) => (
                      <tr key={item.id} className="border-b border-[var(--border-soft)] last:border-b-0 hover:bg-secondary">
                        {canBulkDelete && (
                          <td className="px-2.5 py-2.5">
                            <input
                              type="checkbox"
                              checked={selection.isSelected(item.id)}
                              onChange={() => selection.toggle(item.id)}
                              aria-label={`Pilih riwayat ${item.line_name} - ${item.part_name}`}
                              className="h-3.5 w-3.5 accent-[var(--accent)]"
                            />
                          </td>
                        )}
                        <td className="px-2.5 py-2.5 font-[var(--font-mono)] text-[13px]">{formatDate(item.tgl_ganti)}</td>
                        <td className="px-2.5 py-2.5">
                          <div className="font-[var(--font-mono)] text-[13px]">{item.line_name}</div>
                          <div className="text-xs text-[var(--text-dim)]">
                            {item.part_name} ({item.drawing_no} / {item.jig_name})
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 font-[var(--font-mono)] text-[13px]">{item.shift || '-'}</td>
                        <td className="px-2.5 py-2.5 font-[var(--font-mono)] text-[13px]">
                          {Number(item.counter_saat_diganti).toLocaleString('id-ID')}
                        </td>
                        <td className="px-2.5 py-2.5 text-[13px]">{jenisLabel(item.jenis_penggantian)}</td>
                        <td className="px-2.5 py-2.5 text-[13px]">{item.pic_name || '-'}</td>
                        <td className="px-2.5 py-2.5">
                          <OnTimeBadge onTime={item.on_time} />
                        </td>
                        <td className="max-w-[200px] px-2.5 py-2.5 text-xs text-[var(--text-dim)]">{item.alasan_telat || '-'}</td>
                        <td className="max-w-[200px] px-2.5 py-2.5 text-xs text-[var(--text-dim)]">
                          {item.action_pencegahan ||
                            (item.on_time === false ? <span className="font-semibold text-warn">Belum diisi</span> : '-')}
                        </td>
                        <td className="max-w-[200px] px-2.5 py-2.5 text-xs text-[var(--text-dim)]">
                          {item.remark || <span className="font-semibold text-warn">Belum diisi</span>}
                        </td>
                        <td className="px-2.5 py-2.5 text-xs text-[var(--text-dim)]">{item.user_full_name}</td>
                        {canEdit && (
                          <td className="px-2.5 py-2.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setEditing(item)}
                              aria-label={`Edit riwayat ${item.line_name} - ${item.part_name}`}
                            >
                              <Pencil size={13} />
                              Edit
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <Pagination page={data.page} limit={data.limit} total={data.total} onPageChange={setPage} />
          </>
        )}
      </div>

      {editing && (
        <HistoryEditModal
          title="Edit Riwayat Penggantian Part"
          subtitle={`${formatDate(editing.tgl_ganti)} · ${editing.line_name} · ${editing.part_name} (${editing.drawing_no})`}
          remarkField="remark"
          remarkLabel="Remark"
          item={editing}
          mutation={updateMutation}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

export default PmPartHistoryPage;

