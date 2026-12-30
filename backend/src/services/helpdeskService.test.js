const test = require('node:test');
const assert = require('node:assert');
const service = require('./helpdeskService');

const user = { id: 5, username: 'op', full_name: 'Operator' };

test('identitas diambil dari sesi, bukan dari body', async (t) => {
  process.env.PROJECTDESK_URL = 'http://pd.local/';
  process.env.PROJECTDESK_API_KEY = 'pdk_test';
  let sent;
  t.mock.method(global, 'fetch', async (url, opts) => {
    sent = { url, body: JSON.parse(opts.body) };
    return { ok: true, json: async () => ({ ticket: {} }) };
  });
  await service.create(user, { title: 'a', description: 'b', user: { id: 99 } });
  assert.strictEqual(sent.url, 'http://pd.local/api/integrations/tickets');
  assert.deepStrictEqual(sent.body.user, { id: '5', name: 'Operator' });
});

test('401 dari ProjectDesk jadi 502', async (t) => {
  process.env.PROJECTDESK_URL = 'http://pd.local';
  process.env.PROJECTDESK_API_KEY = 'pdk_salah';
  t.mock.method(global, 'fetch', async () => ({ ok: false, status: 401, json: async () => ({}) }));
  await assert.rejects(service.list(user), { statusCode: 502 });
});
