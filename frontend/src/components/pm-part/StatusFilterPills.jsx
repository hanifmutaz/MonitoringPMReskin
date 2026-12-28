// src/components/pm-part/StatusFilterPills.jsx
// Relocated from components/StatusFilterPills.jsx (docs/frontend/
// MIGRATION-PLAN.md Phase 7 - domain/pm-part/ extraction, following the
// components/masterdata/ precedent). Only used by PmPartMonitoringPage -
// PM-Part-specific despite the generic-sounding name (options are the PM
// status enum, not a reusable filter-pill primitive). Props/logic/markup
// unchanged, only the file's location and import depth change.
//
// Reskin (checklist §3 item 6 "PM pages", batch 1/N - shared component
// duluan karena dipakai di banyak PM page): `.btn` + inline style lama
// dilepas total, diganti Tailwind - visual & pola className PERSIS
// NGIKUTIN filter pill Aktif/Nonaktif di LinesTab.jsx/SuppliersTab.jsx
// (termasuk fix cursor-pointer yang sempet ketinggalan di situ), BUKAN
// gaya baru. Props (value, onChange) & daftar opsi TIDAK berubah.
import { cn } from '../../lib/utils';

const OPTIONS = [
  { value: '', label: 'Semua' },
  { value: 'OK', label: 'Normal', dotClass: 'bg-ok' },
  { value: 'MONITOR', label: 'Monitor', dotClass: 'bg-monitor' },
  { value: 'PM_SO', label: 'PM SO', dotClass: 'bg-so' },
  { value: 'PM_DUE', label: 'PM Due', dotClass: 'bg-danger' },
];

function StatusFilterPills({ value, onChange }) {
  return (
    <div className="flex gap-2">
      {OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value || 'ALL'}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              'flex cursor-pointer items-center gap-1.5 rounded-md border px-3.5 py-1.5 text-xs font-medium transition-colors',
              active
                ? 'border-primary bg-[var(--accent-dim)] text-primary'
                : 'border-border bg-[var(--panel-2)] text-[var(--text-dim)] hover:bg-secondary'
            )}
          >
            {opt.dotClass && <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', opt.dotClass)} />}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export default StatusFilterPills;
 