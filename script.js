const $=(s,root=document)=>root.querySelector(s), $$=(s,root=document)=>[...root.querySelectorAll(s)];
const toast=(message)=>{const t=$('#toast');t.textContent=message;t.classList.add('show');clearTimeout(window.__toastTimer);window.__toastTimer=setTimeout(()=>t.classList.remove('show'),3200)};
$('#todayDate').textContent=new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'long',year:'numeric'}).format(new Date()).toUpperCase();
$('#year').textContent=new Date().getFullYear();
const menu=$('#mainNav');$('#menuToggle').addEventListener('click',()=>menu.classList.toggle('open'));$$('#mainNav a').forEach(a=>a.addEventListener('click',()=>menu.classList.remove('open')));
window.addEventListener('scroll',()=>{const h=document.documentElement;$('#readingProgress').style.width=((h.scrollTop)/(h.scrollHeight-h.clientHeight)*100)+'%'});
const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('visible');observer.unobserve(e.target)}}),{threshold:.12});$$('.reveal').forEach(el=>observer.observe(el));
let activeFilter='Tout';
function filterArticles(){const q=$('#searchInput').value.toLocaleLowerCase('fr');let shown=0;$$('#articleGrid .news-card').forEach(card=>{const ok=(activeFilter==='Tout'||card.dataset.category===activeFilter)&&(`${card.dataset.title} ${card.dataset.description} ${card.dataset.category}`).toLocaleLowerCase('fr').includes(q);card.hidden=!ok;if(ok)shown++});$('#emptyState').hidden=shown!==0}
$$('#filters .filter').forEach(btn=>btn.addEventListener('click',()=>{$$('#filters .filter').forEach(b=>b.classList.remove('active'));btn.classList.add('active');activeFilter=btn.dataset.filter;filterArticles()}));$('#searchInput').addEventListener('input',filterArticles);
$$('.save-btn').forEach(btn=>btn.addEventListener('click',()=>{btn.classList.toggle('saved');btn.textContent=btn.classList.contains('saved')?'♥':'♡';toast(btn.classList.contains('saved')?'Article ajouté à vos favoris sur cet appareil.':'Article retiré des favoris.')}));
const modal=$('#articleModal');$$('.open-article').forEach(btn=>btn.addEventListener('click',()=>{const card=btn.closest('.article-card');$('#modalTitle').textContent=card.dataset.title;$('#modalDescription').textContent=card.dataset.description;modal.classList.add('open');modal.setAttribute('aria-hidden','false');document.body.style.overflow='hidden'}));function closeModal(){modal.classList.remove('open');modal.setAttribute('aria-hidden','true');document.body.style.overflow=''}$$('[data-close]').forEach(el=>el.addEventListener('click',closeModal));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();$('#lightbox').classList.remove('open')}});
const lightbox=$('#lightbox');$$('.gallery-item').forEach(btn=>btn.addEventListener('click',()=>{$('#lightboxCaption').textContent=btn.dataset.caption;lightbox.classList.add('open');lightbox.setAttribute('aria-hidden','false')}));$$('[data-lightbox-close]').forEach(b=>b.addEventListener('click',()=>lightbox.classList.remove('open')));lightbox.addEventListener('click',e=>{if(e.target===lightbox)lightbox.classList.remove('open')});
const pollKey='lynaqe-poll-v1';let votes=JSON.parse(localStorage.getItem(pollKey)||'{}');const options=["Plus d'activités culturelles","Des clubs scientifiques et tech","Davantage de compétitions sportives","Un lycée plus vert et propre"];function renderPoll(){const total=Object.values(votes).reduce((a,b)=>a+b,0);$('#pollBars').innerHTML=options.map(o=>{const n=votes[o]||0,p=total?Math.round(n/total*100):0;return `<div class="result-line"><div class="result-label"><span>${o}</span><b>${p}%</b></div><div class="result-track"><div class="result-fill" style="width:${p}%"></div></div></div>`}).join('');$('#pollForm').hidden=true;$('#pollResults').hidden=false}
if(localStorage.getItem('lynaqe-voted'))renderPoll();
$('#pollForm').addEventListener('submit',e=>{e.preventDefault();const selected=$('input[name="poll"]:checked');if(!selected){toast('Choisissez une réponse avant de voter.');return}votes[selected.value]=(votes[selected.value]||0)+1;localStorage.setItem(pollKey,JSON.stringify(votes));localStorage.setItem('lynaqe-voted','1');renderPoll()});
$('#resetVote').addEventListener('click',()=>{localStorage.removeItem('lynaqe-voted');$('#pollForm').hidden=false;$('#pollResults').hidden=true});
$('#contributeForm').addEventListener('submit',e=>{e.preventDefault();if(!e.currentTarget.reportValidity())return;const d=Object.fromEntries(new FormData(e.currentTarget).entries());const body=`Bonjour l'équipe LYNAQE Journal,\n\nJe souhaite proposer une contribution.\nNom : ${d.name}\nClasse : ${d.class||'Non précisée'}\nE-mail : ${d.email}\nType : ${d.type}\n\nMa proposition :\n${d.message}\n\nMerci.`;const mailto=`mailto:?subject=${encodeURIComponent('Contribution — LYNAQE Journal')}&body=${encodeURIComponent(body)}`;$('#formSuccess').hidden=false;const link=document.createElement('a');link.href=mailto;link.click();toast('Votre application e-mail va s’ouvrir pour transmettre la proposition.')});
$('#newsletterForm').addEventListener('submit',e=>{e.preventDefault();toast('Merci ! La newsletter sera activée lors de la connexion du service e-mail.');e.currentTarget.reset()});

// Bibliothèque des éditions PDF : ajouter les numéros dans editions.json.
(async function loadJournalEditions(){
  const grid=document.querySelector('#editionGrid');
  const count=document.querySelector('#editionCount');
  if(!grid||!count)return;
  try{
    const response=await fetch('editions.json');
    if(!response.ok)throw new Error('Manifest unavailable');
    const data=await response.json();
    const editions=Array.isArray(data.editions)?data.editions:[];
    count.textContent=`${editions.length} NUMÉRO${editions.length>1?'S':''}`;
    if(!editions.length){
      grid.innerHTML='<div class="edition-empty"><span class="empty-book">▤</span><h3>La première édition arrive bientôt.</h3><p>La bibliothèque est prête. Dès que la rédaction ajoute un numéro PDF validé, sa couverture et ses boutons de lecture et de téléchargement apparaîtront ici.</p></div>';
      return;
    }
    grid.innerHTML=editions.map((edition,index)=>{
      const pdf=String(edition.pdf||'').replace(/"/g,'&quot;');
      const title=String(edition.title||`Édition ${index+1}`).replace(/[<>]/g,'');
      const date=String(edition.date||'').replace(/[<>]/g,'');
      const desc=String(edition.description||'').replace(/[<>]/g,'');
      const cover=String(edition.coverTitle||title).replace(/[<>]/g,'');
      return `<article class="edition-card reveal"><div class="edition-cover"><span class="cover-kicker">LYNAQE JOURNAL · ${date}</span><strong>${cover}</strong><small>ÉDITION NUMÉRIQUE · ${String(index+1).padStart(2,'0')}</small></div><div class="edition-info"><h3>${title}</h3><p>${date}${desc?' · '+desc:''}</p><div class="edition-actions"><a class="edition-read" href="${pdf}" target="_blank" rel="noopener">LIRE LE PDF ↗</a><a class="edition-download" href="${pdf}" download>TÉLÉCHARGER ↓</a></div></div></article>`;
    }).join('');
    grid.querySelectorAll('.reveal').forEach(el=>observer?observer.observe(el):el.classList.add('visible'));
  }catch(error){
    count.textContent='ARCHIVES';
    grid.innerHTML='<div class="edition-empty"><span class="empty-book">▤</span><h3>Bibliothèque du journal</h3><p>Ajoutez les éditions PDF validées dans le dossier pdf et renseignez le fichier editions.json pour les publier.</p></div>';
  }
})();
