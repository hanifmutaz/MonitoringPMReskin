// src/hooks/usePmLineStatus.js
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPmLineSchedule, fetchPmLineStatus, updatePmLineLastDate } from '../api/pmLineApi';

export function usePmLineStatus(params) {
  return useQuery({
    queryKey: ['pm-line', params],
    queryFn: () => fetchPmLineStatus(params),
  });
}

export function useUpdatePmLineLastDate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updatePmLineLastDate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pm-line'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

// queryKey diawali 'pm-line' supaya ikut di-invalidate saat Tgl PM Terakhir dikoreksi / PM diinput.
export function usePmLineSchedule(params) {
  return useQuery({
    queryKey: ['pm-line', 'schedule', params],
    queryFn: () => fetchPmLineSchedule(params),
    refetchInterval: 5 * 60 * 1000,
  });
}
