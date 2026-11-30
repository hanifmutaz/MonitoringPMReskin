// src/api/pmLineApi.js
import apiClient from './client';

export async function updatePmLineLastDate({ lineId, ...payload }) {
  const { data } = await apiClient.patch(`/pm-line/${lineId}/last-date`, payload);
  return data.data;
}

export async function fetchPmLineStatus(params) {
  const { data } = await apiClient.get('/pm-line', { params });
  return data.data;
}

// Jadwal PM Monthly/Weekly N hari ke depan (default 30). jenis: 'MONTHLY' | 'WEEKLY' | undefined (keduanya).
export async function fetchPmLineSchedule(params) {
  const { data } = await apiClient.get('/pm-line/schedule', { params });
  return data.data;
}
