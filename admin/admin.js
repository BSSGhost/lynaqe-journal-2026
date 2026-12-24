const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let articles = [];
let editions = [];
let categories = [];
let settings = {};
let editorType = "article";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );

const LEGACY_TOKEN_KEYS = ["lynaqe_admin_token"];

function purgeBrowserTokens() {
  try {
    LEGACY_TOKEN_KEYS.forEach((k) => {
      sessionStorage.removeItem(k);
      localStorage.removeItem(k);
    });
  } catch (_) {}
}

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function api(url, opts = {}) {
  const { handleAuth = true, ...fetchOpts } = opts;
  const isForm = fetchOpts.body instanceof FormData;

  const headers = {
    ...(fetchOpts.body && !isForm
      ? { "Content-Type": "application/json" }
      : {}),
    ...(fetchOpts.headers || {}),
  };

  let response;

  try {
    response = await fetch(url, {
      ...fetchOpts,
      credentials: "same-origin",
      headers,
    });
  } catch (_) {
    throw new ApiError(
      "Impossible de joindre le serveur. Vérifiez votre connexion.",
      0,
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && handleAuth) {
      sessionExpired();
    }

    throw new ApiError(
      data.error || "Une erreur est survenue.",
      response.status,
    );
  }

  return data;
}

// ---- Notifications et confirmations intégrées au site ----

function confirmSite(message, title = "Confirmer la suppression") {
  const dialog = $("#confirmDialog");
  const text = $("#confirmMessage");
  const heading = $("#confirmTitle");
  if (!dialog || !text || !heading) return Promise.resolve(false);
  heading.textContent = title;
  text.textContent = message;
  return new Promise(resolve => {
    const yes = $("#confirmYes");
    const no = $("#confirmNo");
    const finish = value => {
      dialog.close();
      yes.removeEventListener("click", onYes);
      no.removeEventListener("click", onNo);
      dialog.removeEventListener("cancel", onCancel);
      resolve(value);
    };
    const onYes = () => finish(true);
    const onNo = () => finish(false);
    const onCancel = event => { event.preventDefault(); finish(false); };
    yes.addEventListener("click", onYes);
    no.addEventListener("click", onNo);
    dialog.addEventListener("cancel", onCancel);
    dialog.showModal();
  });
}

// ---- Notifications ----

function toast(message) {
  const element = $("#toast");
  if (!element) return;

  element.textContent = message;
  element.classList.add("show");

  setTimeout(() => element.classList.remove("show"), 5000);
}

function notice(message) {
  const element = $("#notice");
  if (!element) return;

  element.textContent = message;
  element.hidden = false;

  setTimeout(() => (element.hidden = true), 5000);
}

// ---- Connexion administrateur ----
$("#loginForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const form = event.currentTarget;
  const passwordInput = $("#adminPassword");
  const errorElement = $("#loginError");
  const button = form.querySelector('button[type="submit"]');

  errorElement.textContent = "";
  $("#loginInfo").textContent = "";

  const password = passwordInput?.value || "";
  if (!password) {
    errorElement.textContent = "Veuillez saisir le mot de passe administrateur.";
    passwordInput?.focus();
    return;
  }

  button.disabled = true;
  button.textContent = "Connexion en cours…";

  try {
    await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password }),
      handleAuth: false,
    });

    // Le navigateur conserve automatiquement le cookie HttpOnly reçu du serveur.
    const state = await checkSession();
    if (state !== "authenticated") {
      throw new ApiError(
        "Le serveur a accepté le mot de passe, mais la session n'a pas pu être confirmée. Réessayez.",
        401,
      );
    }

    passwordInput.value = "";
    showApp();
    await loadDashboard();
    await loadSettings();
  } catch (error) {
    errorElement.textContent = error.message || "Connexion impossible. Réessayez.";
    passwordInput?.focus();
    passwordInput?.select();
  } finally {
    button.disabled = false;
    button.textContent = "Accéder à l'espace rédaction";
  }
});

$("#togglePassword")?.addEventListener("click", () => {
  const input = $("#adminPassword");
  const button = $("#togglePassword");
  if (!input || !button) return;
  const visible = input.type === "password";
  input.type = visible ? "text" : "password";
  button.textContent = visible ? "Masquer" : "Afficher";
  button.setAttribute("aria-pressed", String(visible));
  button.setAttribute(
    "aria-label",
    visible ? "Masquer le mot de passe" : "Afficher le mot de passe",
  );
});

$("#logoutBtn")?.addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST", handleAuth: false });
  } catch (_) {
    // Même si la requête échoue, l'interface revient à l'écran de connexion.
  }
  showLogin("Vous êtes déconnecté.");
});

// ---- Navigation ----

function showPage(page) {
  $$(".page").forEach((p) => {
    p.classList.toggle("active", p.id === `page-${page}`);
  });

  $$(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.page === page);
  });

  const titles = {
    dashboard: "Vue d'ensemble",
    articles: "Actualités du LYNAQE",
    editions: "Éditions PDF",
    categories: "Rubriques",
    settings: "Sécurité de la rédaction",
  };

  $("#pageTitle").textContent = titles[page] || "";

  if (page === "articles") loadArticlesData();
  if (page === "editions") loadEditionsData();
  if (page === "contributions") loadContributionsData();
  if (page === "categories") loadCategoriesData();
  if (page === "settings") loadSettings();
}

// ---- Gestion de la session ----

function resetSensitiveUI() {
  $$('input[type="password"], #adminPassword').forEach((input) => {
    input.value = "";
    input.type = "password";
  });

  const toggle = $("#togglePassword");

  if (toggle) {
    toggle.textContent = "Afficher";
    toggle.setAttribute("aria-pressed", "false");
    toggle.setAttribute("aria-label", "Afficher le mot de passe");
  }

  $("#passwordForm")?.reset();

  const passwordError = $("#passwordError");
  if (passwordError) passwordError.textContent = "";

  const dialog = $("#editorDialog");
  if (dialog?.open) dialog.close();

  articles = [];
  editions = [];
  categories = [];
  settings = {};
}

function showLogin(message = "") {
  resetSensitiveUI();

  $("#bootView").hidden = true;
  $("#appView").hidden = true;
  $("#loginView").hidden = false;

  $("#loginError").textContent = "";
  $("#loginInfo").textContent = message;

  setTimeout(() => $("#adminPassword")?.focus(), 0);
}

function showApp() {
  $("#bootView").hidden = true;
  $("#loginView").hidden = true;
  $("#appView").hidden = false;

  $("#loginError").textContent = "";
  $("#loginInfo").textContent = "";

  showPage("dashboard");
}

function sessionExpired() {
  const app = $("#appView");

  if (app && !app.hidden) {
    showLogin("Votre session a expiré. Veuillez vous reconnecter.");
  }
}

async function checkSession() {
  try {
    await api("/api/auth/me", { handleAuth: false });
    return "authenticated";
  } catch (error) {
    return error.status === 401 ? "anonymous" : "error";
  }
}

// ---- Tableau de bord ----

async function loadDashboard() {
  try {
    const data = await api("/api/admin/dashboard", {
      handleAuth: false,
    });

    $("#statArticles").textContent = data.articles?.total || 0;
    $("#statPublished").textContent = data.articles?.published || 0;
    $("#statEditions").textContent = data.editions?.total || 0;
    $("#statCategories").textContent = data.categories ?? 0;
    $("#statContributions").textContent = data.contributions?.pending ?? 0;
  } catch (error) {
    notice("Les statistiques n’ont pas pu être chargées : " + error.message);
  }
}

// ---- Articles ----

async function loadArticlesData() {
  try {
    articles = await api("/api/admin/articles");

    if (!Array.isArray(articles)) {
      articles = [];
    }

    renderArticles();
  } catch (error) {
    notice(error.message);
  }
}

function renderArticles() {
  const list = $("#articlesList");
  if (!list) return;

  if (!articles.length) {
    list.innerHTML =
      '<div class="empty">Aucun article pour le moment. Créez votre première actualité.</div>';
    return;
  }

  list.innerHTML = articles
    .map(
      (article) => `
    <article class="data-row">
      <div><h3>${esc(article.title)}</h3>
      <p>${esc(article.category)} · ${esc(article.readMinutes || "")} min · ${esc(article.excerpt)}</p>
      <span class="status ${article.status}">${article.status === "published" ? "Publié" : "Brouillon"}</span>
      <div class="row-actions"><button class="edit" data-edit-article="${article.id}">Modifier</button><button class="delete" data-delete-article="${article.id}">Supprimer</button></div></div>
    </article>
  `,
    )
    .join("");
  list.querySelectorAll('[data-edit-article]').forEach(btn=>btn.addEventListener('click',async()=>{await loadCategoriesData();const item=articles.find(a=>String(a.id)===btn.dataset.editArticle);if(item)openEditor('article',item);}));
  list.querySelectorAll('[data-delete-article]').forEach(btn=>btn.addEventListener('click',async()=>{if(!(await confirmSite('Cette action supprimera définitivement cet article.','Supprimer cet article ?')))return;try{await api(`/api/admin/articles/${btn.dataset.deleteArticle}`,{method:'DELETE'});await loadArticlesData();await loadDashboard();toast('Article supprimé.');}catch(e){notice(e.message);}}));
}

// ---- Éditions PDF ----

async function loadEditionsData() {
  try {
    editions = await api("/api/admin/editions");

    if (!Array.isArray(editions)) {
      editions = [];
    }

    renderEditions();
  } catch (error) {
    notice(error.message);
  }
}

function renderEditions() {
  const list = $("#editionsList");
  if (!list) return;

  if (!editions.length) {
    list.innerHTML = '<div class="empty">Aucune édition pour le moment.</div>';
    return;
  }

  list.innerHTML = editions
    .map(
      (edition) => `
    <article class="data-row">
      <div><h3>${esc(edition.title)}</h3>
      <p>${esc(edition.edition_date || edition.editionDate || '')} · ${esc(edition.description || "")}</p>
      <span class="status ${edition.status}">${edition.status === "published" ? "Publiée" : "Brouillon"}</span>
      <div class="row-actions"><button class="edit" data-edit-edition="${edition.id}">Modifier</button><button class="delete" data-delete-edition="${edition.id}">Supprimer</button></div></div>
    </article>
  `,
    )
    .join("");
  list.querySelectorAll('[data-edit-edition]').forEach(btn=>btn.addEventListener('click',()=>{const item=editions.find(a=>String(a.id)===btn.dataset.editEdition);if(item)openEditor('edition',{...item,editionDate:item.edition_date,pdfUrl:item.pdf_url,coverUrl:item.cover_url});}));
  list.querySelectorAll('[data-delete-edition]').forEach(btn=>btn.addEventListener('click',async()=>{if(!(await confirmSite('Cette action supprimera définitivement cette édition PDF.','Supprimer cette édition ?')))return;try{await api(`/api/admin/editions/${btn.dataset.deleteEdition}`,{method:'DELETE'});await loadEditionsData();await loadDashboard();toast('Édition supprimée.');}catch(e){notice(e.message);}}));
}

// ---- Contributions des élèves ----
let contributions = [];
async function loadContributionsData() {
  try { contributions = await api('/api/admin/contributions'); renderContributions(); }
  catch (error) { notice(error.message); }
}
function renderContributions() {
  const list = $('#contributionsList'); if (!list) return;
  if (!contributions.length) { list.innerHTML = '<div class="empty">Aucune contribution reçue pour le moment.</div>'; return; }
  const labels = {pending:'En attente',accepted:'Acceptée',rejected:'Refusée'};
  list.innerHTML = contributions.map(c => `<article class="data-row contribution-row"><div class="contribution-copy"><h3>${esc(c.title || c.type || 'Contribution sans titre')} <span class="status ${c.status}">${labels[c.status] || c.status}</span></h3><p><b>${esc(c.name)}</b> · ${esc(c.studentClass || 'Classe non précisée')} · ${esc(c.email)} · ${esc(c.type)}</p><p>${esc(c.message)}</p>${c.imageUrl ? `<p class="contribution-file">📎 <a href="${esc(c.imageUrl)}" target="_blank" rel="noopener">Ouvrir l’image originale</a> · <a href="${esc(c.imageUrl)}?download=1">Télécharger</a></p><a href="${esc(c.imageUrl)}" target="_blank" rel="noopener"><img class="contribution-preview" src="${esc(c.imageUrl)}" alt="Image jointe à la contribution" loading="lazy"></a>` : '<p class="contribution-file">Aucune image jointe</p>'}<small>Reçue le ${new Date(c.createdAt).toLocaleString('fr-FR')}</small></div><div class="row-actions"><button data-contribution-status="accepted" data-id="${c.id}">Accepter</button><button data-contribution-status="rejected" data-id="${c.id}">Refuser</button><button class="delete" data-contribution-delete="${c.id}">Supprimer</button></div></article>`).join('');
  list.querySelectorAll('[data-contribution-status]').forEach(btn=>btn.addEventListener('click',async()=>{try{await api(`/api/admin/contributions/${btn.dataset.id}`,{method:'PATCH',body:JSON.stringify({status:btn.dataset.contributionStatus})});await loadContributionsData();await loadDashboard();toast('Statut de la contribution mis à jour.');}catch(e){notice(e.message);}}));
  list.querySelectorAll('[data-contribution-delete]').forEach(btn=>btn.addEventListener('click',async()=>{if(!(await confirmSite('Cette contribution sera définitivement supprimée.','Supprimer la contribution ?')))return;try{await api(`/api/admin/contributions/${btn.dataset.contributionDelete}`,{method:'DELETE'});await loadContributionsData();await loadDashboard();toast('Contribution supprimée.');}catch(e){notice(e.message);}}));
}

// ---- Rubriques ----

async function loadCategoriesData() {
  try {
    categories = await api("/api/admin/categories");

    if (!Array.isArray(categories)) {
      categories = [];
    }

    renderCategories();
  } catch (error) {
    notice(error.message);
  }
}

function renderCategories() {
  const list = $("#categoriesList");
  if (!list) return;

  if (!categories.length) {
    list.innerHTML = '<div class="empty">Aucune rubrique pour le moment.</div>';
    return;
  }

  list.innerHTML = categories
    .map(
      (category) => `
    <li>
      <h3>${esc(category.name)}</h3>
      <p>${esc(category.description || "")}</p>
    </li>
  `,
    )
    .join("");
}

// ---- Sélecteur des catégories ----

function loadCategorySelectForEditor() {
  const select = $("#articleCategory");
  if (!select) return;

  select.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Sélectionner une rubrique";
  select.appendChild(placeholder);

  categories.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.id || "";
    option.textContent = category.name || "";
    select.appendChild(option);
  });
}

// ---- Fenêtre d'édition ----

function openEditor(type, item = {}) {
  editorType = type;

  const dialog = $("#editorDialog");
  const form = $("#editorForm");

  if (!dialog || !form) return;

  if (type === "article") {
    loadCategorySelectForEditor();
  }

  $("#articleFields").hidden = type !== "article";
  $("#editionFields").hidden = type !== "edition";
  $("#categoryFields").hidden = type !== "category";

  // Les champs requis des autres formulaires ne doivent pas bloquer la validation.
  ["article", "edition", "category"].forEach((section) => {
    const sectionElement = $(`#${section}Fields`);
    sectionElement?.querySelectorAll("input, textarea, select, button").forEach((control) => {
      control.disabled = section !== type;
    });
  });

  $("#dialogTitle").textContent =
    type === "article"
      ? item.id
        ? "Modifier un article"
        : "Nouvel article"
      : type === "edition"
        ? item.id
          ? "Modifier une édition"
          : "Ajouter une édition PDF"
        : item.id
          ? "Modifier une rubrique"
          : "Nouvelle rubrique";

  $("#dialogKicker").textContent =
    type === "article"
      ? "Rédaction"
      : type === "edition"
        ? "Bibliothèque PDF"
        : "Organisation";

  form.reset();

  const fields = $(`#${type}Fields`);

  fields.querySelectorAll("[name]").forEach((element) => {
    if (item[element.name] !== undefined) {
      if (element.type === "checkbox") {
        element.checked = !!item[element.name];
      } else {
        element.value = item[element.name] ?? "";
      }
    }
  });

  dialog.showModal();
}

// ---- Nouveaux contenus ----

$("#newArticle")?.addEventListener("click", async () => {
  await loadCategoriesData();
  openEditor("article");
});

$("#newEdition")?.addEventListener("click", () => {
  openEditor("edition");
});

$("#newCategory")?.addEventListener("click", () => {
  openEditor("category");
});

$("#closeDialog")?.addEventListener("click", () => {
  $("#editorDialog").close();
});

$("#cancelDialog")?.addEventListener("click", () => {
  $("#editorDialog").close();
});

// ---- Enregistrement des contenus ----

$("#editorForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const fields = $(`#${editorType}Fields`);
  const data = {};

  fields.querySelectorAll("[name]").forEach((element) => {
    data[element.name] =
      element.type === "checkbox" ? element.checked : element.value;
  });

  try {
    const endpoints = {
      article: "/api/admin/articles",
      edition: "/api/admin/editions",
      category: "/api/admin/categories",
    };

    await api(endpoints[editorType], {
      method: "POST",
      body: JSON.stringify(data),
    });

    $("#editorDialog").close();
    toast("Modifications enregistrées.");

    if (editorType === "article") {
      await loadArticlesData();
      await loadDashboard();
    }

    if (editorType === "edition") {
      await loadEditionsData();
      await loadDashboard();
    }

    if (editorType === "category") {
      await loadCategoriesData();
      await loadDashboard();
    }
  } catch (error) {
    notice(error.message);
  }
});

// ---- Téléversement des fichiers ----

$$(".uploadBtn").forEach((button) => {
  button.addEventListener("click", async () => {
    const fileInput = $("#" + button.dataset.upload);
    const file = fileInput?.files?.[0];

    if (!file) {
      notice("Choisissez tout d’abord un fichier.");
      return;
    }

    const formData = new FormData();
    const bucket = fileInput.id.startsWith("edition") ? "editions" : "actualites";
    formData.append("bucket", bucket);
    formData.append("file", file);

    button.disabled = true;

    try {
      const result = await api("/api/admin/upload", {
        method: "POST",
        body: formData,
      });

      const fields = $(`#${editorType}Fields`);
      const target = [...fields.querySelectorAll("[name]")].find(
        (element) => element.name === button.dataset.target,
      );

      if (target) {
        target.value = result.url || "";
      }

      toast("Fichier téléversé.");
    } catch (error) {
      notice(error.message);
    } finally {
      button.disabled = false;
    }
  });
});

// ---- Paramètres du site ----

async function loadSettings() {
  try {
    settings = await api("/api/admin/settings");

    const form = $("#settingsForm");
    if (!form) return;

    for (const key in settings) {
      const field = form.elements.namedItem(key);

      if (!field) continue;

      if (field.type === "checkbox") {
        field.checked = !!settings[key];
      } else {
        field.value = settings[key] ?? "";
      }
    }
  } catch (error) {
    notice("Impossible de charger les paramètres : " + error.message);
  }
}

$("#settingsForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const data = Object.fromEntries(new FormData(event.currentTarget).entries());

  try {
    await api("/api/admin/settings", {
      method: "PUT",
      body: JSON.stringify(data),
    });

    toast("Les textes du site ont été mis à jour.");
    await loadSettings();
  } catch (error) {
    notice(error.message);
  }
});

// ---- Changement de mot de passe ----

$("#passwordForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const form = event.currentTarget;
  const errorElement = $("#passwordError");
  const button = form.querySelector("button");

  const data = Object.fromEntries(new FormData(form).entries());

  errorElement.textContent = "";

  if (data.newPassword !== data.confirmPassword) {
    errorElement.textContent =
      "La confirmation ne correspond pas au nouveau mot de passe.";
    return;
  }

  if (data.newPassword.length !== 8) {
    errorElement.textContent =
      "Le nouveau mot de passe doit contenir exactement 8 caractères.";
    return;
  }

  button.disabled = true;

  try {
    await api("/api/admin/password", {
      method: "POST",
      body: JSON.stringify(data),
    });

    purgeBrowserTokens();

    showLogin(
      "Mot de passe modifié. Reconnectez-vous avec le nouveau mot de passe.",
    );
  } catch (error) {
    errorElement.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

// ---- Navigation ----

$$(".nav-btn").forEach((button) => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

$$("[data-go]").forEach((button) => {
  button.addEventListener("click", () => {
    showPage(button.dataset.go);
  });
});

// ---- Thème clair / sombre ----
function applyAdminTheme(theme) {
  const selected = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.adminTheme = selected;
  const button = $("#themeBtn");
  if (button) {
    button.textContent = selected === "dark" ? "🌙" : "☀️";
    button.setAttribute("aria-label", selected === "dark" ? "Activer le thème clair" : "Activer le thème sombre");
    button.setAttribute("aria-pressed", String(selected === "dark"));
    button.title = selected === "dark" ? "Passer au thème clair" : "Passer au thème sombre";
  }
}
let adminTheme = "light";
try { adminTheme = localStorage.getItem("lynaqe-admin-theme") || "light"; } catch (_) {}
applyAdminTheme(adminTheme);
$("#themeBtn")?.addEventListener("click", () => {
  adminTheme = adminTheme === "dark" ? "light" : "dark";
  applyAdminTheme(adminTheme);
  try { localStorage.setItem("lynaqe-admin-theme", adminTheme); } catch (_) {}
});

// ---- Aide intégrée ----
const helpDialog = $("#helpDialog");
function closeHelpDialog() { if (helpDialog?.open) helpDialog.close(); }
$("#helpBtn")?.addEventListener("click", () => {
  if (helpDialog && !helpDialog.open) helpDialog.showModal();
});
$("#closeHelp")?.addEventListener("click", closeHelpDialog);
$("#closeHelpFooter")?.addEventListener("click", closeHelpDialog);
helpDialog?.addEventListener("click", (event) => {
  if (event.target === helpDialog) closeHelpDialog();
});

// ---- Initialisation ----

async function init() {
  purgeBrowserTokens();

  const state = await checkSession();

  if (state === "authenticated") {
    showApp();
    await loadDashboard();
    await loadSettings();
    return;
  }

  showLogin();

  if (state === "error") {
    $("#loginError").textContent =
      "Le serveur est momentanément indisponible. Réessayez dans un instant.";
  }
}

init();
