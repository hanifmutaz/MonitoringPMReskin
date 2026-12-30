import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Send } from 'lucide-react';
import { addTicketComment, confirmTicket } from '../../api/helpdeskApi';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { errorText, formatDate, formatTime, statusVariant } from './shared';

function TicketDetail({ ticket, me, onBack, onChanged }) {
  const [text, setText] = useState('');
  const comment = useMutation({
    mutationFn: () => addTicketComment(ticket.id, text),
    onSuccess: () => {
      setText('');
      return onChanged();
    },
  });
  const confirm = useMutation({ mutationFn: (status) => confirmTicket(ticket.id, status), onSuccess: onChanged });
  const error = comment.error || confirm.error;

  return (
    <div className="flex flex-col gap-3">
      <Button type="button" variant="ghost" className="h-8 self-start px-2" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" /> Semua tiket
      </Button>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="m-0 text-base font-semibold">{ticket.title}</h3>
          <p className="m-0 text-xs text-muted-foreground">{ticket.id}, dibuat {formatDate(ticket.created)}</p>
        </div>
        <Badge variant={statusVariant(ticket.status)} className="shrink-0">{ticket.statusLabel}</Badge>
      </div>

      <ul className="m-0 flex list-none flex-col gap-2 border-t border-border p-0 pt-3">
        {ticket.comments.map((c, i) => {
          if (c.system) {
            return (
              <li key={i} className="text-center text-xs text-muted-foreground">
                {c.text} ({formatTime(c.at)})
              </li>
            );
          }
          const mine = c.by === me;
          return (
            <li key={i} className={`flex max-w-[85%] flex-col ${mine ? 'items-end self-end' : 'items-start self-start'}`}>
              <span className="text-xs text-muted-foreground">{mine ? 'Anda' : c.by}, {formatTime(c.at)}</span>
              <span className={`whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${mine ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                {c.text}
              </span>
            </li>
          );
        })}
      </ul>

      {ticket.awaitingConfirmation && (
        <div className="rounded-lg border border-border bg-ok-dim p-3">
          <p className="m-0 mb-2 text-sm font-medium">Tiket ini ditandai selesai. Sudah beres di tempat Anda?</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={confirm.isPending} onClick={() => confirm.mutate('Closed')}>Sudah beres</Button>
            <Button type="button" variant="outline" disabled={confirm.isPending} onClick={() => confirm.mutate('Reopened')}>Belum beres</Button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="m-0 text-sm text-destructive">{errorText(error)}</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) comment.mutate();
        }}
      >
        <Input aria-label="Balasan" placeholder="Tulis balasan" maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" disabled={comment.isPending || !text.trim()} aria-label="Kirim balasan">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}

export default TicketDetail;
