export const errorText = (error) =>
  error.response?.status < 500 ? error.response.data.message : 'Helpdesk sedang tidak bisa dihubungi. Coba lagi.';

const VARIANTS = { Submitted: 'warning', Done: 'success', Closed: 'secondary', Reopened: 'destructive' };
export const statusVariant = (status) => VARIANTS[status] || 'default';

export const formatTime = (value) =>
  value ? new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

export const formatDate = (value) => new Date(value).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
