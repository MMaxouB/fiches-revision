/* Page « Mes quiz » : un petit quiz par fiche dev et cyber, réservé au compte administrateur.
   Mêmes comptes que la page Transcription (Supabase, session partagée). Les questions viennent de la base :
   les règles RLS ne les donnent qu'à l'administrateur, elles ne sont jamais dans le dépôt du site.
   Types : qcm {choix, rep}, multi {choix, rep:[…]}, ordre {items dans le bon ordre}, saisie {rep:[…], casse?}.
   Texte : `code` en ligne et blocs entre ``` ; tout le reste est échappé. */
(function () {
  "use strict";
  var K = window.TR_CONF, root = document.getElementById("quiz");
  if (!K || !root) return;
  var SEUIL = 0.8;                                   // « retenu » à partir de 8 sur 10 ou 4 sur 5
  var CLE_SESSION = "transcription.session", CLE_FILTRE = "mesquiz.filtre";
  var session = null, fiches = null, derniers = {}, S = null, filtre = "tout", emailSaisi = "";
  try { session = JSON.parse(localStorage.getItem(CLE_SESSION)); } catch (e) { session = null; }
  try { filtre = localStorage.getItem(CLE_FILTRE) || "tout"; } catch (e) { }

  function $(s) { return root.querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function pl(n, un, plus) { return n + " " + (n > 1 ? plus : un); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function ligne(s) { return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\n/g, "<br>"); }
  function fmt(s) {                                   // morceaux impairs = blocs de code
    return String(s).split("```").map(function (m, i) {
      return i % 2 ? '<pre class="mq-code"><code>' + esc(m.replace(/^[a-z0-9]*\n/, "").replace(/\n$/, "")) + "</code></pre>" : ligne(m.replace(/^\n+|\n+$/g, ""));
    }).join("");
  }
  function dateFr(iso) { try { return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); } catch (e) { return ""; } }

  /* ---------- session et données ---------- */
  function ecrireSession(s) { try { if (s) localStorage.setItem(CLE_SESSION, JSON.stringify(s)); else localStorage.removeItem(CLE_SESSION); } catch (e) { } }
  function appelAuth(chemin, corps) {
    return fetch(K.supabase + "/auth/v1/" + chemin, { method: "POST", headers: { apikey: K.cle, "Content-Type": "application/json" }, body: JSON.stringify(corps) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) throw new Error(/invalid login/i.test(JSON.stringify(d)) ? "E-mail ou mot de passe incorrect." : (d.error_description || d.msg || d.message || "Erreur " + r.status));
          return d;
        });
      });
  }
  function versSession(d) { return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600), user: { id: d.user.id, email: d.user.email } }; }
  function jeton() {
    if (!session) return Promise.reject(new Error("Connexion requise."));
    if (session.expires_at - 60 >= Date.now() / 1000) return Promise.resolve(session.access_token);
    return appelAuth("token?grant_type=refresh_token", { refresh_token: session.refresh_token })
      .then(function (d) { session = versSession(d); ecrireSession(session); return session.access_token; })
      .catch(function () { deconnexion(); throw new Error("Session expirée : reconnecte-toi."); });
  }
  function rest(chemin, corps) {
    return jeton().then(function (t) {
      var o = { method: corps ? "POST" : "GET", headers: { apikey: K.cle, Authorization: "Bearer " + t } };
      if (corps) { o.body = JSON.stringify(corps); o.headers["Content-Type"] = "application/json"; o.headers.Prefer = "return=minimal"; }
      return fetch(K.supabase + "/rest/v1/" + chemin, o);
    }).then(function (r) {
      if (!r.ok) { var e = new Error(r.status === 404 ? "Les tables des quiz ne sont pas encore créées dans la base." : "La base a refusé la demande (" + r.status + ")."); e.statut = r.status; throw e; }
      return corps ? null : r.json();
    });
  }
  function deconnexion() { session = null; fiches = null; derniers = {}; S = null; ecrireSession(null); vueConnexion(""); }

  /* ---------- écrans simples ---------- */
  function message(titre, texte, boutons) {
    root.innerHTML = "<h1>" + titre + '</h1><p class="lead">' + texte + '</p><div class="row2">' + (boutons || "") +
      (session ? '<button type="button" class="btn" id="mq-sortir">Se déconnecter</button>' : "") + "</div>";
    var s = $("#mq-sortir"); if (s) s.onclick = deconnexion;
  }
  function vueConnexion(erreur) {
    root.innerHTML = '<section class="connexion"><h1>Mes quiz</h1><p class="m">Page personnelle. Connecte-toi avec le même compte que pour la transcription.</p>' +
      '<form id="mq-form" class="panneau"><label for="mq-email">E-mail</label><input id="mq-email" type="email" autocomplete="username" required value="' + esc(emailSaisi) + '">' +
      '<label for="mq-mdp">Mot de passe</label><input id="mq-mdp" type="password" autocomplete="current-password" required>' +
      (erreur ? '<p class="alerte" role="alert">' + esc(erreur) + "</p>" : "") +
      '<button class="btn plein large" type="submit">Se connecter</button></form></section>';
    $("#mq-form").onsubmit = function (e) {
      e.preventDefault();
      var b = $("#mq-form .btn"); b.disabled = true; b.textContent = "Connexion…";
      emailSaisi = $("#mq-email").value.trim();
      appelAuth("token?grant_type=password", { email: emailSaisi, password: $("#mq-mdp").value })
        .then(function (d) { session = versSession(d); ecrireSession(session); demarrer(); })
        .catch(function (err) { vueConnexion(err.message); });
    };
  }

  function demarrer() {
    if (!session) return vueConnexion("");
    root.innerHTML = '<p class="m">Chargement…</p>';
    rest("profils?select=admin&user_id=eq." + encodeURIComponent(session.user.id)).then(function (p) {
      if (!(p && p[0] && p[0].admin)) return message("Page réservée", "Ces quiz sont personnels : ce compte n'y a pas accès.", '<a class="btn" href="../">Retour à l\'accueil</a>');
      return charger().then(router);
    }).catch(function (e) {
      if (!session) return;
      message("Mes quiz", esc(e.message), '<button type="button" class="btn qz-pri" id="mq-encore">Réessayer</button>');
      var b = $("#mq-encore"); if (b) b.onclick = demarrer;
    });
  }
  function charger() {
    return Promise.all([
      rest("quiz_fiches?select=id,titre,niveau,palier,ordre_palier,ordre,nb&order=ordre_palier,ordre"),
      rest("quiz_dernier?select=fiche_id,bons,total,cree_le")
    ]).then(function (r) { fiches = r[0]; derniers = {}; r[1].forEach(function (x) { derniers[x.fiche_id] = x; }); });
  }

  /* ---------- liste ---------- */
  function etat(f) { var d = derniers[f.id]; return !d ? "neuf" : d.bons / d.total >= SEUIL - 1e-9 ? "retenu" : "revoir"; }
  var ETATS = { neuf: ["Pas testé", "b-attente"], revoir: ["À revoir", "b-warn"], retenu: ["Retenu", "b-ok"] };
  function pastille(f) { return f.niveau === "apprendre" ? "🔴" : "🔵"; }

  function liste() {
    S = null;
    var n = { neuf: 0, revoir: 0, retenu: 0 };
    fiches.forEach(function (f) { n[etat(f)]++; });
    var h = '<header class="mq-tete"><h1>Mes quiz</h1><button type="button" class="btn pet" id="mq-sortir">Se déconnecter</button></header>';
    if (!fiches.length) h += '<p class="lead">Aucun quiz pour l\'instant.</p>';
    else {
      h += '<p class="lead">' + pl(n.retenu, "fiche retenue", "fiches retenues") + " sur " + fiches.length + ". Une fiche est retenue à partir de 8 sur 10 (🔴) ou 4 sur 5 (🔵) au dernier essai.</p>";
      h += '<div class="onglets" role="group" aria-label="Filtrer">' + [["tout", "Tout", fiches.length], ["neuf", "Pas testés", n.neuf], ["revoir", "À revoir", n.revoir], ["retenu", "Retenus", n.retenu]]
        .map(function (o) { return '<button type="button" data-f="' + o[0] + '" aria-pressed="' + (filtre === o[0]) + '">' + o[1] + " <small>" + o[2] + "</small></button>"; }).join("") + "</div>";
      var vus = fiches.filter(function (f) { return filtre === "tout" || etat(f) === filtre; }), groupes = [];
      vus.forEach(function (f) { var g = groupes[groupes.length - 1]; if (!g || g.nom !== f.palier) groupes.push(g = { nom: f.palier, l: [] }); g.l.push(f); });
      if (!vus.length) h += '<p class="vide">Aucune fiche dans ce filtre.</p>';
      h += groupes.map(function (g) {
        return '<section class="sec"><h2>' + esc(g.nom) + '</h2><ul class="rows cols">' + g.l.map(function (f) {
          var e = etat(f), d = derniers[f.id];
          return '<li><a class="row" href="#q=' + f.id + '"><span class="mq-pa" aria-label="' + (f.niveau === "apprendre" ? "À apprendre" : "À lire") + '">' + pastille(f) + '</span><span class="tx"><b>' + esc(f.titre) + "</b><small>" + f.nb + " questions" +
            (d ? ", " + d.bons + " sur " + d.total + " le " + dateFr(d.cree_le) : "") + '</small></span><span class="badge ' + ETATS[e][1] + '">' + ETATS[e][0] + "</span></a></li>";
        }).join("") + "</ul></section>";
      }).join("");
    }
    root.innerHTML = h;
    $("#mq-sortir").onclick = deconnexion;
    root.querySelectorAll(".onglets button").forEach(function (b) {
      b.onclick = function () { filtre = b.dataset.f; try { localStorage.setItem(CLE_FILTRE, filtre); } catch (e) { } liste(); };
    });
    window.scrollTo(0, 0);
  }

  /* ---------- série ---------- */
  function ficheDe(id) { return fiches.filter(function (f) { return f.id === id; })[0]; }
  function router() {
    if (!session || !fiches) return;
    var m = /^#q=([0-9a-f]{32})$/.exec(location.hash), f = m && ficheDe(m[1]);
    if (f) lancer(f); else liste();
  }
  function lancer(f) {
    root.innerHTML = '<p class="m">Chargement…</p>';
    rest("quiz_fiches?select=questions&id=eq." + f.id).then(function (r) {
      var qs = (r[0] && r[0].questions) || [];
      if (!qs.length) throw new Error("Ce quiz est vide.");
      S = { f: f, qs: shuffle(qs.map(function (q, k) { return { q: q, rang: k }; })), i: 0, bons: 0, ratees: [], repondu: false };
      question();
    }).catch(function (e) {
      if (!session) return;
      message(esc(f.titre), esc(e.message), '<a class="btn qz-pri" href="#">Retour à la liste</a>');
    });
  }
  function bouton(texte, k, lettre) {
    return '<button type="button" class="qz-ch" data-k="' + k + '"><span class="qz-lt" aria-hidden="true">' + lettre + '</span><span class="qz-tx">' + fmt(texte) + '</span><span class="qz-mk" aria-hidden="true"></span></button>';
  }
  function icone(ok) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (ok ? "M5 13l4 4L19 7" : "M6 6l12 12M18 6L6 18") + '"/></svg>'; }

  function question() {
    var q = S.qs[S.i].q, n = S.qs.length;
    S.repondu = false; S.items = null; S.sel = []; S.seq = [];
    var h = '<a class="back" href="#">‹ Liste des quiz</a><div class="qz-top"><span class="m">' + pastille(S.f) + " " + esc(S.f.titre) + ", question " + (S.i + 1) + " sur " + n + "</span></div>" +
      '<div class="qz-bar" aria-hidden="true"><i style="width:' + Math.round(S.i / n * 100) + '%"></i></div>' +
      '<h2 class="qz-text" id="mq-q" tabindex="-1">' + fmt(q.q) + "</h2><div>";
    if (q.type === "saisie") {
      h += '<form id="mq-rep" autocomplete="off"><label class="qz-lab" for="mq-in">Ta réponse</label><input class="qz-in" id="mq-in" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">' +
        '<div class="row2"><button type="submit" class="btn qz-pri" id="mq-val">Valider</button></div></form>';
    } else {
      if (q.type === "ordre") S.items = shuffle(q.items.map(function (t, k) { return { t: t, rang: k }; }));
      else S.items = shuffle(q.choix.map(function (t, k) { return { t: t, bon: q.type === "multi" ? q.rep.indexOf(k) >= 0 : k === q.rep }; }));
      if (q.type === "multi") h += '<p class="m qz-hint">Plusieurs réponses : touche toutes les bonnes, puis valide.</p>';
      if (q.type === "ordre") h += '<p class="m qz-hint">Touche les éléments dans l\'ordre, du premier au dernier. Touche à nouveau pour retirer.</p>';
      h += '<div class="qz-ans-g">' + S.items.map(function (it, k) { return bouton(it.t, k, q.type === "ordre" ? "" : String.fromCharCode(65 + k)); }).join("") + "</div>" +
        (q.type !== "qcm" ? '<div class="row2"><button type="button" class="btn qz-pri" id="mq-val">Valider</button></div>' : "");
    }
    h += '<p class="qz-err" id="mq-err" role="alert" hidden></p><div class="row2"><button type="button" class="btn qz-fin" id="mq-nsp">Je ne sais pas</button></div></div>' +
      '<div class="qz-fb" id="mq-fb" role="status" aria-live="polite" hidden></div><div class="row2"><button type="button" class="btn qz-pri" id="mq-suite" hidden></button></div>';
    root.innerHTML = h;
    root.querySelectorAll(".qz-ch").forEach(function (b) { b.onclick = function () { toucher(+b.dataset.k); }; });
    var f = $("#mq-rep"); if (f) f.onsubmit = function (e) { e.preventDefault(); valider(); };
    var v = $("#mq-val"); if (v && !f) v.onclick = valider;
    $("#mq-nsp").onclick = function () { corriger(false, true); };
    $("#mq-suite").onclick = suite;
    window.scrollTo(0, 0);
    var t = $("#mq-in") || $("#mq-q"); t.focus({ preventScroll: true });
  }
  function toucher(k) {
    if (S.repondu) return;
    var q = S.qs[S.i].q, boutons = root.querySelectorAll(".qz-ch");
    $("#mq-err").hidden = true;
    if (q.type === "qcm") { S.sel = [k]; return corriger(S.items[k].bon, false); }
    if (q.type === "multi") {
      var p = S.sel.indexOf(k); if (p >= 0) S.sel.splice(p, 1); else S.sel.push(k);
      boutons[k].classList.toggle("sel", S.sel.indexOf(k) >= 0);
      boutons[k].setAttribute("aria-pressed", S.sel.indexOf(k) >= 0);
      boutons[k].querySelector(".qz-mk").innerHTML = S.sel.indexOf(k) >= 0 ? icone(true) : "";
    } else {
      var r = S.seq.indexOf(k); if (r >= 0) S.seq.splice(r, 1); else S.seq.push(k);
      boutons.forEach(function (b, j) { var x = S.seq.indexOf(j); b.classList.toggle("sel", x >= 0); b.querySelector(".qz-lt").textContent = x >= 0 ? x + 1 : ""; });
    }
  }
  function normaliser(s, casse) {
    s = String(s).replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"').replace(/[−–—]/g, "-").replace(/\s+/g, " ").trim().replace(/^\$ /, "");
    return casse ? s : s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  }
  function erreur(t) { var e = $("#mq-err"); e.textContent = t; e.hidden = false; }
  function valider() {
    if (S.repondu) return;
    var q = S.qs[S.i].q;
    if (q.type === "saisie") {
      var v = normaliser($("#mq-in").value, q.casse);
      if (!v) return erreur("Écris une réponse, ou touche « Je ne sais pas ».");
      return corriger(q.rep.some(function (r) { return normaliser(r, q.casse) === v; }), false);
    }
    if (q.type === "multi") {
      if (!S.sel.length) return erreur("Touche au moins une réponse.");
      return corriger(S.items.every(function (it, k) { return it.bon === (S.sel.indexOf(k) >= 0); }), false);
    }
    if (S.seq.length < S.items.length) return erreur("Place les " + S.items.length + " éléments avant de valider.");
    corriger(S.seq.every(function (k, x) { return S.items[k].rang === x; }), false);
  }
  function attendu(q) {
    if (q.type === "saisie") return "<code>" + esc(q.rep[0]) + "</code>";
    if (q.type === "ordre") return '<ol class="qz-ord">' + q.items.map(function (t) { return "<li>" + fmt(t) + "</li>"; }).join("") + "</ol>";
    if (q.type === "multi") return '<ul class="qz-ord">' + q.rep.map(function (k) { return "<li>" + fmt(q.choix[k]) + "</li>"; }).join("") + "</ul>";
    return fmt(q.choix[q.rep]);
  }
  function corriger(bon, nsp) {
    if (S.repondu) return;
    S.repondu = true;
    var q = S.qs[S.i].q;
    if (bon) S.bons++; else S.ratees.push(S.qs[S.i]);
    root.querySelectorAll(".qz-ch").forEach(function (b, j) {
      var it = S.items[j], mk = b.querySelector(".qz-mk"), choisi = S.sel.indexOf(j) >= 0;
      b.disabled = true; b.classList.remove("sel"); mk.innerHTML = "";
      if (q.type === "ordre") {
        var juste = !nsp && S.seq.indexOf(j) === it.rang;
        if (!nsp) { b.classList.add(juste ? "ok" : "ko"); mk.innerHTML = icone(juste); }
      } else if (it.bon) { b.classList.add(choisi || q.type === "qcm" ? "ok" : "miss"); mk.innerHTML = icone(true); }
      else if (choisi) { b.classList.add("ko"); mk.innerHTML = icone(false); }
    });
    var inp = $("#mq-in"); if (inp) { inp.disabled = true; inp.classList.add(bon ? "ok" : "ko"); }
    var v = $("#mq-val"); if (v) v.hidden = true;
    $("#mq-nsp").hidden = true; $("#mq-err").hidden = true;
    var fb = $("#mq-fb"), montrer = !bon && (q.type === "saisie" || q.type === "ordre" || nsp);
    fb.className = "qz-fb " + (bon ? "ok" : "ko");
    fb.innerHTML = '<p class="qz-v"><b>' + icone(bon) + (bon ? "Bonne réponse" : nsp ? "À retenir" : "Pas tout à fait") + "</b></p>" +
      (montrer ? "<div>Réponse attendue : " + attendu(q) + "</div>" : "") + '<p class="qz-ex">' + fmt(q.expl) + "</p>" +
      '<p class="m qz-src"><a href="https://app.notion.com/p/' + S.f.id + '" target="_blank" rel="noopener">Ouvrir la fiche dans Notion</a></p>';
    fb.hidden = false;
    var s = $("#mq-suite"); s.hidden = false; s.textContent = S.i + 1 >= S.qs.length ? "Voir le résultat" : "Question suivante"; s.focus({ preventScroll: true });
    fb.scrollIntoView({ block: "nearest" });
  }
  function suite() { S.i++; if (S.i < S.qs.length) question(); else fin(); }

  function enregistrer(serie) {
    var l = { fiche_id: serie.f.id, bons: serie.bons, total: serie.qs.length, ratees: serie.ratees.map(function (x) { return x.rang; }) };
    var m = $("#mq-save");
    m.textContent = "Enregistrement du résultat…";
    rest("quiz_resultats", l).then(function () {
      derniers[l.fiche_id] = { fiche_id: l.fiche_id, bons: l.bons, total: l.total, cree_le: new Date().toISOString() };
      m.textContent = "Résultat enregistré sur ton compte.";
    }).catch(function (e) {
      if (!session) return;
      m.innerHTML = esc("Résultat non enregistré. " + e.message) + ' <button type="button" class="btn pet" id="mq-resave">Réessayer</button>';
      $("#mq-resave").onclick = function () { enregistrer(serie); };
    });
  }
  function suivantDe(f) {                            // prochain quiz pas encore retenu, dans l'ordre d'apprentissage
    var i = fiches.indexOf(f), apres = fiches.slice(i + 1).concat(fiches.slice(0, i));
    return apres.filter(function (x) { return etat(x) !== "retenu"; })[0];
  }
  function fin() {
    var serie = S, n = serie.qs.length, retenu = serie.bons / n >= SEUIL - 1e-9;
    var revoir = serie.ratees.map(function (x) { return '<li><span class="qz-lq">' + fmt(x.q.q) + '</span><div class="m">Réponse : ' + attendu(x.q) + '</div><p class="qz-ex">' + fmt(x.q.expl) + "</p></li>"; }).join("");
    root.innerHTML = '<a class="back" href="#">‹ Liste des quiz</a><h1 tabindex="-1">' + esc(serie.f.titre) + '</h1><p class="qz-score"><b>' + serie.bons + "</b> sur " + n + ' <span class="badge ' + (retenu ? "b-ok" : "b-warn") + '">' + (retenu ? "Retenu" : "À revoir") + "</span></p>" +
      '<p class="m" id="mq-save" role="status"></p><div class="row2" id="mq-actions"></div>' +
      (revoir ? '<p class="qz-lab">À revoir</p><ol class="qz-rev">' + revoir + "</ol>" : '<p class="lead">Aucune erreur.</p>');
    S = null;
    enregistrer(serie);
    var s = suivantDe(serie.f);
    $("#mq-actions").innerHTML = (s ? '<a class="btn qz-pri" href="#q=' + s.id + '">Quiz suivant : ' + esc(s.titre) + "</a>" : "") +
      '<button type="button" class="btn" id="mq-refaire">Recommencer</button><a class="btn" href="https://app.notion.com/p/' + serie.f.id + '" target="_blank" rel="noopener">Ouvrir la fiche</a><a class="btn" href="#">Liste des quiz</a>';
    $("#mq-refaire").onclick = function () { lancer(serie.f); };
    window.scrollTo(0, 0);
    root.querySelector("h1").focus({ preventScroll: true });
  }

  /* clavier : A à F ou 1 à 6 pour choisir */
  document.addEventListener("keydown", function (e) {
    if (!S || S.repondu || !S.items || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = /^[1-6]$/.test(e.key) ? +e.key - 1 : /^[a-fA-F]$/.test(e.key) ? e.key.toLowerCase().charCodeAt(0) - 97 : -1;
    if (k >= 0 && k < S.items.length) { e.preventDefault(); toucher(k); }
  });
  window.addEventListener("hashchange", router);
  demarrer();
})();
