// Variables used by Scriptable.
// icon-color: blue; icon-glyph: bolt;

// Linky.js : consommation électrique Enedis, via Conso API (conso.boris.sh).
// Widgets Scriptable small, medium et large (iPhone, iPad, et bureau du Mac).
//
// Rien à modifier dans ce fichier : lance-le dans Scriptable, le menu fait le reste.
// - Le token et le PRM vont dans le trousseau, jamais dans le code ni dans le cache.
// - Le token n'est envoyé qu'à conso.boris.sh, en HTTPS, sans suivre de redirection.
// - Les prix viennent d'un catalogue public, téléchargé sans token ni PRM.
// - Le cache (consommations, tarif) reste sur l'appareil, hors iCloud Drive.

const VERSION = "1.3.1";
const API = "https://conso.boris.sh/api/";
// Offres et prix : Marlboro62/linky-tic-offres, licence CC BY 4.0.
const CATALOGUE = "https://raw.githubusercontent.com/Marlboro62/linky-tic-offres/main/";
const CLE_TOKEN = "linky.token";
const CLE_PRM = "linky.prm";
const FUSEAU = "Europe/Paris";
const HEURE_PUBLICATION = 6; // aucun appel automatique avant 6 h
const JOURS_HISTORIQUE = 62;
const JOURS_PAR_APPEL = 7; // maximum d'Enedis pour la courbe de charge
const ESSAIS_COURBE = 3; // au-delà, on admet qu'un ancien jour n'a pas de courbe

const MIN = 60 * 1000;

// Couleurs du widget, remplacées par celles du fournisseur : voir appliquerTheme().
let COULEURS = {
  fond: ["#1a1a19", "#1a1a19"],
  texte: new Color("#ffffff"),
  texte2: new Color("#c3c2b7"),
  axe: new Color("#4a4a46"),
  barre: new Color("#3987e5"),
  barreDouce: new Color("#28486e"),
  alerte: new Color("#fab219"),
};

// Par fournisseur : haut et bas du dégradé, puis barres. Teintes tirées des logos, foncées
// si besoin pour que le texte blanc reste lisible. La clé est le début du nom de l'offre.
const THEMES = {
  alpiq: ["#733a00", "#472400", "#ffc46b"],
  alterna: ["#242424", "#161616", "#50d898"],
  edf: ["#1c4496", "#112a5d", "#ffae81"],
  ekwateur: ["#00534d", "#003330", "#70f0e0"],
  enercoop: ["#921015", "#5b0a0d", "#ffb347"],
  engie: ["#004d79", "#00304b", "#ffffff"],
  gazdebordeaux: ["#0032a1", "#001f64", "#5cc8e8"],
  mintenergie: ["#00523a", "#003427", "#8fe6c4"],
  octopus: ["#2b0f5e", "#1b093a", "#f850d8"],
  ohm: ["#0c4d76", "#073049", "#5fdc9f"],
  plenitude: ["#005435", "#003421", "#b9e070"],
  primeoenergie: ["#00543f", "#003427", "#53d1f7"],
  totalenergies: ["#930c1c", "#5b0711", "#ffffff"],
  vattenfall: ["#154b79", "#0d2e4b", "#ffda00"],
};

const MESSAGES = {
  token: "Token refusé",
  expire: "Token expiré",
  acces: "Accès refusé par Enedis",
  requete: "Requête refusée",
  vide: "Pas de donnée Enedis",
  quota: "Trop d'appels, pause",
  service: "Service indisponible",
  format: "Réponse inattendue",
  reseau: "Hors ligne",
  trousseau: "Trousseau verrouillé",
};

class ErreurLinky extends Error {
  constructor(code) {
    super(MESSAGES[code] || "Erreur");
    this.code = code;
  }
}

// ---------------------------------------------------------------- Dates
// Les jours sont des chaînes AAAA-MM-JJ, à l'heure de Paris.

function maintenantParis() {
  const parties = {};
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: FUSEAU, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  for (const p of format.formatToParts(new Date())) parties[p.type] = p.value;
  return {
    jour: `${parties.year}-${parties.month}-${parties.day}`,
    minutes: (Number(parties.hour) % 24) * 60 + Number(parties.minute),
  };
}

function estJour(texte) {
  if (typeof texte !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(texte)) return false;
  const t = Date.parse(texte + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === texte;
}

function decaler(jour, n) {
  return new Date(Date.parse(jour + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
}

function ecartJours(a, b) {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}

function dateFr(jour, options) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...options })
    .format(new Date(jour + "T12:00:00Z"));
}

// ---------------------------------------------------------------- Formats

function nombre(valeur, decimales) {
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimales, maximumFractionDigits: decimales,
  }).format(valeur);
}

function kwh(wh) {
  return nombre(wh / 1000, wh >= 99950 ? 0 : 1);
}

function euros(montant) {
  return nombre(montant, 2) + " €";
}

function minutesEnHeure(m) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- Stockage local

const fichiers = FileManager.local();

function chemin(nom) {
  return fichiers.joinPath(fichiers.libraryDirectory(), nom);
}

function lireJSON(nom) {
  try {
    const p = chemin(nom);
    if (!fichiers.fileExists(p)) return null;
    const objet = JSON.parse(fichiers.readString(p));
    return objet && typeof objet === "object" && !Array.isArray(objet) ? objet : null;
  } catch (_) {
    return null;
  }
}

function ecrireJSON(nom, objet) {
  try {
    fichiers.writeString(chemin(nom), JSON.stringify(objet));
  } catch (_) {
    // Sans cache, le widget reste utilisable : il refera l'appel plus tard.
  }
}

function supprimer(nom) {
  const p = chemin(nom);
  if (fichiers.fileExists(p)) fichiers.remove(p);
}

const F_CACHE = "linky-cache.json";
const F_TARIF = "linky-tarif.json";

// Le cache est revalidé à la lecture : un fichier abîmé ne casse pas le widget.
function lireCache() {
  const brut = lireJSON(F_CACHE) || {};
  const temps = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const cache = {
    version: 2, jours: {}, courbes: {}, essais: {}, erreur: null,
    tarifLe: temps(brut.tarifLe),
    expireLe: temps(brut.expireLe), // fin de validité du token
    prochainEssai: temps(brut.prochainEssai),
    dernierEssai: temps(brut.dernierEssai),
    majLe: temps(brut.majLe),
  };
  if (brut.version !== 2) cache.prochainEssai = 0; // ancien cache : le compléter tout de suite
  // Horloge reculée ou valeur aberrante : ne jamais rester bloqué.
  if (cache.prochainEssai > Date.now() + 36 * 60 * MIN) cache.prochainEssai = 0;
  if (cache.dernierEssai > Date.now()) cache.dernierEssai = 0;
  if (cache.tarifLe > Date.now()) cache.tarifLe = 0;
  if (typeof brut.erreur === "string" && Object.keys(MESSAGES).includes(brut.erreur)) {
    cache.erreur = brut.erreur;
  }
  if (brut.jours && typeof brut.jours === "object") {
    for (const [jour, wh] of Object.entries(brut.jours)) {
      if (estJour(jour) && valeurValide(wh, 1e6)) cache.jours[jour] = wh;
    }
  }
  const courbes = brut.version === 2 ? brut.courbes : { [String(brut.courbe && brut.courbe.jour)]: brut.courbe && brut.courbe.points };
  for (const [jour, liste] of Object.entries(courbes || {})) {
    if (!estJour(jour) || !Array.isArray(liste)) continue;
    const points = liste.filter((p) => Array.isArray(p) && intervalleValide(p[0], p[1]) && valeurValide(p[2], 1e5));
    if (points.length) cache.courbes[jour] = points;
  }
  for (const [jour, n] of Object.entries(brut.essais || {})) {
    if (estJour(jour) && Number.isInteger(n) && n > 0) cache.essais[jour] = n;
  }
  return cache;
}

function valeurValide(v, max) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
}

function intervalleValide(debut, fin) {
  return Number.isInteger(debut) && Number.isInteger(fin) && debut >= 0 && fin <= 1440 && debut < fin;
}

// ---------------------------------------------------------------- Identifiants

function nettoyerToken(saisie) {
  const token = String(saisie || "").trim().replace(/^Bearer\s+/i, "");
  return token.length <= 4096 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) ? token : null;
}

// Le token est un JWT : il contient la liste des PRM autorisés et sa date d'expiration.
// Lecture locale, pour le confort. C'est le serveur qui vérifie la signature.
function lireToken(token) {
  try {
    let b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const contenu = JSON.parse(Data.fromBase64String(b64).toRawString());
    const prms = [].concat(contenu.sub).filter((p) => typeof p === "string" && /^\d{14}$/.test(p));
    return { prms, expire: Number.isFinite(contenu.exp) ? contenu.exp * 1000 : null };
  } catch (_) {
    return { prms: [], expire: null };
  }
}

function lireIdentifiants() {
  try {
    if (!Keychain.contains(CLE_TOKEN) || !Keychain.contains(CLE_PRM)) return { etat: "absent" };
    const token = nettoyerToken(Keychain.get(CLE_TOKEN));
    const prm = Keychain.get(CLE_PRM);
    if (!token || !/^\d{14}$/.test(prm)) return { etat: "absent" };
    return { etat: "ok", token, prm };
  } catch (_) {
    return { etat: "verrouille" };
  }
}

function effacerIdentifiants() {
  for (const cle of [CLE_TOKEN, CLE_PRM]) {
    if (Keychain.contains(cle)) Keychain.remove(cle);
  }
}

// ---------------------------------------------------------------- Conso API

async function appeler(type, ids, debut, fin) {
  const url = `${API}${type}?pointId=${ids.prm}&dateDebut=${debut}&dateFin=${fin}`;
  return telecharger(url, { Authorization: `Bearer ${ids.token}` });
}

async function telecharger(url, entetes) {
  const requete = new Request(url);
  requete.method = "GET";
  requete.timeoutInterval = 12;
  requete.headers = {
    ...entetes,
    Accept: "application/json",
    "User-Agent": `Linky.js/${VERSION} (Scriptable)`,
  };
  // Une redirection pourrait emporter le token vers un autre serveur : on refuse.
  requete.onRedirect = () => null;

  let texte;
  try {
    texte = await requete.loadString();
  } catch (_) {
    const statut = requete.response && requete.response.statusCode;
    throw new ErreurLinky(statut ? "service" : "reseau");
  }
  const statut = requete.response ? requete.response.statusCode : 0;
  // Le corps d'une erreur n'est jamais affiché ni enregistré.
  if (statut === 401) throw new ErreurLinky("token");
  if (statut === 403) throw new ErreurLinky("acces");
  if (statut === 404) throw new ErreurLinky("vide");
  if (statut === 429) throw new ErreurLinky("quota");
  if (statut >= 400 && statut < 500) throw new ErreurLinky("requete");
  if (statut !== 200) throw new ErreurLinky("service");
  if (typeof texte !== "string" || texte.length > 2000000) throw new ErreurLinky("format");
  try {
    return JSON.parse(texte);
  } catch (_) {
    throw new ErreurLinky("format");
  }
}

// Extrait grandeur[].points et convertit dans l'unité de base (Wh ou W).
function lirePoints(reponse, code, facteurs) {
  if (!reponse || !Array.isArray(reponse.grandeur)) throw new ErreurLinky("format");
  if (!reponse.grandeur.length) return [];
  const g = reponse.grandeur.find((x) => x && x.grandeurPhysique === code) || reponse.grandeur[0];
  const facteur = new Map(Object.entries(facteurs)).get(String(g && g.unite).toLowerCase());
  if (!facteur || !Array.isArray(g.points)) throw new ErreurLinky("format");
  const points = [];
  for (const p of g.points.slice(0, 5000)) {
    // Une valeur absente (null ou "") n'est pas un zéro.
    if (!p || typeof p.d !== "string" || p.v === null || p.v === undefined || p.v === "") continue;
    points.push({ d: p.d, p: p.p, v: Number(p.v) * facteur });
  }
  return points;
}

function lireQuotidien(reponse) {
  const jours = {};
  for (const p of lirePoints(reponse, "EA", { wh: 1, kwh: 1000 })) {
    const jour = p.d.slice(0, 10);
    if (estJour(jour) && valeurValide(p.v, 1e6)) jours[jour] = Math.round(p.v);
  }
  return jours;
}

function dureePas(pas) {
  const m = /^PT(?:(\d{1,2})H)?(?:(\d{1,2})M)?$/.exec(typeof pas === "string" ? pas : "");
  return m ? Number(m[1] || 0) * 60 + Number(m[2] || 0) : 0;
}

// Chaque point est daté à la FIN de son intervalle : 00:30 couvre 00:00 à 00:30,
// et le 00:00 du lendemain ferme la journée. Résultat : { jour: [[début, fin, watts]] }.
function lireCourbes(reponse, premier, dernier) {
  const bruts = [];
  for (const p of lirePoints(reponse, "PA", { w: 1, kw: 1000 })) {
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(p.d);
    if (!m || !estJour(m[1]) || !valeurValide(p.v, 1e5)) continue;
    const minutes = Number(m[2]) * 60 + Number(m[3]);
    const jour = minutes === 0 ? decaler(m[1], -1) : m[1];
    // Un minuit isolé en début de réponse appartient à un jour non demandé.
    if (jour < premier || jour > dernier) continue;
    bruts.push({ jour, fin: minutes || 1440, v: p.v, pas: dureePas(p.p) });
  }
  // Pas absent : on prend le plus petit écart entre deux points.
  let defaut = 60;
  for (let i = 1; i < bruts.length; i++) {
    const ecart = bruts[i].fin - bruts[i - 1].fin;
    if (ecart > 0) defaut = Math.min(defaut, ecart);
  }
  const courbes = {};
  for (const b of bruts) {
    const debut = b.fin - (b.pas || defaut);
    if (!intervalleValide(debut, b.fin)) continue;
    (courbes[b.jour] = courbes[b.jour] || []).push([debut, b.fin, Math.round(b.v)]);
  }
  return courbes;
}

function dureeCourbe(points) {
  return (points || []).reduce((s, p) => s + p[1] - p[0], 0);
}

// 23 h suffisent : c'est la durée du jour de passage à l'heure d'été.
function courbeComplete(cache, jour) {
  return dureeCourbe(cache.courbes[jour]) >= 23 * 60;
}

function joursDuMois(jour) {
  const premier = jour.slice(0, 8) + "01";
  return Array.from({ length: ecartJours(premier, jour) + 1 }, (_, i) => decaler(premier, i));
}

function dernierJour(cache) {
  return Object.keys(cache.jours).sort().pop() || null;
}

// Complète les courbes par semaine, de la plus récente à la plus ancienne. Le dernier jour
// suffit pour le graphique ; le reste du mois ne sert qu'au coût en heures creuses.
// Rend false si une ancienne semaine reste à reprendre plus tard.
async function completerCourbes(cache, ids, dernier, moisEntier) {
  const mois = joursDuMois(dernier);
  for (const nom of ["courbes", "essais"]) {
    for (const j of Object.keys(cache[nom])) if (!mois.includes(j)) delete cache[nom][j];
  }
  let manquants = mois.filter((j) => !courbeComplete(cache, j)
    && (j === dernier || (moisEntier && (cache.essais[j] || 0) < ESSAIS_COURBE)));

  while (manquants.length) {
    const fin = manquants[manquants.length - 1];
    let debut = decaler(fin, 1 - JOURS_PAR_APPEL);
    debut = manquants.find((j) => j >= debut); // ne demande pas de jours déjà connus
    try {
      const recues = lireCourbes(await appeler("courbe_de_charge_consommation", ids, debut, decaler(fin, 1)), debut, fin);
      for (const [j, points] of Object.entries(recues)) {
        if (dureeCourbe(points) >= dureeCourbe(cache.courbes[j])) cache.courbes[j] = points;
      }
    } catch (e) {
      if (["token", "acces", "quota", "reseau"].includes(e.code)) {
        if (fin === dernier) throw e;
        return false;
      }
      // Sinon, la courbe est un plus : son absence n'est pas une erreur du widget.
    }
    for (const j of manquants) {
      if (j >= debut && j !== dernier && !courbeComplete(cache, j)) cache.essais[j] = (cache.essais[j] || 0) + 1;
    }
    manquants = manquants.filter((j) => j < debut);
    ecrireJSON(F_CACHE, cache); // si iOS interrompt le widget, le travail fait est gardé
  }
  return true;
}

// Met à jour le cache si c'est utile. Ne lève jamais d'erreur : elle est notée dans le cache.
async function actualiser(cache, ids, force) {
  const debut = Date.now();
  if (!force && debut < cache.prochainEssai) return cache;
  if (force && debut - cache.dernierEssai < MIN) return cache;

  // Réservation : plusieurs widgets réveillés ensemble ne font qu'une série d'appels.
  cache.dernierEssai = debut;
  cache.prochainEssai = debut + 5 * MIN;
  ecrireJSON(F_CACHE, cache);

  const { jour: aujourdhui, minutes } = maintenantParis();
  const hier = decaler(aujourdhui, -1);
  const alea = Math.floor(Math.random() * 90);
  const demain = debut + (1440 - minutes + HEURE_PUBLICATION * 60 + alea) * MIN;
  const matin = debut + (HEURE_PUBLICATION * 60 - minutes + alea) * MIN;
  let delai;

  try {
    const { expire } = lireToken(ids.token);
    cache.expireLe = expire || 0;
    if (expire && expire < debut) throw new ErreurLinky("expire");

    if (force || cache.jours[hier] === undefined) {
      let recus;
      try {
        recus = lireQuotidien(await appeler("consommation_quotidienne", ids, decaler(aujourdhui, -JOURS_HISTORIQUE), aujourdhui));
      } catch (e) {
        // Compteur ou consentement récent : Enedis refuse une période trop ancienne.
        if (e.code !== "requete") throw e;
        recus = lireQuotidien(await appeler("consommation_quotidienne", ids, decaler(aujourdhui, -7), aujourdhui));
      }
      const jours = { ...cache.jours, ...recus };
      cache.jours = {};
      for (const j of Object.keys(jours).sort()) {
        if (j < aujourdhui && ecartJours(j, aujourdhui) <= JOURS_HISTORIQUE) cache.jours[j] = jours[j];
      }
      if (!dernierJour(cache)) throw new ErreurLinky("vide");
      if (Object.keys(recus).length) cache.majLe = debut;
    }

    const dernier = dernierJour(cache);
    await suivreTarif(cache, dernier);
    const tarif = lireTarif();
    const fini = await completerCourbes(cache, ids, dernier, !!tarif && tarif.type === "hphc");

    cache.erreur = null;
    if (dernier !== hier) delai = minutes < HEURE_PUBLICATION * 60 ? matin : debut + 90 * MIN;
    else if (courbeComplete(cache, dernier) || minutes >= 15 * 60) delai = demain;
    else delai = debut + 180 * MIN;
    if (!fini) delai = Math.min(delai, debut + 60 * MIN);
  } catch (e) {
    cache.erreur = e instanceof ErreurLinky ? e.code : "format";
    const pauses = { token: 720, expire: 720, acces: 720, reseau: 20, vide: 180 };
    delai = debut + (pauses[cache.erreur] || 120) * MIN;
  }
  cache.prochainEssai = delai;
  ecrireJSON(F_CACHE, cache);
  return cache;
}

// ---------------------------------------------------------------- Tarif

function prixValide(p) {
  return typeof p === "number" && Number.isFinite(p) && p > 0 && p < 5;
}

function abonnementValide(a) {
  return typeof a === "number" && Number.isFinite(a) && a >= 0 && a < 500;
}

function nettoyerOffre(texte) {
  return String(texte || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60);
}

function lireSuivi(v) {
  return v && typeof v === "object" && typeof v.nom === "string" && v.nom.length <= 120
    && /^[a-z0-9-]{1,40}$/.test(v.slug) && ["BASE", "HC_HP"].includes(v.type)
    && Number.isInteger(v.kva) && v.kva > 0 && v.kva <= 36
    ? { slug: v.slug, nom: v.nom, type: v.type, kva: v.kva } : null;
}

function lireTarif() {
  const t = lireJSON(F_TARIF);
  if (!t) return null;
  const commun = {
    abonnement: abonnementValide(t.abonnement) ? t.abonnement : 0,
    offre: nettoyerOffre(t.offre),
    suivi: lireSuivi(t.suivi),
  };
  if (t.type === "base" && prixValide(t.prix)) return { ...commun, type: "base", prix: t.prix };
  if (t.type === "hphc" && prixValide(t.hp) && prixValide(t.hc) && Array.isArray(t.plages)
    && t.plages.length && t.plages.every((p) => Array.isArray(p) && intervalleValide(p[0], p[1]))) {
    return { ...commun, type: "hphc", hp: t.hp, hc: t.hc, plages: t.plages };
  }
  return null;
}

// ---------------------------------------------------------------- Catalogue des offres

// Garde les grilles Base et Heures creuses en vigueur ce jour-là, la plus récente par offre.
// Le catalogue est public et modifiable par d'autres : tout y est contrôlé.
function lireOffres(fournisseur, jour) {
  const offres = new Map();
  const liste = fournisseur && Array.isArray(fournisseur.offers) ? fournisseur.offers : [];
  for (const o of liste.slice(0, 500)) {
    if (!o || o.deprecated || typeof o.offer_name !== "string" || !Array.isArray(o.power_variants)) continue;
    if (!["BASE", "HC_HP"].includes(o.offer_type)) continue;
    const depuis = estJour(o.valid_from) ? o.valid_from : "";
    if (depuis > jour || (o.valid_until && !(estJour(o.valid_until) && o.valid_until >= jour))) continue;
    const grille = [];
    for (const v of o.power_variants.slice(0, 50)) {
      if (!v || !Number.isInteger(v.power_kva) || v.power_kva < 1 || v.power_kva > 36) continue;
      if (!abonnementValide(v.subscription_price)) continue;
      const prix = o.offer_type === "BASE" ? { prix: v.base_price } : { hp: v.hp_price, hc: v.hc_price };
      if (Object.values(prix).every(prixValide)) grille.push({ kva: v.power_kva, abonnement: v.subscription_price, ...prix });
    }
    const nom = o.offer_name.slice(0, 120);
    const cle = `${o.offer_type} ${nom}`;
    const connue = offres.get(cle);
    if (grille.length && (!connue || connue.depuis < depuis)) offres.set(cle, { nom, type: o.offer_type, depuis, grille });
  }
  return [...offres.values()];
}

function nomOffre(fournisseur, offre, kva) {
  return `${fournisseur} ${offre.nom} · ${offre.type === "BASE" ? "Base" : "Heures Creuses"} · ${kva} kVA`;
}

function texteGrille(g) {
  const p = (v) => nombre(v, 4);
  const prix = g.prix ? `${p(g.prix)} €/kWh` : `HP ${p(g.hp)} · HC ${p(g.hc)}`;
  return `${euros(g.abonnement)}/mois · ${prix}`;
}

// Une fois par jour, reprend les prix de l'offre suivie. En cas de doute, garde les anciens.
async function suivreTarif(cache, jour) {
  const tarif = lireTarif();
  if (!tarif || !tarif.suivi || Date.now() - cache.tarifLe < 20 * 60 * MIN) return;
  try {
    const { slug, nom, type, kva } = tarif.suivi;
    const offre = lireOffres(await telecharger(`${CATALOGUE}fournisseurs/${slug}.json`, {}), jour)
      .find((o) => o.nom === nom && o.type === type);
    const g = offre && offre.grille.find((x) => x.kva === kva);
    if (!g) return;
    // Un prix qui double ou s'effondre d'un coup est plus sûrement une erreur du catalogue.
    const credible = ["prix", "hp", "hc"].every((c) => g[c] === undefined || (g[c] / tarif[c] < 2 && g[c] / tarif[c] > 0.5));
    if (!credible) return;
    const { kva: _, ...prix } = g;
    ecrireJSON(F_TARIF, { ...tarif, ...prix });
    cache.tarifLe = Date.now();
  } catch (_) {
    // Catalogue injoignable : le tarif enregistré reste valable.
  }
}

// "22:30-06:30, 12h-14h" ou "1H00-7H00 12H30-14H30" devient des plages en minutes, coupées à minuit et fusionnées.
function lirePlages(texte) {
  const plages = [];
  const morceaux = String(texte).replace(/\s*-\s*/g, "-").split(/[,;\s]+/).filter(Boolean);
  for (const morceau of morceaux) {
    const m = /^\s*(\d{1,2})(?:[:h](\d{2})?)?\s*-\s*(\d{1,2})(?:[:h](\d{2})?)?\s*$/i.exec(morceau);
    if (!m) return null;
    const a = Number(m[1]) * 60 + Number(m[2] || 0);
    const b = Number(m[3]) * 60 + Number(m[4] || 0);
    if (a > 1440 || b > 1440 || Number(m[2] || 0) > 59 || Number(m[4] || 0) > 59 || a === b) return null;
    if (a < b) plages.push([a, b]);
    else plages.push([a, 1440], [0, b]);
  }
  const fusion = [];
  for (const p of plages.filter((x) => x[0] < x[1]).sort((x, y) => x[0] - y[0])) {
    const prec = fusion[fusion.length - 1];
    if (prec && p[0] <= prec[1]) prec[1] = Math.max(prec[1], p[1]);
    else fusion.push(p);
  }
  return fusion.length ? fusion : null;
}

function chevauchement(a, b, c, d) {
  return Math.max(0, Math.min(b, d) - Math.max(a, c));
}

// Part de l'énergie d'un jour consommée en heures creuses, ou null sans courbe complète.
function partCreuse(cache, tarif, jour) {
  if (!courbeComplete(cache, jour)) return null;
  let energie = 0, creuses = 0;
  for (const [a, b, w] of cache.courbes[jour]) {
    energie += w * (b - a);
    for (const [c, d] of tarif.plages) creuses += w * chevauchement(a, b, c, d);
  }
  return energie > 0 ? creuses / energie : 0;
}

function prixMoyen(tarif, part) {
  return part * tarif.hc + (1 - part) * tarif.hp;
}

// Coût du dernier jour, hors abonnement.
function coutJour(cache, tarif, jour) {
  if (!tarif) return null;
  const total = cache.jours[jour] / 1000;
  if (tarif.type === "base") return total * tarif.prix;
  const part = partCreuse(cache, tarif, jour);
  return part === null ? null : total * prixMoyen(tarif, part);
}

// Coût du mois, abonnement mensuel compris. En heures creuses, les jours sans courbe
// sont estimés avec la répartition des autres, s'ils sont minoritaires.
function coutMois(cache, tarif, jours) {
  if (!tarif) return null;
  let total = 0, connus = 0, creuses = 0, wh = 0;
  for (const j of jours) {
    const v = cache.jours[j];
    if (v === undefined) continue;
    total += v;
    if (tarif.type === "base") continue;
    const part = partCreuse(cache, tarif, j);
    if (part === null) continue;
    wh += v;
    creuses += v * part;
    connus++;
  }
  if (tarif.type === "base") return { montant: (total / 1000) * tarif.prix + tarif.abonnement, estime: false };
  if (connus * 2 < jours.length) return null;
  const part = wh > 0 ? creuses / wh : 0;
  return { montant: (total / 1000) * prixMoyen(tarif, part) + tarif.abonnement, estime: wh < total };
}

// ---------------------------------------------------------------- Calculs

function calculer(cache, tarif) {
  const jour = dernierJour(cache);
  if (!jour) return null;
  const precedents = [];
  for (let i = 1; i <= 7; i++) {
    const v = cache.jours[decaler(jour, -i)];
    if (v !== undefined) precedents.push(v);
  }
  const moyenne = precedents.length >= 4
    ? precedents.reduce((s, v) => s + v, 0) / precedents.length : null;

  const jours = joursDuMois(jour);
  const connus = jours.filter((j) => cache.jours[j] !== undefined);
  const mois = connus.reduce((s, j) => s + cache.jours[j], 0);

  return {
    jour, moyenne, mois,
    wh: cache.jours[jour],
    moisComplet: connus.length === jours.length,
    ecart: moyenne > 0 ? Math.round((cache.jours[jour] / moyenne - 1) * 100) : null,
    cout: coutJour(cache, tarif, jour),
    coutMois: coutMois(cache, tarif, jours),
    abonnement: tarif ? tarif.abonnement : 0,
    offre: tarif ? tarif.offre : "",
    heures: cache.courbes[jour] ? puissanceParHeure(cache.courbes[jour]) : null,
  };
}

// Puissance moyenne (W) de chaque heure, ou null sans mesure.
function puissanceParHeure(points) {
  return Array.from({ length: 24 }, (_, h) => {
    let energie = 0, duree = 0;
    for (const [a, b, w] of points) {
      const m = chevauchement(a, b, h * 60, h * 60 + 60);
      energie += w * m;
      duree += m;
    }
    return duree ? energie / duree : null;
  });
}

function barresHeures(heures) {
  return heures.map((w, h) => ({
    valeur: w === null ? null : w / 1000,
    etiquette: h % 6 === 0 ? `${h}h` : "",
    fort: true,
  }));
}

function barresJours(cache, jour, n) {
  return Array.from({ length: n }, (_, i) => {
    const j = decaler(jour, i - n + 1);
    const v = cache.jours[j];
    return {
      valeur: v === undefined ? null : v / 1000,
      etiquette: n <= 7
        ? dateFr(j, { weekday: "short" }).slice(0, 3)
        : ((n - 1 - i) % 2 === 0 ? String(Number(j.slice(8))) : ""),
      fort: j === jour,
    };
  });
}

// ---------------------------------------------------------------- Dessin

// Mélange deux couleurs : part = 0 donne a, part = 1 donne b.
function melanger(a, b, part) {
  const canal = (i) => {
    const [x, y] = [a, b].map((c) => parseInt(c.slice(i, i + 2), 16));
    return Math.round(x + (y - x) * part).toString(16).padStart(2, "0");
  };
  return `#${canal(1)}${canal(3)}${canal(5)}`;
}

function appliquerTheme(offre) {
  const nom = String(offre || "").normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");
  const cle = Object.keys(THEMES).find((c) => nom.startsWith(c));
  if (!cle) return; // fournisseur inconnu : couleurs neutres
  const [haut, bas, barre] = THEMES[cle];
  COULEURS = {
    fond: [haut, bas],
    texte: new Color("#ffffff"),
    texte2: new Color(melanger("#ffffff", haut, 0.08)),
    axe: new Color(melanger(haut, "#ffffff", 0.5)),
    barre: new Color(barre),
    barreDouce: new Color(melanger(haut, "#ffffff", 0.38)),
    alerte: new Color("#ffe27a"),
  };
}

// Histogramme : une série, une base, seul le maximum est chiffré.
function dessinerBarres(barres, largeur, hauteur) {
  const ctx = new DrawContext();
  ctx.size = new Size(largeur, hauteur);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  const haut = 15, bas = 16;
  const base = hauteur - bas;
  const pas = largeur / barres.length;
  const epaisseur = Math.min(24, pas - 2);
  const max = Math.max(...barres.map((b) => b.valeur || 0));
  const iMax = barres.findIndex((b) => b.valeur === max && max > 0);

  ctx.setFillColor(COULEURS.axe);
  ctx.fillRect(new Rect(0, base, largeur, 1));
  ctx.setFont(Font.mediumSystemFont(11));

  barres.forEach((b, i) => {
    const centre = i * pas + pas / 2;
    if (b.valeur > 0) {
      const h = Math.max(2, (b.valeur / max) * (base - haut));
      const x = centre - epaisseur / 2;
      const r = Math.min(4, epaisseur / 2, h / 2);
      ctx.setFillColor(b.fort ? COULEURS.barre : COULEURS.barreDouce);
      const p = new Path();
      p.addRoundedRect(new Rect(x, base - h, epaisseur, h), r, r);
      ctx.addPath(p);
      ctx.fillPath();
      ctx.fillRect(new Rect(x, base - r, epaisseur, r)); // pied carré
    }
    if (b.etiquette) texteCentre(ctx, b.etiquette, centre, base + 2, largeur, Math.max(pas, 22), COULEURS.texte2);
  });
  if (iMax >= 0) {
    const centre = iMax * pas + pas / 2;
    texteCentre(ctx, nombre(max, 1), centre, 0, largeur, 34, COULEURS.texte);
  }
  return ctx.getImage();
}

function texteCentre(ctx, texte, centre, y, largeur, l, couleur) {
  const x = Math.min(Math.max(centre - l / 2, 0), largeur - l);
  ctx.setTextColor(couleur);
  // Au bord, le texte s'aligne sur le bord au lieu d'être coupé.
  if (centre < l / 2) ctx.setTextAlignedLeft();
  else if (centre > largeur - l / 2) ctx.setTextAlignedRight();
  else ctx.setTextAlignedCenter();
  ctx.drawTextInRect(texte, new Rect(x, y, l, 14));
}

function ajouterTexte(pile, texte, police, couleur) {
  const t = pile.addText(texte);
  t.font = police;
  t.textColor = couleur || COULEURS.texte;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

function ajouterImage(pile, image, description) {
  const i = pile.addImage(image);
  i.resizable = true;
  i.applyFittingContentMode();
  i.accessibilityLabel = description;
}

function nouveauWidget() {
  const w = new ListWidget();
  const fond = new LinearGradient();
  fond.colors = COULEURS.fond.map((c) => new Color(c));
  fond.locations = [0, 1];
  fond.startPoint = new Point(0, 0);
  fond.endPoint = new Point(0.4, 1);
  w.backgroundGradient = fond;
  w.setPadding(14, 14, 14, 14);
  return w;
}

function widgetMessage(titre, detail) {
  const w = nouveauWidget();
  ajouterTexte(w, "⚡ Linky", Font.semiboldSystemFont(12), COULEURS.texte2);
  w.addSpacer(6);
  ajouterTexte(w, titre, Font.boldSystemFont(16));
  w.addSpacer(4);
  const t = ajouterTexte(w, detail, Font.mediumSystemFont(12), COULEURS.texte2);
  t.lineLimit = 3;
  w.addSpacer();
  return w;
}

function titreJour(d) {
  return d.jour === decaler(maintenantParis().jour, -1) ? "Hier" : "Dernier relevé";
}

// Bloc principal, commun aux trois tailles.
function blocPrincipal(pile, d, taille) {
  ajouterTexte(pile, `⚡ ${titreJour(d)}`, Font.semiboldSystemFont(13), COULEURS.texte);
  ajouterTexte(pile, dateFr(d.jour, { weekday: "short", day: "numeric", month: "short" }),
    Font.mediumSystemFont(11), COULEURS.texte2);
  pile.addSpacer(4);
  const ligne = pile.addStack();
  ligne.bottomAlignContent();
  ajouterTexte(ligne, kwh(d.wh), Font.boldRoundedSystemFont(taille));
  ligne.addSpacer(3);
  ajouterTexte(ligne, "kWh", Font.mediumSystemFont(13), COULEURS.texte2);
  if (d.ecart !== null) {
    const comparaison = d.ecart === 0 ? "= moyenne 7 j"
      : `${d.ecart > 0 ? "▲" : "▼"} ${Math.abs(d.ecart)} % vs 7 j`;
    ajouterTexte(pile, comparaison, Font.mediumSystemFont(12), COULEURS.texte2);
  }
  if (d.cout !== null) ajouterTexte(pile, euros(d.cout), Font.mediumSystemFont(12), COULEURS.texte);
}

function ligneEtat(pile, alerte, sinon) {
  if (alerte) ajouterTexte(pile, `⚠︎ ${alerte}`, Font.mediumSystemFont(10), COULEURS.alerte);
  else if (sinon) ajouterTexte(pile, sinon, Font.mediumSystemFont(10), COULEURS.texte2);
}

function montantMois(d) {
  return `${d.coutMois.estime ? "≈ " : ""}${euros(d.coutMois.montant)}`;
}

function texteMois(d) {
  const partiel = d.moisComplet ? "" : " (partiel)";
  if (!d.coutMois) return `${dateFr(d.jour, { month: "long" })} : ${kwh(d.mois)} kWh${partiel}`;
  return `${dateFr(d.jour, { month: "short" })} ${kwh(d.mois)} kWh · ${montantMois(d)}${partiel}`;
}

function widgetPetit(cache, d, alerte) {
  const w = nouveauWidget();
  blocPrincipal(w, d, 32);
  w.addSpacer();
  ligneEtat(w, alerte, texteMois(d));
  return w;
}

function widgetMoyen(cache, d, alerte) {
  const w = nouveauWidget();
  const ligne = w.addStack();
  const gauche = ligne.addStack();
  gauche.layoutVertically();
  gauche.size = new Size(112, 0);
  blocPrincipal(gauche, d, 30);
  gauche.addSpacer();
  ligneEtat(gauche, alerte, texteMois(d));
  ligne.addSpacer(10);

  const droite = ligne.addStack();
  droite.layoutVertically();
  if (d.heures) {
    ajouterTexte(droite, "kW par heure", Font.mediumSystemFont(11), COULEURS.texte2);
    droite.addSpacer(4);
    ajouterImage(droite, dessinerBarres(barresHeures(d.heures), 200, 105), "Puissance moyenne par heure");
  } else {
    ajouterTexte(droite, "kWh par jour", Font.mediumSystemFont(11), COULEURS.texte2);
    droite.addSpacer(4);
    ajouterImage(droite, dessinerBarres(barresJours(cache, d.jour, 7), 200, 105), "Consommation des 7 derniers jours");
  }
  return w;
}

// Les grands iPhone (Plus, Max) ont un widget plus haut : les graphiques en profitent.
function hauteurEnPlus() {
  const { width, height } = Device.screenSize();
  const long = Math.max(width, height);
  return long >= 896 && long <= 1000 ? 12 : 0;
}

function widgetGrand(cache, d, alerte) {
  const plus = hauteurEnPlus();
  const w = nouveauWidget();
  const haut = w.addStack();
  const gauche = haut.addStack();
  gauche.layoutVertically();
  blocPrincipal(gauche, d, 34);
  haut.addSpacer();
  const droite = haut.addStack();
  droite.layoutVertically();
  const chiffre = (nom, valeur) => {
    ajouterTexte(droite, nom, Font.mediumSystemFont(11), COULEURS.texte2);
    ajouterTexte(droite, valeur, Font.semiboldRoundedSystemFont(15));
    droite.addSpacer(4);
  };
  if (d.moyenne !== null) chiffre("Moyenne 7 j", `${kwh(d.moyenne)} kWh`);
  chiffre(dateFr(d.jour, { month: "long" }) + (d.moisComplet ? "" : " (partiel)"), `${kwh(d.mois)} kWh`);
  if (d.coutMois) {
    ajouterTexte(droite, montantMois(d), Font.mediumSystemFont(13));
    if (d.abonnement > 0) ajouterTexte(droite, `dont abo. ${euros(d.abonnement)}`, Font.mediumSystemFont(11), COULEURS.texte2);
  }

  w.addSpacer(8);
  if (d.heures) {
    ajouterTexte(w, "kW par heure", Font.mediumSystemFont(11), COULEURS.texte2);
    w.addSpacer(3);
    ajouterImage(w, dessinerBarres(barresHeures(d.heures), 310, 72 + plus), "Puissance moyenne par heure");
  } else {
    ajouterTexte(w, "Courbe horaire pas encore disponible", Font.mediumSystemFont(11), COULEURS.texte2);
  }
  w.addSpacer(8);
  ajouterTexte(w, "kWh par jour, 14 jours", Font.mediumSystemFont(11), COULEURS.texte2);
  w.addSpacer(3);
  ajouterImage(w, dessinerBarres(barresJours(cache, d.jour, 14), 310, (d.heures ? 72 : 130) + plus), "Consommation des 14 derniers jours");
  w.addSpacer();
  const bas = w.addStack();
  if (d.offre) ajouterTexte(bas, d.offre, Font.mediumSystemFont(10), COULEURS.texte2);
  bas.addSpacer();
  ligneEtat(bas, alerte, pied(cache));
  return w;
}

function pied(cache) {
  // Le token et la collecte horaire Enedis s'accordent pour trois ans au plus.
  const reste = Math.ceil((cache.expireLe - Date.now()) / 86400000);
  if (cache.expireLe && reste <= 60) return `Token à renouveler : ${Math.max(0, reste)} j`;
  if (!cache.majLe) return "";
  const f = new DateFormatter();
  f.locale = "fr_FR";
  f.dateFormat = "dd/MM HH:mm";
  return `Màj ${f.string(new Date(cache.majLe))}`;
}

function prochainReveil(cache) {
  const maintenant = Date.now();
  const minuit = maintenant + (1441 - maintenantParis().minutes) * MIN;
  return new Date(Math.max(maintenant + 15 * MIN, Math.min(cache.prochainEssai, minuit)));
}

async function construire(famille, force) {
  const ids = lireIdentifiants();
  let cache = lireCache();
  if (ids.etat === "ok") cache = await actualiser(cache, ids, force);

  const tarif = lireTarif();
  appliquerTheme(tarif && tarif.offre);
  const d = calculer(cache, tarif);
  let alerte = cache.erreur ? MESSAGES[cache.erreur] : null;
  if (ids.etat !== "ok") alerte = ids.etat === "absent" ? "Token à renseigner" : MESSAGES.trousseau;

  let w;
  if (!d) {
    const details = {
      token: "Ouvre Linky dans Scriptable pour changer le token.",
      expire: "Refais le consentement sur conso.boris.sh.",
      acces: "Vérifie ton consentement sur conso.boris.sh.",
      vide: "Enedis n'a encore rien publié. Nouvel essai automatique.",
    };
    w = ids.etat === "absent"
      ? widgetMessage("À configurer", "Ouvre Linky dans Scriptable pour enregistrer ton token.")
      : widgetMessage(alerte || "En attente", (ids.etat === "ok" && details[cache.erreur]) || "Nouvel essai automatique.");
  } else if (famille === "small") w = widgetPetit(cache, d, alerte);
  else if (famille === "large" || famille === "extraLarge") w = widgetGrand(cache, d, alerte);
  else w = widgetMoyen(cache, d, alerte);
  w.refreshAfterDate = prochainReveil(cache);
  return w;
}

// ---------------------------------------------------------------- Menu dans l'app

async function informer(titre, message) {
  const a = new Alert();
  a.title = titre;
  a.message = message;
  a.addAction("OK");
  await a.presentAlert();
}

async function saisir(titre, message, champs, secret) {
  const a = new Alert();
  a.title = titre;
  a.message = message;
  for (const c of champs) {
    if (secret) a.addSecureTextField(c[0]);
    else a.addTextField(c[0], c[1] || "");
  }
  a.addAction("Enregistrer");
  a.addCancelAction("Annuler");
  if ((await a.presentAlert()) !== 0) return null;
  return champs.map((_, i) => a.textFieldValue(i).trim());
}

async function configurerToken() {
  const saisie = await saisir("Token Conso API",
    "Colle ici le token obtenu sur conso.boris.sh. Il ira dans le trousseau de cet appareil, et le presse-papiers sera vidé.",
    [["Token"]], true);
  if (!saisie) return false;
  const token = nettoyerToken(saisie[0]);
  if (!token) {
    await informer("Token illisible", "Un token Conso API contient trois parties séparées par des points. Recopie-le en entier.");
    return false;
  }
  const { prms, expire } = lireToken(token);
  if (expire && expire < Date.now()) {
    await informer("Token expiré", "Refais le consentement sur conso.boris.sh pour en obtenir un nouveau.");
    return false;
  }
  let prm = prms[0];
  if (prms.length > 1) {
    const a = new Alert();
    a.title = "Quel compteur ?";
    for (const p of prms) a.addAction(`PRM …${p.slice(-4)}`);
    a.addCancelAction("Annuler");
    const choix = await a.presentAlert();
    if (choix < 0) return false;
    prm = prms[choix];
  } else if (!prm) {
    const s = await saisir("Numéro de PRM", "14 chiffres, sur ta facture ou sur le compteur (touche +).", [["PRM"]], false);
    if (!s) return false;
    prm = s[0].replace(/\s/g, "");
    if (!/^\d{14}$/.test(prm)) {
      await informer("PRM invalide", "Le numéro de PRM contient exactement 14 chiffres.");
      return false;
    }
  }
  supprimer(F_CACHE); // peut concerner un autre compteur
  Keychain.set(CLE_TOKEN, token);
  Keychain.set(CLE_PRM, prm);
  Pasteboard.copyString("");
  return true;
}

function lireMontant(texte) {
  const t = String(texte).replace(",", ".").replace(/[€\s]/g, "");
  return /^\d{1,3}(\.\d{1,6})?$/.test(t) ? Number(t) : NaN;
}

// Liste déroulante. Rend l'indice choisi, ou -1.
async function choisir(titre, lignes) {
  const table = new UITable();
  table.showSeparators = true;
  const entete = new UITableRow();
  entete.isHeader = true;
  entete.addText(titre);
  table.addRow(entete);
  let choix = -1;
  lignes.forEach(([nom, detail], i) => {
    const ligne = new UITableRow();
    ligne.height = detail ? 60 : 48;
    ligne.dismissOnSelect = true;
    ligne.onSelect = () => { choix = i; };
    const c = ligne.addText(nom, detail || undefined);
    c.titleFont = Font.systemFont(16);
    c.subtitleFont = Font.systemFont(12);
    table.addRow(ligne);
  });
  await table.present(false);
  return choix;
}

async function saisirPlages(actuel) {
  const s = await saisir("Heures creuses", "Elles figurent sur ta facture, par exemple 01:00-07:00, 12:30-14:30.",
    [["Heures creuses", textePlages(actuel)]], false);
  if (!s) return null;
  const plages = lirePlages(s[0]);
  if (!plages) await informer("Heures non reconnues", "Écris-les ainsi : 01:00-07:00, 12:30-14:30.");
  return plages;
}

function textePlages(tarif) {
  return tarif && tarif.plages ? tarif.plages.map((p) => p.map(minutesEnHeure).join("-")).join(", ") : "";
}

// Fournisseur, puis offre, puis puissance. Rend un tarif, ou null si l'on annule.
async function choisirOffre(actuel) {
  let catalogue;
  try {
    catalogue = await telecharger(CATALOGUE + "catalogue.json", {});
  } catch (e) {
    await informer("Offres indisponibles", `${MESSAGES[e.code] || "Erreur"}. Réessaie plus tard ou saisis ton tarif à la main.`);
    return null;
  }
  const jour = maintenantParis().jour;
  const principaux = ["edf", "engie", "totalenergies"];
  const rang = (f) => (principaux.includes(f.slug) ? principaux.indexOf(f.slug) : principaux.length);
  const fournisseurs = (catalogue && Array.isArray(catalogue.fournisseurs) ? catalogue.fournisseurs : []).slice(0, 100)
    .filter((f) => f && typeof f.provider_name === "string" && /^[a-z0-9-]{1,40}$/.test(f.slug))
    .map((f) => ({ slug: f.slug, nom: nettoyerOffre(f.provider_name), offres: lireOffres(f, jour) }))
    .filter((f) => f.offres.length)
    .sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, "fr"));
  if (!fournisseurs.length) {
    await informer("Offres indisponibles", "Le catalogue est vide ou a changé de format. Saisis ton tarif à la main.");
    return null;
  }

  const f = fournisseurs[await choisir("Ton fournisseur", fournisseurs.map((x) => [x.nom, `${x.offres.length} offres`]))];
  if (!f) return null;
  const offre = f.offres[await choisir(f.nom, f.offres.map((o) => [
    nettoyerOffre(o.nom),
    (o.type === "BASE" ? "Base" : "Heures pleines / creuses")
      + (o.depuis ? `, prix du ${dateFr(o.depuis, { day: "2-digit", month: "2-digit", year: "numeric" })}` : ""),
  ]))];
  if (!offre) return null;
  const g = offre.grille[await choisir("Puissance souscrite", offre.grille.map((x) => [`${x.kva} kVA`, texteGrille(x)]))];
  if (!g) return null;

  let plages;
  if (offre.type === "HC_HP") {
    plages = await saisirPlages(actuel);
    if (!plages) return null;
  }
  const a = new Alert();
  a.title = nomOffre(f.nom, offre, g.kva);
  a.message = `${texteGrille(g)}\n\nSuivre les prix : pour un tarif réglementé ou indexé, qui change en cours de contrat.\n`
    + "Garder ces prix : pour une offre à prix fixe. Compare-les à ta facture.";
  a.addAction("Suivre les prix");
  a.addAction("Garder ces prix");
  a.addCancelAction("Annuler");
  const choix = await a.presentAlert();
  if (choix < 0) return null;
  const { kva, ...prix } = g;
  return {
    type: offre.type === "BASE" ? "base" : "hphc", ...prix, ...(plages ? { plages } : {}),
    offre: nomOffre(f.nom, offre, kva),
    suivi: choix === 0 ? { slug: f.slug, nom: offre.nom, type: offre.type, kva } : null,
  };
}

async function saisirTarif(type, actuel) {
  const pre = (v) => (v ? String(v).replace(".", ",") : "");
  const prix = type === "base"
    ? [["Prix du kWh", pre(actuel && actuel.prix)]]
    : [["Prix heures pleines", pre(actuel && actuel.hp)], ["Prix heures creuses", pre(actuel && actuel.hc)]];
  const s = await saisir("Saisir mon tarif", "Prix TTC en euros : kWh, puis abonnement par mois, puis nom de l'offre.",
    [...prix, ["Abonnement par mois", pre(actuel && actuel.abonnement)], ["Nom de l'offre", actuel ? actuel.offre : ""]], false);
  if (!s) return null;
  const [abonnement, offre] = s.slice(prix.length);
  const montants = prix.map((_, i) => lireMontant(s[i]));
  const commun = { abonnement: abonnement === "" ? 0 : lireMontant(abonnement), offre: nettoyerOffre(offre), suivi: null };
  if (!montants.every(prixValide) || !abonnementValide(commun.abonnement)) {
    await informer("Tarif non enregistré", "Vérifie les prix du kWh (0,1234) et l'abonnement (15,74).");
    return null;
  }
  if (type === "base") return { ...commun, type, prix: montants[0] };
  const plages = await saisirPlages(actuel);
  return plages && { ...commun, type, hp: montants[0], hc: montants[1], plages };
}

async function configurerTarif(premiereFois) {
  const actuel = lireTarif();
  const a = new Alert();
  a.title = "Mon tarif";
  a.message = actuel
    ? `${actuel.offre || "Tarif saisi à la main"}\n${texteGrille(actuel)}\n${actuel.suivi ? "Prix suivis automatiquement" : "Prix fixes"}`
    : "Choisis ton offre pour afficher le coût et les couleurs de ton fournisseur.";
  a.addAction("Choisir mon offre dans la liste");
  a.addAction("Saisir un tarif Base");
  a.addAction("Saisir un tarif Heures creuses");
  a.addDestructiveAction("Ne pas afficher le coût");
  a.addCancelAction("Annuler");
  const choix = await a.presentAlert();
  let tarif = null;
  if (choix === 0) tarif = await choisirOffre(actuel);
  else if (choix === 1) tarif = await saisirTarif("base", actuel);
  else if (choix === 2) tarif = await saisirTarif("hphc", actuel);
  else if (choix === 3) tarif = { type: "aucun" };
  if (!tarif) return;

  ecrireJSON(F_TARIF, tarif);
  const cache = lireCache();
  cache.prochainEssai = 0; // le nouveau tarif peut demander les courbes du mois
  ecrireJSON(F_CACHE, cache);
  if (!premiereFois) await apercu("large", false);
}

async function toutEffacer() {
  const a = new Alert();
  a.title = "Tout effacer ?";
  a.message = "Le token, le PRM, le tarif et les consommations seront supprimés de cet appareil.";
  a.addDestructiveAction("Effacer");
  a.addCancelAction("Annuler");
  if ((await a.presentAlert()) !== 0) return;
  effacerIdentifiants();
  supprimer(F_CACHE);
  supprimer(F_TARIF);
  await informer("C'est fait", "Il ne reste plus aucune donnée du widget sur cet appareil.");
}

async function apercu(famille, force) {
  const w = await construire(famille, force);
  if (famille === "small") await w.presentSmall();
  else if (famille === "large") await w.presentLarge();
  else await w.presentMedium();
}

async function menu() {
  if (lireIdentifiants().etat === "absent") {
    if (!(await configurerToken())) return;
    // Première installation : on propose de choisir l'offre, puis on affiche le widget.
    if (!lireTarif()) await configurerTarif(true);
    await apercu("large", false);
    return;
  }
  const actions = [
    { nom: "Aperçu petit", faire: () => apercu("small", false) },
    { nom: "Aperçu moyen", faire: () => apercu("medium", false) },
    { nom: "Aperçu grand", faire: () => apercu("large", false) },
    { nom: "Actualiser maintenant", faire: () => apercu("large", true) },
    { nom: "Mon tarif", faire: configurerTarif },
    { nom: "Changer le token", faire: async () => { if (await configurerToken()) await apercu("medium", true); } },
  ];
  const a = new Alert();
  a.title = "Linky";
  a.message = `Version ${VERSION}`;
  for (const { nom } of actions) a.addAction(nom);
  a.addDestructiveAction("Tout effacer");
  a.addCancelAction("Fermer");
  const choix = await a.presentSheet();
  if (choix >= 0 && choix < actions.length) await actions[choix].faire();
  else if (choix === actions.length) await toutEffacer();
}

if (config.runsInWidget) {
  let w;
  try {
    w = await construire(config.widgetFamily || "medium", false);
  } catch (_) {
    w = widgetMessage("Erreur", "Ouvre Linky dans Scriptable.");
  }
  Script.setWidget(w);
} else {
  await menu();
}
Script.complete();
