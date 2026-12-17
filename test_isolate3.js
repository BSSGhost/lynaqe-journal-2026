// Test 3: with function call inside concat
function esc(s) { return s; }
function test3() { var html=''; html+='<li>'+esc(a.title)+'</li>'; }