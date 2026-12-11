
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
let articles=[],editions=[],categories=[],settings={},editorType='article';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(url, opts = {}) {
  const token = sessionStorage.getItem('lynaqe_admin_token');

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(opts.headers || {})
  };

  const r = await fetch(url, {
    ...opts,
    credentials: 'same-origin',
    headers
  });

  const d = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw Error(d.error || 'Une erreur est survenue.');
  }

  return d;
}
function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3000)}
function notice(s){$('#notice').textContent=s;$('#notice').hidden=false;setTimeout(()=>$('#notice').hidden=true,4500)}
function showPage(page){$$('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${page}`));$$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$('#pageTitle').textContent=({dashboard:"Vue d'ensemble",articles:'Articles & actualités',editions:'Éditions PDF',categories:'Rubriques',settings:'Textes de la page'})[page];if(page==='articles')loadArticles();if(page==='editions')loadEditions();if(page==='categories')loadCategories();if(page==='settings')loadSettings()}
async function start(options = {}) {
  try {
    const d = await api('/api/auth/me');

    $('#loginView').hidden = true;
    $('#appView').hidden = false;
    $('#adminName').textContent = d.admin.name;

    loadDashboard();
    return true;

  } catch (error) {
    $('#loginView').hidden = false;
    $('#appView').hidden = true;

    if (options.silent === false) {
      throw error;
    }

    return false;
  }
}
// CONNEXION — CORRECTION
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();

  const form = e.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const originalText = button?.textContent;

  $('#loginError').textContent = '';

  const data = Object.fromEntries(new FormData(form));

  if (button) {
    button.disabled = true;
    button.textContent = 'Connexion en cours...';
  }

  try {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(data)
    });

    if (!result.token) {
      throw new Error('Le serveur n’a pas fourni de jeton de session.');
    }

    sessionStorage.setItem('lynaqe_admin_token', result.token);

    const connected = await start({ silent: false });

    if (!connected) {
      throw new Error('Impossible de vérifier la session administrateur.');
    }

    form.reset();

  } catch (error) {
    sessionStorage.removeItem('lynaqe_admin_token');
    $('#loginError').textContent = error.message;

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
});
// DÉCONNEXION — CORRECTION
$('#logoutBtn').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch (error) {
    console.error('Erreur de déconnexion :', error);
  } finally {
    sessionStorage.removeItem('lynaqe_admin_token');
    location.reload();
  }
});
// CHANGEMENT DE MOT DE PASSE — CORRECTION
$('#passwordForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  const data=Object.fromEntries(new FormData(form));
  try{
    await api('/api/admin/password',{method:'POST',body:JSON.stringify(data)});
    form.reset();
    toast('Mot de passe modifié.');
  }catch(err){
    notice(err.message);
  }
});

start();
