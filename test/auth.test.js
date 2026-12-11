const test = require('node:test');
const assert = require('node:assert/strict');
const { pool, PASSWORD, resetAuthState, startServer, call, cookieFrom, login, close } = require('./helpers');

let server, base, cookie;
const NEW_PASSWORD = 'Nouveau-mot-de-passe-2026!';
const noHash = r => assert.doesNotMatch(r.text, /\$2[aby]\$|password_hash|env_ref_hash/, 'la réponse ne doit contenir aucune empreinte');

test.before(async () => { await resetAuthState(); ({ server, base } = await startServer()); });
test.after(async () => { await close(server); await pool.end(); });

test('connexion refusée avec un mauvais mot de passe, sans e-mail requis', async () => {
  const r = await call(base, 'POST', '/api/auth/login', { json: { password: 'mauvais-mot-de-passe' } });
  assert.equal(r.status, 401); assert.equal(r.data.error, 'Mot de passe incorrect.');
  assert.equal(cookieFrom(r), null);
  const r2 = await call(base, 'POST', '/api/auth/login', { json: {} });
  assert.equal(r2.status, 400);
  const r3 = await call(base, 'POST', '/api/auth/login', { json: { email: 'admin@example.com', password: 'mauvais-mot-de-passe' } });
  assert.equal(r3.status, 401);
});

test('connexion réussie avec le bon mot de passe seul : cookie sécurisé, aucun jeton ni empreinte dans la réponse', async () => {
  const { r, cookie: c } = await login(base);
  assert.equal(r.status, 200); assert.equal(r.data.ok, true);
  assert.deepEqual(Object.keys(r.data).sort(), ['authenticated', 'ok']);
  noHash(r);
  const sc = r.setCookie.find(x => x.startsWith('lynaqe_session='));
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Path=\//);
  assert.match(sc, /Max-Age=86400/, 'durée pilotée par SESSION_DAYS (=1)');
  assert.doesNotMatch(sc, /Secure/, 'pas de Secure hors production (testé séparément)');
  assert.ok(!r.text.includes(c.split('=')[1]), 'le jeton ne doit pas être dans le corps JSON');
  cookie = c;
});

test('le mot de passe en clair n’est jamais stocké en base', async () => {
  const [s] = await pool.query('SELECT token_hash FROM admin_panel_sessions');
  assert.ok(s.length >= 1);
  assert.notEqual(s[0].token_hash, cookie.split('=')[1], 'seule l’empreinte du jeton est stockée');
  const [c] = await pool.query('SELECT * FROM admin_credentials');
  assert.equal(c.length, 0, 'tant que le mot de passe n’est pas modifié, la source est ADMIN_PASSWORD (rien en base)');
});

test('la session survit à un rechargement (cookie renvoyé) et /me ne renvoie aucune donnée sensible', async () => {
  const r = await call(base, 'GET', '/api/auth/me', { cookie });
  assert.equal(r.status, 200); assert.deepEqual(r.data, { authenticated: true }); noHash(r);
  assert.match(r.headers.get('cache-control'), /no-store/);
});

test('routes protégées refusées sans session, avec cookie bidon ou avec un ancien jeton Bearer', async () => {
  const routes = [['GET', '/api/auth/me'], ['GET', '/api/admin/dashboard'], ['GET', '/api/admin/articles'], ['POST', '/api/admin/articles'],
    ['DELETE', '/api/admin/articles/1'], ['GET', '/api/admin/categories'], ['POST', '/api/admin/categories'], ['GET', '/api/admin/editions'],
    ['POST', '/api/admin/editions'], ['GET', '/api/admin/settings'], ['PUT', '/api/admin/settings'], ['POST', '/api/admin/upload'], ['POST', '/api/admin/password']];
  for (const [m, u] of routes) {
    const a = await call(base, m, u, { json: m === 'GET' || m === 'DELETE' ? undefined : {} });
    assert.equal(a.status, 401, `${m} ${u} sans session`);
    const b = await call(base, m, u, { cookie: 'lynaqe_session=' + 'a'.repeat(64) });
    assert.equal(b.status, 401, `${m} ${u} cookie invalide`);
    const token = cookie.split('=')[1];
    const c = await call(base, m, u, { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(c.status, 401, `${m} ${u} Bearer refusé (plus de jetons côté navigateur)`);
  }
});

test('tableau de bord accessible après connexion et cohérent avec la base', async () => {
  const r = await call(base, 'GET', '/api/admin/dashboard', { cookie });
  assert.equal(r.status, 200);
  const [[a]] = await pool.query('SELECT COUNT(*) n FROM articles'); const [[e]] = await pool.query('SELECT COUNT(*) n FROM editions'); const [[c]] = await pool.query('SELECT COUNT(*) n FROM categories');
  assert.equal(Number(r.data.articles.total), a.n); assert.equal(Number(r.data.editions.total), e.n); assert.equal(r.data.categories, c.n);
});

test('une session expirée côté serveur est refusée', async () => {
  const { cookie: c2 } = await login(base);
  assert.equal((await call(base, 'GET', '/api/auth/me', { cookie: c2 })).status, 200);
  await pool.query('UPDATE admin_panel_sessions SET expires_at = NOW() - INTERVAL 1 MINUTE');
  assert.equal((await call(base, 'GET', '/api/auth/me', { cookie: c2 })).status, 401);
  assert.equal((await call(base, 'GET', '/api/auth/me', { cookie })).status, 401, 'la première session est aussi expirée');
  ({ cookie } = await login(base));
});

test('articles : création, lecture, modification, suppression', async () => {
  let r = await call(base, 'POST', '/api/admin/articles', { cookie, json: { title: 'TEST article', excerpt: 'r', content: 'c', status: 'published', readMinutes: 2 } });
  assert.equal(r.status, 200);
  r = await call(base, 'GET', '/api/admin/articles', { cookie });
  const art = r.data.find(a => a.title === 'TEST article'); assert.ok(art); assert.equal(art.status, 'published');
  r = await call(base, 'GET', '/api/public/home');
  assert.ok(r.data.articles.some(a => a.title === 'TEST article'), 'visible sur le site public');
  r = await call(base, 'POST', '/api/admin/articles', { cookie, json: { id: art.id, title: 'TEST article modifié', status: 'draft' } });
  assert.equal(r.status, 200);
  r = await call(base, 'GET', '/api/public/home');
  assert.ok(!r.data.articles.some(a => a.id === art.id), 'brouillon non public');
  assert.equal((await call(base, 'DELETE', `/api/admin/articles/${art.id}`, { cookie })).status, 200);
  assert.equal((await call(base, 'POST', '/api/admin/articles', { cookie, json: {} })).status, 400);
});

test('catégories : création, modification, suppression', async () => {
  assert.equal((await call(base, 'POST', '/api/admin/categories', { cookie, json: { name: 'TEST rubrique', description: 'd', sortOrder: 99 } })).status, 200);
  let list = (await call(base, 'GET', '/api/admin/categories', { cookie })).data;
  const cat = list.find(c => c.name === 'TEST rubrique'); assert.ok(cat);
  await call(base, 'POST', '/api/admin/categories', { cookie, json: { id: cat.id, name: 'TEST rubrique 2', sortOrder: 98 } });
  list = (await call(base, 'GET', '/api/admin/categories', { cookie })).data;
  assert.ok(list.some(c => c.name === 'TEST rubrique 2'));
  assert.equal((await call(base, 'DELETE', `/api/admin/categories/${cat.id}`, { cookie })).status, 200);
});

test('éditions PDF + téléversement PDF/image (cookie seul, sans en-tête Authorization)', async () => {
  const fd = new FormData(); fd.append('file', new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), 'Édition test.pdf');
  let up = await call(base, 'POST', '/api/admin/upload', { cookie, body: fd });
  assert.equal(up.status, 200); assert.match(up.data.url, /^\/uploads\/\d+-.*\.pdf$/);
  const served = await call(base, 'GET', up.data.url); assert.equal(served.status, 200); assert.match(served.text, /%PDF-1.4/);
  const fd2 = new FormData(); fd2.append('file', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), 'cover.png');
  assert.equal((await call(base, 'POST', '/api/admin/upload', { cookie, body: fd2 })).status, 200);
  const bad = new FormData(); bad.append('file', new Blob(['MZ'], { type: 'application/x-msdownload' }), 'virus.exe');
  assert.equal((await call(base, 'POST', '/api/admin/upload', { cookie, body: bad })).status, 400);
  let r = await call(base, 'POST', '/api/admin/editions', { cookie, json: { title: 'TEST édition', editionDate: 'Déc 2026', pdfUrl: up.data.url, status: 'published' } });
  assert.equal(r.status, 200);
  const ed = (await call(base, 'GET', '/api/admin/editions', { cookie })).data.find(e => e.title === 'TEST édition'); assert.ok(ed);
  assert.ok((await call(base, 'GET', '/api/public/home')).data.editions.some(e => e.id === ed.id));
  assert.equal((await call(base, 'DELETE', `/api/admin/editions/${ed.id}`, { cookie })).status, 200);
  assert.equal((await call(base, 'POST', '/api/admin/editions', { cookie, json: { title: 'x' } })).status, 400);
});

test('textes du site : lecture et modification', async () => {
  const before = (await call(base, 'GET', '/api/admin/settings', { cookie })).data;
  assert.equal((await call(base, 'PUT', '/api/admin/settings', { cookie, json: { announcement: 'TEST bandeau' } })).status, 200);
  assert.equal((await call(base, 'GET', '/api/admin/settings', { cookie })).data.announcement, 'TEST bandeau');
  await call(base, 'PUT', '/api/admin/settings', { cookie, json: { announcement: before.announcement ?? '' } });
});

test('changement de mot de passe : validations', async () => {
  const pw = body => call(base, 'POST', '/api/admin/password', { cookie, json: body });
  assert.equal((await pw({ oldPassword: PASSWORD })).status, 400);
  assert.match((await pw({ oldPassword: PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: 'autre-chose-123456' })).data.error, /confirmation/);
  assert.match((await pw({ oldPassword: PASSWORD, newPassword: 'court', confirmPassword: 'court' })).data.error, /12 caractères/);
  assert.match((await pw({ oldPassword: PASSWORD, newPassword: 'x'.repeat(73), confirmPassword: 'x'.repeat(73) })).data.error, /72/);
  assert.match((await pw({ oldPassword: 'faux-mot-de-passe', newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })).data.error, /actuel incorrect/);
  assert.match((await pw({ oldPassword: PASSWORD, newPassword: PASSWORD, confirmPassword: PASSWORD })).data.error, /différent/);
  assert.equal((await call(base, 'GET', '/api/auth/me', { cookie })).status, 200, 'les refus ne ferment pas la session');
});

test('changement de mot de passe réussi : anciennes sessions invalidées, nouveau mot de passe seul valable', async () => {
  const { cookie: other } = await login(base); // 2e session, doit aussi tomber
  const r = await call(base, 'POST', '/api/admin/password', { cookie, json: { oldPassword: PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD } });
  assert.equal(r.status, 200); assert.equal(r.data.reauthRequired, true); noHash(r);
  assert.match(r.setCookie.find(x => x.startsWith('lynaqe_session=')), /Max-Age=0/);
  assert.equal((await call(base, 'GET', '/api/auth/me', { cookie })).status, 401);
  assert.equal((await call(base, 'GET', '/api/auth/me', { cookie: other })).status, 401);
  const [[n]] = await pool.query('SELECT COUNT(*) n FROM admin_panel_sessions'); assert.equal(n.n, 0);
  assert.equal((await login(base, PASSWORD)).r.status, 401, 'ancien mot de passe refusé');
  const ok = await login(base, NEW_PASSWORD); assert.equal(ok.r.status, 200);
  const [[row]] = await pool.query('SELECT password_hash FROM admin_credentials WHERE id=1');
  assert.match(row.password_hash, /^\$2[aby]\$12\$/); assert.ok(!row.password_hash.includes(NEW_PASSWORD));
  cookie = ok.cookie;
});

test('redémarrage : le mot de passe changé dans l’interface est conservé tant que ADMIN_PASSWORD ne change pas', async () => {
  await close(server); ({ server, base } = await startServer());
  assert.equal((await login(base, NEW_PASSWORD)).r.status, 200);
  assert.equal((await login(base, PASSWORD)).r.status, 401);
});

test('redémarrage avec un nouvel ADMIN_PASSWORD (Render) : la variable d’environnement reprend la main', async () => {
  const old = process.env.ADMIN_PASSWORD; process.env.ADMIN_PASSWORD = 'Valeur-Render-Rotation-2026';
  await close(server); ({ server, base } = await startServer());
  assert.equal((await login(base, 'Valeur-Render-Rotation-2026')).r.status, 200);
  assert.equal((await login(base, NEW_PASSWORD)).r.status, 401);
  process.env.ADMIN_PASSWORD = old;
});

test('déconnexion : session supprimée côté serveur et cookie effacé', async () => {
  const { cookie: c } = await login(base, 'Valeur-Render-Rotation-2026');
  const [[b]] = await pool.query('SELECT COUNT(*) n FROM admin_panel_sessions');
  const r = await call(base, 'POST', '/api/auth/logout', { cookie: c });
  assert.equal(r.status, 200);
  assert.match(r.setCookie.find(x => x.startsWith('lynaqe_session=')), /Max-Age=0/);
  const [[a]] = await pool.query('SELECT COUNT(*) n FROM admin_panel_sessions'); assert.equal(a.n, b.n - 1);
  assert.equal((await call(base, 'GET', '/api/auth/me', { cookie: c })).status, 401, 'le jeton volé/rejoué ne fonctionne plus');
  assert.equal((await call(base, 'POST', '/api/auth/logout')).status, 200, 'déconnexion idempotente sans session');
});

test('site public sans régression et sans fuite de données d’administration', async () => {
  const home = await call(base, 'GET', '/api/public/home');
  assert.equal(home.status, 200); assert.ok(Array.isArray(home.data.articles) && Array.isArray(home.data.categories) && Array.isArray(home.data.editions));
  assert.ok(home.data.articles.some(a => a.title === 'Article existant'), 'les contenus existants sont intacts');
  assert.ok(home.data.editions.some(e => e.title === 'Édition existante'));
  assert.doesNotMatch(home.text, /password|token|\badmin/i);
  assert.equal((await call(base, 'GET', '/')).status, 200);
  assert.equal((await call(base, 'GET', '/style.css')).status, 200);
  assert.equal((await call(base, 'GET', '/api/health')).data.ok, true);
  const page = await call(base, 'GET', '/redaction'); assert.equal(page.status, 200);
  assert.match(page.text, /Mot de passe administrateur/); assert.doesNotMatch(page.text, /type="email"/);
  assert.equal((await call(base, 'GET', '/api/inexistant')).status, 404);
});

test('migration non destructive : données et ancienne table admins intactes', async () => {
  const [[ad]] = await pool.query('SELECT COUNT(*) n FROM admins'); assert.equal(ad.n, 1);
  const [[a]] = await pool.query("SELECT COUNT(*) n FROM articles WHERE title='Article existant'"); assert.equal(a.n, 1);
  const [[e]] = await pool.query("SELECT COUNT(*) n FROM editions WHERE title='Édition existante'"); assert.equal(e.n, 1);
});
