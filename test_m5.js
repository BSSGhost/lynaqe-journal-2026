function test() {
  const a = { readMinutes: 3, featured: true };
  return `${a.readMinutes||3}·${a.status==='published'?'Publié':'Brouillon'}`;
}