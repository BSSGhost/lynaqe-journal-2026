const $ = (selector, root = document) => root.querySelector(selector);
const toast = (message) => { const node = $('#toast'); if (!node) return; node.textContent = message; node.classList.add('show'); window.setTimeout(() => node.classList.remove('show'), 3600); };
$('#year').textContent = new Date().getFullYear();
$('#todayDate').textContent = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date()).toUpperCase();
const nav = $('#mainNav'); $('#menuToggle')?.addEventListener('click', () => nav.classList.toggle('open'));
nav?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => nav.classList.remove('open')));
window.addEventListener('scroll', () => { const doc = document.documentElement; const max = doc.scrollHeight - doc.clientHeight; $('#readingProgress').style.width = `${max > 0 ? doc.scrollTop / max * 100 : 0}%`; });
const revealObserver = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('visible'); revealObserver.unobserve(entry.target); } }), { threshold: .1 });
document.querySelectorAll('.reveal').forEach(el => revealObserver.observe(el));
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function imageStyle(url) { return url ? `style="background-image:linear-gradient(0deg,#10152255,#10152208),url('${esc(url).replace(/'/g,'%27')}');background-size:cover;background-position:center"` : ''; }
function openArticle(article, index) {
 const modal = $('#articleReader');
 if (!modal) return;
 const image = $('#readerImage');
 image.style.backgroundImage = article.imageUrl ? `linear-gradient(0deg,#0b1930aa,#0b193022),url("${String(article.imageUrl).replace(/["\\\\]/g,'') }")` : 'linear-gradient(135deg,#152a45,#344b68)';
 image.hidden = !article.imageUrl;
 $('#readerCategory').textContent = article.category || 'ACTUALITÉ';
 $('#readerNumber').textContent = `LECTURE · ${String(index + 1).padStart(2,'0')}`;
 $('#readerTitle').textContent = article.title || 'Actualité du LYNAQE';
 $('#readerExcerpt').textContent = article.excerpt || '';
 $('#readerMeta').textContent = `LE JOURNAL DU LYNAQE  ·  ${article.readMinutes || 3} MIN DE LECTURE`;
 const body = $('#readerBody');
 body.textContent = article.content || article.excerpt || 'Aucun texte complémentaire.';
 body.style.whiteSpace = 'pre-wrap';
 modal.classList.add('is-opening');
 modal.hidden = false;
 document.body.classList.add('reader-open');
 requestAnimationFrame(() => { modal.classList.add('is-visible'); modal.classList.remove('is-opening'); });
 $('#readerClose').focus();
}
function closeArticle() {
 const modal = $('#articleReader');
 if (!modal || modal.hidden) return;
 modal.classList.remove('is-visible');
 document.body.classList.remove('reader-open');
 window.setTimeout(() => { modal.hidden = true; }, 280);
}
function renderNews(articles) {
 const grid = $('#newsGrid');
 if (!articles.length) { grid.innerHTML = '<div class="edition-empty"><h3>Aucune actualité publiée pour le moment.</h3><p>Revenez bientôt découvrir les nouvelles du LYNAQE.</p></div>'; return; }
 grid.innerHTML = articles.slice(0,3).map((article,index) => `<article class="news-card reveal" style="--card-index:${index}"><button class="news-open" type="button" data-news-index="${index}" aria-label="Lire : ${esc(article.title)}"><div class="news-image" ${imageStyle(article.imageUrl)}><span class="card-number">${String(index+1).padStart(2,'0')}</span><span class="photo-tag">${esc(article.category || 'ACTUALITÉ')}</span><span class="news-image-action">DÉCOUVRIR <b>↗</b></span></div><div class="news-content"><div class="article-meta"><span>LYNAQE · À LA UNE</span><span>${article.readMinutes || 3} MIN</span></div><h3>${esc(article.title)}</h3><p>${esc(article.excerpt || '')}</p><span class="news-read-link">Lire l'article <b>→</b></span></div></button></article>`).join('');
 grid.querySelectorAll('.reveal').forEach(el => revealObserver.observe(el));
 grid.querySelectorAll('[data-news-index]').forEach(button => button.addEventListener('click', () => openArticle(articles[Number(button.dataset.newsIndex)], Number(button.dataset.newsIndex))));
}
function renderEditions(editions) {
 const grid = $('#editionGrid'); $('#editionCount').textContent = `${editions.length} NUMÉRO${editions.length > 1 ? 'S' : ''}`;
 if (!editions.length) { grid.innerHTML = `<div class="edition-empty"><span class="empty-book">▤</span><h3>La première édition arrive bientôt.</h3><p>Dès qu'un numéro sera publié par la rédaction, il sera disponible ici en lecture et en téléchargement.</p></div>`; return; }
 grid.innerHTML = editions.map((edition,index) => `<article class="edition-card reveal"><div class="edition-cover" ${imageStyle(edition.cover_url)}><span class="cover-kicker">LE JOURNAL DU LYNAQE · ${esc(edition.edition_date)}</span><strong>${esc(edition.title)}</strong><small>ÉDITION NUMÉRIQUE · ${String(index+1).padStart(2,'0')}</small></div><div class="edition-info"><h3>${esc(edition.title)}</h3><p>${esc(edition.edition_date)}${edition.description ? ` · ${esc(edition.description)}` : ''}</p><div class="edition-actions"><a class="edition-read" href="${esc(edition.pdf_url)}" target="_blank" rel="noopener">LIRE LE PDF ↗</a><a class="edition-download" href="${esc(edition.pdf_url)}" download>TÉLÉCHARGER ↓</a></div></div></article>`).join('');
 grid.querySelectorAll('.reveal').forEach(el => revealObserver.observe(el));
}
(async () => { try { const response = await fetch('/api/public/home'); if (!response.ok) throw new Error('Contenus indisponibles'); const data = await response.json(); const articles = data.articles || []; const featured = articles.filter(article => article.featured); const selected = [...featured, ...articles.filter(article => !article.featured)].slice(0,3); renderNews(selected); renderEditions(data.editions || []); } catch (error) { console.warn(error); $('#editionCount').textContent = 'INDISPONIBLE'; } })();
$('#contributeForm').addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; if (!form.reportValidity()) return; const button = form.querySelector('button[type="submit"]'); const original = button.innerHTML; button.disabled = true; button.textContent = 'Envoi en cours…'; try { const response = await fetch('/api/public/contributions', { method:'POST', body:new FormData(form) }); const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Impossible de transmettre la contribution.'); $('#formSuccess').hidden = false; form.reset(); toast('Votre contribution a été envoyée à la rédaction.'); } catch (error) { toast(error.message || 'Une erreur est survenue. Réessayez.'); } finally { button.disabled = false; button.innerHTML = original; } });

$('#readerClose')?.addEventListener('click', closeArticle);
$('#articleReader')?.addEventListener('click', event => { if (event.target === $('#articleReader')) closeArticle(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeArticle(); });
