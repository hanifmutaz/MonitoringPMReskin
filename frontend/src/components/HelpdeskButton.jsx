import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleHelp } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { addTicketComment, confirmTicket, createTicket, getHelpdeskStatus, getMyTickets } from '../api/helpdeskApi';
import { compressImage } from '../utils/compressImage';
import Modal from './Modal';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';

const errorText = (error) =>
  error.response?.status < 500 ? error.response.data.message : 'Helpdesk sedang tidak bisa dihubungi. Coba lagi.';

function NewTicket({ onCreated }) {
  const { pathname } = useLocation();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const create = useMutation({
    mutationFn: async () =>
      createTicket({ title, description, page: pathname, image: file ? await compressImage(file) : undefined }),
    onSuccess: onCreated,
  });

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <Input aria-label="Judul" placeholder="Judul masalah" maxLength={120} required value={title} onChange={(e) => setTitle(e.target.value)} />
      <Textarea aria-label="Deskripsi" placeholder="Apa yang terjadi?" rows={5} maxLength={3500} required value={description} onChange={(e) => setDescription(e.target.value)} />
      <label className="text-sm text-muted-foreground">
        Screenshot (opsional)
        <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block w-full" onChange={(e) => setFile(e.target.files[0] || null)} />
      </label>
      {create.isError && <p role="alert" className="text-sm text-destructive">{errorText(create.error)}</p>}
      <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Mengirim...' : 'Kirim tiket'}</Button>
    </form>
  );
}

function Ticket({ ticket, onChanged }) {
  const [text, setText] = useState('');
  const comment = useMutation({
    mutationFn: () => addTicketComment(ticket.id, text),
    onSuccess: () => {
      setText('');
      onChanged();
    },
  });
  const confirm = useMutation({ mutationFn: (status) => confirmTicket(ticket.id, status), onSuccess: onChanged });
  const error = comment.error || confirm.error;

  return (
    <details className="rounded-md border border-border p-3">
      <summary className="cursor-pointer text-sm">
        <strong>{ticket.id}</strong> {ticket.title}
        <span className="block text-muted-foreground">{ticket.statusLabel}</span>
      </summary>
      <ul className="my-2 flex list-none flex-col gap-1 p-0 text-sm">
        {ticket.comments.map((c, i) => (
          <li key={i} className={c.system ? 'text-muted-foreground' : ''}>
            {c.system ? c.text : `${c.by}: ${c.text}`}
          </li>
        ))}
      </ul>
      {ticket.awaitingConfirmation && (
        <div className="mb-2 flex flex-wrap gap-2">
          <Button type="button" disabled={confirm.isPending} onClick={() => confirm.mutate('Closed')}>Sudah beres</Button>
          <Button type="button" variant="outline" disabled={confirm.isPending} onClick={() => confirm.mutate('Reopened')}>Belum beres</Button>
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          comment.mutate();
        }}
      >
        <Input aria-label={`Komentar ${ticket.id}`} placeholder="Tulis komentar" required value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="outline" disabled={comment.isPending}>Kirim</Button>
      </form>
      {error && <p role="alert" className="mt-1 text-sm text-destructive">{errorText(error)}</p>}
    </details>
  );
}

function HelpdeskDialog({ onClose }) {
  const [tab, setTab] = useState('new');
  const queryClient = useQueryClient();
  const tickets = useQuery({ queryKey: ['helpdesk', 'tickets'], queryFn: getMyTickets, enabled: tab === 'list' });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['helpdesk', 'tickets'] });

  return (
    <Modal title="Bantuan" onClose={onClose} width={520}>
      <div className="mb-3 flex gap-2">
        <Button type="button" variant={tab === 'new' ? 'default' : 'outline'} onClick={() => setTab('new')}>Lapor masalah</Button>
        <Button type="button" variant={tab === 'list' ? 'default' : 'outline'} onClick={() => setTab('list')}>Tiket saya</Button>
      </div>
      <div className="max-h-[65vh] overflow-y-auto">
        {tab === 'new' ? (
          <NewTicket
            onCreated={() => {
              refresh();
              setTab('list');
            }}
          />
        ) : (
          <div className="flex flex-col gap-2">
            {tickets.isPending && <p>Memuat tiket...</p>}
            {tickets.isError && <p role="alert">{errorText(tickets.error)}</p>}
            {tickets.data?.tickets.length === 0 && <p>Belum ada tiket. Buat dari tab Lapor masalah.</p>}
            {tickets.data?.tickets.map((t) => <Ticket key={t.id} ticket={t} onChanged={refresh} />)}
          </div>
        )}
      </div>
    </Modal>
  );
}

function HelpdeskButton() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const status = useQuery({
    queryKey: ['helpdesk', 'status'],
    queryFn: getHelpdeskStatus,
    enabled: Boolean(user) && user.role !== 'Display',
    staleTime: 5 * 60 * 1000,
  });
  if (!status.data?.enabled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Bantuan"
        title="Bantuan"
        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent bg-transparent text-muted-foreground transition-colors hover:border-border hover:bg-accent hover:text-foreground"
      >
        <CircleHelp className="h-[18px] w-[18px]" strokeWidth={1.8} />
      </button>
      {open && <HelpdeskDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export default HelpdeskButton;
