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
  if (!r.ok) throw Error(d.error || 'Une erreur est survenue.');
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
    await loadDashboard();
    return true;
  } catch (error) {
    $('#loginView').hidden = false;
    $('#appView').hidden = true;
    if (options.silent === false) throw error;
    return false;
  }
}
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
      throw new Error('Le serveur n’a pas fourni de jeton de session. Vérifie que la route /api/auth/login renvoie bien token.');
    }

    sessionStorage.setItem('lynaqe_admin_token', result.token);
    await start({ silent: false });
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
$$('.nav-btn').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));$$('[data-go]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.go)));
async function loadDashboard(){try{const d=await api('/api/admin/dashboard');$('#statArticles').textContent=d.articles.total||0;$('#statPublished').textContent=d.articles.published||0;$('#statEditions').textContent=d.editions.total||0;$('#statCategories').textContent=d.categories}catch(e){notice(e.message)}}
async function loadArticles(){try{articles=await api('/api/admin/articles');$('#articlesList').innerHTML=articles.length?articles.map(a=>`<article class="data-row"><div><h3>${esc(a.title)} <span class="status ${a.status}">${a.status==='published'?'PUBLIÉ':'BROUILLON'}</span></h3><p>${esc(a.category)} · ${a.readMinutes||3} min de lecture · ${a.featured?'À la une · ':''}${esc(a.excerpt||'')}</p></div><div class="row-actions"><button data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join(''):'<div class="empty">Aucun article pour le moment. Créez votre première actualité.</div>';$('#articlesList').onclick=async e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit)openEditor('article',articles.find(a=>a.id==edit.dataset.edit));if(del&&confirm('Supprimer définitivement cet article ?')){await api(`/api/admin/articles/${del.dataset.delete}`,{method:'DELETE'});loadArticles();loadDashboard();toast('Article supprimé.')}}}catch(e){notice(e.message)}}
async function loadEditions(){try{editions=await api('/api/admin/editions');$('#editionsList').innerHTML=editions.length?editions.map(a=>`<article class="data-row"><div><h3>${esc(a.title)} <span class="status ${a.status}">${a.status==='published'?'PUBLIÉ':'BROUILLON'}</span></h3><p>${esc(a.edition_date)} · ${esc(a.description||'')} · <a href="${esc(a.pdf_url)}" target="_blank">Voir le PDF ↗</a></p></div><div class="row-actions"><button data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join(''):'<div class="empty">Aucune édition PDF. Ajoutez votre premier numéro.</div>';$('#editionsList').onclick=async e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit)openEditor('edition',editions.find(a=>a.id==edit.dataset.edit));if(del&&confirm('Supprimer cette édition ?')){await api(`/api/admin/editions/${del.dataset.delete}`,{method:'DELETE'});loadEditions();loadDashboard();toast('Édition supprimée.')}}}catch(e){notice(e.message)}}
async function loadCategories(){try{categories=await api('/api/admin/categories');$('#categoriesList').innerHTML=categories.map(a=>`<article class="data-row"><div><h3>${esc(a.name)}</h3><p>${esc(a.description||'Sans description')} · ordre ${a.sort_order}</p></div><div class="row-actions"><button data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join('');$('#categoriesList').onclick=async e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit)openEditor('category',categories.find(a=>a.id==edit.dataset.edit));if(del&&confirm('Supprimer cette rubrique ? Les articles associés ne seront pas supprimés.')){await api(`/api/admin/categories/${del.dataset.delete}`,{method:'DELETE'});loadCategories();toast('Rubrique supprimée.')}}}catch(e){notice(e.message)}}
async function loadSettings(){try{settings=await api('/api/admin/settings');const f=$('#settingsForm');for(const [k,v] of Object.entries(settings))if(f.elements[k])f.elements[k].value=v}catch(e){notice(e.message)}}
function openEditor(type,item={}){editorType=type;const dlg=$('#editorDialog');$('#articleFields').hidden=type!=='article';$('#editionFields').hidden=type!=='edition';$('#categoryFields').hidden=type!=='category';$('#dialogTitle').textContent=type==='article'?(item.id?'Modifier un article':'Nouvel article'):type==='edition'?(item.id?'Modifier une édition':'Ajouter une édition PDF'):(item.id?'Modifier une rubrique':'Nouvelle rubrique');$('#dialogKicker').textContent=type==='article'?'RÉDACTION':type==='edition'?'BIBLIOTHÈQUE PDF':'ORGANISATION';const fields=$(`#${type}Fields`),form=$('#editorForm');form.reset();fields.querySelectorAll('[name]').forEach(el=>{if(item[el.name]!==undefined){if(el.type==='checkbox')el.checked=!!item[el.name];else el.value=item[el.name]??''}});if(type==='article'){const s=$('#articleCategory');s.innerHTML=categories.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');s.value=item.categoryId||categories[0]?.id||''}dlg.showModal()}
$('#newArticle').onclick=async()=>{await loadCategories();openEditor('article')};$('#newEdition').onclick=()=>openEditor('edition');$('#newCategory').onclick=()=>openEditor('category');$('#closeDialog').onclick=$('#cancelDialog').onclick=()=>$('#editorDialog').close();
$('#editorForm').addEventListener('submit',async e=>{e.preventDefault();const fields=$(`#${editorType}Fields`),data=Object.fromEntries(new FormData(fields).entries());if(fields.querySelector('[name="featured"]'))data.featured=fields.querySelector('[name="featured"]').checked;try{const endpoint={article:'/api/admin/articles',edition:'/api/admin/editions',category:'/api/admin/categories'}[editorType];await api(endpoint,{method:'POST',body:JSON.stringify(data)});$('#editorDialog').close();toast('Modifications enregistrées.');if(editorType==='article'){await loadArticles();loadDashboard()}if(editorType==='edition'){await loadEditions();loadDashboard()}if(editorType==='category')loadCategories()}catch(err){notice(err.message)}});
$$('.uploadBtn').forEach(b=>b.addEventListener('click',async()=>{const file=$(`#${b.dataset.upload}`).files[0];if(!file)return notice('Choisissez d’abord un fichier.');const fd=new FormData();fd.append('file',file);b.disabled=true;try{const r=await fetch('/api/admin/upload',{method:'POST',body:fd});const d=await r.json();if(!r.ok)throw Error(d.error);$(`#${editorType}Fields [name="${b.dataset.target}"]`).value=d.url;toast('Fichier téléversé.')}catch(e){notice(e.message)}finally{b.disabled=false}}));
$('#settingsForm').addEventListener('submit',async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.currentTarget));try{await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(d)});toast('Les textes du site ont été mis à jour.')}catch(err){notice(err.message)}});
$('#passwordForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  try {
    await api('/api/admin/password', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    form.reset();
    toast('Mot de passe modifié.');
  } catch (error) {
    notice(error.message);
  }
});
start();
