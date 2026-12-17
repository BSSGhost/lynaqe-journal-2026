function test() {
  const a = { status: 'published', title: 'Test', category: 'Cat', readMinutes: 3, featured: true, excerpt: 'Excerpt' };
  return `<article><h3>${a.title} <span class="status ${a.status}">${a.status==='published'?'Publié':'Brouillon'</span></h3><p>${a.category} · ${a.readMinutes||3} min · ${a.featured?'En vedette':''} · ${a.excerpt}</p></article>`;
}