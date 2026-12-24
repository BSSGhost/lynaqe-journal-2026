require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const app = express();

// Configuration du proxy HTTPS de Render
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 10000);
const ROOT = __dirname;
const uploadDir = process.env.UPLOAD_DIR || path.join(ROOT, 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const pool = mysql.createPool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  waitForConnections: true, connectionLimit: 10, queueLimit: 0,
  ssl: process.env.DB_SSL === 'true' ? (process.env.DB_SSL_CA ? { ca: fs.readFileSync(process.env.DB_SSL_CA, 'utf8'), rejectUnauthorized: true } : { rejectUnauthorized: true }) : undefined
});
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(express.static(path.join(ROOT, 'public')));
app.use('/uploads', express.static(uploadDir));
app.use('/admin', express.static(path.join(ROOT, 'admin')));
const IS_PROD = process.env.NODE_ENV === 'production';
const COOKIE_NAME = 'lynaqe_session';
const REQUIRED_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72; // limite réelle de bcrypt
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: { error: 'Trop de tentatives. Réessayez dans 15 minutes.' } });
const passwordLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: { error: 'Trop de tentatives. Réessayez dans 15 minutes.' } });
// Les réponses d'authentification et d'administration ne doivent jamais être mises en cache.
app.use(['/api/auth', '/api/admin'], (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 }, fileFilter: (req, file, cb) => {
  const ok = /\.(pdf|png|jpe?g|webp)$/i.test(file.originalname) && (/^application\/pdf$/.test(file.mimetype) || /^image\/(png|jpeg|webp)$/.test(file.mimetype));
  cb(ok ? null : Object.assign(new Error('Formats autorisés : PDF, JPG, PNG et WEBP.'), { status: 400 }), ok);
}});

const privateContributionDir = path.join(path.dirname(uploadDir), '.private-contributions');
fs.mkdirSync(privateContributionDir, { recursive: true });
const contributionStorage = multer.diskStorage({ destination: privateContributionDir, filename: (req,file,cb) => { const ext=path.extname(file.originalname).toLowerCase(); cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`); } });
const contributionImage = multer({ storage: contributionStorage, limits: { fileSize: 8 * 1024 * 1024 }, fileFilter: (req, file, cb) => {
  const ok = /\.(png|jpe?g|webp)$/i.test(file.originalname) && /^image\/(png|jpeg|webp)$/.test(file.mimetype);
  cb(ok ? null : Object.assign(new Error('Image facultative : formats acceptés JPG, PNG ou WEBP.'), { status: 400 }), ok);
}});
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const clean = v => String(v ?? '').trim();
const publicArticle = a => ({ id:a.id, title:a.title, excerpt:a.excerpt, content:a.content, category:a.category || 'Actualités', imageUrl:a.image_url, featured:!!a.is_featured, readMinutes:a.read_minutes, publishedAt:a.published_at });
// ---------- Authentification par mot de passe administrateur unique ----------
let envPasswordHash = null; // empreinte bcrypt de ADMIN_PASSWORD, calculée au démarrage (jamais exposée)
const sessionDays = () => Math.min(30, Math.max(1, Number(process.env.SESSION_DAYS) || 7));
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const key = part.slice(0, i).trim();
    let val = part.slice(i + 1).trim();
    try { val = decodeURIComponent(val); } catch (_) {}
    if (!(key in out)) out[key] = val;
  }
  return out;
}
const cookieAttrs = maxAge => `HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${IS_PROD ? '; Secure' : ''}`;
const setSessionCookie = (res, token, days) => res.setHeader('Set-Cookie', `${COOKIE_NAME}=${token}; ${cookieAttrs(days * 86400)}`);
const clearSessionCookie = res => res.setHeader('Set-Cookie', `${COOKIE_NAME}=; ${cookieAttrs(0)}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`);
const sessionToken = req => { const t = parseCookies(req.headers.cookie)[COOKIE_NAME]; return /^[a-f0-9]{64}$/.test(t || '') ? t : null; };
async function createSession(res) {
  const token = crypto.randomBytes(32).toString('hex');
  const days = sessionDays();
  await pool.query('DELETE FROM admin_panel_sessions WHERE expires_at <= NOW()');
  await pool.query('INSERT INTO admin_panel_sessions(token_hash,expires_at) VALUES(?,DATE_ADD(NOW(),INTERVAL ? DAY))', [sha(token), days]);
  setSessionCookie(res, token, days);
}
async function verifyAdminPassword(password) {
  if (!password || password.length > 1024) return false;
  const [rows] = await pool.query('SELECT password_hash FROM admin_credentials WHERE id=1');
  const hash = rows.length ? rows[0].password_hash : envPasswordHash;
  return hash ? bcrypt.compare(password, hash) : false;
}
async function auth(req, res, next) {
  try {
    const token = sessionToken(req);
    if (!token) return res.status(401).json({ error: 'Session absente ou expirée. Veuillez vous reconnecter.', code: 'UNAUTHENTICATED' });
    const [rows] = await pool.query('SELECT id FROM admin_panel_sessions WHERE token_hash = ? AND expires_at > NOW()', [sha(token)]);
    if (!rows.length) return res.status(401).json({ error: 'Session absente ou expirée. Veuillez vous reconnecter.', code: 'UNAUTHENTICATED' });
    req.sessionId = rows[0].id;
    next();
  } catch (e) { next(e); }
}
app.get('/api/health', async (req,res)=>{ try { await pool.query('SELECT 1'); res.json({ok:true,database:'connected'}); } catch(e){res.status(503).json({ok:false,database:'unavailable'});} });
app.post('/api/auth/login', loginLimiter, async (req, res, next) => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) return res.status(400).json({ error: 'Veuillez saisir le mot de passe administrateur.' });
    if (!(await verifyAdminPassword(password))) return res.status(401).json({ error: 'Mot de passe incorrect.' });
    await createSession(res);
    res.json({ ok: true, authenticated: true });
  } catch (e) { next(e); }
});
app.get('/api/auth/me', auth, (req, res) => res.json({ authenticated: true }));
app.post('/api/auth/logout', async (req, res, next) => {
  try {
    const token = sessionToken(req);
    if (token) await pool.query('DELETE FROM admin_panel_sessions WHERE token_hash=?', [sha(token)]);
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (e) { next(e); }
});
app.get('/api/public/home',async(req,res,next)=>{try{
  const [[articles],[categories],[editions],[settings]] = await Promise.all([
    pool.query("SELECT a.*,c.name AS category FROM articles a LEFT JOIN categories c ON c.id=a.category_id WHERE a.status='published' ORDER BY a.is_featured DESC,COALESCE(a.published_at,a.created_at) DESC LIMIT 30"),
    pool.query('SELECT id,name,description,sort_order FROM categories ORDER BY sort_order,name'),
    pool.query("SELECT id,title,edition_date,description,pdf_url,cover_url FROM editions WHERE status='published' ORDER BY id DESC"),
    pool.query('SELECT setting_key,setting_value FROM site_settings')
  ]);
  res.json({articles:articles.map(publicArticle),categories,editions,settings:Object.fromEntries(settings.map(s=>[s.setting_key,s.setting_value]))});
}catch(e){next(e);}});

// Contributions publiques : les fichiers restent privés au flux de validation éditoriale.
const contributionLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Trop de propositions envoyées. Réessayez plus tard.' } });
app.post('/api/public/contributions', contributionLimiter, contributionImage.single('image'), async (req,res,next)=>{
  try {
    const b=req.body||{};
    const name=clean(b.name), studentClass=clean(b.studentClass ?? b.class), email=clean(b.email), type=clean(b.type), title=clean(b.title), message=clean(b.message);
    if(!name || !email || !type || !message) return res.status(400).json({error:'Veuillez renseigner votre nom, votre adresse e-mail, le type et votre proposition.'});
    if(name.length>140 || studentClass.length>80 || email.length>190 || title.length>220 || message.length>12000) return res.status(400).json({error:'Certains champs dépassent la longueur autorisée.'});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({error:'Adresse e-mail invalide.'});
    const imageFile=req.file?req.file.filename:'';
    await pool.query('INSERT INTO contributions(name,student_class,email,contribution_type,title,message,image_url,status) VALUES(?,?,?,?,?,?,?,?)',[name,studentClass,email,type,title,message,imageFile,'pending']);
    res.status(201).json({ok:true,message:'Votre contribution a bien été transmise à la rédaction.'});
  } catch(e){next(e);}
});
app.get('/api/admin/contributions',auth,async(req,res,next)=>{try{const [rows]=await pool.query('SELECT id,name,student_class studentClass,email,contribution_type type,title,message,image_url imageFile,status,created_at createdAt FROM contributions ORDER BY created_at DESC');res.json(rows.map(row=>({...row,imageUrl:row.imageFile?`/api/admin/contributions/${row.id}/image`:''})));}catch(e){next(e);}});
app.get('/api/admin/contributions/:id/image',auth,async(req,res,next)=>{try{const [[row]]=await pool.query('SELECT image_url FROM contributions WHERE id=?',[req.params.id]);if(!row||!row.image_url)return res.status(404).json({error:'Image introuvable.'});const file=path.join(privateContributionDir,path.basename(row.image_url));if(!fs.existsSync(file))return res.status(404).json({error:'Fichier indisponible.'});if(req.query.download==='1')res.setHeader('Content-Disposition',`attachment; filename="${path.basename(file)}"`);res.sendFile(file);}catch(e){next(e);}});
app.patch('/api/admin/contributions/:id',auth,async(req,res,next)=>{try{const status=clean(req.body?.status);if(!['pending','accepted','rejected'].includes(status))return res.status(400).json({error:'Statut invalide.'});const [r]=await pool.query('UPDATE contributions SET status=? WHERE id=?',[status,req.params.id]);if(!r.affectedRows)return res.status(404).json({error:'Contribution introuvable.'});res.json({ok:true});}catch(e){next(e);}});
app.delete('/api/admin/contributions/:id',auth,async(req,res,next)=>{try{const [[row]]=await pool.query('SELECT image_url FROM contributions WHERE id=?',[req.params.id]);await pool.query('DELETE FROM contributions WHERE id=?',[req.params.id]);if(row?.image_url){const file=path.join(privateContributionDir,path.basename(row.image_url));fs.promises.unlink(file).catch(()=>{});}res.json({ok:true});}catch(e){next(e);}});
app.get('/api/admin/dashboard',auth,async(req,res,next)=>{try{
 const [[a]]=await pool.query("SELECT COUNT(*) total,SUM(status='published') published,SUM(status='draft') drafts FROM articles");
 const [[e]]=await pool.query("SELECT COUNT(*) total,SUM(status='published') published FROM editions");
 const [[c]]=await pool.query('SELECT COUNT(*) total FROM categories');
 const [[contrib]]=await pool.query("SELECT COUNT(*) total,SUM(status='pending') pending FROM contributions");
 res.json({articles:a,editions:e,categories:c.total,contributions:contrib});
}catch(e){next(e);}});
app.get('/api/admin/articles',auth,async(req,res,next)=>{try{const [r]=await pool.query('SELECT a.*,c.name category FROM articles a LEFT JOIN categories c ON c.id=a.category_id ORDER BY a.updated_at DESC');res.json(r.map(publicArticle).map((a,i)=>({...a,status:r[i].status,categoryId:r[i].category_id})));}catch(e){next(e);}});
app.post('/api/admin/articles',auth,async(req,res,next)=>{try{
 const b=req.body; if(!clean(b.title))return res.status(400).json({error:'Le titre est obligatoire.'});
 const title=clean(b.title), excerpt=clean(b.excerpt), content=clean(b.content), categoryId=b.categoryId||null, imageUrl=clean(b.imageUrl), featured=b.featured?1:0, status=b.status==='published'?'published':'draft', readMinutes=Math.max(1,Number(b.readMinutes)||3), publishedAt=b.status==='published'?new Date():null;
 if(featured){const [featuredRows]=await pool.query("SELECT id FROM articles WHERE is_featured=1 AND status='published' AND id<>? ORDER BY COALESCE(published_at,created_at) DESC LIMIT 1 OFFSET 2",[b.id||0]);if(featuredRows.length){await pool.query('UPDATE articles SET is_featured=0 WHERE id=?',[featuredRows[0].id]);}}
 if(b.id){
  const [result]=await pool.query('UPDATE articles SET title=?,excerpt=?,content=?,category_id=?,image_url=?,is_featured=?,status=?,read_minutes=?,published_at=? WHERE id=?',[title,excerpt,content,categoryId,imageUrl,featured,status,readMinutes,publishedAt,b.id]);
  res.json({ok:true, updated:result.affectedRows>0});
 }else{ await pool.query('INSERT INTO articles(title,excerpt,content,category_id,image_url,is_featured,status,read_minutes,published_at) VALUES(?,?,?,?,?,?,?,?,?)',[title,excerpt,content,categoryId,imageUrl,featured,status,readMinutes,publishedAt]); res.json({ok:true});}
}catch(e){next(e);}});
app.delete('/api/admin/articles/:id',auth,async(req,res,next)=>{try{await pool.query('DELETE FROM articles WHERE id=?',[req.params.id]);res.json({ok:true});}catch(e){next(e);}});
app.get('/api/admin/categories',auth,async(req,res,next)=>{try{const [r]=await pool.query('SELECT * FROM categories ORDER BY sort_order,name');res.json(r);}catch(e){next(e);}});
app.post('/api/admin/categories',auth,async(req,res,next)=>{try{const b=req.body;if(!clean(b.name))return res.status(400).json({error:'Le nom est obligatoire.'});if(b.id)await pool.query('UPDATE categories SET name=?,description=?,sort_order=? WHERE id=?',[clean(b.name),clean(b.description),Number(b.sortOrder)||0,b.id]);else await pool.query('INSERT INTO categories(name,description,sort_order) VALUES(?,?,?)',[clean(b.name),clean(b.description),Number(b.sortOrder)||0]);res.json({ok:true});}catch(e){next(e);}});
app.delete('/api/admin/categories/:id',auth,async(req,res,next)=>{try{await pool.query('DELETE FROM categories WHERE id=?',[req.params.id]);res.json({ok:true});}catch(e){next(e);}});
app.get('/api/admin/editions',auth,async(req,res,next)=>{try{const [r]=await pool.query('SELECT * FROM editions ORDER BY id DESC');res.json(r);}catch(e){next(e);}});
app.post('/api/admin/editions',auth,async(req,res,next)=>{try{const b=req.body;if(!clean(b.title)||!clean(b.pdfUrl))return res.status(400).json({error:'Titre et fichier PDF obligatoires.'});const v=[clean(b.title),clean(b.editionDate),clean(b.description),clean(b.pdfUrl),clean(b.coverUrl),b.status==='published'?'published':'draft'];if(b.id)await pool.query('UPDATE editions SET title=?,edition_date=?,description=?,pdf_url=?,cover_url=?,status=? WHERE id=?',[...v,b.id]);else await pool.query('INSERT INTO editions(title,edition_date,description,pdf_url,cover_url,status) VALUES(?,?,?,?,?,?)',v);res.json({ok:true});}catch(e){next(e);}});
app.delete('/api/admin/editions/:id',auth,async(req,res,next)=>{try{await pool.query('DELETE FROM editions WHERE id=?',[req.params.id]);res.json({ok:true});}catch(e){next(e);}});
app.get('/api/admin/settings',auth,async(req,res,next)=>{try{const [r]=await pool.query('SELECT setting_key,setting_value FROM site_settings');res.json(Object.fromEntries(r.map(x=>[x.setting_key,x.setting_value])));}catch(e){next(e);}});
app.put('/api/admin/settings',auth,async(req,res,next)=>{try{const allowed=['hero_title','hero_description','hero_kicker','featured_heading','latest_heading','rubrics_heading','voice_title','voice_description','announcement'];for(const k of allowed)if(req.body[k]!==undefined)await pool.query('INSERT INTO site_settings(setting_key,setting_value) VALUES(?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[k,clean(req.body[k])]);res.json({ok:true});}catch(e){next(e);}});
app.post('/api/admin/upload', auth, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });

    const bucket = clean(req.body?.bucket);
    const allowedBuckets = ['editions', 'actualites'];
    if (!allowedBuckets.includes(bucket)) {
      return res.status(400).json({ error: 'Destination de fichier invalide.' });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    const safe = path.basename(req.file.originalname, ext)
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'fichier';
    const objectPath = `${new Date().getUTCFullYear()}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safe}${ext}`;
    // SUPABASE_URL doit être l'URL racine du projet ; on retire tout chemin éventuel pour éviter les routes doublées (PGRST125).
    const supabaseUrl = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL.trim()).origin : '';
    const supabaseKey = process.env.SUPABASE_SECRET_KEY || '';

    let publicUrl;
    if (supabaseUrl && supabaseKey) {
      const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
      const response = await fetch(`${supabaseUrl}/storage/v1/object/${bucket}/${encodedPath}`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': req.file.mimetype,
          'x-upsert': 'true'
        },
        body: req.file.buffer
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        console.error('[STORAGE UPLOAD]', response.status, detail);
        return res.status(502).json({ error: 'Le stockage distant a refusé le fichier. Vérifiez que le bucket Supabase « ' + bucket + ' » existe et est public.' });
      }
      publicUrl = `${supabaseUrl}/storage/v1/object/public/${bucket}/${encodedPath}`;
    } else {
      const filename = `${Date.now()}-${safe}${ext}`;
      await fs.promises.writeFile(path.join(uploadDir, filename), req.file.buffer);
      publicUrl = `/uploads/${filename}`;
    }

    res.status(201).json({ url: publicUrl, name: req.file.originalname, mime: req.file.mimetype, size: req.file.size });
  } catch (error) {
    next(error);
  }
});
app.post('/api/admin/password', auth, passwordLimiter, async (req, res, next) => {
  try {
    const str = v => (typeof v === 'string' ? v : '');
    const oldPassword = str(req.body?.oldPassword), newPassword = str(req.body?.newPassword), confirmPassword = str(req.body?.confirmPassword);
    if (!oldPassword || !newPassword || !confirmPassword) return res.status(400).json({ error: 'Tous les champs sont obligatoires.' });
    if (newPassword !== confirmPassword) return res.status(400).json({ error: 'La confirmation ne correspond pas au nouveau mot de passe.' });
    if (newPassword.length !== REQUIRED_PASSWORD_LENGTH) return res.status(400).json({ error: `Le nouveau mot de passe doit contenir exactement ${REQUIRED_PASSWORD_LENGTH} caractères.` });
    if (Buffer.byteLength(newPassword, 'utf8') > MAX_PASSWORD_BYTES) return res.status(400).json({ error: `Le nouveau mot de passe ne doit pas dépasser ${MAX_PASSWORD_BYTES} octets.` });
    if (newPassword === oldPassword) return res.status(400).json({ error: 'Le nouveau mot de passe doit être différent de l’actuel.' });
    if (!(await verifyAdminPassword(oldPassword))) return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
    const hash = await bcrypt.hash(newPassword, 12);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('INSERT INTO admin_credentials(id,password_hash,env_ref_hash) VALUES(1,?,?) ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash), env_ref_hash=COALESCE(VALUES(env_ref_hash), env_ref_hash)', [hash, envPasswordHash]);
      await conn.query('DELETE FROM admin_panel_sessions');
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    clearSessionCookie(res);
    res.json({ ok: true, reauthRequired: true });
  } catch (e) { next(e); }
});
app.get('/redaction',(req,res)=>res.sendFile(path.join(ROOT,'admin','index.html')));
app.get('/api/*', (req,res)=>res.status(404).json({error:'Route API introuvable.'}));
app.use((err,req,res,next)=>{console.error('[LYNAQE JOURNAL]',err.message);if(err.type==='entity.parse.failed')return res.status(400).json({error:'Requête invalide.'});if(err.status===400)return res.status(400).json({error:err.message});if(err instanceof multer.MulterError)return res.status(400).json({error:err.message});res.status(500).json({error:process.env.NODE_ENV==='production'?'Une erreur serveur est survenue.':err.message});});
async function ensureAuthTables() {
  await pool.query(`CREATE TABLE IF NOT EXISTS contributions (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,name VARCHAR(140) NOT NULL,student_class VARCHAR(80) DEFAULT '',email VARCHAR(190) NOT NULL,contribution_type VARCHAR(80) NOT NULL,title VARCHAR(220) DEFAULT '',message TEXT NOT NULL,image_url VARCHAR(500) DEFAULT '',status ENUM('pending','accepted','rejected') NOT NULL DEFAULT 'pending',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,INDEX idx_contributions_status_created(status,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  // Tables ajoutées sans toucher aux données existantes (les anciennes tables admins / admin_sessions restent intactes).
  await pool.query(`CREATE TABLE IF NOT EXISTS admin_credentials (
    id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    password_hash VARCHAR(255) NOT NULL,
    env_ref_hash VARCHAR(255) NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS admin_panel_sessions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_panel_sessions_expires (expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}
async function initPasswordSource() {
  const envPassword = String(process.env.ADMIN_PASSWORD || '');
  envPasswordHash = null;
  const [rows] = await pool.query('SELECT password_hash, env_ref_hash FROM admin_credentials WHERE id=1');
  if (envPassword) {
    if (envPassword.length !== REQUIRED_PASSWORD_LENGTH && !rows.length) throw new Error(`ADMIN_PASSWORD doit contenir exactement ${REQUIRED_PASSWORD_LENGTH} caractères.`);
    if (envPassword.length === REQUIRED_PASSWORD_LENGTH) envPasswordHash = await bcrypt.hash(envPassword, 12);
    // Si ADMIN_PASSWORD a été modifié sur Render depuis le dernier changement fait dans l'interface, la variable d'environnement reprend la main.
    if (envPasswordHash && rows.length && rows[0].env_ref_hash && !(await bcrypt.compare(envPassword, rows[0].env_ref_hash))) {
      await pool.query('DELETE FROM admin_credentials WHERE id=1');
      await pool.query('DELETE FROM admin_panel_sessions');
      rows.length = 0;
      console.log('ADMIN_PASSWORD a changé : le nouveau mot de passe de la variable d’environnement est appliqué.');
    }
  }
  if (!rows.length && !envPasswordHash) throw new Error('Variable d’environnement ADMIN_PASSWORD manquante ou différente de 8 caractères.');
}
async function bootstrap(port = PORT) {
  if(!process.env.DB_HOST||!process.env.DB_USER||!process.env.DB_NAME)throw new Error('Configuration MySQL manquante : vérifiez le fichier .env.');
  await pool.query('SELECT 1');
  await ensureAuthTables();
  await initPasswordSource();
  setInterval(() => pool.query('DELETE FROM admin_panel_sessions WHERE expires_at <= NOW()').catch(() => {}), 60 * 60 * 1000).unref();
  return new Promise((resolve, reject) => {
    const server = app.listen(port, '0.0.0.0', () => { console.log(`LYNAQE JOURNAL lancé sur le port ${server.address().port}`); resolve(server); });
    server.on('error', reject);
  });
}
if (require.main === module) bootstrap().catch(e => { console.error('Démarrage impossible :', e.message); process.exit(1); });
module.exports = { app, bootstrap, pool };
