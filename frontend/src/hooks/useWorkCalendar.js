import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchHolidays, saveHolidays } from '../api/workCalendarApi';

export function useWorkCalendar() {
  const query = useQuery({ queryKey: ['work-calendar'], queryFn: fetchHolidays, refetchInterval: 60_000, refetchIntervalInBackground: true });
  const holidays = useMemo(() => new Map((query.data ?? []).map((h) => [h.tanggal, h.keterangan])), [query.data]);
  return { ...query, holidays };
}

export function useSaveHolidays() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveHolidays,
    onSuccess: (data) => {
      client.setQueryData(['work-calendar'], data);
      client.invalidateQueries({ queryKey: ['dashboard'] });
      client.invalidateQueries({ queryKey: ['pm-line'] });
    },
  });
}
