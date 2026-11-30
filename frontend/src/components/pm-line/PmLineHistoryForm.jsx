// src/components/pm-line/PmLineHistoryForm.jsx
// Moved from flat components/ (docs/frontend/MIGRATION-PLAN.md Phase 8,
// domain/pm-line/ extraction - single consumer of this component across
// all three PmLine*Page files, same precondition Phase 7 checked before
// moving pm-part components). Only import paths changed (one level
// deeper); markup/logic untouched.
//
// Reskin (checklist §3 item 6 "PM pages", batch 2/N): `.panel`/
// `.panel-header`/`.panel-title`/`.form-label`/`.form-select`/`.form-input`/
// `.error-state`/`.caption`/`.btn`/inline style lama dilepas total, diganti
// Tailwind + shadcn ui (Select/Input/Textarea/Label/Button). Dua mode
// render TETAP SAMA: dipanggil bare di dalam Modal (isPrefilled=true, dari
// PmLineStatusPage - Modal/DialogContent udah kasih padding sendiri) VS
// dipanggil standalone di PmLineHistoryPage (isPrefilled=false, butuh
// panel-nya sendiri: rounded-xl border-border bg-card p-4.5, ngikutin
// pola Master Data/Dashboard). Logic create/preset/reset-hint TIDAK
// berubah sama sekali.
//
// polish: A2/D1 (rounded-xl) - radius panel standalone naik dari
// rounded-lg. Lihat docs/frontend/UI-CONSISTENCY-AUDIT.md A2.
import { useState } from 'react';
import { useLines } from '../../hooks/useLines';
import LineCombobox from '../LineCombobox';
import { useCreatePmLineHistory } from '../../hooks/usePmLineHistory';
import { usePmLineStatus } from '../../hooks/usePmLineStatus';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { todayString as todayStr } from '../../utils/todayString';

const emptyForm = {
  line_id: '',
  jenis_pm: 'MONTHLY',
  tgl_input: todayStr(),
  pic_name: '',
  keterangan: '',
  alasan_telat: '',
  action_pencegahan: '',
};

// presetLine datang dari baris Monitoring yang diklik ("Input Monthly" /
// "Input Weekly" di baris Line tersebut) supaya operator ga perlu nyari
// ulang Line yang barusan dia liat statusnya.
function buildInitialForm(presetLine, presetJenisPm) {
  if (!presetLine) return emptyForm;
  return {
    ...emptyForm,
    line_id: String(presetLine.line_id ?? ''),
    jenis_pm: presetJenisPm || 'MONTHLY',
  };
}

// `standalone` (BUKAN `isPrefilled`) yang nentuin form nampilin heading +
// panel bordernya sendiri. FIX BUG: sebelumnya dipakai `isPrefilled`
// (Boolean(presetLine)) buat ini - kebetulan sama nilainya di 2 dari 3
// pemanggil (History page: gak ada preset = butuh panel sendiri; Modal per-
// baris Monitoring: ada preset = jangan). Tapi pemanggil ke-3 (tombol
// toolbar "+ Input PM" tanpa preset di PmLineStatusPage) juga masuk Modal,
// jadi ikut kena `isPrefilled=false` -> form render heading+panel bordernya
// SENDIRI di DALAM <Modal> yang udah py sendiri -> heading dobel & box
// ketumpuk (dilaporkan user - ss "Input PM Monthly/Weekly" nongol 2x).
// `isPrefilled` sekarang cuma dipakai buat disable Select Line/Jenis PM
// (concern yang beda - preset ada isinya atau kosong), TIDAK lagi
// nentuin chrome. Kedua concern kebetulan sama-sama TRUE di modal per-
// baris, makanya sebelumnya kepakein 1 variable buat 2 hal.
function PmLineHistoryForm({ onSuccess, onCancel, presetLine, presetJenisPm, standalone = false }) {
  const [form, setForm] = useState(() => buildInitialForm(presetLine, presetJenisPm));
  const [errors, setErrors] = useState({});
  const isPrefilled = Boolean(presetLine);

  const { data: lines = [] } = useLines({ isActive: true });
  const createMutation = useCreatePmLineHistory();

  // KPI Ketepatan harus real: tanggal PM DIISI SISTEM (hari ini, WIB, di
  // backend) dan tidak bisa diubah operator. Pengecualian: PM PERTAMA untuk
  // jenis ini (Tgl PM Terakhir Line itu masih kosong) - baru di kasus itu
  // field tanggal muncul supaya operator bisa isi tanggal PM aslinya.
  const { data: statusRows } = usePmLineStatus();
  const selectedStatus = statusRows?.find((r) => String(r.line_id) === String(form.line_id));
  const lastDateField = form.jenis_pm === 'WEEKLY' ? 'tgl_pm_weekly_terakhir' : 'tgl_pm_monthly_terakhir';
  const isFirstPm = Boolean(form.line_id) && Boolean(selectedStatus) && !selectedStatus[lastDateField];

  // PM yang disubmit saat siklusnya sudah OVERDUE dinilai TELAT -> operator wajib
  // menuliskan alasan keterlambatan. Status OVERDUE dihitung dengan aturan yang sama
  // dengan penilaian ketepatan di backend (termasuk toleransi jam batas), jadi field
  // muncul tepat saat dibutuhkan. Kalau backend ternyata menilai telat (mis. status
  // basi), error alasan_telat dari server juga memunculkan field ini.
  const statusKey = form.jenis_pm === 'WEEKLY' ? 'status_weekly' : 'status_monthly';
  const sisaKey = form.jenis_pm === 'WEEKLY' ? 'sisa_hari_weekly' : 'sisa_hari_monthly';
  const isLate = Boolean(selectedStatus) && selectedStatus[statusKey] === 'OVERDUE' && !isFirstPm;
  const lateDays = isLate && typeof selectedStatus[sisaKey] === 'number' ? Math.abs(selectedStatus[sisaKey]) : null;
  const showAlasanTelat = isLate || Boolean(errors.alasan_telat) || Boolean(errors.action_pencegahan);

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});

    if (!form.line_id) {
      setErrors({ line_id: 'Pilih Line terlebih dahulu' });
      return;
    }

    try {
      await createMutation.mutateAsync({
        line_id: Number(form.line_id),
        jenis_pm: form.jenis_pm,
        // Hanya dikirim untuk PM pertama; selain itu backend pakai tanggal server.
        ...(isFirstPm ? { tgl_input: form.tgl_input } : {}),
        pic_name: form.pic_name,
        keterangan: form.keterangan.trim(),
        ...(showAlasanTelat ? { alasan_telat: form.alasan_telat, action_pencegahan: form.action_pencegahan } : {}),
      });
      setForm(buildInitialForm(presetLine, presetJenisPm));
      onSuccess?.();
    } catch (err) {
      setErrors(err.response?.data?.errors || { _general: err.response?.data?.message || 'Gagal menyimpan' });
    }
  }

  return (
    <form onSubmit={handleSubmit} className={standalone ? 'rounded-xl border border-border bg-card p-4.5' : undefined}>
      {standalone && (
        <div className="mb-4">
          <h2 className="m-0 font-[var(--font-display)] text-[15px] font-semibold">Input PM Monthly / Weekly</h2>
        </div>
      )}

      <ResetHint jenisPm={form.jenis_pm} />

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <Label className="mb-2.5">Line</Label>
          <LineCombobox value={form.line_id} onValueChange={(v) => update('line_id', v)} disabled={isPrefilled} lines={lines} placeholder="Pilih Line" aria-label="Pilih Line" />
          {errors.line_id && <p className="mt-1 text-[11px] text-[var(--danger)]">{errors.line_id}</p>}
        </div>

        <div>
          <Label className="mb-2.5">Jenis PM</Label>
          <Select value={form.jenis_pm} onValueChange={(v) => update('jenis_pm', v)} disabled={isPrefilled}>
            <SelectTrigger aria-label="Pilih Jenis PM">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="MONTHLY">Monthly</SelectItem>
              <SelectItem value="WEEKLY">Weekly</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isFirstPm ? (
          <div>
            <Label className="mb-2.5">Tanggal PM Pertama</Label>
            <Input
              type="date"
              value={form.tgl_input}
              max={todayStr()}
              onChange={(e) => update('tgl_input', e.target.value)}
              required
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Line ini belum pernah di-PM {form.jenis_pm === 'WEEKLY' ? 'Weekly' : 'Monthly'}, jadi tanggal boleh diisi
              manual (hanya sekali ini).
            </p>
            {errors.tgl_input && <p className="mt-1 text-[11px] text-[var(--danger)]">{errors.tgl_input}</p>}
          </div>
        ) : (
          <div>
            <Label className="mb-2.5">Tanggal &amp; Waktu</Label>
            <Input value="Otomatis dari sistem (saat disimpan)" disabled readOnly aria-label="Tanggal dan waktu diisi sistem" />
            {errors.tgl_input && <p className="mt-1 text-[11px] text-[var(--danger)]">{errors.tgl_input}</p>}
          </div>
        )}

        <div>
          <Label className="mb-2.5">PIC</Label>
          <Input
            value={form.pic_name}
            onChange={(e) => update('pic_name', e.target.value)}
            placeholder="Nama yang mengerjakan"
            required
          />
          {errors.pic_name && <p className="mt-1 text-[11px] text-[var(--danger)]">{errors.pic_name}</p>}
        </div>

        {showAlasanTelat && (
          <div className="sm:col-span-2">
            <div className="mb-2 rounded-lg border border-danger/30 bg-[var(--danger-dim)] px-3 py-2 text-xs text-[var(--danger)]">
              PM {form.jenis_pm === 'WEEKLY' ? 'Weekly' : 'Monthly'} Line ini sudah{' '}
              <strong>terlambat{lateDays ? ` ${lateDays.toLocaleString('id-ID')} hari` : ''}</strong>. Tulis alasan
              keterlambatannya dan action supaya tidak terulang.
            </div>
            <Label className="mb-2.5">Alasan Keterlambatan</Label>
            <Textarea
              className="min-h-[60px]"
              value={form.alasan_telat}
              onChange={(e) => update('alasan_telat', e.target.value)}
              placeholder="Contoh: Line running terus tanpa jeda, tidak ada waktu untuk PM"
              minLength={5}
              maxLength={500}
              required
              aria-label="Alasan keterlambatan PM"
            />
            {errors.alasan_telat && <p className="mt-1 text-[11px] text-[var(--danger)]">{errors.alasan_telat}</p>}

            <Label className="mb-2.5 mt-4">Action Pencegahan (agar tidak terulang)</Label>
            <Textarea
              className="min-h-[60px]"
              value={form.action_pencegahan}
              onChange={(e) => update('action_pencegahan', e.target.value)}
              placeholder="Contoh: Jadwalkan PM saat ganti model / minta slot stop line ke PPIC H-2"
              minLength={5}
              maxLength={500}
              required
              aria-label="Action pencegahan agar keterlambatan PM tidak terulang"
            />
            {errors.action_pencegahan && <p className="mt-1 text-[11px] text-[var(--danger)]">{errors.action_pencegahan}</p>}
          </div>
        )}

        <div className="sm:col-span-2">
          <Label className="mb-2.5">
            Keterangan <span className="text-[var(--danger)]">*</span>
          </Label>
          <Textarea
            className="min-h-[60px]"
            value={form.keterangan}
            onChange={(e) => update('keterangan', e.target.value)}
            maxLength={500}
            required
            placeholder="Contoh: Cek oli, kencangkan baut, bersihkan filter"
            aria-label="Keterangan PM"
          />
          {errors.keterangan && <p className="mt-1 text-[11px] text-[var(--danger)]">{errors.keterangan}</p>}
        </div>
      </div>

      {errors._general && (
        <div className="mt-3 rounded-lg bg-[var(--danger-dim)] px-3 py-2 text-xs text-[var(--danger)]">
          {errors._general}
        </div>
      )}

      <div className="mt-4 flex gap-2.5">
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? 'Menyimpan...' : 'Simpan'}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={createMutation.isPending}>
            Batal
          </Button>
        )}
      </div>
    </form>
  );
}

// Hint kecil di dalam form, ngejelasin efek reset sebelum submit (UI Spec §4.10 - versi ringkas di dalam form)
function ResetHint({ jenisPm }) {
  if (jenisPm !== 'MONTHLY') {
    return (
      <div className="py-2 text-xs text-muted-foreground">
        Submit <strong className="text-foreground">Weekly</strong> cuma reset Tgl PM Weekly Terakhir untuk Line ini.
      </div>
    );
  }
  return (
    <div className="py-2 text-xs text-muted-foreground">
      Submit <strong className="text-foreground">Monthly</strong> reset Tgl PM Monthly Terakhir. Tgl PM Weekly
      Terakhir ikut ke-reset kalau Line ini pakai auto-reset (cek override per-Line di Master Data, atau default
      global di Settings).
    </div>
  );
}

export default PmLineHistoryForm;
