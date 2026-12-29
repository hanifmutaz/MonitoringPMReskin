import apiClient from './client';

// Kalender Kerja: daftar hari libur [{ tanggal: 'YYYY-MM-DD', keterangan }].
export async function fetchHolidays() {
  const { data } = await apiClient.get('/work-calendar');
  return data.data;
}

export async function saveHolidays(payload) {
  const { data } = await apiClient.put('/work-calendar', payload);
  return data.data;
}
