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
function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),5000)}
function notice(s){const n=$('#notice');n.textContent=s;n.hidden=false;setTimeout(()=>n.hidden=true,5000)}
function showPage(page){
  $$('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${page}`));
  $$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
  $('#pageTitle').textContent=({dashboard:'Vue d\\'ensemble',articles:'Articles & actualités',editions:'Éditions PDF',categories:'Rubriques',settings:'Textes de la page'})[page];
  if(page==='articles')loadArticles();
  if(page==='editions')loadEditions();
  if(page==='categories')loadCategories();
  if(page==='settings')loadSettings()
}
function resetSensitiveUI(){
  $$('input[type="password"],#adminPassword').forEach(i=>{i.value='';i.type='password'});
  const t=$('#togglePassword');if(t){t.textContent='Afficher';t.setAttribute('aria-pressed','false');t.setAttribute('aria-label','Afficher le mot de passe')}
  $('#passwordForm')?.reset();$('#passwordError').textContent='';
  const dlg=$('#editorDialog');if(dlg?.open)dlg.close();
  articles=[];editions=[];categories=[];settings={}
}
function showLogin(message=''){
  resetSensitiveUI();
  $('#bootView').hidden=true;$('#appView').hidden=true;$('#loginView').hidden=false;
  $('#loginError').textContent='';$('#loginInfo').textContent=message;
  setTimeout(()=>$('#adminPassword').focus(),0)
}
function showApp(){
  $('#bootView').hidden=true;$('#loginView').hidden=true;$('#appView').hidden=false;
  $('#loginError').textContent='';$('#loginInfo').textContent='';
  showPage('dashboard')
}
function sessionExpired(){
  if(!$('#appView').hidden)showLogin('Votre session a expiré. Veuillez vous reconnecter.')
}
// ---- 1. Vérification de l'authentification (n'affiche rien, ne charge rien) ----
async function checkSession(){
  try{await api('/api/auth/me',{handleAuth:false});return 'authenticated'}
  catch(e){return e.status===401?'anonymous':'error'}
}
// ---- 2. Affichage (aucun appel réseau) ----
async function loadDashboard(){
  try{
    const d=await api('/api/admin/dashboard',{handleAuth:false});
    $('#statArticles').textContent=d.articles?.total||0;
    $('#statPublished').textContent=d.articles?.published||0;
    $('#statEditions').textContent=d.editions?.total||0;
    $('#statCategories').textContent=d.categories??0
  }catch(e){notice('Les statistiques n’ont pas pu être chargées : '+e.message)}
}
// ---- 3. Chargement des données ----
async function loadArticlesData(){try{articles=await api('/api/admin/articles');renderArticles()}catch(e){notice(e.message)}}
async function renderArticles(){$('#articlesList').innerHTML=articles.length?articles.map(a=>`<article class="data-row"><div><h3>${esc(a.title)} <span class="status ${a.status}">${a.status==='published'?'Publié':'Brouillon'</span></h3><p>${esc(a.category)} · ${a.readMinutes||3} min · ${a.featured?'🌟 À la une':''} · ${esc(a.excerpt||'')}</p></div><div class="row-actions"><button class="edit" data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join(''):'<div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x=3 y=3 width=18 height=18></rect><circle cx=8 cy=8 r=2></circle><circle cx=16 cy=16 r=2></circle></svg>Aucun article pour le moment. Créez votre première actualité.</div>');}
$('#articlesList').onclick=async e=>{
  const edit=e.target.closest('.edit'),del=e.target.closest('.delete');
  if(edit){const article=articles.find(a=>a.id==edit.dataset.edit);await loadCategories();openEditor('article',article)}
  if(del&&confirm('Supprimer définitivement cet article ?')){await api(`/api/admin/articles/${del.dataset.delete}`,{method:'DELETE'});loadArticlesData();loadDashboard();toast('Article supprimé.')}
  e.stopPropagation()
}
async function loadEditionsData(){try{editions=await api('/api/admin/editions');renderEditions()}catch(e){notice(e.message)}}
async function renderEditions(){$('#editionsList').innerHTML=editions.length?editions.map(a=>`<article class="data-row"><div><h3>${esc(a.title)} <span class="status ${a.status}">${a.status==='published'?'Publié':'Brouillon'</span></h3><p>${esc(a.edition_date)} · ${esc(a.description||'')} · <a href="${esc(a.pdf_url)}" target="_blank">Voir le PDF</a></p></div><div class="row-actions"><button class="edit" data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join(''):'<div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x=3 y=3 width=18 height=18></rect><circle cx=8 cy=8 r=2></circle><circle cx=16 cy=16 r=2></circle></svg>Aucune édition PDF. Ajoutez votre premier numéro.</div>');}
$('#editionsList').onclick=async e=>{
  const edit=e.target.closest('.edit'),del=e.target.closest('.delete');
  if(edit){await loadEditionsData();openEditor('edition',editions.find(a=>a.id==edit.dataset.edit))}
  if(del&&confirm('Supprimer cette édition ?')){await api(`/api/admin/editions/${del.dataset.delete}`,{method:'DELETE'});loadEditionsData();loadDashboard();toast('Édition supprimée.')}
  e.stopPropagation()
}
async function loadCategoriesData(){try{categories=await api('/api/admin/categories');renderCategories()}catch(e){notice(e.message)}}
async function renderCategories(){$('#categoriesList').innerHTML=categories.map(a=>`<article class="data-row"><div><h3>${esc(a.name)}</h3><p>${esc(a.description||'Sans description')} · ordre ${a.sort_order}</p></div><div class="row-actions"><button class="edit" data-edit="${a.id}">Modifier</button><button class="delete" data-delete="${a.id}">Supprimer</button></div></article>`).join('');}
$('#categoriesList').onclick=async e=>{
  const edit=e.target.closest('.edit'),del=e.target.closest('.delete');
  if(edit){await loadCategoriesData();openEditor('category',categories.find(a=>a.id==edit.dataset.edit))}
  if(del&&confirm('Supprimer cette rubrique ? Les articles associés ne seront pas supprimés.')){await api(`/api/admin/categories/${del.dataset.delete}`,{method:'DELETE'});loadCategoriesData();toast('Rubrique supprimée.')}
  e.stopPropagation()
}
// ---- 4. Sélecteur de catégorie pour l'éditeur ----
function loadCategorySelectForEditor(){const s=$('#articleCategory');if(!s.length)return;$$('option',s).forEach(o=>o.remove());const cats=categories.length?categories:await api('/api/admin/categories');cats.forEach(c=>{const opt=document.createElement('option');opt.value=c.id||'';opt.textContent=esc(c.name);s.appendChild(opt)})}
// ---- 5. Fenêtre d'édition ----
function openEditor(type,item={}){
  editorType=type;
  const dlg=$('#editorDialog');
  $('#articleFields').hidden=type!=='article';
  $('#editionFields').hidden=type!=='edition';
  $('#categoryFields').hidden=type!=='category';
  $('#dialogTitle').textContent=type==='article'?(item.id?'Modifier un article':'Nouvel article'):type==='edition'?(item.id?'Modifier une édition':'Ajouter une édition PDF'):(item.id?'Modifier une rubrique':'Nouvelle rubrique');
  $('#dialogKicker').textContent=type==='article'?'Rédaction':type==='edition'?'Bibliothèque PDF':'Organisation';
  const fields=$(`#${type}Fields`),form=$('#editorForm');
  form.reset();
  // Réinitialiser et remplir les champs
  fields.querySelectorAll('[name]').forEach(el=>{
    if(item[el.name]!==undefined){
      if(el.type==='checkbox')el.checked=!!item[el.name];
      else el.value=item[el.name]??''
    }
  });
  // Charger les catégories si nécessaire
  if(type==='article')loadCategorySelectForEditor();
  dlg.showModal()
}
// ---- 6. Nouvel article/édition/ rubrique ----
$('#newArticle').onclick=async()=>{await loadCategories();openEditor('article')};
$('#newEdition').onclick=()=>openEditor('edition');
$('#newCategory').onclick=()=>openEditor('category');
$('#closeDialog').onclick=$('#cancelDialog').onclick=()=>$('#editorDialog').close();
// ---- 7. Soumission du formulaire d'édition ----
$('#editorForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const fields=$(`#${editorType}Fields`),data=Object.fromEntries(new FormData(fields).entries());
  if(fields.querySelector('[name="featured"]'))data.featured=fields.querySelector('[name="featured"]').checked;
  try{
    const endpoint={article:'/api/admin/articles',edition:'/api/admin/editions',category:'/api/admin/categories'}[editorType];
    await api(endpoint,{method:'POST',body:JSON.stringify(data)});
    $('#editorDialog').close();toast('Modifications enregistrées.');
    if(editorType==='article'){await loadArticlesData();loadDashboard()}
    if(editorType==='edition'){await loadEditionsData();loadDashboard()}
    if(editorType==='category'){await loadCategoriesData();renderCategories()}
  }catch(err){notice(err.message)}
});
// ---- 8. Boutons upload ----
$$('.uploadBtn').forEach(b=>{
  b.addEventListener('click',async()=>{
    const file=$(`#${b.dataset.upload}`).files[0];
    if(!file)return notice('Choisissez tout d\'abord un fichier.');
    const fd=new FormData();fd.append('file',file);
    b.disabled=true;
    try{
      const d=await api('/api/admin/upload',{method:'POST',body:fd});
      $(`#${editorType}Fields [name="${b.dataset.target}"]`).value=d.url;
      toast('Fichier téléversé.')
    }catch(e){notice(e.message)}
    finally{b.disabled=false}
  })
});
// ---- 9. Paramètres du site ----
$('#settingsForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const d=Object.fromEntries(new FormData(e.currentTarget));
  try{
    await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(d)});
    toast('Les textes du site ont été mis à jour.');
    // Mise à jour affichage immédiat
    loadSettings()
  }catch(err){notice(err.message)}
});
// ---- 10. Changement de mot de passe ----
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
    showLogin('Mot de passe modifié. Reconnectez-vous avec le nouveau mot de passe.')
  }catch(error){
    err.textContent=error.message
  }finally{btn.disabled=false}
});
// ---- 11. Initialisation ----
async function init(){
  purgeBrowserTokens();
  const state=await checkSession();
  if(state==='authenticated'){showApp();loadDashboard();loadSettings();return}
  showLogin();
  if(state==='error')$('#loginError').textContent='Le serveur est momentanément indisponible. Réessayez dans un instant.'
}
$$('.nav-btn').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
$$('[data-go]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.go)));
init();