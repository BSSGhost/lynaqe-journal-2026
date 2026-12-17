var articles = [];
function esc(s) { return s; }
function renderArticles() { 
  var ul = document.createElement('ul');
  if (articles.length) {
    articles.forEach(function(a) {
      var li = document.createElement('li');
      var h3 = document.createElement('h3');
      var t = document.createTextNode(esc(a.title));
      h3.appendChild(t);
      var p = document.createElement('p');
      var c = document.createTextNode(esc(a.category) + " · " + esc(a.excerpt));
      p.appendChild(c);
      li.appendChild(h3);
      li.appendChild(p);
      ul.appendChild(li);
    });
  }
  $('#articlesList').innerHTML = '';
  $('#articlesList').appendChild(ul);
}