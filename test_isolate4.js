// Test 4: the exact pattern from the file
function esc(s) { return s; }
function test4() { var html=''; html+='<li><h3>'+esc(a.title)+'</h3><p>'+esc(a.category)+' min · '+esc(a.excerpt)+'</p></li>'; }