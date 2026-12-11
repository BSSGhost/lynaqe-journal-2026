const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, resetAuthState, startServer, call, login, close } = require('./helpers');

test('protection contre les tentatives répétées (8 échecs puis blocage), les réussites ne comptent pas', async () => {
  await resetAuthState();
  const { server, base } = await startServer();
  try {
    for (let i = 0; i < 3; i++) assert.equal((await login(base)).r.status, 200, 'connexions réussies non comptées');
    for (let i = 0; i < 8; i++) assert.equal((await call(base, 'POST', '/api/auth/login', { json: { password: 'faux-' + i } })).status, 401);
    const blocked = await call(base, 'POST', '/api/auth/login', { json: { password: 'faux-9' } });
    assert.equal(blocked.status, 429); assert.match(blocked.data.error, /Trop de tentatives/);
    assert.equal(blocked.setCookie.length, 0);
    assert.equal((await login(base)).r.status, 429, 'même le bon mot de passe est bloqué pendant la fenêtre');
  } finally { await close(server); await pool.end(); }
});
