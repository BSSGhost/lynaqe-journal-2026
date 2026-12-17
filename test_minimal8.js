function test() {
  const a = { status: 'published', title: 'Test Title', category: 'Cat', readMinutes: 3, featured: true, excerpt: 'Test' };
  return `<article class="data-row"><div><h3>${a.title} <span class="status ${a.status}">${a.status==='published'?'Publié':'Brouillon'</span></h3><p>${a.category} · ${a.readMinutes||3} min · ${a.featured?'En vedette':''} · ${a.excerpt}</p></div></article>`;
}