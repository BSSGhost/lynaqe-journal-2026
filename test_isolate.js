// Test 1: basic string concat
function test1() { var html=''; html+='<li>'+esc(a.title)+'</li>'; }

// Test 2: with · character
function test2() { var html=''; html+='<li>'+'min · '+'</li>'; }

// Test 3: with function call inside concat
function esc(s) { return s; }
function test3() { var html=''; html+='<li>'+esc(a.title)+'</li>'; }

// Test 4: the exact pattern from the file
function test4() { var html=''; html+='<li><h3>'+esc(a.title)+'</h3><p>'+esc(a.category)+' min · '+esc(a.excerpt)+'</p></li>'; }