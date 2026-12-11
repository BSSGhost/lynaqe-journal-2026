const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
let articles=[],editions=[],categories=[],settings={},editorType='article';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Aucun jeton n'est conservé dans le navigateur : la session repose uniquement sur le cookie HttpOnly posé par le serveur.
const LEGACY_TOKEN_KEYS=['lynaqe_admin_token'];
function purgeBrowserTokens(){try{LEGACY_TOKEN_KEYS.forEach(k=>{sessionStorage.removeItem(k);localStorage.removeItem(k)})}catch(_){}}
class ApiError extends Error{constructor(message,status){super(message);this.status=status}}
// Option handleAuth:false => un 401 n'entraîne pas de retour automatique au formulaire de connexion.
async function api(url,opts={}){
  const {handleAuth=true,...fetchOpts}=opts;
  const isForm=fetchOpts.body instanceof FormData;
  const headers={...(fetchOpts.body&&!isForm?{'Content-Type':'application/json'}:{}),...(fetchOpts.headers||{})};
  let r;
  try{r=await fetch(url,{...fetchOpts,credentials:'same-origin',headers})}
  catch(_){throw new ApiError('Impossible de joindre le serveur. Vérifiez votre connexion.',0)}
  const d=await r.json().catch(()=>({}));
  if(!r.ok){
    if(r.status===401&&handleAuth)sessionExpired();
    throw new ApiError(d.error||'Une erreur est survenue.',r.status);
  }
  return d;
}
function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3000)}
function notice(s){$('#notice').textContent=s;$('#notice').hidden=false;setTimeout(()=>$('#notice').hidden=true,4500)}
function showPage(page){$$('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${page}`));$$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$('#pageTitle').textContent=({dashboard:"Vue d'ensemble",articles:'Articles & actualités',editions:'Éditions PDF',categories:'Rubriques',settings:'Textes de la page'})[page];if(page==='articles')loadArticles();if(page==='editions')loadEditions();if(page==='categories')loadCategories();if(page==='settings')loadSettings()}
// ---- 1. Vérification de l'authentification (n'affiche rien, ne charge rien) ----
async function checkSession(){
  try{await api('/api/auth/me',{handleAuth:false});return 'authenticated'}
  catch(e){return e.status===401?'anonymous':'error'}
}
// ---- 2. Affichage (aucun appel réseau) ----
function resetSensitiveUI(){
  $$('input[type="password"],#adminPassword').forEach(i=>{i.value='';i.type='password'});
  const t=$('#togglePassword');if(t){t.textContent='Afficher';t.setAttribute('aria-pressed','false');t.setAttribute('aria-label','Afficher le mot de passe')}
  $('#passwordForm')?.reset();$('#passwordError').textContent='';
  const dlg=$('#editorDialog');if(dlg?.open)dlg.close();
  articles=[];editions=[];categories=[];settings={};
}
function showLogin(message=''){
  resetSensitiveUI();
  $('#bootView').hidden=true;$('#appView').hidden=true;$('#loginView').hidden=false;
  $('#loginError').textContent='';$('#loginInfo').textContent=message;
  setTimeout(()=>$('#adminPassword').focus(),0);
}
function showApp(){
  $('#bootView').hidden=true;$('#loginView').hidden=true;$('#appView').hidden=false;
  $('#loginError').textContent='';$('#loginInfo').textContent='';
  showPage('dashboard');
}
function sessionExpired(){
  if(!$('#appView').hidden)showLogin('Votre session a expiré. Veuillez vous reconnecter.');
}
// ---- 3. Chargement des statistiques (une erreur ici n'est jamais une erreur de connexion) ----
async function loadDashboard(){
  try{
    const d=await api('/api/admin/dashboard',{handleAuth:false});
    $('#statArticles').textContent=d.articles?.total||0;
    $('#statPublished').textContent=d.articles?.published||0;
    $('#statEditions').textContent=d.editions?.total||0;
    $('#statCategories').textContent=d.categories??0;
  }catch(e){
    notice('Les statistiques n’ont pas pu être chargées : '+e.message);
  }
}
// ---- 4. Démarrage ----
async function init(){
  purgeBrowserTokens();
  const state=await checkSession();
  if(state==='authenticated'){showApp();loadDashboard();return}
  showLogin();
  if(state==='error')$('#loginError').textContent='Le serveur est momentanément indisponible. Réessayez dans un instant.';
}
$('#togglePassword').addEventListener('click',()=>{
  const input=$('#adminPassword'),btn=$('#togglePassword'),show=input.type==='password';
  input.type=show?'text':'password';
  btn.textContent=show?'Masquer':'Afficher';
  btn.setAttribute('aria-pressed',String(show));
  btn.setAttribute('aria-label',show?'Masquer le mot de passe':'Afficher le mot de passe');
});
$('#loginForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget,button=form.querySelector('[type="submit"]'),input=$('#adminPassword');
  const password=input.value;
  $('#loginError').textContent='';$('#loginInfo').textContent='';
  if(!password){$('#loginError').textContent='Veuillez saisir le mot de passe administrateur.';input.focus();return}
  button.disabled=true;const label=button.textContent;button.textContent='Vérification…';
  try{
    await api('/api/auth/login',{method:'POST',body:JSON.stringify({password}),handleAuth:false});
  }catch(error){
    $('#loginError').textContent=error.message;
    input.select();
    button.disabled=false;button.textContent=label;
    return;
  }
  // Connexion validée : on affiche l'espace de rédaction, puis on charge les statistiques séparément.
  button.disabled=false;button.textContent=label;
  showApp();
  loadDashboard();
});
$('#logoutBtn').addEventListener('click',async()=>{
  try{
    await api('/api/auth/logout',{method:'POST',handleAuth:false});
  }catch(error){
    notice('La déconnexion n’a pas pu être confirmée par le serveur. Réessayez.');
    return;
  }
  purgeBrowserTokens();
  showLogin('Vous avez été déconnecté.');
});
window.addEventListener('pageshow',e=>{if(e.persisted)init()});
$$('.nav-btn').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));$$('[data-go]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.go)));
async function loadArticles(){try{articles=await api('/api/admin/articles');$('#articlesList').innerHTML=articles.length?articles.map(a=>`<article class="data-row"><div><h3>${esc(a.title)} <span class="status ${a.status}">${a.status==='published'?'PUBLIÉ':'BROUILLON'}</span></h3><p>${esc(a.category)} · ${a.readMinutes||3} min de lecture · ${a.featured?'À la une · ':''}${esc(a.excerpt||'')}</p></div><div class="row-actions"><button data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join(''):'<div class="empty">Aucun article pour le moment. Créez votre première actualité.</div>';$('#articlesList').onclick=async e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit)openEditor('article',articles.find(a=>a.id==edit.dataset.edit));if(del&&confirm('Supprimer définitivement cet article ?')){await api(`/api/admin/articles/${del.dataset.delete}`,{method:'DELETE'});loadArticles();loadDashboard();toast('Article supprimé.')}}}catch(e){notice(e.message)}}
async function loadEditions(){try{editions=await api('/api/admin/editions');$('#editionsList').innerHTML=editions.length?editions.map(a=>`<article class="data-row"><div><h3>${esc(a.title)} <span class="status ${a.status}">${a.status==='published'?'PUBLIÉ':'BROUILLON'}</span></h3><p>${esc(a.edition_date)} · ${esc(a.description||'')} · <a href="${esc(a.pdf_url)}" target="_blank">Voir le PDF ↗</a></p></div><div class="row-actions"><button data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join(''):'<div class="empty">Aucune édition PDF. Ajoutez votre premier numéro.</div>';$('#editionsList').onclick=async e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit)openEditor('edition',editions.find(a=>a.id==edit.dataset.edit));if(del&&confirm('Supprimer cette édition ?')){await api(`/api/admin/editions/${del.dataset.delete}`,{method:'DELETE'});loadEditions();loadDashboard();toast('Édition supprimée.')}}}catch(e){notice(e.message)}}
async function loadCategories(){try{categories=await api('/api/admin/categories');$('#categoriesList').innerHTML=categories.map(a=>`<article class="data-row"><div><h3>${esc(a.name)}</h3><p>${esc(a.description||'Sans description')} · ordre ${a.sort_order}</p></div><div class="row-actions"><button data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join('');$('#categoriesList').onclick=async e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit)openEditor('category',categories.find(a=>a.id==edit.dataset.edit));if(del&&confirm('Supprimer cette rubrique ? Les articles associés ne seront pas supprimés.')){await api(`/api/admin/categories/${del.dataset.delete}`,{method:'DELETE'});loadCategories();toast('Rubrique supprimée.')}}}catch(e){notice(e.message)}}
async function loadSettings(){try{settings=await api('/api/admin/settings');const f=$('#settingsForm');for(const [k,v] of Object.entries(settings))if(f.elements[k])f.elements[k].value=v}catch(e){notice(e.message)}}
function openEditor(type,item={}){editorType=type;const dlg=$('#editorDialog');$('#articleFields').hidden=type!=='article';$('#editionFields').hidden=type!=='edition';$('#categoryFields').hidden=type!=='category';$('#dialogTitle').textContent=type==='article'?(item.id?'Modifier un article':'Nouvel article'):type==='edition'?(item.id?'Modifier une édition':'Ajouter une édition PDF'):(item.id?'Modifier une rubrique':'Nouvelle rubrique');$('#dialogKicker').textContent=type==='article'?'RÉDACTION':type==='edition'?'BIBLIOTHÈQUE PDF':'ORGANISATION';const fields=$(`#${type}Fields`),form=$('#editorForm');form.reset();fields.querySelectorAll('[name]').forEach(el=>{if(item[el.name]!==undefined){if(el.type==='checkbox')el.checked=!!item[el.name];else el.value=item[el.name]??''}});if(type==='article'){const s=$('#articleCategory');s.innerHTML=categories.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');s.value=item.categoryId||categories[0]?.id||''}dlg.showModal()}
$('#newArticle').onclick=async()=>{await loadCategories();openEditor('article')};$('#newEdition').onclick=()=>openEditor('edition');$('#newCategory').onclick=()=>openEditor('category');$('#closeDialog').onclick=$('#cancelDialog').onclick=()=>$('#editorDialog').close();
$('#editorForm').addEventListener('submit',async e=>{e.preventDefault();const fields=$(`#${editorType}Fields`),data=Object.fromEntries(new FormData(fields).entries());if(fields.querySelector('[name="featured"]'))data.featured=fields.querySelector('[name="featured"]').checked;try{const endpoint={article:'/api/admin/articles',edition:'/api/admin/editions',category:'/api/admin/categories'}[editorType];await api(endpoint,{method:'POST',body:JSON.stringify(data)});$('#editorDialog').close();toast('Modifications enregistrées.');if(editorType==='article'){await loadArticles();loadDashboard()}if(editorType==='edition'){await loadEditions();loadDashboard()}if(editorType==='category')loadCategories()}catch(err){notice(err.message)}});
$$('.uploadBtn').forEach(b=>b.addEventListener('click',async()=>{const file=$(`#${b.dataset.upload}`).files[0];if(!file)return notice('Choisissez d’abord un fichier.');const fd=new FormData();fd.append('file',file);b.disabled=true;try{const d=await api('/api/admin/upload',{method:'POST',body:fd});$(`#${editorType}Fields [name="${b.dataset.target}"]`).value=d.url;toast('Fichier téléversé.')}catch(e){notice(e.message)}finally{b.disabled=false}}));
$('#settingsForm').addEventListener('submit',async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.currentTarget));try{await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(d)});toast('Les textes du site ont été mis à jour.')}catch(err){notice(err.message)}});
$('#passwordForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget,err=$('#passwordError'),btn=form.querySelector('button');
  const data=Object.fromEntries(new FormData(form));
  err.textContent='';
  if(data.newPassword!==data.confirmPassword){err.textContent='La confirmation ne correspond pas au nouveau mot de passe.';return}
  if(data.newPassword.length<12){err.textContent='Le nouveau mot de passe doit contenir au moins 12 caractères.';return}
  btn.disabled=true;
  try{
    await api('/api/admin/password',{method:'POST',body:JSON.stringify(data)});
    purgeBrowserTokens();
    showLogin('Mot de passe modifié. Reconnectez-vous avec le nouveau mot de passe.');
  }catch(error){
    err.textContent=error.message;
  }finally{btn.disabled=false}
});
init();
