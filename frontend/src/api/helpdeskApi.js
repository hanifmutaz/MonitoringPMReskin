import apiClient from './client';

const data = (res) => res.data.data;

export const getHelpdeskStatus = () => apiClient.get('/helpdesk/status').then(data);
export const getMyTickets = () => apiClient.get('/helpdesk/tickets').then(data);
export const createTicket = (body) => apiClient.post('/helpdesk/tickets', body).then(data);
export const addTicketComment = (id, text) => apiClient.post(`/helpdesk/tickets/${id}/comments`, { text }).then(data);
export const confirmTicket = (id, status) => apiClient.post(`/helpdesk/tickets/${id}/confirm`, { status }).then(data);
