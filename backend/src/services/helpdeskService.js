/* global AbortSignal */
// Proxy ke API integrasi ProjectDesk. API key cuma ada di server; identitas user selalu dari req.user.
const AppError = require('../utils/AppError');

const config = () => ({
  url: (process.env.PROJECTDESK_URL || '').trim().replace(/\/+$/, ''),
  key: (process.env.PROJECTDESK_API_KEY || '').trim(),
});

const isEnabled = () => Boolean(config().url && config().key);

async function call(path, { method = 'GET', body } = {}) {
  const { url, key } = config();
  if (!url || !key) throw new AppError('Helpdesk belum dikonfigurasi', 503);
  let res;
  let data;
  try {
    res = await fetch(`${url}/api/integrations${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    data = await res.json();
  } catch {
    throw new AppError('ProjectDesk tidak bisa dihubungi', 502);
  }
  if (res.ok) return data;
  // 401 upstream = API key salah. Jangan diteruskan: frontend akan mengira sesi user habis.
  if (res.status === 401 || res.status >= 500) throw new AppError(`ProjectDesk menolak (${res.status})`, 502);
  throw new AppError(data.error || 'Permintaan ditolak ProjectDesk', res.status === 422 ? 400 : res.status);
}

const uid = (user) => String(user.id);
const query = (user) => `?userId=${encodeURIComponent(uid(user))}`;
const ticketPath = (id) => {
  if (!/^[A-Za-z0-9-]{1,30}$/.test(id)) throw AppError.badRequest('Nomor tiket tidak valid');
  return `/tickets/${id}`;
};

module.exports = {
  isEnabled,
  list: (user) => call(`/tickets${query(user)}`),
  create: (user, b, browser) =>
    call('/tickets', {
      method: 'POST',
      body: {
        user: { id: uid(user), name: String(user.full_name || user.username).trim().slice(0, 40) },
        title: b.title,
        description: b.description,
        image: b.image,
        context: { page: b.page, browser },
      },
    }),
  comment: (user, id, b) => call(`${ticketPath(id)}/comments`, { method: 'POST', body: { userId: uid(user), text: b.text } }),
  confirm: (user, id, b) => call(`${ticketPath(id)}/confirm`, { method: 'POST', body: { userId: uid(user), status: b.status } }),
};
