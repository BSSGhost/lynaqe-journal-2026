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
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false, message: { error: 'Trop de tentatives. Réessayez dans 15 minutes.' } });
const storage = multer.diskStorage({ destination: uploadDir, filename: (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const safe = path.basename(file.originalname, ext).normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'fichier';
  cb(null, `${Date.now()}-${safe}${ext}`);
}});
const upload = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 }, fileFilter: (req, file, cb) => {
  const ok = /\.(pdf|png|jpe?g|webp)$/i.test(file.originalname) && (/^application\/pdf$/.test(file.mimetype) || /^image\/(png|jpeg|webp)$/.test(file.mimetype));
  cb(ok ? null : new Error('Formats autorisés : PDF, JPG, PNG et WEBP.'), ok);
}});
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const clean = v => String(v ?? '').trim();
const publicArticle = a => ({ id:a.id, title:a.title, excerpt:a.excerpt, content:a.content, category:a.category || 'Actualités', imageUrl:a.image_url, featured:!!a.is_featured, readMinutes:a.read_minutes, publishedAt:a.published_at });
async function auth(req, res, next) {
  try {
    const token =
      req.cookies?.lynaqe_session ||
      req.get('authorization')?.replace(/^Bearer\s+/i, '');

    if (!token) {
      console.log('[AUTH] Aucun cookie de session reçu.');
      return res.status(401).json({
        error: 'Cookie de session absent. Reconnectez-vous.'
      });
    }

    const [rows] = await pool.query(
      `SELECT a.id, a.name, a.email
       FROM admin_sessions s
       JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?
       AND s.expires_at > NOW()`,
      [sha(token)]
    );

    if (!rows.length) {
      console.log('[AUTH] Cookie reçu, mais session introuvable ou expirée.');
      return res.status(401).json({
        error: 'Session introuvable ou expirée. Reconnectez-vous.'
      });
    }

    req.admin = rows[0];

    console.log('[AUTH] Session reconnue pour :', req.admin.email);

    next();
  } catch (e) {
    console.error('[AUTH] Erreur :', e.message);
    next(e);
  }
}
app.get('/api/health', async (req,res)=>{ try { await pool.query('SELECT 1'); res.json({ok:true,database:'connected'}); } catch(e){res.status(503).json({ok:false,database:'unavailable'});} });
app.post('/api/auth/login', loginLimiter, async (req,res,next)=>{
  try {
    const email=clean(req.body.email).toLowerCase(), password=String(req.body.password||'');
    if(!email||!password) return res.status(400).json({error:'Adresse e-mail et mot de passe requis.'});
    const [rows]=await pool.query('SELECT * FROM admins WHERE email=?',[email]);
    if(!rows.length || !(await bcrypt.compare(password,rows[0].password_hash))) return res.status(401).json({error:'Identifiants incorrects.'});
    const token=crypto.randomBytes(32).toString('hex');
    const days=Math.min(30,Math.max(1,Number(process.env.SESSION_DAYS||7)));
    await pool.query('INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(NOW(),INTERVAL ? DAY))',[sha(token),rows[0].id,days]);
    res.setHeader('Set-Cookie',`lynaqe_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${days*86400}${process.env.NODE_ENV==='production'?'; Secure':''}`);
    res.json({
  token,
  admin: {
    name: rows[0].name,
    email: rows[0].email
  }
});
  } catch(e){next(e);}
});
app.get('/api/auth/me',auth,(req,res)=>res.json({admin:req.admin}));
app.post('/api/auth/logout', auth, async (req, res, next) => {
  try {
    const token =
      req.cookies?.lynaqe_session ||
      req.get('authorization')?.replace(/^Bearer\s+/i, '');

    if (token) {
      await pool.query(
        'DELETE FROM admin_sessions WHERE token_hash=?',
        [sha(token)]
      );
    }

    res.setHeader(
      'Set-Cookie',
      'lynaqe_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
    );

    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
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
app.get('/api/admin/dashboard',auth,async(req,res,next)=>{try{
 const [[a]]=await pool.query("SELECT COUNT(*) total,SUM(status='published') published,SUM(status='draft') drafts FROM articles");
 const [[e]]=await pool.query("SELECT COUNT(*) total,SUM(status='published') published FROM editions");
 const [[c]]=await pool.query('SELECT COUNT(*) total FROM categories');
 res.json({articles:a,editions:e,categories:c.total});
}catch(e){next(e);}});
app.get('/api/admin/articles',auth,async(req,res,next)=>{try{const [r]=await pool.query('SELECT a.*,c.name category FROM articles a LEFT JOIN categories c ON c.id=a.category_id ORDER BY a.updated_at DESC');res.json(r.map(publicArticle).map((a,i)=>({...a,status:r[i].status,categoryId:r[i].category_id})));}catch(e){next(e);}});
app.post('/api/admin/articles',auth,async(req,res,next)=>{try{
 const b=req.body; if(!clean(b.title))return res.status(400).json({error:'Le titre est obligatoire.'});
 const vals=[clean(b.title),clean(b.excerpt),clean(b.content),b.categoryId||null,clean(b.imageUrl),b.featured?1:0,b.status==='published'?'published':'draft',Math.max(1,Number(b.readMinutes)||3),b.status==='published'?new Date():null];
 if(b.id) await pool.query('UPDATE articles SET title=?,excerpt=?,content=?,category_id=?,image_url=?,is_featured=?,status=?,read_minutes=?,published_at=IF(? IS NULL,published_at,?) WHERE id=?',[...vals.slice(0,8),vals[8],vals[8],b.id]);
 else await pool.query('INSERT INTO articles(title,excerpt,content,category_id,image_url,is_featured,status,read_minutes,published_at) VALUES(?,?,?,?,?,?,?,?,?)',vals);
 res.json({ok:true});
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
app.post('/api/admin/upload',auth,upload.single('file'),(req,res)=>{if(!req.file)return res.status(400).json({error:'Aucun fichier reçu.'});res.json({url:`/uploads/${req.file.filename}`,name:req.file.originalname,mime:req.file.mimetype,size:req.file.size});});
app.post('/api/admin/password',auth,async(req,res,next)=>{try{const old=String(req.body.oldPassword||''),password=String(req.body.newPassword||'');if(password.length<12)return res.status(400).json({error:'Le nouveau mot de passe doit contenir au moins 12 caractères.'});const [r]=await pool.query('SELECT password_hash FROM admins WHERE id=?',[req.admin.id]);if(!await bcrypt.compare(old,r[0].password_hash))return res.status(400).json({error:'Ancien mot de passe incorrect.'});await pool.query('UPDATE admins SET password_hash=? WHERE id=?',[await bcrypt.hash(password,12),req.admin.id]);res.json({ok:true});}catch(e){next(e);}});
app.get('/redaction',(req,res)=>res.sendFile(path.join(ROOT,'admin','index.html')));
app.get('/api/*', (req,res)=>res.status(404).json({error:'Route API introuvable.'}));
app.use((err,req,res,next)=>{console.error('[LYNAQE JOURNAL]',err.message);if(err instanceof multer.MulterError)return res.status(400).json({error:err.message});res.status(500).json({error:process.env.NODE_ENV==='production'?'Une erreur serveur est survenue.':err.message});});
async function bootstrap(){
  if(!process.env.DB_HOST||!process.env.DB_USER||!process.env.DB_NAME)throw new Error('Configuration MySQL manquante : vérifiez le fichier .env.');
  await pool.query('SELECT 1');
  const email=clean(process.env.ADMIN_EMAIL).toLowerCase(), password=String(process.env.ADMIN_PASSWORD||'');
  if(email&&password){const [r]=await pool.query('SELECT id FROM admins WHERE email=?',[email]);if(!r.length){await pool.query('INSERT INTO admins(name,email,password_hash) VALUES(?,?,?)',[clean(process.env.ADMIN_NAME)||'Rédaction LYNAQE',email,await bcrypt.hash(password,12)]);console.log('Compte administrateur initial créé.');}}
  app.listen(PORT,'0.0.0.0',()=>console.log(`LYNAQE JOURNAL lancé sur le port ${PORT}`));
}
bootstrap().catch(e=>{console.error('Démarrage impossible :',e.message);process.exit(1);});
