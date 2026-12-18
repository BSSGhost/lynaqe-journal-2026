const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { pool, resetAuthState, startServer, close, PASSWORD } = require('./helpers');
const { bootstrap } = require('../server');

test('démarrage refusé sans ADMIN_PASSWORD valable (aucun mot de passe en dur dans le code)', async () => {
  await resetAuthState();
  const saved = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  await assert.rejects(bootstrap(0), /ADMIN_PASSWORD/);
  process.env.ADMIN_PASSWORD = 'trop-court';
  await assert.rejects(bootstrap(0), /exactement 8 caractères/);
  process.env.ADMIN_PASSWORD = saved;
  const { server } = await startServer(); await close(server);
});

test('en production : cookie Secure + HttpOnly + SameSite (processus réel)', async () => {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, NODE_ENV: 'production', PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
  try {
    const port = await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('démarrage trop long : ' + out)), 15000);
      child.stdout.on('data', () => { const m = out.match(/port (\d+)/); if (m) { clearTimeout(t); res(m[1]); } });
      child.on('exit', c => rej(new Error('serveur arrêté (' + c + ') : ' + out)));
    });
    const r = await fetch(`http://127.0.0.1:${port}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) });
    assert.equal(r.status, 200);
    const sc = r.headers.getSetCookie().find(x => x.startsWith('lynaqe_session='));
    for (const flag of [/HttpOnly/, /Secure/, /SameSite=Strict/]) assert.match(sc, flag);
    const lo = await fetch(`http://127.0.0.1:${port}/api/auth/logout`, { method: 'POST', headers: { Cookie: sc.split(';')[0] } });
    assert.match(lo.headers.getSetCookie()[0], /Secure.*Max-Age=0|Max-Age=0.*Secure/);
  } finally { child.kill(); await pool.end(); }
});
