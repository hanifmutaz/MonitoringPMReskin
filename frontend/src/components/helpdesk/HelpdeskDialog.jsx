import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, MessageSquare } from 'lucide-react';
import { getMyTickets } from '../../api/helpdeskApi';
import { useAuth } from '../../contexts/AuthContext';
import Modal from '../Modal';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import NewTicket from './NewTicket';
import TicketDetail from './TicketDetail';
import { errorText, formatDate, statusVariant } from './shared';

const KEY = ['helpdesk', 'tickets'];

function HelpdeskDialog({ onClose }) {
  const { user } = useAuth();
  const [tab, setTab] = useState('new');
  const [openId, setOpenId] = useState(null);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: getMyTickets, refetchInterval: 30 * 1000 });
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
  const tickets = query.data?.tickets || [];
  const selected = tickets.find((t) => t.id === openId);
  const me = String(user.full_name || user.username).trim().slice(0, 40);
  const waiting = tickets.filter((t) => t.awaitingConfirmation).length;

  const tabClass = (name) =>
    `flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border-0 px-3 py-1.5 text-sm font-medium ${
      tab === name ? 'bg-card text-foreground shadow-sm' : 'bg-transparent text-muted-foreground'
    }`;
  const show = (name) => {
    setTab(name);
    setOpenId(null);
  };

  return (
    <Modal title="Bantuan" onClose={onClose} width={560}>
      <div className="flex gap-1 rounded-lg bg-muted p-1">
        <button type="button" aria-pressed={tab === 'new'} className={tabClass('new')} onClick={() => show('new')}>Lapor masalah</button>
        <button type="button" aria-pressed={tab === 'list'} className={tabClass('list')} onClick={() => show('list')}>
          Tiket saya
          {tickets.length > 0 && <Badge variant={waiting ? 'success' : 'secondary'}>{tickets.length}</Badge>}
        </button>
      </div>

      <div className="max-h-[62dvh] min-h-[min(26rem,62dvh)] overflow-y-auto p-0.5">
        {tab === 'new' && (
          <NewTicket
            onCreated={async (ticket) => {
              await refresh();
              setTab('list');
              setOpenId(ticket.id);
            }}
          />
        )}
        {tab === 'list' && selected && <TicketDetail key={selected.id} ticket={selected} me={me} onBack={() => setOpenId(null)} onChanged={refresh} />}
        {tab === 'list' && !selected && (
          <div className="flex flex-col gap-2">
            {query.isPending && <p className="text-sm text-muted-foreground">Memuat tiket...</p>}
            {query.isError && <p role="alert" className="text-sm text-destructive">{errorText(query.error)}</p>}
            {query.isSuccess && tickets.length === 0 && (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
                <MessageSquare className="h-6 w-6" />
                Belum ada tiket.
                <Button type="button" variant="outline" onClick={() => show('new')}>Lapor masalah</Button>
              </div>
            )}
            {tickets.map((t) => {
              const replies = t.comments.filter((c) => !c.system).length;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOpenId(t.id)}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-border bg-transparent p-3 text-left text-foreground hover:bg-muted"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{t.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t.id}, {formatDate(t.created)}{replies > 0 && `, ${replies} balasan`}
                    </span>
                  </span>
                  <Badge variant={statusVariant(t.status)} className="shrink-0">{t.awaitingConfirmation ? 'Perlu konfirmasi' : t.statusLabel}</Badge>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default HelpdeskDialog;
