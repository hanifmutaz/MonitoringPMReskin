import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CircleHelp } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getHelpdeskStatus } from '../api/helpdeskApi';
import HelpdeskDialog from './helpdesk/HelpdeskDialog';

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
