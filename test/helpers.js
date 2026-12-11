// Utilitaires de test. SÉCURITÉ : les tests modifient la table des identifiants et créent/suppriment des contenus.
// Ils refusent donc de s'exécuter si DB_NAME ne se termine pas par "_test".
require('dotenv').config();
const fs = require('fs'), os = require('os'), path = require('path');
if (!/_test$/.test(process.env.DB_NAME || '')) {
  console.error('\n[tests] Refus de démarrer : DB_NAME doit se terminer par "_test" (ex. lynaqe_journal_test).\nCréez une base de test distincte et importez-y schema.sql. Ne lancez jamais ces tests sur la base réelle.\n');
  process.exit(1);
}
process.env.NODE_ENV = 'test';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lj-uploads-'));
process.env.ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'Mot-de-passe-test-2026!';
process.env.SESSION_DAYS = '1';

const { bootstrap, pool } = require('../server');
const PASSWORD = process.env.ADMIN_PASSWORD;

async function resetAuthState() {
  // Les tables n'existent pas encore sur une base à l'ancien schéma : elles sont créées par le démarrage du serveur (migration testée).
  for (const t of ['admin_credentials', 'admin_panel_sessions']) {
    try { await pool.query(`DELETE FROM ${t}`); } catch (e) { if (e.code !== 'ER_NO_SUCH_TABLE') throw e; }
  }
}
async function startServer() {
  const server = await bootstrap(0);
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
async function call(base, method, url, { json, cookie, headers = {}, body } = {}) {
  const h = { ...headers };
  if (cookie) h.Cookie = cookie;
  if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' });
  const text = await res.text();
  let data = null; try { data = JSON.parse(text); } catch (_) {}
  return { status: res.status, headers: res.headers, setCookie: res.headers.getSetCookie(), text, data };
}
// Extrait "nom=valeur" du Set-Cookie pour le renvoyer comme le ferait un navigateur
const cookieFrom = r => { const c = r.setCookie.find(x => x.startsWith('lynaqe_session=')); return c ? c.split(';')[0] : null; };
async function login(base, password = PASSWORD) {
  const r = await call(base, 'POST', '/api/auth/login', { json: { password } });
  return { r, cookie: cookieFrom(r) };
}
const close = async server => new Promise(res => server.close(res));
module.exports = { pool, PASSWORD, resetAuthState, startServer, call, cookieFrom, login, close };
