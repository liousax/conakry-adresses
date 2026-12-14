/* Itina Geo France : la carte de navigation d'Itina, édition France.
   - Adresses : Base Adresse Nationale (BAN), via le service de géocodage de la Géoplateforme (IGN), sans clé.
   - Itinéraires : service de calcul d'itinéraire de la Géoplateforme (IGN, BD TOPO), en voiture et à pied ;
     en secours, pour la voiture, le serveur de démonstration OSRM.
   - Fonds de carte : OpenFreeMap (données OpenStreetMap), Plan IGN et photographies aériennes de l'IGN.
   - Dernier mètre : entrées, bâtiments, accès parking, endroits où s'arrêter, gardés sur ce téléphone.
   - Signalements de la route (embouteillage, police, accident…), comme sur Waze : gardés sur ce téléphone et partagés par
     Itina Geo Connect quand il accepte la France.
   Sécurité : aucune clé ni secret ; rien n'est envoyé à Itina, sauf un signalement de la route (son type et l'endroit de
   l'événement, sans nom, sans compte, sans identifiant du téléphone) ; les codes d'accès, numéros de téléphone et e-mails
   sont refusés dans le dernier mètre ; le code donné par un client pour une course reste en mémoire et s'efface à la fin ;
   tout texte venu d'un service ou de l'utilisateur est échappé avant d'être affiché. */
(() => {
'use strict';

/* ---------- outils ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fini = x => typeof x === 'number' && isFinite(x);
const okLatLng = (lat, lng) => fini(lat) && fini(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const lire = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const nouvelId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const capFirst = t => t ? t[0].toUpperCase() + t.slice(1) : t;
const minuscule = t => t ? t[0].toLowerCase() + t.slice(1) : t;
const RAD = Math.PI / 180;
function dist(a, b) {
  const dLat = (b.lat - a.lat) * RAD, dLng = (b.lng - a.lng) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(s)));
}
const pt = c => ({ lat: c[1], lng: c[0] });
function capEntre(a, b) {
  const y = Math.sin((b.lng - a.lng) * RAD) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lng - a.lng) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
const ecartCap = (a, b) => { let d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
const nombre = (x, d) => (d ? x.toFixed(d) : String(Math.round(x))).replace('.', ',');
function fmtD(m) {
  if (m < 1000) { const r = m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50; if (r < 1000) return r + ' m'; }
  return nombre(Math.round(m / 100) / 10, m < 10000 ? 1 : 0) + ' km';
}
/* durée : minutes arrondies d'abord (1 h 59 min 40 s donne « 2 h 00 », jamais « 1 h 60 ») */
function fmtT(s) { if (s < 90) return '1 min'; const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); }
const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
function distanceVoix(m) {
  if (m >= 950) { const k = Math.round(m / 100) / 10; return nombre(k, k % 1 ? 1 : 0) + (k >= 2 ? ' kilomètres' : ' kilomètre'); }
  const r = m < 100 ? Math.max(10, Math.round(m / 10) * 10) : m < 300 ? Math.round(m / 50) * 50 : Math.round(m / 100) * 100;
  return r + ' mètres';
}
let toastT;
function toast(m, ms) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 3600); }
function copier(texte, message) {
  const ok = () => toast(message || 'Copié');
  const secours = () => {
    try { const a = document.createElement('textarea'); a.value = texte; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); const r = document.execCommand('copy'); a.remove(); r ? ok() : toast('Copie impossible sur ce téléphone'); } catch (e) { toast('Copie impossible sur ce téléphone'); }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texte).then(ok, secours); else secours();
}

/* ---------- réglages et mémoire de l'appareil ---------- */
const CLE = { reg: 'igf-reglages', vue: 'igf-vue', enr: 'igf-enregistres', rec: 'igf-recents', acc: 'igf-acces', bv: 'igf-bienvenue', sig: 'igf-signalements', sigm: 'igf-signalements-retires' };
const REG = (() => {
  const r = lire(CLE.reg, {}), d = { theme: 'auto', voix: true, mode: 'voiture', fond: 'plan', acces: true, trafic: true, signaux: true };
  if (r && typeof r === 'object') {
    if (['auto', 'jour', 'nuit'].includes(r.theme)) d.theme = r.theme;
    if (typeof r.voix === 'boolean') d.voix = r.voix;
    if (['voiture', 'pieton'].includes(r.mode)) d.mode = r.mode;
    if (['plan', 'ign', 'photo'].includes(r.fond)) d.fond = r.fond;
    if (typeof r.acces === 'boolean') d.acces = r.acces;
    if (typeof r.trafic === 'boolean') d.trafic = r.trafic;
    if (typeof r.signaux === 'boolean') d.signaux = r.signaux;
  }
  return d;
})();
const sauverReg = () => ecrire(CLE.reg, REG);

/* lieu enregistré, récent ou point d'accès relu depuis l'appareil : tout est revérifié */
const txt = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
function lieuValide(l) {
  if (!l || typeof l !== 'object' || !okLatLng(+l.lat, +l.lng)) return null;
  return { lat: +l.lat, lng: +l.lng, titre: txt(l.titre, 160) || 'Point sur la carte', sous: txt(l.sous, 200), type: txt(l.type, 20), banId: txt(l.banId, 60), source: ['ban', 'poi', 'carte', 'gps', 'coord', 'acces'].includes(l.source) ? l.source : 'ban' };
}
const memLieu = l => ({ lat: +(+l.lat).toFixed(6), lng: +(+l.lng).toFixed(6), titre: l.titre, sous: l.sous || '', type: l.type || '', banId: l.banId || '', source: l.source || 'ban' });
function enregistres() {
  const e = lire(CLE.enr, {}), r = { domicile: null, travail: null, favoris: [] };
  if (e && typeof e === 'object') {
    r.domicile = lieuValide(e.domicile); r.travail = lieuValide(e.travail);
    if (Array.isArray(e.favoris)) r.favoris = e.favoris.map(lieuValide).filter(Boolean).slice(0, 50);
  }
  return r;
}
const sauverEnr = e => ecrire(CLE.enr, { domicile: e.domicile && memLieu(e.domicile), travail: e.travail && memLieu(e.travail), favoris: e.favoris.map(memLieu) });
const memePoint = (a, b) => a && b && dist(a, b) < 15;
function recents() { const r = lire(CLE.rec, []); return Array.isArray(r) ? r.map(lieuValide).filter(Boolean).slice(0, 12) : []; }
function ajouterRecent(l) { const r = recents().filter(x => !(memePoint(x, l) && x.titre === l.titre)); r.unshift(l); ecrire(CLE.rec, r.slice(0, 12).map(memLieu)); }

/* ---------- icônes ---------- */
const I = {
  loupe: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  pin: '<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  maison: '<path d="M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10"/>',
  travail: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  etoile: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  copier: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  lien: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
  voiture: '<path d="M5 16V11l2-5h10l2 5v5M5 16h14M5 16v2.5M19 16v2.5M3.5 11h17"/><circle cx="8" cy="13.5" r=".8" fill="currentColor"/><circle cx="16" cy="13.5" r=".8" fill="currentColor"/>',
  pieton: '<circle cx="13" cy="4.5" r="2"/><path d="m9 21 3-7 3 3v4M7 12l3-4h4l3 4M12 14l-1-6"/>',
  histo: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gps: '<path d="M12 2 4.5 20.3l.7.7L12 18l6.8 3 .7-.7z"/>',
  poi: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  rue: '<path d="M8 3 6 21M16 3l2 18M12 5v2M12 11v2M12 17v2"/>',
  ville: '<path d="M3 21h18M5 21V9l5-3v15M14 21V4l5 3v14M8 11h.01M8 15h.01M17 10h.01M17 14h.01"/>',
  fermer: '<path d="M6 6l12 12M18 6 6 18"/>',
  retour: '<path d="M15 5l-7 7 7 7"/>',
  poubelle: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  crayon: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  cible: '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  bouclier: '<path d="M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  porte: '<path d="M6 21V4h10v17M16 4h2v17H4"/><circle cx="13" cy="13" r="1" fill="currentColor"/>',
  liste: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  oeil: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  partage: '<path d="M12 15V3M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>'
};
const ic = (n, c) => '<svg class="' + (c || 'ic') + '" viewBox="0 0 24 24" aria-hidden="true">' + (I[n] || '') + '</svg>';
/* flèches des manœuvres (on roule à droite) */
const F = {
  toutdroit: '<path d="M12 21V5M6 11l6-6 6 6"/>',
  droite: '<path d="M7 21v-7a5 5 0 0 1 5-5h7M15 5l4 4-4 4"/>',
  gauche: '<path d="M17 21v-7a5 5 0 0 0-5-5H5M9 5 5 9l4 4"/>',
  ldroite: '<path d="M9 21v-7l7-7M10 7h6v6"/>',
  lgauche: '<path d="M15 21v-7L8 7M14 7H8v6"/>',
  fdroite: '<path d="M7 21V8a4 4 0 0 1 6.8-2.8L19 11M19 5v6h-6"/>',
  fgauche: '<path d="M17 21V8a4 4 0 0 0-6.8-2.8L5 11M5 5v6h6"/>',
  demitour: '<path d="M16 21V9a4 4 0 0 0-8 0v5M4 11l4 4 4-4"/>',
  rondpoint: '<circle cx="12" cy="10" r="4"/><path d="M12 14v7M15 7l4-4M15 3h4v4"/>',
  arrivee: '<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  depart: '<circle cx="12" cy="18" r="2.5"/><path d="M12 15V4M7 9l5-5 5 5"/>'
};
function fleche(m) {
  const t = m.type, d = m.mod;
  let k = 'toutdroit';
  if (t === 'arrive') k = 'arrivee'; else if (t === 'depart') k = 'depart';
  else if (t === 'roundabout' || t === 'rotary' || t === 'roundabout turn') k = 'rondpoint';
  else if (d === 'uturn') k = 'demitour'; else if (d === 'sharp right') k = 'fdroite'; else if (d === 'sharp left') k = 'fgauche';
  else if (d === 'right') k = 'droite'; else if (d === 'left') k = 'gauche'; else if (d === 'slight right') k = 'ldroite'; else if (d === 'slight left') k = 'lgauche';
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + F[k] + '</svg>';
}

/* ---------- le dernier mètre : types d'accès ---------- */
const TYPES = {
  entree: { nom: 'Entrée', aide: 'Porte d’immeuble, porche', couleur: '#0a7a47', ic: I.porte },
  batiment: { nom: 'Bâtiment ou escalier', aide: 'Bât. B, escalier 2', couleur: '#2f5fa8', ic: '<path d="M4 21V5l8-3 8 3v16"/><path d="M9 21v-5h6v5M8 8h2M14 8h2M8 12h2M14 12h2"/>' },
  parking: { nom: 'Parking ou portail', aide: 'Accès des voitures', couleur: '#0b63c9', ic: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M10 17V7h3a3 3 0 0 1 0 6h-3"/>' },
  arret: { nom: 'Où s’arrêter', aide: 'Pour déposer sans gêner', couleur: '#c2410c', ic: '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z"/><path d="M9 12h6"/>' },
  prise: { nom: 'Prise en charge', aide: 'Où attendre le client', couleur: '#7b2d8e', ic: '<circle cx="12" cy="6" r="3"/><path d="M6 21v-5a6 6 0 0 1 12 0v5"/>' },
  remise: { nom: 'Remise colis ou repas', aide: 'Loge, accueil, boîte', couleur: '#a16207', ic: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>' },
  attention: { nom: 'Attention', aide: 'Sens interdit, accès difficile', couleur: '#d92d20', ic: '<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17h.01"/>' }
};
const icType = (t, cls) => '<span class="' + (cls || 'acc-ic') + '" style="background:' + TYPES[t].couleur + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + TYPES[t].ic + '</svg></span>';

/* Rien sur les personnes et aucun code d'accès dans la carte : un code ou un numéro qui fuit ouvre une porte ou expose quelqu'un.
   Le client donne son code pour sa course ; il reste en mémoire pendant le trajet et s'efface à la fin. */
function texteInterdit(t) {
  /* une date (« place du 8 mai 1945 ») n'est pas un code : on la retire avant de chercher des chiffres */
  const s = (' ' + String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() + ' ')
    .replace(/\b(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+(1[89]|20)\d{2}\b/g, '$1');
  if (/digi\s*-?\s*code|\bcodes?\b|\bmot de passe\b|\bpass\b/.test(s)) return 'code';
  if (/\b[a-z]\s?\d{4,6}\b|\b\d{4,6}\s?[a-z]\b|\b\d{3,8}\s*[#*]|[#*]\s*\d{3,8}\b|(^|[^\d])(\d{4}|\d{6,8})([^\d]|$)/.test(s)) return 'code';
  if (/(\+\s?33|0033|\b0)\s*[1-9](?:[\s.\-]*\d{2}){4}\b|\+\s?\d[\d\s.\-]{8,}\d/.test(s)) return 'tel';
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/.test(s)) return 'mail';
  return null;
}
const MSG_INTERDIT = {
  code: 'Pas de code d’accès ici : les codes ne sont jamais enregistrés dans la carte. Le client donne le sien pour sa course, et il s’efface à la fin.',
  tel: 'Pas de numéro de téléphone : la carte ne garde que des indications d’accès, rien sur les personnes.',
  mail: 'Pas d’adresse e-mail : la carte ne garde que des indications d’accès, rien sur les personnes.'
};
function accesValide(a) {
  if (!a || typeof a !== 'object' || !TYPES[a.type] || !okLatLng(+a.lat, +a.lng)) return null;
  const titre = txt(a.titre, 60).trim(), consigne = txt(a.consigne, 200).trim();
  if (!titre || texteInterdit(titre) || texteInterdit(consigne)) return null;
  const adr = a.adresse && typeof a.adresse === 'object' && okLatLng(+a.adresse.lat, +a.adresse.lng)
    ? { titre: txt(a.adresse.titre, 160), sous: txt(a.adresse.sous, 200), banId: txt(a.adresse.banId, 60), lat: +a.adresse.lat, lng: +a.adresse.lng } : null;
  const t = n => fini(+n) && +n > 1.5e12 && +n < 4e12 ? +n : Date.now();
  return { id: /^[\w-]{6,64}$/.test(a.id) ? a.id : nouvelId(), type: a.type, lat: +(+a.lat).toFixed(7), lng: +(+a.lng).toFixed(7), titre, consigne, adresse: adr, cree: t(a.cree), maj: t(a.maj) };
}
function accesTous() { const l = lire(CLE.acc, []); return Array.isArray(l) ? l.map(accesValide).filter(Boolean).slice(0, 2000) : []; }
const sauverAcces = l => ecrire(CLE.acc, l);
const accesProches = (p, r) => accesTous().map(a => ({ a, d: dist(p, a) })).filter(x => x.d <= r).sort((x, y) => x.d - y.d);

/* ---------- noms des voies de la BD TOPO (« R DE VAUGIRARD » → « Rue de Vaugirard ») ---------- */
const TYPES_VOIE = { R: 'Rue', RUE: 'Rue', AV: 'Avenue', AVE: 'Avenue', BD: 'Boulevard', BLD: 'Boulevard', PL: 'Place', CHE: 'Chemin', CHEM: 'Chemin', CHM: 'Chemin', IMP: 'Impasse', ALL: 'Allée', QU: 'Quai', QUAI: 'Quai', RTE: 'Route', SQ: 'Square', CRS: 'Cours', PAS: 'Passage', PASS: 'Passage', CITE: 'Cité', CTRE: 'Centre', RPT: 'Rond-point', ESP: 'Esplanade', PRO: 'Promenade', PROM: 'Promenade', CAR: 'Carrefour', SEN: 'Sentier', SENT: 'Sentier', CHS: 'Chaussée', FG: 'Faubourg', PRV: 'Parvis', PARV: 'Parvis', VLA: 'Villa', HAM: 'Hameau', LD: 'Lieu-dit', RES: 'Résidence', RLE: 'Ruelle', TRA: 'Traverse', TRAV: 'Traverse', MTE: 'Montée', DSC: 'Descente', COR: 'Corniche', DOM: 'Domaine', LOT: 'Lotissement', GR: 'Grande Rue', GPL: 'Grande Place', PTE: 'Porte', PT: 'Pont', ZA: 'Zone d’activité', ZI: 'Zone industrielle', ROC: 'Rocade', TPL: 'Terre-plein', PLN: 'Plaine', PLT: 'Plateau', HLE: 'Halle', MAR: 'Marché', QUA: 'Quartier', VLGE: 'Village', ACH: 'Ancien chemin', GAL: 'Galerie', JARD: 'Jardin', RN: 'Route nationale', RD: 'Route départementale', CD: 'Chemin départemental', VC: 'Voie communale', CR: 'Chemin rural', AUT: 'Autoroute', BRE: 'Bretelle', ECH: 'Échangeur' };
const PETITS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'à', 'a', 'au', 'aux', 'en', 'sur', 'sous', 'lès', 'par', 'dit', 'dite']);
const MOIS = new Set(['janvier', 'fevrier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'août', 'septembre', 'octobre', 'novembre', 'decembre', 'décembre']);
const ROMAIN = /^(?=[MDCLXVI]{2,}$)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
const PAS_ROMAIN = new Set(['DI', 'MI', 'LI', 'CI', 'DIX', 'MIX', 'CIL', 'DC', 'MD', 'CC', 'CD', 'MM', 'MC', 'LC']);
const motCap = w => w.split('-').map(capFirst).join('-');
function joli(nom) {
  nom = String(nom || '').trim().replace(/\s+/g, ' ');
  if (!nom || /[a-zà-ÿ]/.test(nom)) return nom;                     /* déjà en minuscules et majuscules */
  const mots = nom.split(' ');
  return mots.map((m, i) => {
    if (i === 0 && TYPES_VOIE[m]) return TYPES_VOIE[m];
    if (ROMAIN.test(m) && !PAS_ROMAIN.has(m)) return m;
    if (/^[A-Z]?\d/.test(m) && /\d/.test(m) && m.length <= 6 && /^[A-Z]+\d+$/.test(m)) return m;   /* A86, N13, D932 */
    const w = m.toLowerCase();
    const ap = w.match(/^(d|l|j|qu)['’](.+)$/);
    if (ap) return (i === 0 ? capFirst(ap[1]) : ap[1]) + '’' + motCap(ap[2]);
    if (i > 0 && PETITS.has(w)) return w;
    if (i > 0 && MOIS.has(w) && /^\d/.test(mots[i - 1])) return w;
    return motCap(w);
  }).join(' ');
}
function nomEtape(n) {
  if (!n) return '';
  if (typeof n === 'string') return joli(n);
  if (typeof n !== 'object') return '';
  const t = n.cpx_toponyme || n.cpx_toponyme_route_nommee, v = n.nom_1_droite || n.nom_1_gauche || n.nom, num = n.cpx_numero;
  /* certaines bretelles n'ont qu'un code interne de l'IGN (« 93A900151 ») : ce n'est pas un nom à annoncer ; A1, N2, D901 restent */
  const nomOk = s => typeof s === 'string' && !!s.trim() && !(/\d{4,}/.test(s) && !/\s/.test(s.trim()));
  if (nomOk(t)) return joli(t);
  if (nomOk(v)) return joli(v);
  if (nomOk(num)) return num.trim();
  return '';
}

/* ---------- services : adresses (BAN) ---------- */
const GEO = 'https://data.geopf.fr/geocodage';
const NAV = 'https://data.geopf.fr/navigation/itineraire';
const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
async function fetchJSON(url, signal, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 12000);
  const relai = () => ctl.abort();
  if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', relai, { once: true }); }
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' });
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return await r.json();
  } finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', relai); }
}
const premier = v => Array.isArray(v) ? v.find(x => typeof x === 'string' && x) || '' : (typeof v === 'string' ? v : '');
function lireAdresses(j) {
  const f = j && Array.isArray(j.features) ? j.features : [];
  const out = [];
  for (const x of f) {
    const c = x && x.geometry && Array.isArray(x.geometry.coordinates) ? x.geometry.coordinates : null, p = (x && x.properties) || {};
    if (!c || !okLatLng(+c[1], +c[0])) continue;
    const type = txt(p.type, 20), ville = premier(p.city), cp = premier(p.postcode);
    let titre = txt(p.name, 160), sous = [cp, ville].filter(Boolean).join(' ');
    if (type === 'municipality') { titre = ville || titre || txt(p.label, 160); sous = txt(p.context, 200); }
    if (!titre) titre = txt(p.label, 160);
    if (!titre) continue;
    out.push({ lat: +c[1], lng: +c[0], titre, sous, type, banId: txt(p.banId || p.id, 60), contexte: txt(p.context, 200), score: fini(+p.score) ? +p.score : 0, source: 'ban' });
  }
  return out;
}
function lirePoi(j) {
  const f = j && Array.isArray(j.features) ? j.features : [];
  const out = [];
  for (const x of f) {
    const c = x && x.geometry && Array.isArray(x.geometry.coordinates) ? x.geometry.coordinates : null, p = (x && x.properties) || {};
    if (!c || !okLatLng(+c[1], +c[0])) continue;
    const titre = txt(premier(p.toponym) || premier(p.name) || premier(p.label), 160);
    if (!titre) continue;
    const cat = premier(p.category), ville = premier(p.city), cp = premier(p.postcode);
    out.push({ lat: +c[1], lng: +c[0], titre, sous: [capFirst(txt(cat, 60)), [cp, ville].filter(Boolean).join(' ')].filter(Boolean).join(' · '), type: 'poi', banId: '', contexte: '', score: fini(+p.score) ? +p.score : 0, source: 'poi' });
  }
  return out;
}
const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
async function chercher(q, signal) {
  const base = { q, limit: '7' };
  if (map && map.getZoom() > 8) { const c = map.getCenter(); base.lat = c.lat.toFixed(5); base.lon = c.lng.toFixed(5); }
  const [a, p] = await Promise.allSettled([
    fetchJSON(GEO + '/search?' + new URLSearchParams(Object.assign({}, base, { index: 'address' })), signal),
    fetchJSON(GEO + '/search?' + new URLSearchParams(Object.assign({}, base, { index: 'poi', limit: '5' })), signal)
  ]);
  if (a.status === 'rejected' && p.status === 'rejected') throw a.reason;
  const ad = a.status === 'fulfilled' ? lireAdresses(a.value) : [];
  let po = p.status === 'fulfilled' ? lirePoi(p.value) : [];
  po = po.filter(x => !ad.some(y => y.titre === x.titre && dist(x, y) < 40));
  const nq = sansAccent(q);
  const fort = po.filter(x => sansAccent(x.titre).includes(nq)), faible = po.filter(x => !fort.includes(x));
  return fort.concat(ad, faible).slice(0, 10);
}
async function inverse(lat, lng, signal) {
  const j = await fetchJSON(GEO + '/reverse?' + new URLSearchParams({ lat: lat.toFixed(6), lon: lng.toFixed(6), limit: '1', index: 'address' }), signal);
  return lireAdresses(j)[0] || null;
}

/* ---------- services : itinéraires (IGN, secours OSRM) ---------- */
function decoderPolyligne(s, prec) {
  const f = Math.pow(10, prec || 5), out = [];
  let i = 0, lat = 0, lng = 0;
  while (i < s.length) {
    for (const k of [0, 1]) {
      let b, r = 0, sh = 0;
      do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i < s.length);
      const d = (r & 1) ? ~(r >> 1) : (r >> 1);
      if (k === 0) lat += d; else lng += d;
    }
    out.push([lng / f, lat / f]);
  }
  return out;
}
function ligne(g) {
  let c = null;
  if (typeof g === 'string' && g) c = decoderPolyligne(g, 5);
  else if (g && g.type === 'LineString' && Array.isArray(g.coordinates)) c = g.coordinates;
  else if (g && g.type === 'MultiLineString' && Array.isArray(g.coordinates)) c = [].concat(...g.coordinates.filter(Array.isArray));
  if (!c) return null;
  c = c.filter(x => Array.isArray(x) && okLatLng(+x[1], +x[0])).map(x => [+x[0], +x[1]]);
  return c.length ? c : null;
}
const MANOEUVRES = new Set(['turn', 'end of road', 'fork', 'merge', 'on ramp', 'off ramp', 'roundabout', 'rotary', 'roundabout turn', 'exit roundabout', 'exit rotary', 'arrive']);
function construire(steps, plein, total, duree, source, mode, optim) {
  const coords = [];
  for (const s of steps) {
    const n0 = coords.length, a = s.g[0], b = coords[n0 - 1];
    s.idx = n0 && Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7 ? n0 - 1 : n0;
    for (const c of s.g) { const l = coords[coords.length - 1]; if (l && Math.abs(l[0] - c[0]) < 1e-7 && Math.abs(l[1] - c[1]) < 1e-7) continue; coords.push(c); }
  }
  let st = steps;
  if (coords.length < 2) { if (!plein || plein.length < 2) throw new Error('trajet vide'); coords.splice(0, coords.length, ...plein); st = []; }
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + dist(pt(coords[i - 1]), pt(coords[i])));
  const long = cum[cum.length - 1];
  for (const s of st) { s.idx = Math.min(s.idx, coords.length - 1); s.d0 = cum[s.idx]; delete s.g; }
  const mans = st.filter((s, i) => i > 0 && (MANOEUVRES.has(s.type) || ((s.type === 'new name' || s.type === 'continue') && s.mod && s.mod !== 'straight')));
  if (!mans.length || mans[mans.length - 1].type !== 'arrive') mans.push({ type: 'arrive', mod: '', exit: 0, nom: '', dist: 0, duree: 0, idx: coords.length - 1, d0: long });
  let mx = 180, my = 90, Mx = -180, My = -90;
  for (const c of coords) { mx = Math.min(mx, c[0]); my = Math.min(my, c[1]); Mx = Math.max(Mx, c[0]); My = Math.max(My, c[1]); }
  const dureeOk = fini(duree) && duree > 0 ? duree : long / (mode === 'pieton' ? 1.3 : 9);
  return { coords, cum, long, total: fini(total) && total > 0 ? total : long, duree: dureeOk, steps: st, mans, source, mode, optim, bbox: [[mx, my], [Mx, My]] };
}
function hms(v) { const m = String(v).match(/^(\d+):(\d{1,2}):(\d{1,2})/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; }
function lireIGN(j, mode, optim) {
  if (!j || typeof j !== 'object') throw new Error('réponse vide');
  const fD = j.distanceUnit === 'kilometer' ? 1000 : 1;
  const fT = j.timeUnit === 'hour' ? 3600 : j.timeUnit === 'minute' ? 60 : 1;
  const duree = v => typeof v === 'string' && v.includes(':') ? hms(v) : (fini(+v) ? +v * fT : 0);
  const steps = [];
  for (const po of Array.isArray(j.portions) ? j.portions : []) {
    for (const s of po && Array.isArray(po.steps) ? po.steps : []) {
      const g = ligne(s && s.geometry); if (!g) continue;
      const ins = (s && s.instruction) || {};
      steps.push({ type: String(ins.type || '').toLowerCase(), mod: String(ins.modifier || ins.modifyer || '').toLowerCase(), exit: fini(+ins.exit) ? +ins.exit : 0, nom: nomEtape(s.attributes && s.attributes.name), dist: (fini(+s.distance) ? +s.distance : 0) * fD, duree: duree(s.duration), g });
    }
  }
  viragesManquants(steps);
  return construire(steps, ligne(j.geometry), (fini(+j.distance) ? +j.distance : 0) * fD, duree(j.duration), 'IGN', mode, optim);
}
/* filet de sécurité : l'IGN n'envoie pas toujours la consigne d'une étape. Le virage se déduit alors de l'angle entre
   la fin du tronçon précédent et le début du suivant (points pris à une douzaine de mètres du carrefour) */
function viragesManquants(steps) {
  const aDouzeMetres = (g, depuisFin) => {
    const n = g.length, c0 = depuisFin ? g[n - 1] : g[0];
    for (let k = 1; k < n; k++) { const c = depuisFin ? g[n - 1 - k] : g[k]; if (dist(pt(c0), pt(c)) >= 12) return c; }
    return depuisFin ? g[0] : g[n - 1];
  };
  if (steps[0] && !steps[0].type) steps[0].type = 'depart';
  for (let k = 1; k < steps.length; k++) {
    const s = steps[k]; if (s.type) continue;
    if (k === steps.length - 1 && s.dist < 1) { s.type = 'arrive'; continue; }
    const a = steps[k - 1].g, j = a[a.length - 1], avant = aDouzeMetres(a, true), apres = aDouzeMetres(s.g, false);
    if (dist(pt(avant), pt(j)) < 3 || dist(pt(j), pt(apres)) < 3) { s.type = 'new name'; s.mod = 'straight'; continue; }
    const d = ecartCap(capEntre(pt(avant), pt(j)), capEntre(pt(j), pt(apres))), ad = Math.abs(d), cote = d > 0 ? 'right' : 'left';
    s.type = ad < 25 ? 'new name' : 'turn';
    s.mod = ad < 25 ? 'straight' : ad < 60 ? 'slight ' + cote : ad < 135 ? cote : ad < 170 ? 'sharp ' + cote : 'uturn';
  }
}
async function itineraireIGN(a, b, mode, optim, signal) {
  const p = new URLSearchParams({ resource: 'bdtopo-osrm', start: a.lng.toFixed(6) + ',' + a.lat.toFixed(6), end: b.lng.toFixed(6) + ',' + b.lat.toFixed(6), profile: mode === 'pieton' ? 'pedestrian' : 'car', optimization: optim, getSteps: 'true', geometryFormat: 'geojson', distanceUnit: 'meter', timeUnit: 'second', getBbox: 'true' });
  return lireIGN(await fetchJSON(NAV + '?' + p, signal, 20000), mode, optim);
}
async function itineraireOSRM(a, b, signal) {
  const j = await fetchJSON(OSRM + a.lng.toFixed(6) + ',' + a.lat.toFixed(6) + ';' + b.lng.toFixed(6) + ',' + b.lat.toFixed(6) + '?overview=full&geometries=geojson&steps=true', signal, 15000);
  const r = j && j.code === 'Ok' && Array.isArray(j.routes) ? j.routes[0] : null;
  if (!r) throw new Error('OSRM');
  const steps = [];
  for (const leg of Array.isArray(r.legs) ? r.legs : []) for (const s of Array.isArray(leg.steps) ? leg.steps : []) {
    const g = ligne(s.geometry); if (!g) continue;
    const m = s.maneuver || {};
    steps.push({ type: String(m.type || ''), mod: String(m.modifier || ''), exit: fini(+m.exit) ? +m.exit : 0, nom: joli(typeof s.name === 'string' && s.name ? s.name : (typeof s.ref === 'string' ? s.ref : '')), dist: +s.distance || 0, duree: +s.duration || 0, g });
  }
  return construire(steps, ligne(r.geometry), +r.distance || 0, +r.duration || 0, 'OSRM', 'voiture', 'fastest');
}
async function calculer(a, b, mode, signal, seul) {
  const optims = seul ? ['fastest'] : ['fastest', 'shortest'];
  const res = await Promise.allSettled(optims.map(o => itineraireIGN(a, b, mode, o, signal)));
  if (signal && signal.aborted) throw new DOMException('annulé', 'AbortError');
  let routes = res.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!routes.length && mode === 'voiture') { try { routes = [await itineraireOSRM(a, b, signal)]; } catch (e) { /* les deux services sont indisponibles */ } }
  if (!routes.length) throw (res[0] && res[0].reason) || new Error('itinéraire');
  if (routes.length === 2 && (Math.abs(routes[0].long - routes[1].long) < 80 || routes[1].duree <= routes[0].duree)) routes = [routes[0]];
  return routes;
}

/* ---------- textes des manœuvres ---------- */
const DIR = { left: 'à gauche', right: 'à droite', 'slight left': 'légèrement à gauche', 'slight right': 'légèrement à droite', 'sharp left': 'franchement à gauche', 'sharp right': 'franchement à droite', straight: 'tout droit', uturn: 'demi-tour' };
const ORD = ['', 'première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième', 'dixième'];
function texteMan(m, voix) {
  const sur = m.nom ? ' sur ' + m.nom : '', vers = m.nom ? ' vers ' + m.nom : '', d = DIR[m.mod] || '';
  const gd = /left/.test(m.mod) ? 'à gauche' : /right/.test(m.mod) ? 'à droite' : '';
  switch (m.type) {
    case 'depart': return m.nom ? 'Partez sur ' + m.nom : 'Partez';
    case 'arrive': return voix ? 'Vous arriverez à destination' : 'Arrivée à destination';
    case 'roundabout': case 'rotary':
      return m.exit > 0 ? 'Au rond-point, prenez la ' + (voix ? (ORD[m.exit] || m.exit + 'e') : (m.exit === 1 ? '1re' : m.exit + 'e')) + ' sortie' + sur : 'Au rond-point, continuez' + sur;
    case 'roundabout turn': return 'Au rond-point, tournez ' + (gd || 'tout droit') + sur;
    case 'exit roundabout': case 'exit rotary': return 'Sortez du rond-point' + sur;
    case 'merge': return 'Insérez-vous' + (gd ? (gd === 'à gauche' ? ' par la gauche' : ' par la droite') : '') + sur;
    case 'on ramp': return 'Prenez la bretelle' + (gd ? ' ' + gd : '') + vers;
    case 'off ramp': return 'Prenez la sortie' + (gd ? ' ' + gd : '') + vers;
    case 'fork': return 'À l’embranchement, ' + (gd ? 'restez ' + gd : 'continuez tout droit') + vers;
    case 'end of road': return 'Au bout de la route, tournez ' + (gd || 'à droite') + sur;
    case 'continue': case 'new name': case 'notification':
      if (m.mod === 'uturn') return 'Faites demi-tour' + sur;
      if (!m.mod || m.mod === 'straight') return 'Continuez' + sur;
      if (/slight/.test(m.mod)) return 'Continuez ' + d + sur;
      return 'Tournez ' + d + sur;
    default:
      if (m.mod === 'uturn') return 'Faites demi-tour' + sur;
      if (!m.mod || m.mod === 'straight') return 'Continuez tout droit' + sur;
      return 'Tournez ' + d + sur;
  }
}

/* ---------- la carte ---------- */
const GLYPHES = new URL('../glyphs/{fontstack}/{range}.pbf', location.href).href.replace('%7Bfontstack%7D', '{fontstack}').replace('%7Brange%7D', '{range}');
const WMTS = (couche, fmt) => 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=' + couche + '&STYLE=normal&TILEMATRIXSET=PM&FORMAT=' + fmt + '&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
const PAL = {
  jour: { fond: '#e9eef2', eau: '#b8d4e8', eauL: '#9fc3dc', parc: '#d5e6d1', bois: '#cfe2cb', resid: '#e3e8ed', bati: '#dbe0e6', batiB: '#c7ced7', rue: '#ffffff', rueB: '#c3ccd8', maj: '#ffe08a', majB: '#d6a536', auto: '#ffc54d', autoB: '#c98a12', chemin: '#a88f6a', rail: '#a3adba', front: '#9aa4b1', tx: '#283241', halo: '#f7fafc', tx2: '#526073', num: '#6b7685', eauTx: '#3d6f94' },
  nuit: { fond: '#070c13', eau: '#0c2131', eauL: '#13314a', parc: '#0c1a13', bois: '#0e1e16', resid: '#0a1018', bati: '#121a25', batiB: '#1c2635', rue: '#202c3c', rueB: '#03060a', maj: '#3a4a64', majB: '#0b111a', auto: '#53698f', autoB: '#0b111a', chemin: '#5e5442', rail: '#3a4554', front: '#4c5869', tx: '#c9d3df', halo: '#070c13', tx2: '#8d9aae', num: '#7d8a9c', eauTx: '#6fa6cf' }
};
const Z = (...a) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a];
const LIGNE = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const POLY = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false];
const CLASSE = l => ['match', ['get', 'class'], l, true, false];
const T = (id, sl, extra) => Object.assign({ id, source: 'ofm', 'source-layer': sl }, extra);
const ROND = { 'line-cap': 'round', 'line-join': 'round' };
function couchesBase(P) {
  return [
    T('b-resid', 'landuse', { type: 'fill', filter: ['all', POLY, CLASSE(['residential', 'suburb', 'neighbourhood'])], paint: { 'fill-color': P.resid, 'fill-opacity': 0.7 } }),
    T('b-parc', 'park', { type: 'fill', filter: POLY, paint: { 'fill-color': P.parc } }),
    T('b-vert', 'landcover', { type: 'fill', filter: ['all', POLY, CLASSE(['wood', 'grass'])], paint: { 'fill-color': P.bois, 'fill-opacity': 0.85 } }),
    T('b-eau', 'water', { type: 'fill', filter: ['all', POLY, ['!=', ['get', 'brunnel'], 'tunnel']], paint: { 'fill-color': P.eau } }),
    T('b-cours', 'waterway', { type: 'line', filter: LIGNE, paint: { 'line-color': P.eauL, 'line-width': Z(10, 0.8, 18, 4) } }),
    T('b-bati', 'building', { type: 'fill', minzoom: 14, paint: { 'fill-color': P.bati, 'fill-outline-color': P.batiB, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1] } }),
    T('b-rail', 'transportation', { type: 'line', minzoom: 11, filter: ['all', LIGNE, CLASSE(['rail', 'transit']), ['!=', ['get', 'brunnel'], 'tunnel']], paint: { 'line-color': P.rail, 'line-width': Z(11, 0.6, 18, 2.5) } }),
    T('b-chemin', 'transportation', { type: 'line', minzoom: 14, filter: ['all', LIGNE, CLASSE(['path', 'track'])], paint: { 'line-color': P.chemin, 'line-width': Z(14, 0.7, 18, 2), 'line-dasharray': [2, 1.5] } }),
    T('b-rue-b', 'transportation', { type: 'line', minzoom: 12.5, filter: ['all', LIGNE, CLASSE(['minor', 'service', 'tertiary'])], layout: ROND, paint: { 'line-color': P.rueB, 'line-width': Z(12.5, 1, 14, 3, 16, 9, 18, 22, 20, 52) } }),
    T('b-maj-b', 'transportation', { type: 'line', minzoom: 8, filter: ['all', LIGNE, CLASSE(['primary', 'secondary', 'trunk'])], layout: ROND, paint: { 'line-color': P.majB, 'line-width': Z(8, 1, 12, 3, 14, 6, 16, 13, 18, 28, 20, 70) } }),
    T('b-auto-b', 'transportation', { type: 'line', minzoom: 5, filter: ['all', LIGNE, ['==', ['get', 'class'], 'motorway']], layout: ROND, paint: { 'line-color': P.autoB, 'line-width': Z(5, 1, 10, 3, 14, 7, 16, 14, 18, 30, 20, 74) } }),
    T('b-rue', 'transportation', { type: 'line', minzoom: 12.5, filter: ['all', LIGNE, CLASSE(['minor', 'service', 'tertiary'])], layout: ROND, paint: { 'line-color': P.rue, 'line-width': Z(12.5, 0.5, 14, 2, 16, 7, 18, 19, 20, 48) } }),
    T('b-maj', 'transportation', { type: 'line', minzoom: 7, filter: ['all', LIGNE, CLASSE(['primary', 'secondary', 'trunk'])], layout: ROND, paint: { 'line-color': P.maj, 'line-width': Z(7, 0.6, 12, 2, 14, 4.5, 16, 11, 18, 25, 20, 64) } }),
    T('b-auto', 'transportation', { type: 'line', minzoom: 5, filter: ['all', LIGNE, ['==', ['get', 'class'], 'motorway']], layout: ROND, paint: { 'line-color': P.auto, 'line-width': Z(5, 0.6, 10, 2, 14, 5.5, 16, 12, 18, 27, 20, 68) } }),
    T('b-front', 'boundary', { type: 'line', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': P.front, 'line-width': Z(3, 0.8, 10, 2), 'line-dasharray': [3, 2] } })
  ];
}
const NOM = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];
const POLICE = ['NotoSansMedium'];
function couchesTextes(P) {
  return [
    T('l-eau', 'water_name', { type: 'symbol', minzoom: 11, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': NOM, 'text-font': POLICE, 'text-size': 12, 'text-max-width': 8 }, paint: { 'text-color': P.eauTx, 'text-halo-color': P.halo, 'text-halo-width': 1.4 } }),
    T('l-rue', 'transportation_name', { type: 'symbol', minzoom: 13, filter: CLASSE(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']), layout: { 'symbol-placement': 'line', 'text-field': NOM, 'text-font': POLICE, 'text-size': Z(13, 10.5, 16, 13, 18, 15), 'text-max-angle': 30, 'text-padding': 4 }, paint: { 'text-color': P.tx, 'text-halo-color': P.halo, 'text-halo-width': 1.6 } }),
    T('l-ref', 'transportation_name', { type: 'symbol', minzoom: 7, filter: ['all', ['has', 'ref'], CLASSE(['motorway', 'trunk'])], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'ref'], 'text-font': POLICE, 'text-size': 11, 'symbol-spacing': 420 }, paint: { 'text-color': '#ffffff', 'text-halo-color': '#b77d0f', 'text-halo-width': 3 } }),
    T('l-num', 'housenumber', { type: 'symbol', minzoom: 17, layout: { 'text-field': ['get', 'housenumber'], 'text-font': POLICE, 'text-size': 11, 'text-padding': 2 }, paint: { 'text-color': P.num, 'text-halo-color': P.halo, 'text-halo-width': 1.2 } }),
    T('l-poi', 'poi', { type: 'symbol', minzoom: 16, layout: { 'text-field': NOM, 'text-font': POLICE, 'text-size': 11.5, 'text-max-width': 8, 'text-padding': 6, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, paint: { 'text-color': P.tx2, 'text-halo-color': P.halo, 'text-halo-width': 1.4 } }),
    T('l-quartier', 'place', { type: 'symbol', minzoom: 12, maxzoom: 17, filter: CLASSE(['suburb', 'neighbourhood', 'quarter', 'hamlet']), layout: { 'text-field': NOM, 'text-font': POLICE, 'text-size': Z(12, 11, 16, 14), 'text-transform': 'uppercase', 'text-letter-spacing': 0.06, 'text-max-width': 8 }, paint: { 'text-color': P.tx2, 'text-halo-color': P.halo, 'text-halo-width': 1.5 } }),
    T('l-village', 'place', { type: 'symbol', minzoom: 11, maxzoom: 16, filter: ['==', ['get', 'class'], 'village'], layout: { 'text-field': NOM, 'text-font': POLICE, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11.5, 15, 14], 'text-max-width': 8 }, paint: { 'text-color': P.tx, 'text-halo-color': P.halo, 'text-halo-width': 1.8 } }),
    T('l-bourg', 'place', { type: 'symbol', minzoom: 8, maxzoom: 16, filter: ['==', ['get', 'class'], 'town'], layout: { 'text-field': NOM, 'text-font': POLICE, 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 12, 13, 16], 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, paint: { 'text-color': P.tx, 'text-halo-color': P.halo, 'text-halo-width': 2 } }),
    T('l-ville', 'place', { type: 'symbol', minzoom: 4, maxzoom: 15, filter: ['==', ['get', 'class'], 'city'], layout: { 'text-field': NOM, 'text-font': POLICE, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 13, 12, 20], 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, paint: { 'text-color': P.tx, 'text-halo-color': P.halo, 'text-halo-width': 2 } })
  ];
}
/* thème « Auto » : clair le jour, sombre la nuit, d'après la hauteur du soleil là où l'on est (comme sur l'écran d'une
   voiture), et non d'après le mode sombre du téléphone. Formule astronomique simplifiée, précise à un degré près. */
let posTheme = null;
function hauteurSoleil(lat, lng, date) {
  const n = date.getTime() / 86400000 - 10957.5, L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)), dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ha = ((18.697374558 + 24.06570982441908 * n) % 24) * 15 * RAD + lng * RAD - ra;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha)) / RAD;
}
const nuitActive = () => {
  if (REG.theme !== 'auto') return REG.theme === 'nuit';
  const v = posTheme || lire(CLE.vue, null) || {}, ok = okLatLng(v.lat, v.lng);
  return hauteurSoleil(ok ? v.lat : 48.86, ok ? v.lng : 2.35, new Date()) < -3;
};
function appliquerTheme() { document.documentElement.dataset.theme = nuitActive() ? 'dark' : 'light'; const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = nuitActive() ? '#05080d' : '#12a05c'; }
appliquerTheme();
let nuitPeinte = nuitActive();
const ATTR_OFM = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a>, données © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
function styleCarte() {
  const P = nuitActive() ? PAL.nuit : PAL.jour;
  return {
    version: 8, glyphs: GLYPHES,
    sources: {
      ofm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: ATTR_OFM },
      ignPlan: { type: 'raster', tiles: [WMTS('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png')], tileSize: 256, maxzoom: 19, attribution: 'Plan IGN © <a href="https://www.ign.fr" target="_blank" rel="noopener">IGN</a>' },
      ignPhoto: { type: 'raster', tiles: [WMTS('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg')], tileSize: 256, maxzoom: 19, attribution: 'Photographies aériennes © <a href="https://www.ign.fr" target="_blank" rel="noopener">IGN</a>' }
    },
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': P.fond } },
      { id: 'r-plan', type: 'raster', source: 'ignPlan', layout: { visibility: 'none' } },
      { id: 'r-photo', type: 'raster', source: 'ignPhoto', layout: { visibility: 'none' } }]
      .concat(couchesBase(P), couchesTextes(P))
  };
}

let map = null;
const VUE = (() => { const v = lire(CLE.vue, null); return v && okLatLng(v.lat, v.lng) && fini(v.z) && v.z >= 3 && v.z <= 20 ? v : { lat: 48.86, lng: 2.35, z: 10.5 }; })();
function erreurDemarrage(t, p) { $('stT').textContent = t; $('stP').textContent = p; $('status').hidden = false; }
if (!window.maplibregl) { erreurDemarrage('La carte ne peut pas s’afficher', 'Le fichier de la carte n’a pas pu se charger. Vérifiez la connexion, puis rouvrez la page.'); return; }
try {
  map = new maplibregl.Map({
    container: 'map', style: styleCarte(), center: [VUE.lng, VUE.lat], zoom: VUE.z, maxPitch: 60, attributionControl: false,
    locale: { 'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer', 'AttributionControl.ToggleAttribution': 'Sources', 'Popup.Close': 'Fermer' }
  });
} catch (e) { map = null; }
if (!map) { erreurDemarrage('La carte ne peut pas s’afficher ici', 'Ce navigateur ne peut pas dessiner la carte (WebGL indisponible ou désactivé). Essayez Chrome ou Safari à jour.'); return; }
map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Adresses <a href="https://adresse.data.gouv.fr" target="_blank" rel="noopener">BAN</a> · itinéraires <a href="https://www.ign.fr" target="_blank" rel="noopener">IGN</a>' }), 'bottom-left');
const finChargement = () => { $('status').hidden = true; };
/* crédits de la carte : lisibles à l'ouverture, repliés après 5 secondes (règles d'OpenStreetMap), le bouton (i) les rouvre */
function replierCredits() { const a = document.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact'); if (a) { a.removeAttribute('open'); a.classList.remove('maplibregl-compact-show'); } }
/* le style est prêt dès que ses couches existent. On n'attend pas l'événement « load » : il attend aussi la description
   des tuiles d'OpenFreeMap, et si OpenFreeMap ne répond pas il n'arrive jamais (plus de trajet, de crédits repliés, de lien) */
let stylePret = false;
function quandStylePret(f) { if (map.getLayer('bg')) f(); else setTimeout(() => quandStylePret(f), 80); }
setTimeout(finChargement, 7000);
let erreurFond = 0;
map.on('error', e => {
  if (e && typeof e.sourceId === 'string' && e.sourceId.indexOf('trafic') === 0) { erreurTrafic(e); return; }
  const m = String((e && e.error && e.error.message) || '');
  if (/openfreemap|tiles|Failed to fetch|NetworkError|AJAXError/i.test(m) && REG.fond === 'plan' && !erreurFond++) toast('Le fond de carte répond mal. Essayez « Plan IGN » dans les fonds de carte.', 5000);
});

/* ---------- trafic en temps réel : les bouchons en orange et en rouge ----------
   TomTom pour toutes les routes (mis à jour chaque minute, seulement les routes ralenties : orange, puis rouge pour les
   bouchons). Bison Futé (données ouvertes de l'État, routes nationales) en secours quand TomTom refuse : quota du jour
   atteint, clé absente ou refusée. La carte ne fait que demander des images et des points de trafic : aucune position
   ni aucune donnée de la personne n'est envoyée. */
const TRAFIC = { cle: '', secours: '', etat: 'aucun', ttKo: 0, bfT: 0, cfg: false, pose: false, bfAbsent: false, bfOk: false };
const TT_REPOS = 30 * 60000;   // après un refus de TomTom, nouvel essai au bout de 30 minutes
const ttTuiles = () => 'https://api.tomtom.com/traffic/map/4/tile/flow/relative-delay/{z}/{x}/{y}.png?key=' + encodeURIComponent(TRAFIC.cle) + '&tileSize=512&thickness=12&t=' + Math.floor(Date.now() / 120000);
async function lireConfigTrafic() {
  try {   // clé TomTom de page web, limitée par TomTom au site et au produit « Traffic »
    const r = await fetch('config.json', { cache: 'no-cache' });
    if (r.ok) { const j = await r.json(); const k = j && typeof j.tomtom === 'string' ? j.tomtom.trim() : ''; if (/^[A-Za-z0-9]{20,64}$/.test(k)) TRAFIC.cle = k; }
  } catch (e) { /* pas de clé : pas de TomTom */ }
  try {   // le serveur d'Itina Geo (même réglage que la gestion des lieux) porte le secours Bison Futé
    const r = await fetch('../data/connect.json', { cache: 'no-cache' });
    if (r.ok) { const j = await r.json(); const b = j && typeof j.supabase === 'string' ? j.supabase.trim().replace(/\/+$/, '') : ''; if (/^https:\/\/[a-z0-9-]{3,40}\.supabase\.co$/.test(b)) { TRAFIC.secours = b + '/functions/v1/trafic'; SIGNAL.serveur = b + '/functions/v1/lieux'; } }
  } catch (e) { /* pas de serveur : pas de secours */ }
  TRAFIC.cfg = true; poserTrafic(); chargerSignaux(true);
}
function poserTrafic() {
  if (TRAFIC.pose || !TRAFIC.cfg || !stylePret || !map.getLayer('route')) return;
  TRAFIC.pose = true;
  if (TRAFIC.cle) {
    map.addSource('trafic-tt', { type: 'raster', tiles: [ttTuiles()], tileSize: 512, minzoom: 5, maxzoom: 18, attribution: '<a href="https://www.tomtom.com" target="_blank" rel="noopener">Trafic © TomTom</a>' });
    map.addLayer({ id: 'trafic-tt', type: 'raster', source: 'trafic-tt', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.95, 'raster-fade-duration': 0 } });
  }
  if (TRAFIC.secours) {
    map.addSource('trafic-bf', { type: 'geojson', data: FC(), attribution: 'Trafic : <a href="https://www.bison-fute.gouv.fr" target="_blank" rel="noopener">Bison Futé</a> (données de l’État)' });
    /* tronçons mesurés (début et fin de la zone de la station) en traits, stations isolées en points */
    const couleur = ['match', ['get', 'niveau'], 2, '#e5383b', '#ff9f1a'];
    map.addLayer({ id: 'trafic-bf', type: 'line', source: 'trafic-bf', minzoom: 7, filter: ['==', ['geometry-type'], 'LineString'], layout: Object.assign({ visibility: 'none' }, ROND), paint: {
      'line-color': couleur, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 3, 11, 5, 15, 9, 18, 14], 'line-opacity': 0.95 } });
    map.addLayer({ id: 'trafic-bf-p', type: 'circle', source: 'trafic-bf', minzoom: 7, filter: ['==', ['geometry-type'], 'Point'], layout: { visibility: 'none' }, paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 3, 11, 5, 15, 8], 'circle-color': couleur, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } });
  }
  appliquerTrafic();
}
function appliquerTrafic() {
  const tt = REG.trafic && !!TRAFIC.cle && Date.now() - TRAFIC.ttKo > TT_REPOS;
  const bf = REG.trafic && !tt && !!TRAFIC.secours;
  if (map.getLayer('trafic-tt')) map.setLayoutProperty('trafic-tt', 'visibility', tt ? 'visible' : 'none');
  /* le secours ne s'affiche (avec sa mention) qu'une fois ses données reçues */
  ['trafic-bf', 'trafic-bf-p'].forEach(id => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', bf && TRAFIC.bfOk ? 'visible' : 'none'); });
  TRAFIC.etat = tt ? 'tomtom' : bf ? 'secours' : 'aucun';
  if (bf) chargerSecours(true);
}
function erreurTrafic(e) {
  const st = e && e.error && e.error.status;
  /* 401, 403 : clé absente, refusée ou site non autorisé ; 429 : quota du jour atteint (TomTom bloque sans facturer) */
  if (e.sourceId === 'trafic-tt' && [401, 403, 429].includes(st) && TRAFIC.etat === 'tomtom') { TRAFIC.ttKo = Date.now(); appliquerTrafic(); }
}
async function chargerSecours(force) {
  if (!TRAFIC.secours || (!force && Date.now() - TRAFIC.bfT < 170000) || Date.now() - TRAFIC.bfT < 15000) return;
  TRAFIC.bfT = Date.now();
  try {
    const r = await fetch(TRAFIC.secours, { headers: { accept: 'application/geo+json, application/json' } });
    TRAFIC.bfAbsent = r.status === 404;   // fonction « trafic » pas encore déployée
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !Array.isArray(j.features)) return;
    /* données d'un serveur : on ne garde que des points et des traits valides, et deux niveaux connus */
    const f = [], ok = c => Array.isArray(c) && okLatLng(+c[1], +c[0]), net = c => [+c[0], +c[1]];
    for (const x of j.features.slice(0, 8000)) {
      const g = x && x.geometry, n = x && x.properties ? x.properties.niveau : null;
      if (!g || (n !== 1 && n !== 2)) continue;
      if (g.type === 'Point' && ok(g.coordinates)) f.push({ type: 'Feature', properties: { niveau: n }, geometry: { type: 'Point', coordinates: net(g.coordinates) } });
      else if (g.type === 'LineString' && Array.isArray(g.coordinates) && g.coordinates.length >= 2 && g.coordinates.length <= 50 && g.coordinates.every(ok)) f.push({ type: 'Feature', properties: { niveau: n }, geometry: { type: 'LineString', coordinates: g.coordinates.map(net) } });
    }
    const src = map.getSource('trafic-bf'); if (src) src.setData(FC(f));
    if (!TRAFIC.bfOk) { TRAFIC.bfOk = true; if (TRAFIC.etat === 'secours') appliquerTrafic(); }
  } catch (e) { /* secours injoignable : rien à montrer */ }
}
setInterval(() => {
  if (document.visibilityState !== 'visible' || !TRAFIC.pose) return;
  if (TRAFIC.etat === 'tomtom') { const src = map.getSource('trafic-tt'); if (src && src.setTiles) src.setTiles([ttTuiles()]); }
  else if (REG.trafic && TRAFIC.cle && Date.now() - TRAFIC.ttKo > TT_REPOS) appliquerTrafic();   // TomTom de nouveau essayé
  else if (TRAFIC.etat === 'secours') chargerSecours(false);
}, 120000);
lireConfigTrafic();
const texteTrafic = () => !TRAFIC.cle && !TRAFIC.secours ? 'Pas encore branché' : TRAFIC.etat === 'secours' ? (TRAFIC.bfAbsent ? 'Secours Bison Futé pas encore en ligne' : 'Bouchons en orange et rouge · Bison Futé (secours, routes nationales)') : 'Bouchons en orange et rouge · TomTom';

function appliquerFond() {
  const base = couchesBase(PAL.jour).map(l => l.id), tx = couchesTextes(PAL.jour).map(l => l.id);
  const vis = (id, oui) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', oui ? 'visible' : 'none'); };
  vis('r-plan', REG.fond === 'ign'); vis('r-photo', REG.fond === 'photo');
  base.forEach(id => vis(id, REG.fond === 'plan'));
  tx.forEach(id => vis(id, REG.fond === 'plan' || (REG.fond === 'photo' && id !== 'l-poi' && id !== 'l-num')));
  $('fabFond').classList.toggle('actif', REG.fond !== 'plan');
}
function appliquerPalette() {
  const P = nuitActive() ? PAL.nuit : PAL.jour;
  if (!map.getLayer('bg')) return;
  map.setPaintProperty('bg', 'background-color', P.fond);
  for (const l of couchesBase(P).concat(couchesTextes(P))) for (const [k, v] of Object.entries(l.paint || {})) { try { map.setPaintProperty(l.id, k, v); } catch (e) { /* propriété absente */ } }
  majCouleursTrajet();
}
function majThemeAuto() { const n = nuitActive(); if (n === nuitPeinte) return; nuitPeinte = n; appliquerTheme(); appliquerPalette(); }
setInterval(majThemeAuto, 120000);
function majCouleursTrajet() {
  if (!map.getLayer('route')) return;
  map.setPaintProperty('route', 'line-color', css('--route')); map.setPaintProperty('route-c', 'line-color', css('--route-c'));
  map.setPaintProperty('route-alt', 'line-color', css('--route-alt'));
}
const FC = f => ({ type: 'FeatureCollection', features: f || [] });
const ligneFC = c => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } });
quandStylePret(() => {
  stylePret = true;
  finChargement();
  setTimeout(poserTrafic, 0);
  setTimeout(replierCredits, 5000);
  map.addSource('route', { type: 'geojson', data: FC() });
  map.addSource('route-alt', { type: 'geojson', data: FC() });
  const zl = (...a) => ['interpolate', ['linear'], ['zoom'], ...a];
  map.addLayer({ id: 'route-alt', type: 'line', source: 'route-alt', layout: ROND, paint: { 'line-color': css('--route-alt'), 'line-width': zl(11, 4, 16, 9, 18, 14), 'line-opacity': 0.9 } });
  map.addLayer({ id: 'route-c', type: 'line', source: 'route', layout: ROND, paint: { 'line-color': css('--route-c'), 'line-width': zl(11, 7, 16, 14, 18, 22) } });
  map.addLayer({ id: 'route', type: 'line', source: 'route', layout: ROND, paint: { 'line-color': css('--route'), 'line-width': zl(11, 4, 16, 9, 18, 15) } });
  appliquerFond();
  majMarquesAcces();
  dessinerSignaux(true);
  lienOuvert();
});
let vueT;
map.on('moveend', () => { if (G.actif) return; clearTimeout(vueT); vueT = setTimeout(() => { const c = map.getCenter(); ecrire(CLE.vue, { lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5), z: +map.getZoom().toFixed(2) }); }, 500); });
let accT;
map.on('moveend', () => { clearTimeout(accT); accT = setTimeout(() => { majMarquesAcces(); dessinerSignaux(); }, 120); });

/* boutons de la carte */
$('fabPlus').onclick = () => map.zoomIn({ duration: 250 });
$('fabMoins').onclick = () => map.zoomOut({ duration: 250 });
const nord = () => { const b = map.getBearing(), p = map.getPitch(); $('fabNord').hidden = Math.abs(b) < 0.5 && p < 0.5; $('fabNord').firstElementChild.style.transform = 'rotate(' + (-b) + 'deg)'; };
map.on('rotate', nord); map.on('pitch', nord); nord();
$('fabNord').onclick = () => map.easeTo({ bearing: 0, pitch: 0, duration: 500 });
const FONDS = [['plan', 'Plan', 'OpenStreetMap, jour et nuit'], ['ign', 'Plan IGN', 'La carte officielle de l’IGN'], ['photo', 'Photo aérienne', 'Photographies de l’IGN']];
function menuFond(ouvrir) {
  const m = $('menuFond');
  if (ouvrir === false || (ouvrir !== true && !m.hidden)) { m.hidden = true; $('fabFond').setAttribute('aria-expanded', 'false'); return; }
  m.innerHTML = FONDS.map(([k, n, s]) => '<button type="button" role="menuitemradio" aria-checked="' + (REG.fond === k) + '" data-f="' + k + '"><span><b>' + n + '</b><small>' + s + '</small></span></button>').join('')
    + '<hr><button type="button" role="menuitemcheckbox" id="mfTrafic" aria-checked="' + (REG.trafic && (!!TRAFIC.cle || !!TRAFIC.secours)) + '"' + (TRAFIC.cle || TRAFIC.secours ? '' : ' disabled') + '><span><b>Trafic en temps réel</b><small>' + esc(texteTrafic()) + '</small></span></button>';
  m.hidden = false; $('fabFond').setAttribute('aria-expanded', 'true');
  m.querySelectorAll('button[data-f]').forEach(b => { b.onclick = () => { REG.fond = b.dataset.f; sauverReg(); appliquerFond(); menuFond(false); }; });
  on('mfTrafic', () => { REG.trafic = !REG.trafic; sauverReg(); appliquerTrafic(); menuFond(false); toast(REG.trafic ? 'Trafic affiché' : 'Trafic masqué'); });
}
$('fabFond').onclick = () => menuFond();

/* ---------- repères ---------- */
const PIN_SVG = '<svg class="pin" viewBox="0 0 32 44" aria-hidden="true"><path d="M16 43s14-14.6 14-26.5A14 14 0 0 0 2 16.5C2 28.4 16 43 16 43z" fill="#e5383b" stroke="#fff" stroke-width="2.5"/><circle cx="16" cy="16.5" r="5.5" fill="#fff"/></svg>';
let pin = null, marqueA = null, me = null;
function poserPin(l) {
  if (!pin) { const el = document.createElement('div'); el.innerHTML = PIN_SVG; pin = new maplibregl.Marker({ element: el, anchor: 'bottom' }); }
  pin.setLngLat([l.lng, l.lat]).addTo(map);
}
function retirerPin() { if (pin) pin.remove(); }
function poserA(l) {
  if (!l) { if (marqueA) marqueA.remove(); return; }
  if (!marqueA) { const el = document.createElement('div'); el.className = 'mk-a'; marqueA = new maplibregl.Marker({ element: el }); }
  marqueA.setLngLat([l.lng, l.lat]).addTo(map);
}
function dessinerMoi() {
  if (!moi) return;
  if (!me) {
    const el = document.createElement('div'); el.className = 'me';
    el.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4 33 34 20 27 7 34z" fill="' + css('--fleche') + '" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>';
    me = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' });
  }
  me.setLngLat(G.actif && G.pt ? G.pt : [moi.lng, moi.lat]).addTo(map);
  const el = me.getElement(), fl = G.actif;
  el.classList.toggle('cap', fl);
  if (fl) { const p = el.querySelector('path'); if (p) p.setAttribute('fill', css('--fleche')); me.setRotation(G.cap || 0); } else me.setRotation(0);
}
let marquesAcces = [];
function majMarquesAcces() {
  marquesAcces.forEach(m => m.remove()); marquesAcces = [];
  if (!map || !REG.acces || map.getZoom() < 15) return;
  const b = map.getBounds(), ou = (b.getEast() - b.getWest()) * 0.25, ns = (b.getNorth() - b.getSouth()) * 0.25;
  const dedans = a => a.lng > b.getWest() - ou && a.lng < b.getEast() + ou && a.lat > b.getSouth() - ns && a.lat < b.getNorth() + ns;
  for (const a of accesTous().filter(dedans).slice(0, 300)) {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'mk-acc';
    el.style.background = TYPES[a.type].couleur; el.setAttribute('aria-label', TYPES[a.type].nom + ' : ' + a.titre);
    el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + TYPES[a.type].ic + '</svg>';
    el.addEventListener('click', e => { e.stopPropagation(); if (!G.actif) vueUnAcces(a.id); });
    marquesAcces.push(new maplibregl.Marker({ element: el }).setLngLat([a.lng, a.lat]).addTo(map));
  }
}
function dessinerRoutes(routes, sel) {
  if (!map.getSource('route')) return;
  map.getSource('route').setData(FC(routes && routes[sel] ? [ligneFC(routes[sel].coords)] : []));
  map.getSource('route-alt').setData(FC((routes || []).filter((r, i) => i !== sel).map(r => ligneFC(r.coords))));
}
const viderRoutes = () => dessinerRoutes(null, 0);

/* ---------- la feuille du bas ---------- */
const desktop = () => innerWidth >= 900;
let feuilleH = 160;
const ro = new ResizeObserver(() => { const f = $('feuille'); feuilleH = f.offsetHeight; document.documentElement.style.setProperty('--feuille', (desktop() ? 0 : feuilleH) + 'px'); });
ro.observe($('feuille'));
function padding() {
  if (desktop()) return { top: 90, bottom: 40, left: 440, right: 80 };
  const f = $('feuille'), h = f.classList.contains('replie') ? 60 : (f.offsetHeight || feuilleH);
  return { top: 90, bottom: Math.max(40, Math.min(innerHeight * 0.6, h + 24, innerHeight - 230)), left: 30, right: 74 };
}
/* MapLibre garde la marge (padding) d'un déplacement pour les suivants et l'ajoute à celle de fitBounds : hors guidage,
   on la remet à zéro et on décale le centre (offset) vers la partie visible de la carte, au-dessus de la feuille */
const ZERO = { top: 0, bottom: 0, left: 0, right: 0 };
const decalage = () => { const p = padding(); return [(p.left - p.right) / 2, (p.top - p.bottom) / 2]; };
function voler(l, z) { map.flyTo({ center: [l.lng, l.lat], zoom: Math.max(map.getZoom(), z || 16.5), padding: ZERO, offset: decalage(), duration: 800, essential: true }); }
function cadrer(bbox, maxZoom) {
  const pd = map.getPadding();
  if (pd && (pd.top || pd.bottom || pd.left || pd.right)) map.setPadding(ZERO);
  map.fitBounds(bbox, { padding: padding(), maxZoom: maxZoom || 17, duration: 700 });
}
const S = { vue: 'accueil', sel: null, depart: null, routes: [], routeSel: 0, consigne: '', calcul: null, but: 'destination', moiTexte: '' };
function feuille(html, vue, grande) {
  const f = $('feuille');
  S.vue = vue; f.dataset.vue = vue;
  $('fc').innerHTML = html;
  f.classList.remove('replie'); f.classList.toggle('grande', !!grande);
  f.scrollTop = 0;
  majVitAccueil();
}
$('poignee').onclick = () => { const f = $('feuille'); if (f.classList.contains('replie')) f.classList.remove('replie'); else if (f.classList.contains('grande')) { f.classList.remove('grande'); } else f.classList.add('replie'); };
const fermerBt = id => '<button type="button" class="fermer" id="' + id + '" aria-label="Fermer">' + ic('fermer') + '</button>';
const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
function salut() { const h = new Date().getHours(); return h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour'; }
const distMoi = l => moi ? fmtD(dist(moi, l)) : '';

function vueAccueil() {
  annulerCalcul(); retirerPin(); poserA(null); viderRoutes(); S.sel = null; S.depart = null; S.routes = [];
  const e = enregistres(), r = recents().slice(0, 5), n = accesTous().length;
  const racc = (id, cls, icone, titre, sous) => '<button type="button" class="racc" id="' + id + '"><span class="pastille ' + cls + '">' + ic(icone) + '</span><span class="tx"><b>' + esc(titre) + '</b><span>' + esc(sous) + '</span></span></button>';
  feuille('<div class="salut">' + salut() + '</div><p class="info">Les adresses officielles de la BAN, les itinéraires de l’IGN et le dernier mètre : la bonne porte, le bon bâtiment.</p>'
    + '<div class="raccourcis">'
    + racc('rDom', 'e-maison', 'maison', 'Domicile', e.domicile ? e.domicile.titre : 'Ajouter')
    + racc('rTra', 'e-travail', 'travail', 'Travail', e.travail ? e.travail.titre : 'Ajouter')
    + racc('rIci', 'e-gps', 'gps', 'Où suis-je ?', 'Mon adresse')
    + racc('rAcc', 'e-acces', 'porte', 'Dernier mètre', n ? n + (n > 1 ? ' accès enregistrés' : ' accès enregistré') : 'Entrées, parkings…')
    + '</div>'
    + (r.length ? '<h3>Récents</h3><ul class="liste">' + r.map((l, i) => '<li><button type="button" class="ligne" data-r="' + i + '"><span class="pastille e-histo">' + ic('histo') + '</span><span class="tx"><b>' + esc(l.titre) + '</b><small>' + esc(l.sous) + '</small></span><span class="km">' + distMoi(l) + '</span></button></li>').join('') + '</ul>' : '')
    + '<div class="pied"><span>' + ic('bouclier', 'ic') + ' Vos données restent sur ce téléphone</span></div>', 'accueil');
  on('rDom', () => e.domicile ? allerVers(e.domicile) : ouvrirRecherche('domicile'));
  on('rTra', () => e.travail ? allerVers(e.travail) : ouvrirRecherche('travail'));
  on('rIci', ouSuisJe);
  on('rAcc', vueListeAcces);
  $('fc').querySelectorAll('[data-r]').forEach(b => { b.onclick = () => vueAdresse(r[+b.dataset.r]); });
}

const SOURCES = { ban: 'Adresse officielle · BAN', poi: 'Lieu', carte: 'Adresse la plus proche · BAN', gps: 'Vous êtes ici', coord: 'Coordonnées', acces: 'Accès enregistré' };
const PRECISION = { housenumber: 'Numéro exact de la BAN.', street: 'Rue entière : ajoutez le numéro pour arriver à la bonne porte.', locality: 'Lieu-dit.', municipality: 'Commune entière.' };
function vueAdresse(l) {
  if (!l) return vueAccueil();
  annulerCalcul(); viderRoutes(); poserA(null); S.sel = l; S.depart = null; S.routes = [];
  poserPin(l); voler(l, l.type === 'municipality' ? 13 : 17);
  const e = enregistres(), fav = e.favoris.some(x => memePoint(x, l) && x.titre === l.titre);
  const proches = accesProches(l, 90);
  const ecartClic = l.clic ? dist(l.clic, l) : 0;
  const infos = [PRECISION[l.type] || '', l.contexte ? l.contexte + '.' : '', ecartClic > 30 ? 'À ' + fmtD(ecartClic) + ' du point touché.' : '', moi ? 'À ' + fmtD(dist(moi, l)) + ' de vous.' : ''].filter(Boolean);
  const src = l.source === 'poi' ? 'Lieu · IGN' : (SOURCES[l.source] || SOURCES.ban);
  feuille('<div class="sur">' + ic(l.source === 'poi' ? 'poi' : 'pin') + esc(src) + fermerBt('fX') + '</div>'
    + '<h1>' + esc(l.titre) + '</h1>' + (l.sous ? '<div class="l2">' + esc(l.sous) + '</div>' : '')
    + (infos.length ? '<p class="info">' + infos.map(esc).join(' ') + '</p>' : '')
    + '<div class="actions"><button type="button" class="bt vert" id="aIti">' + ic('route') + 'Itinéraire</button>'
    + '<button type="button" class="bt carre" id="aFav" aria-label="Enregistrer" aria-pressed="' + fav + '">' + ic('etoile') + '</button>'
    + '<button type="button" class="bt carre" id="aCop" aria-label="Copier l’adresse">' + ic('copier') + '</button></div>'
    + '<h3>Dernier mètre</h3>' + listeAcces(proches, l, 'aL')
    + '<div class="actions"><button type="button" class="bt" id="aAjout">' + ic('plus') + 'Ajouter l’entrée exacte</button></div>'
    + '<div class="puces">' + (l.banId ? '<button type="button" class="puce gris" id="aId" aria-label="Copier l’identifiant BAN">' + ic('copier') + esc(l.banId) + '</button>' : '')
    + '<button type="button" class="puce gris" id="aGps" aria-label="Copier les coordonnées">' + l.lat.toFixed(6) + ', ' + l.lng.toFixed(6) + '</button>'
    + '<button type="button" class="puce" id="aLien">' + ic('lien') + 'Lien</button></div>', 'adresse');
  on('fX', vueAccueil);
  on('aIti', () => vueItineraire());
  on('aFav', () => {
    const e2 = enregistres(), i = e2.favoris.findIndex(x => memePoint(x, l) && x.titre === l.titre);
    if (i >= 0) { e2.favoris.splice(i, 1); toast('Retiré des enregistrés'); } else { e2.favoris.unshift(l); toast('Enregistré'); }
    sauverEnr(e2); $('aFav').setAttribute('aria-pressed', String(i < 0));
  });
  on('aCop', () => copier(l.titre + (l.sous ? ', ' + l.sous : ''), 'Adresse copiée'));
  on('aId', () => copier(l.banId, 'Identifiant BAN copié'));
  on('aGps', () => copier(l.lat.toFixed(6) + ', ' + l.lng.toFixed(6), 'Coordonnées copiées'));
  on('aLien', () => copier(location.origin + location.pathname + '#@' + l.lat.toFixed(6) + ',' + l.lng.toFixed(6), 'Lien copié'));
  on('aAjout', () => ouvrirFormAcces({ lat: l.lat, lng: l.lng, adresse: l }));
  lierListeAcces(proches, 'aL');
}
function listeAcces(l, ref, pre) {
  if (!l.length) return '<p class="vide">Aucun accès enregistré ici. Ajoutez l’entrée exacte, le bon bâtiment ou l’endroit où s’arrêter : vous le retrouverez à chaque course.</p>';
  return '<ul class="liste">' + l.map((x, i) => '<li><button type="button" class="ligne" id="' + pre + i + '">' + icType(x.a.type) + '<span class="tx"><b>' + esc(x.a.titre) + '</b><small class="long">' + esc(TYPES[x.a.type].nom + (x.a.consigne ? ' · ' + x.a.consigne : '')) + '</small></span><span class="km">' + fmtD(x.d) + '</span></button></li>').join('') + '</ul>';
}
function lierListeAcces(l, pre) { l.forEach((x, i) => on(pre + i, () => vueUnAcces(x.a.id))); }

async function ouSuisJe() {
  feuille('<div class="sur">' + ic('gps') + 'Votre position' + fermerBt('fX') + '</div><div class="chargement">Recherche de votre position…</div>', 'attente');
  on('fX', vueAccueil);
  try {
    const p = await maPosition(15000);
    const r = await inverse(p.lat, p.lng).catch(() => null);
    vueAdresse(r ? Object.assign(r, { source: 'gps', clic: { lat: p.lat, lng: p.lng } }) : { lat: p.lat, lng: p.lng, titre: 'Votre position', sous: 'Aucune adresse officielle tout près', type: '', banId: '', source: 'gps' });
  } catch (e) { erreurPosition(e); }
}
function erreurPosition(e) {
  const refus = e && e.message === 'refus';
  feuille('<div class="sur">' + ic('gps') + 'Votre position' + fermerBt('fX') + '</div><h2>' + (refus ? 'Localisation refusée' : 'Position introuvable') + '</h2><p class="info">'
    + (!GEO_OK ? 'La localisation ne marche que sur une page sécurisée (https) ouverte dans le navigateur.'
      : refus ? 'Le téléphone ne donne pas votre position et ne repose plus la question. ' + AIDE_REFUS
        : 'Le GPS ne répond pas pour l’instant. Sortez à découvert ou réessayez dans un moment.') + '</p>'
    + '<div class="actions"><button type="button" class="bt vert" id="pRe">Réessayer</button></div>', 'erreur');
  on('fX', vueAccueil); on('pRe', ouSuisJe);
}
async function pointCarte(lat, lng) {
  const l0 = { lat, lng };
  poserPin(l0);
  feuille('<div class="sur">' + ic('pin') + 'Point sur la carte' + fermerBt('fX') + '</div><div class="chargement">Recherche de l’adresse officielle…</div>', 'attente');
  on('fX', vueAccueil);
  const jeton = S.jetonClic = {};
  const r = await inverse(lat, lng).catch(() => null);
  if (S.jetonClic !== jeton || S.vue !== 'attente') return;
  if (r && dist(r, l0) < 250) vueAdresse(Object.assign(r, { source: 'carte', clic: l0 }));
  else vueAdresse({ lat, lng, titre: 'Point sur la carte', sous: r ? 'Adresse la plus proche à ' + fmtD(dist(r, l0)) : 'Pas d’adresse officielle tout près', type: '', banId: '', source: 'coord' });
}
map.on('click', e => {
  const t = e.originalEvent && e.originalEvent.target;
  if (t && t.closest && t.closest('.maplibregl-marker')) return;
  menuFond(false);
  if (PICK) { const f = PICK; finPick(); f({ lat: e.lngLat.lat, lng: e.lngLat.lng }); return; }
  if (G.actif) return;
  pointCarte(e.lngLat.lat, e.lngLat.lng);
});
let PICK = null;
function choisirSurCarte(texte, f) { PICK = f; $('pickTxt').textContent = texte; $('pick').hidden = false; $('feuille').classList.add('replie'); }
function finPick() { PICK = null; $('pick').hidden = true; $('feuille').classList.remove('replie'); }
$('pickNo').onclick = () => { const r = S.retourPick; finPick(); if (r) r(); };

/* ---------- itinéraire ---------- */
function annulerCalcul() { if (S.calcul) { S.calcul.abort(); S.calcul = null; } }
function allerVers(l) { S.sel = l; poserPin(l); vueItineraire(); }
async function vueItineraire() {
  const b = S.sel; if (!b) return vueAccueil();
  annulerCalcul(); const ctl = S.calcul = new AbortController();
  const mode = S.mode || REG.mode;
  const ptsHtml = (a) => '<div class="pts"><i class="a"></i><span>' + esc(a ? a.titre : 'Ma position') + '</span><button type="button" class="lien" id="iDep">Changer</button><i class="b"></i><span>' + esc(b.titre) + (b.sous ? ', ' + esc(b.sous) : '') + '</span><span></span></div>';
  const modes = '<div class="modes" role="group" aria-label="Moyen de transport"><button type="button" id="mV" aria-pressed="' + (mode === 'voiture') + '">' + ic('voiture') + 'Voiture</button><button type="button" id="mP" aria-pressed="' + (mode === 'pieton') + '">' + ic('pieton') + 'À pied</button></div>';
  const entete = a => '<div class="sur">' + ic('route') + 'Itinéraire' + fermerBt('fX') + '</div>' + ptsHtml(a) + modes;
  const lier = () => {
    on('fX', () => vueAdresse(b));
    on('iDep', () => ouvrirRecherche('depart'));
    on('mV', () => { S.mode = 'voiture'; vueItineraire(); });
    on('mP', () => { S.mode = 'pieton'; vueItineraire(); });
  };
  feuille(entete(S.depart) + '<div class="chargement">Calcul de l’itinéraire…</div>', 'itineraire'); lier();
  let a = S.depart;
  if (!a) {
    try { const p = await maPosition(12000); a = { lat: p.lat, lng: p.lng, titre: 'Ma position', gps: true }; }
    catch (e) {
      if (ctl.signal.aborted) return;
      feuille(entete(null) + '<p class="info alerte">' + esc(!GEO_OK ? 'La localisation n’est pas disponible ici.' : e && e.message === 'refus' ? 'La localisation est refusée pour ce site.' : 'Votre position GPS n’est pas encore connue.') + ' Choisissez un point de départ.</p>'
        + (GEO_OK && e && e.message === 'refus' ? '<p class="info">' + esc(AIDE_REFUS) + '</p>' : '')
        + '<div class="actions"><button type="button" class="bt vert" id="iRe">' + ic('gps') + 'Réessayer</button><button type="button" class="bt" id="iCarte">' + ic('cible') + 'Sur la carte</button></div>'
        + '<div class="actions"><button type="button" class="bt" id="iCh">' + ic('loupe') + 'Chercher un départ</button></div>', 'itineraire');
      lier(); on('iRe', vueItineraire); on('iCh', () => ouvrirRecherche('depart'));
      on('iCarte', () => { S.retourPick = vueItineraire; choisirSurCarte('Touchez le point de départ', async p => { const r = await inverse(p.lat, p.lng).catch(() => null); S.depart = r && dist(r, p) < 250 ? Object.assign(r, { lat: p.lat, lng: p.lng }) : { lat: p.lat, lng: p.lng, titre: 'Point choisi sur la carte' }; vueItineraire(); }); });
      return;
    }
  }
  if (ctl.signal.aborted) return;
  poserA(S.depart);
  let routes;
  try { routes = await calculer(a, b, mode, ctl.signal); }
  catch (e) {
    if (ctl.signal.aborted) return;
    feuille(entete(S.depart) + '<p class="info alerte">Le service d’itinéraire ne répond pas pour l’instant. Vérifiez la connexion, puis réessayez.</p><div class="actions"><button type="button" class="bt vert" id="iRe">Réessayer</button></div>', 'itineraire');
    lier(); on('iRe', vueItineraire); return;
  }
  if (ctl.signal.aborted) return;
  S.calcul = null; S.routes = routes; S.routeSel = 0; S.depA = a;
  dessinerRoutes(routes, 0);
  const tous = routes.reduce((acc, r) => acc.concat(r.coords), []);
  let mx = 180, my = 90, Mx = -180, My = -90; for (const c of tous) { mx = Math.min(mx, c[0]); my = Math.min(my, c[1]); Mx = Math.max(Mx, c[0]); My = Math.max(My, c[1]); }
  const rendre = () => {
    const r = routes[S.routeSel];
    feuille(entete(S.depart)
      + routes.map((x, i) => '<button type="button" class="trajet" data-t="' + i + '" aria-pressed="' + (i === S.routeSel) + '"><span class="ha"><span class="du">' + fmtT(x.duree) + '</span><span class="ar">arrivée ' + heure(new Date(Date.now() + x.duree * 1000)) + '</span><span class="bdg">' + (x.source === 'OSRM' ? 'OSM' : i === 0 ? 'Le plus rapide' : 'Le plus court') + '</span></span><span class="vi">' + fmtD(x.total) + (x.source === 'OSRM' ? ' · service IGN indisponible, calcul OpenStreetMap' : '') + '</span></button>').join('')
      + '<div class="consigne"><label for="iCons">Code ou consigne du client</label><input class="champ-txt" id="iCons" maxlength="120" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Code, étage, interphone… (facultatif)" value="' + esc(S.consigne) + '"><small>' + ic('bouclier') + ' Gardé seulement pendant ce trajet, jamais enregistré. Effacé à la fin.</small></div>'
      + '<div class="actions"><button type="button" class="bt vert" id="iGo">' + ic('gps') + 'Démarrer</button></div>'
      + '<details class="etapes"><summary>' + r.mans.length + ' étapes · ' + (r.source === 'IGN' ? 'calcul IGN' : 'calcul OpenStreetMap') + '</summary><ol>' + r.mans.map((m, k) => '<li>' + fleche(m).replace('<svg', '<svg class="ic"') + '<span>' + esc(texteMan(m, false)) + '</span><span>' + fmtD(Math.max(0, m.d0 - (k ? r.mans[k - 1].d0 : 0))) + '</span></li>').join('') + '</ol></details>', 'itineraire', true);
    lier();
    $('fc').querySelectorAll('[data-t]').forEach(x => { x.onclick = () => { S.routeSel = +x.dataset.t; dessinerRoutes(routes, S.routeSel); rendre(); }; });
    $('iCons').oninput = ev => { S.consigne = ev.target.value; };
    on('iGo', () => G.demarrer(routes[S.routeSel], b, S.consigne, a.gps ? null : a));
  };
  rendre();
  cadrer([[mx, my], [Mx, My]], 17);
}

/* ---------- la recherche ---------- */
const BUTS = { destination: 'Adresse, lieu, gare, commune…', depart: 'Point de départ', domicile: 'Adresse du domicile', travail: 'Adresse du travail', arret: 'Adresse ou lieu de l’arrêt' };
let rechT = null, rechCtl = null, resultats = [];
function ouvrirRecherche(but) {
  S.but = but || 'destination';
  $('recherche').hidden = false; $('q').value = ''; $('q').placeholder = BUTS[S.but]; $('rEffacer').hidden = true;
  rechercheVide(); setTimeout(() => $('q').focus(), 60);
}
function fermerRecherche() { $('recherche').hidden = true; if (rechCtl) rechCtl.abort(); clearTimeout(rechT); }
const ligneLieu = (l, i, cls, icone) => '<li><button type="button" class="ligne" data-i="' + i + '"><span class="pastille ' + cls + '">' + ic(icone) + '</span><span class="tx"><b>' + esc(l.titre) + '</b><small>' + esc(l.sous || '') + '</small></span><span class="km">' + distMoi(l) + '</span></button></li>';
function rechercheVide() {
  const e = enregistres(), r = recents();
  resultats = [];
  let h = S.but === 'arret' ? '' : '<ul class="liste">' + '<li><button type="button" class="ligne" data-moi="1"><span class="pastille e-gps">' + ic('gps') + '</span><span class="tx"><b>Ma position</b><small>' + (S.but === 'depart' ? 'Partir d’ici' : 'Le GPS du téléphone') + '</small></span></button></li></ul>';
  const enr = [];
  if (S.but === 'destination' || S.but === 'depart' || S.but === 'arret') {
    if (e.domicile) enr.push([e.domicile, 'e-maison', 'maison']);
    if (e.travail) enr.push([e.travail, 'e-travail', 'travail']);
    e.favoris.forEach(f => enr.push([f, 'e-poi', 'etoile']));
  }
  if (enr.length) { h += '<h3>Enregistrés</h3><ul class="liste">' + enr.map(([l, c, ico]) => { resultats.push(l); return ligneLieu(l, resultats.length - 1, c, ico); }).join('') + '</ul>'; }
  if (r.length) { h += '<h3>Récents</h3><ul class="liste">' + r.map(l => { resultats.push(l); return ligneLieu(l, resultats.length - 1, 'e-histo', 'histo'); }).join('') + '</ul>'; }
  h += '<p class="vide">Recherche dans la Base Adresse Nationale et les lieux de l’IGN. Vous pouvez aussi taper des coordonnées : 48.8566, 2.3522.</p>';
  $('rCorps').innerHTML = h; lierResultats();
}
function lierResultats() {
  $('rCorps').querySelectorAll('[data-i]').forEach(b => { b.onclick = () => choisir(resultats[+b.dataset.i]); });
  const m = $('rCorps').querySelector('[data-moi]');
  if (m) m.onclick = async () => {
    if (S.but === 'depart') { S.depart = null; fermerRecherche(); vueItineraire(); return; }
    fermerRecherche();
    if (S.but === 'destination') { ouSuisJe(); return; }
    try { const p = await maPosition(15000); const r = await inverse(p.lat, p.lng).catch(() => null); choisir(r || { lat: p.lat, lng: p.lng, titre: 'Ma position', sous: '', source: 'gps' }); } catch (e) { erreurPosition(e); }
  };
}
function lireCoord(q) {
  let m = q.match(/^\s*(-?\d{1,2}\.\d+)\s*[,; ]\s*(-?\d{1,3}\.\d+)\s*$/) || q.match(/^\s*(-?\d{1,2},\d+)\s*[; ]\s*(-?\d{1,3},\d+)\s*$/);
  if (!m) return null;
  const lat = +m[1].replace(',', '.'), lng = +m[2].replace(',', '.');
  return okLatLng(lat, lng) ? { lat, lng } : null;
}
let resultatsQ = '';
async function lancerRecherche() {
  const q = $('q').value.trim();
  $('rEffacer').hidden = !q;
  if (rechCtl) rechCtl.abort();
  resultatsQ = '';
  if (q.length < 3) { rechercheVide(); return; }
  const c = lireCoord(q);
  if (c) { resultats = [{ lat: c.lat, lng: c.lng, titre: c.lat.toFixed(6) + ', ' + c.lng.toFixed(6), sous: 'Coordonnées', source: 'coord', type: '' }]; resultatsQ = q; $('rCorps').innerHTML = '<ul class="liste">' + ligneLieu(resultats[0], 0, 'e-gps', 'cible') + '</ul>'; lierResultats(); return; }
  const ctl = rechCtl = new AbortController();
  $('rCorps').innerHTML = '<div class="chargement">Recherche…</div>';
  try {
    const r = await chercher(q, ctl.signal);
    if (ctl.signal.aborted) return;
    resultats = r; resultatsQ = q;
    $('rCorps').innerHTML = r.length
      ? '<ul class="liste">' + r.map((l, i) => ligneLieu(l, i, l.source === 'poi' ? 'e-poi' : 'e-histo', l.source === 'poi' ? 'poi' : l.type === 'street' ? 'rue' : l.type === 'municipality' ? 'ville' : 'pin')).join('') + '</ul><p class="vide">Adresses : Base Adresse Nationale. Lieux : IGN.</p>'
      : '<p class="vide">Aucune adresse trouvée pour « ' + esc(q) + ' ». Vérifiez l’orthographe, ajoutez la commune ou le code postal.</p>';
    lierResultats();
  } catch (e) {
    if (ctl.signal.aborted) return;
    $('rCorps').innerHTML = '<p class="vide">Le service d’adresses ne répond pas. Vérifiez la connexion.</p><button type="button" class="bt" id="rRe">Réessayer</button>';
    on('rRe', lancerRecherche);
  }
}
$('q').addEventListener('input', () => { clearTimeout(rechT); rechT = setTimeout(lancerRecherche, 230); });
$('rForm').addEventListener('submit', async ev => {
  ev.preventDefault(); clearTimeout(rechT);
  const q = $('q').value.trim();
  if (q.length < 3) return;
  if (resultatsQ !== q) await lancerRecherche();
  if (resultatsQ === q && resultats.length && !$('recherche').hidden) choisir(resultats[0]);
});
$('rEffacer').onclick = () => { $('q').value = ''; $('q').focus(); lancerRecherche(); };
$('rRetour').onclick = fermerRecherche;
$('barre').onclick = () => ouvrirRecherche('destination');
function choisir(l) {
  if (!l) return;
  fermerRecherche();
  const lieu = Object.assign({}, l);
  if (S.but === 'domicile' || S.but === 'travail') {
    const e = enregistres(); e[S.but] = lieu; sauverEnr(e);
    toast(S.but === 'domicile' ? 'Domicile enregistré' : 'Travail enregistré'); vueAccueil(); return;
  }
  if (S.but === 'depart') { S.depart = lieu; vueItineraire(); return; }
  if (l.source !== 'coord') ajouterRecent(lieu);
  if (S.but === 'arret') { ajouterArret(lieu); return; }
  vueAdresse(lieu);
}

/* ---------- le dernier mètre : fiche, liste, formulaire ---------- */
function vueUnAcces(id) {
  const a = accesTous().find(x => x.id === id); if (!a) return vueAccueil();
  annulerCalcul(); viderRoutes(); poserPin(a); voler(a, 18);
  const ty = TYPES[a.type];
  feuille('<div class="sur">' + ic('porte') + 'Dernier mètre · ' + esc(ty.nom) + fermerBt('fX') + '</div>'
    + '<div style="display:flex;gap:12px;align-items:center;margin-top:6px">' + icType(a.type) + '<h1 style="margin:0">' + esc(a.titre) + '</h1></div>'
    + (a.consigne ? '<p class="l2" style="margin:10px 0 0">' + esc(a.consigne) + '</p>' : '')
    + '<p class="info">' + esc([a.adresse ? 'Pour ' + a.adresse.titre + (a.adresse.sous ? ', ' + a.adresse.sous : '') + '.' : '', 'Ajouté le ' + new Date(a.cree).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + ', sur ce téléphone.', moi ? 'À ' + fmtD(dist(moi, a)) + ' de vous.' : ''].filter(Boolean).join(' ')) + '</p>'
    + '<div class="actions"><button type="button" class="bt vert" id="uIti">' + ic('route') + 'Y aller</button><button type="button" class="bt carre" id="uMod" aria-label="Modifier">' + ic('crayon') + '</button><button type="button" class="bt carre rouge" id="uSup" aria-label="Supprimer">' + ic('poubelle') + '</button></div>', 'acces');
  on('fX', () => a.adresse ? vueAdresse(Object.assign({ type: '', source: 'ban' }, a.adresse)) : vueAccueil());
  on('uIti', () => allerVers({ lat: a.lat, lng: a.lng, titre: a.titre, sous: a.adresse ? a.adresse.titre : ty.nom, source: 'acces', type: '' }));
  on('uMod', () => ouvrirFormAcces(a));
  on('uSup', () => confirmer('Supprimer cet accès ?', '« ' + a.titre + ' » sera retiré de ce téléphone.', 'Supprimer', () => {
    sauverAcces(accesTous().filter(x => x.id !== a.id)); majMarquesAcces(); toast('Accès supprimé');
    a.adresse ? vueAdresse(Object.assign({ type: '', source: 'ban' }, a.adresse)) : vueListeAcces();
  }));
}
function vueListeAcces() {
  annulerCalcul(); viderRoutes(); retirerPin();
  const c = map.getCenter(), ref = moi || { lat: c.lat, lng: c.lng };
  const l = accesTous().map(a => ({ a, d: dist(ref, a) })).sort((x, y) => x.d - y.d);
  feuille('<div class="sur">' + ic('porte') + 'Dernier mètre' + fermerBt('fX') + '</div><h2>Mes accès</h2><p class="info">Entrées, bâtiments, accès parking, endroits où s’arrêter : enregistrés sur ce téléphone, triés du plus proche au plus loin.</p>'
    + listeAcces(l, ref, 'lL')
    + '<div class="actions"><button type="button" class="bt vert" id="lAj">' + ic('plus') + 'Ajouter un accès ici</button></div>', 'liste-acces', l.length > 3);
  on('fX', vueAccueil);
  on('lAj', () => { const cc = map.getCenter(); ouvrirFormAcces({ lat: moi && dist(moi, { lat: cc.lat, lng: cc.lng }) < 60 ? moi.lat : cc.lat, lng: moi && dist(moi, { lat: cc.lat, lng: cc.lng }) < 60 ? moi.lng : cc.lng }); });
  lierListeAcces(l, 'lL');
}
let FORM = null;
function ouvrirFormAcces(base) {
  const ex = base && base.id ? base : null;
  FORM = { id: ex ? ex.id : null, type: ex ? ex.type : 'entree', lat: base.lat, lng: base.lng, titre: ex ? ex.titre : '', consigne: ex ? ex.consigne : '', adresse: ex ? ex.adresse : (base.adresse && base.adresse.source !== 'coord' && base.adresse.source !== 'gps' ? { titre: base.adresse.titre, sous: base.adresse.sous, banId: base.adresse.banId, lat: base.adresse.lat, lng: base.adresse.lng } : null), cree: ex ? ex.cree : null };
  rendreForm(); $('pAcces').hidden = false;
}
function rendreForm() {
  const f = FORM, ref = f.adresse;
  $('aTitre').textContent = f.id ? 'Modifier l’accès' : 'Ajouter un accès';
  $('aCorps').innerHTML = (ref ? '<p class="info" style="margin-top:4px">Pour <b>' + esc(ref.titre) + '</b>' + (ref.sous ? ', ' + esc(ref.sous) : '') + '</p>' : '')
    + '<span class="f-l">Endroit exact</span><div class="f-pos">' + ic('cible') + '<span class="tx"><b>' + (ref ? 'À ' + fmtD(dist(ref, f)) + ' de l’adresse' : f.lat.toFixed(6) + ', ' + f.lng.toFixed(6)) + '</b><small>Placez le point sur la porte, le portail ou l’endroit où s’arrêter.</small></span></div>'
    + '<div class="actions" style="margin-top:6px"><button type="button" class="bt" id="fCarte">' + ic('cible') + 'Sur la carte</button><button type="button" class="bt" id="fIci">' + ic('gps') + 'Ma position</button></div>'
    + '<span class="f-l">Type</span><div class="types" role="radiogroup" aria-label="Type d’accès">' + Object.keys(TYPES).map(k => '<button type="button" class="type" role="radio" aria-checked="' + (f.type === k) + '" data-ty="' + k + '">' + icType(k) + '<span>' + esc(TYPES[k].nom) + '<br><small style="color:var(--muted);font-weight:500">' + esc(TYPES[k].aide) + '</small></span></button>').join('') + '</div>'
    + '<label class="f-l" for="fT">Nom court</label><input class="champ-txt" id="fT" maxlength="60" autocomplete="off" placeholder="Bât. B, escalier 2 · Portail vert" value="' + esc(f.titre) + '">'
    + '<label class="f-l" for="fC">Indications <small>(facultatif)</small></label><textarea class="champ-txt" id="fC" maxlength="200" placeholder="Après le porche, à gauche. Se garer sur la place livraison.">' + esc(f.consigne) + '</textarea><span class="f-n" id="fN"></span>'
    + '<div class="regle">' + ic('bouclier') + '<span>Jamais de code d’accès, de numéro de téléphone ni de nom : rien n’est enregistré sur les personnes. Le client donne son code pour sa course.</span></div>'
    + '<p class="f-err" id="fErr" role="alert"></p>'
    + '<div class="actions"><button type="button" class="bt vert" id="fOk">' + ic('porte') + 'Enregistrer</button></div>'
    + '<p class="vide">Enregistré sur ce téléphone. Le partage entre chauffeurs et livreurs viendra avec le serveur Itina, chaque accès vérifié par l’équipe avant d’être visible.</p>';
  const compte = () => { $('fN').textContent = $('fC').value.length + ' / 200'; $('fErr').textContent = ''; };
  compte(); $('fC').oninput = compte; $('fT').oninput = () => { $('fErr').textContent = ''; };
  $('aCorps').querySelectorAll('[data-ty]').forEach(b => { b.onclick = () => { FORM.type = b.dataset.ty; $('aCorps').querySelectorAll('[data-ty]').forEach(x => x.setAttribute('aria-checked', String(x === b))); }; });
  const garder = () => { FORM.titre = $('fT').value; FORM.consigne = $('fC').value; };
  on('fCarte', () => {
    garder(); $('pAcces').hidden = true; map.flyTo({ center: [FORM.lng, FORM.lat], zoom: Math.max(map.getZoom(), 18.5), padding: ZERO, duration: 600 });
    S.retourPick = () => { $('pAcces').hidden = false; };
    choisirSurCarte('Touchez l’endroit exact', p => { FORM.lat = p.lat; FORM.lng = p.lng; rendreForm(); $('pAcces').hidden = false; });
  });
  on('fIci', async () => {
    garder();
    try { const p = await maPosition(15000); if (p.acc > 40) toast('GPS peu précis (± ' + Math.round(p.acc) + ' m) : vérifiez le point sur la carte.', 5000); FORM.lat = p.lat; FORM.lng = p.lng; rendreForm(); }
    catch (e) { toast(e && e.message === 'refus' ? 'Localisation refusée pour ce site.' : 'Position GPS introuvable pour l’instant.'); }
  });
  on('fOk', () => {
    garder();
    const titre = FORM.titre.trim(), consigne = FORM.consigne.trim();
    const err = m => { $('fErr').textContent = m; };
    if (!TYPES[FORM.type]) return err('Choisissez le type d’accès.');
    if (!titre) { err('Donnez un nom court, par exemple « Bât. B, escalier 2 ».'); $('fT').focus(); return; }
    const pb = texteInterdit(titre) || texteInterdit(consigne);
    if (pb) return err(MSG_INTERDIT[pb]);
    const tous = accesTous(), maintenant = Date.now();
    const a = accesValide({ id: FORM.id || nouvelId(), type: FORM.type, lat: FORM.lat, lng: FORM.lng, titre, consigne, adresse: FORM.adresse, cree: FORM.cree || maintenant, maj: maintenant });
    if (!a) return err('Accès invalide : vérifiez les champs.');
    const i = tous.findIndex(x => x.id === a.id);
    if (i >= 0) tous[i] = a; else tous.unshift(a);
    if (!sauverAcces(tous)) return err('Mémoire du téléphone pleine ou bloquée : l’accès n’a pas pu être enregistré.');
    $('pAcces').hidden = true; majMarquesAcces(); toast(i >= 0 ? 'Accès modifié' : 'Accès enregistré');
    if (S.vue === 'arrivee') vueArrivee(); else vueUnAcces(a.id);
  });
}
$('aRetour').onclick = () => { $('pAcces').hidden = true; };

/* ---------- boîte de confirmation (dans la page) ---------- */
function confirmer(titre, texte, action, f) {
  $('mTitre').textContent = titre; $('mTexte').textContent = texte;
  $('mActions').innerHTML = '<button type="button" class="bt" id="mNon">Annuler</button><button type="button" class="bt rouge" id="mOui">' + esc(action) + '</button>';
  $('modal').hidden = false;
  on('mNon', () => { $('modal').hidden = true; });
  on('mOui', () => { $('modal').hidden = true; f(); });
}
$('modal').addEventListener('click', e => { if (e.target === $('modal')) $('modal').hidden = true; });

/* ---------- position GPS ---------- */
const GEO_OK = 'geolocation' in navigator && window.isSecureContext;
/* position refusée : le téléphone ne repose plus la question, seule la personne peut la débloquer dans ses réglages */
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ANDROID = /Android/i.test(navigator.userAgent);
const AIDE_REFUS = IOS
  ? 'Sur iPhone : Réglages › Confidentialité et sécurité › Service de localisation (activé) › Sites web Safari : « Lorsque l’app est active », avec Position exacte. Puis Réglages › Apps › Safari (ou Réglages › Safari) › Position : « Autoriser ». Rouvrez ensuite la page.'
  : ANDROID
    ? 'Sur Android : touchez l’icône à gauche de l’adresse (ou ⋮ › Paramètres › Paramètres des sites), puis autorisez la localisation pour ce site. Vérifiez aussi que la localisation du téléphone est activée.'
    : 'Autorisez la localisation pour ce site dans les réglages du navigateur, puis réessayez.';
let moi = null, suiviId = null;
const attentes = [];
function demarrerSuivi() {
  if (!GEO_OK || suiviId !== null) return;
  try { suiviId = navigator.geolocation.watchPosition(okPos, errPos, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }); } catch (e) { suiviId = null; }
}
function arreterSuivi() { if (suiviId !== null) { try { navigator.geolocation.clearWatch(suiviId); } catch (e) { /* rien */ } suiviId = null; } }
function okPos(p) {
  const c = p.coords;
  if (!c || !okLatLng(c.latitude, c.longitude)) return;
  const n = { lat: c.latitude, lng: c.longitude, acc: fini(c.accuracy) ? c.accuracy : 50, cap: fini(c.heading) && c.heading >= 0 ? c.heading : null, vit: fini(c.speed) && c.speed >= 0 ? c.speed : null, t: p.timestamp || Date.now() };
  if (moi) {
    const d = dist(moi, n), dt = (n.t - moi.t) / 1000;
    n.capCalc = d > 4 ? capEntre(moi, n) : moi.capCalc;
    /* sans vitesse du GPS : estimée d'après les deux dernières positions, seulement si elles sont fiables
       (à l'arrêt, le GPS bouge de quelques mètres : ce n'est pas de la vitesse) */
    if (n.vit === null) n.vit = dt > 0.4 && dt < 15 ? (n.acc <= 60 && d >= 1.5 ? Math.min(d / dt, 70) : 0) : moi.vit;
  }
  moi = n; posTheme = n; majThemeAuto(); dessinerMoi();
  while (attentes.length) attentes.shift().res(n);
  if (G.actif) G.position(n); else majVitAccueil();
}
/* compteur de vitesse sur l'écran d'accueil, comme dans Itina Geo Guinée : quand le GPS suit la position */
function majVitAccueil() {
  if (G.actif) return;
  const voir = S.vue === 'accueil' && !desktop() && suiviId !== null && !!moi && Date.now() - moi.t < 120000;
  $('vit').hidden = !voir;
  if (voir) { $('vitN').textContent = Math.round((moi.vit || 0) * 3.6); $('vit').setAttribute('aria-label', 'Vitesse : ' + $('vitN').textContent + ' km/h'); }
}
setInterval(majVitAccueil, 5000);
function errPos(e) {
  const refus = e && e.code === 1;
  if (refus) { arreterSuivi(); majVitAccueil(); }
  while (attentes.length) attentes.shift().rej(new Error(refus ? 'refus' : 'indispo'));
  if (G.actif && !refus) toast('Signal GPS perdu…');
}
function maPosition(ms) {
  return new Promise((res, rej) => {
    if (moi && Date.now() - moi.t < 20000) return res(moi);
    if (!GEO_OK) return rej(new Error('indispo'));
    const w = { res, rej }; attentes.push(w); demarrerSuivi();
    setTimeout(() => { const i = attentes.indexOf(w); if (i >= 0) { attentes.splice(i, 1); rej(new Error('delai')); } }, ms || 15000);
  });
}
$('fabLoc').onclick = async () => {
  try { const p = await maPosition(15000); map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 16.5), padding: ZERO, offset: decalage(), duration: 700 }); }
  catch (e) { if (GEO_OK && e && e.message === 'refus') { erreurPosition(e); return; } toast(!GEO_OK ? 'La localisation ne marche que sur une page sécurisée (https).' : 'Position GPS introuvable pour l’instant.', 5000); }
};
if (GEO_OK && navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: 'geolocation' }).then(s => { if (s.state === 'granted') demarrerSuivi(); }).catch(() => {});

/* ---------- la voix ---------- */
const VOIX = { ok: 'speechSynthesis' in window, v: null };
function choisirVoix() { try { const l = speechSynthesis.getVoices(); VOIX.v = l.find(v => /^fr[-_]FR/i.test(v.lang)) || l.find(v => /^fr/i.test(v.lang)) || null; } catch (e) { VOIX.v = null; } }
if (VOIX.ok) { choisirVoix(); try { speechSynthesis.addEventListener('voiceschanged', choisirVoix); } catch (e) { /* ancien navigateur */ } }
function parler(t) {
  if (!VOIX.ok || !REG.voix || !G.voix || !t) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; if (VOIX.v) u.voice = VOIX.v; u.rate = 1; speechSynthesis.speak(u); } catch (e) { /* voix indisponible */ }
}

/* ---------- le guidage, comme Waze et Coyote ----------
   La position GPS est projetée sur le trajet ; on en tire la prochaine manœuvre, le temps restant et l'heure d'arrivée.
   Annonces : loin (selon la vitesse), à mi-distance, puis juste avant. Hors du trajet plusieurs fois de suite : nouveau calcul. */
const G = { actif: false, voix: true, route: null, dest: null, finale: null, consigne: '', i: 0, s: 0, hors: 0, annonces: new Map(), suit: true, arrive: false, recalcul: false, dernierRecalcul: 0, wake: null, cap: 0, pt: null, tDernier: 0, retour: 0 };
function projeter(r, p, i0) {
  const kx = 111320 * Math.cos(p.lat * RAD), ky = 110574, n = r.coords.length;
  const capRef = p.vit !== null && p.vit > 2 ? (p.cap !== null ? p.cap : p.capCalc) : null;
  const tester = (a, b) => {
    let best = null;
    for (let i = Math.max(0, a); i < Math.min(n - 1, b); i++) {
      const A = r.coords[i], B = r.coords[i + 1];
      const ax = (A[0] - p.lng) * kx, ay = (A[1] - p.lat) * ky, dx = (B[0] - A[0]) * kx, dy = (B[1] - A[1]) * ky, L2 = dx * dx + dy * dy;
      let t = L2 ? -(ax * dx + ay * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      let pen = 0;
      if (capRef !== null && fini(capRef) && L2 > 4) { const cs = (Math.atan2(dx, dy) / RAD + 360) % 360; if (Math.abs(ecartCap(cs, capRef)) > 100) pen = 25; }
      if (!best || d + pen < best.sc) best = { i, t, d, sc: d + pen };
    }
    return best;
  };
  let b = tester(i0 - 5, i0 + 120), loin = false;
  if (!b || b.d > 50) { const g = tester(0, n - 1); if (g && (!b || g.sc < b.sc)) { b = g; loin = true; } }
  const seg = r.cum[b.i + 1] - r.cum[b.i];
  const A = r.coords[b.i], B = r.coords[b.i + 1];
  return { i: b.i, s: r.cum[b.i] + b.t * seg, d: b.d, cap: capEntre(pt(A), pt(B)), loin, pt: [A[0] + b.t * (B[0] - A[0]), A[1] + b.t * (B[1] - A[1])] };
}
/* direction de la ligne juste devant soi (vers un point à une quinzaine de mètres) : la flèche ne tremble pas dans les courbes */
function capDevant(r, pr) {
  let a = pt(pr.pt), cumul = 0;
  for (let k = pr.i + 1; k < r.coords.length; k++) {
    const b = pt(r.coords[k]), d = dist(a, b);
    if (cumul + d >= 15 || k === r.coords.length - 1) return d + cumul > 1 ? capEntre(pt(pr.pt), b) : pr.cap;
    cumul += d; a = b;
  }
  return pr.cap;
}
/* le trajet déjà parcouru s'efface : la ligne part de la flèche */
function majTraceRestant(pr) {
  const src = map.getSource('route'); if (!src || !G.route) return;
  const reste = [pr.pt].concat(G.route.coords.slice(pr.i + 1));
  src.setData(FC(reste.length > 1 ? [ligneFC(reste)] : []));
}
function resteTemps(r, s) {
  if (!r.steps.length) return r.duree * Math.max(0, r.long - s) / Math.max(1, r.long);
  let t = 0;
  for (let k = 0; k < r.steps.length; k++) {
    const a = r.steps[k].d0, b = k + 1 < r.steps.length ? r.steps[k + 1].d0 : r.long, du = r.steps[k].duree || 0;
    if (b <= s) continue;
    t += a >= s ? du : du * (b - s) / Math.max(1, b - a);
  }
  return t;
}
const rueActuelle = (r, s) => { let nom = ''; for (const st of r.steps) { if (st.d0 <= s + 1) nom = st.nom || nom; else break; } return nom; };
function prochaine(r, s) { const k = r.mans.findIndex(m => m.d0 > s + 3); return k < 0 ? -1 : k; }

/* ---------- les voies à prendre, en gras, comme sur les panneaux ----------
   Les flèches peintes au sol viennent d'OpenStreetMap (étiquettes turn:lanes), lues par le serveur de démonstration
   d'OSRM en recalant des points du trajet de l'IGN (« map matching »). Vie privée : ni le départ ni l'arrivée ne sont
   envoyés, seulement des points du trajet à plus de 150 mètres de chaque bout, par tranches de 25 km au fil de la
   route. Voiture seulement. Les voies s'affichent sous le bandeau pour la prochaine manœuvre, à moins d'un kilomètre. */
const OSRM_MATCH = 'https://router.project-osrm.org/match/v1/driving/', VOIES_TRANCHE = 25000, VOIES_PAS = 250, VOIES_BOUT = 150;
const FL_DROIT = 'M12 30V7M6.5 12.5 12 7l5.5 5.5', FL_LEGER = 'M12 30V19l6.5-8.5M12.8 10.5h5.7v5.7', FL_TOUR = 'M12 30V19q0-6 6-6h4M17.5 8.5 22 13l-4.5 4.5',
  FL_SERRE = 'M12 30V12l7.5 7.5M19.5 13.5v6h-6', FL_DEMI = 'M16 30V13a4.5 4.5 0 0 0-9 0v9M3.5 18.5 7 22l3.5-3.5';
/* indication d'OSRM → [tracé de la flèche, en miroir pour la gauche] */
const FL_VOIE = { none: [FL_DROIT, false], straight: [FL_DROIT, false], 'slight right': [FL_LEGER, false], right: [FL_TOUR, false], 'sharp right': [FL_SERRE, false],
  'slight left': [FL_LEGER, true], left: [FL_TOUR, true], 'sharp left': [FL_SERRE, true], uturn: [FL_DEMI, false] };
let voiesDerniere = 0;   // heure de la dernière demande : au plus une toutes les 15 secondes, sauf au départ du guidage
function pointA(r, s) {
  const c = r.coords, cum = r.cum; let k = 0;
  while (k < c.length - 2 && cum[k + 1] < s) k++;
  const l = Math.max(1e-9, cum[k + 1] - cum[k]), t = Math.min(1, Math.max(0, (s - cum[k]) / l));
  return [c[k][0] + t * (c[k + 1][0] - c[k][0]), c[k][1] + t * (c[k + 1][1] - c[k][1])];
}
async function chargerVoies(route, depuis) {
  if (!route || route.mode !== 'voiture' || !Array.isArray(route.cum) || !Array.isArray(route.coords) || route.coords.length < 2 || route.voiesEnCours) return;
  if (!Array.isArray(route.voies)) route.voies = [];
  const debut = Math.max(VOIES_BOUT, depuis || 0), fin = Math.min(route.long - VOIES_BOUT, debut + VOIES_TRANCHE);
  route.voiesFin = fin;
  if (!(fin - debut >= 200)) { route.voiesFin = route.long; return; }
  const n = Math.min(101, Math.max(2, Math.ceil((fin - debut) / VOIES_PAS) + 1)), pts = [];
  for (let k = 0; k < n; k++) pts.push(pointA(route, debut + (fin - debut) * k / (n - 1)));
  const url = OSRM_MATCH + pts.map(q => q[0].toFixed(6) + ',' + q[1].toFixed(6)).join(';') + '?steps=true&overview=false&tidy=true&radiuses=' + pts.map(() => 25).join(';');
  route.voiesEnCours = true; voiesDerniere = Date.now();
  try {
    const j = await fetchJSON(url, null, 15000);
    if (!j || j.code !== 'Ok' || !Array.isArray(j.matchings)) return;
    let i0 = 0;
    for (const m of j.matchings) for (const l of (m && Array.isArray(m.legs) ? m.legs : [])) for (const st of (l && Array.isArray(l.steps) ? l.steps : [])) for (const it of (st && Array.isArray(st.intersections) ? st.intersections : [])) {
      const voies = it && Array.isArray(it.lanes) ? it.lanes : null;
      if (!voies || voies.length < 2 || voies.length > 12 || !Array.isArray(it.location)) continue;
      const nOk = voies.filter(v => v && v.valid === true).length; if (!nOk || nOk === voies.length) continue;   // pas de choix de voie ici
      const q = { lat: +it.location[1], lng: +it.location[0], vit: null, cap: null }; if (!okLatLng(q.lat, q.lng)) continue;
      const pr = projeter(route, q, i0); if (pr.d > 30) continue;
      /* même sens que le trajet (bearings[in] pointe vers l'arrière, sur la route d'arrivée) : jamais les voies d'en face.
         On compare au cap du trajet juste avant le carrefour : le nœud d'OpenStreetMap peut tomber quelques mètres après le virage de l'IGN. */
      const b = Array.isArray(it.bearings) && Number.isInteger(it.in) ? +it.bearings[it.in] : NaN;
      if (fini(b)) {
        const arr = (b + 180) % 360, sA = Math.max(0, pr.s - 40), sB = Math.max(0, pr.s - 5);
        const avant = sB - sA > 10 ? capEntre(pt(pointA(route, sA)), pt(pointA(route, sB))) : pr.cap;
        if (Math.min(Math.abs(ecartCap(arr, avant)), Math.abs(ecartCap(arr, pr.cap))) > 60) continue;
      }
      i0 = pr.i;
      if (route.voies.some(x => Math.abs(x.s - pr.s) < 40)) continue;   // un même carrefour compte souvent deux nœuds proches
      route.voies.push({ s: pr.s, voies: voies.map(v => ({ ok: !!v && v.valid === true, ind: (v && Array.isArray(v.indications) ? v.indications : []).map(String).filter(x => Object.prototype.hasOwnProperty.call(FL_VOIE, x)).slice(0, 4) })) });
    }
    route.voies.sort((x, y) => x.s - y.s);
  } catch (e) {
    route.voiesFin = debut; route.voiesPause = Date.now() + 60000;   // réseau absent : nouvel essai dans une minute
  } finally {
    route.voiesEnCours = false;
    if (G.actif && G.route === route) majVoies();
  }
}
function dessinVoie(v) {
  const traits = (v.ind.length ? v.ind : ['none']).map(x => '<path d="' + FL_VOIE[x][0] + '"' + (FL_VOIE[x][1] ? ' transform="matrix(-1 0 0 1 24 0)"' : '') + '/>').join('');
  return '<span class="' + (v.ok ? 'oui' : 'non') + '"><svg viewBox="0 0 24 32" aria-hidden="true">' + traits + '</svg></span>';
}
function texteVoies(vs) {
  const ok = vs.map(x => x.ok), n = ok.filter(Boolean).length, a = ok.indexOf(true), b = ok.lastIndexOf(true);
  const ou = b - a + 1 !== n ? '' : b === vs.length - 1 ? ', à droite' : a === 0 ? ', à gauche' : ', au milieu';
  return 'Voies à prendre : ' + n + ' sur ' + vs.length + ou;
}
function majVoies() {
  const el = $('gVoies'), r = G.route;
  if (!G.actif || !r || r.mode !== 'voiture') { el.hidden = true; el.dataset.s = ''; return; }
  /* la tranche suivante, 5 km avant la fin de celle qu'on a */
  if (Array.isArray(r.voies) && !r.voiesEnCours && fini(r.voiesFin) && r.voiesFin < r.long - VOIES_BOUT && G.s > r.voiesFin - 5000 && Date.now() > Math.max(r.voiesPause || 0, voiesDerniere + 15000)) chargerVoies(r, Math.max(G.s, r.voiesFin - 500));
  const k = prochaine(r, G.s), m = k >= 0 ? r.mans[k] : null, d = m ? m.d0 - G.s : Infinity;
  let v = null;
  if (m && m.type !== 'arrive' && !G.hors && d <= 1000 && Array.isArray(r.voies)) for (const x of r.voies) if (Math.abs(x.s - m.d0) <= 90 && (!v || Math.abs(x.s - m.d0) < Math.abs(v.s - m.d0))) v = x;
  if (!v) { el.hidden = true; el.dataset.s = ''; return; }
  const cle = String(Math.round(v.s));
  if (el.dataset.s !== cle) {
    el.innerHTML = v.voies.map(dessinVoie).join('<i aria-hidden="true"></i>');
    el.classList.toggle('serre', v.voies.length > 6);
    el.setAttribute('aria-label', texteVoies(v.voies));
    el.dataset.s = cle;
  }
  el.hidden = false;
}
G.demarrer = function (route, dest, consigne, depart) {
  G.actif = true; G.route = route; G.dest = dest; G.consigne = consigne || ''; G.depart = depart || null;
  G.i = 0; G.s = 0; G.hors = 0; G.annonces = new Map(); G.suit = true; G.arrive = false; G.recalcul = false; G.dernierRecalcul = 0; G.voix = REG.voix; G.cap = map.getBearing(); G.pt = null; G.tDernier = 0;
  G.alertes = []; G.sigDits = new Set();
  S.consigne = '';
  fermerSignal();
  document.body.classList.add('guidage'); replierCredits();
  ['gHaut', 'gBas', 'gSignal'].forEach(id => { const e = $(id); if (e) e.hidden = false; });
  $('gVoix').setAttribute('aria-pressed', String(G.voix));
  $('gRecentrer').hidden = true; $('menuFond').hidden = true;
  dessinerRoutes([route], 0); retirerPin(); poserA(null);
  if (!G.marqueDest) { const el = document.createElement('div'); el.innerHTML = PIN_SVG; G.marqueDest = new maplibregl.Marker({ element: el, anchor: 'bottom' }); }
  G.marqueDest.setLngLat([dest.lng, dest.lat]).addTo(map);
  verrouEcran();
  const m0 = route.mans[0];
  if (depart) $('ici').hidden = true;
  majBandeau(0, m0 ? m0.d0 : route.long);
  $('gVoies').hidden = true; $('gVoies').dataset.s = ''; if (!Array.isArray(route.voies)) chargerVoies(route, 0);
  parler('C’est parti. ' + (m0 && m0.type !== 'arrive' ? 'Dans ' + distanceVoix(m0.d0) + ', ' + minuscule(texteMan(m0, true)) + '.' : 'Suivez l’itinéraire.'));
  if (m0) G.annonces.set(m0, { loin: true, moyen: m0.d0 < 600, pres: false });
  majAlertes();
  demarrerSuivi();
  if (moi && !depart) G.position(moi);
  else { if (map.getPadding().top) map.setPadding(ZERO); map.fitBounds(route.bbox, { padding: { top: 140, bottom: 140, left: 40, right: 40 }, maxZoom: 17, duration: 700 }); }
};
function majBandeau(k, d) {
  const r = G.route, m = k >= 0 ? r.mans[k] : null;
  if (!m) { $('gFl').innerHTML = fleche({ type: 'arrive' }); $('gD').textContent = 'Arrivée'; $('gN').textContent = G.dest.titre; $('gPuis').hidden = true; return; }
  $('gFl').innerHTML = fleche(m);
  $('gD').textContent = d < 15 ? 'Maintenant' : fmtD(d);
  $('gN').textContent = m.type === 'arrive' ? G.dest.titre : texteMan(m, false);
  $('gMan').setAttribute('aria-label', ($('gD').textContent + ', ' + $('gN').textContent) + '. Voir toutes les étapes');
  const n = r.mans[k + 1];
  if (n && n.d0 - m.d0 < 250 && m.type !== 'arrive') { $('gPuis').hidden = false; $('gPuis').innerHTML = 'Puis ' + fleche(n) + (n.d0 - m.d0 > 40 ? ' ' + esc(fmtD(n.d0 - m.d0)) : ''); }
  else $('gPuis').hidden = true;
}
function majBas(s) {
  const r = G.route, rest = Math.max(0, r.long - s), t = resteTemps(r, s);
  $('gEta').textContent = heure(new Date(Date.now() + t * 1000));
  $('gRest').textContent = fmtT(t) + ' · ' + fmtD(rest * (r.total / Math.max(1, r.long)));
  if (TRAJET.ouvert) majTrajet();
}
function annoncer(m, d, p, suivante) {
  const voiture = G.route.mode === 'voiture', v = (p.vit || 0) * 3.6;
  const seuils = voiture ? (v > 80 ? [2000, 800, Math.max(70, p.vit * 4)] : v > 45 ? [1000, 400, Math.max(45, p.vit * 4)] : [600, 200, Math.max(30, (p.vit || 8) * 3.5)]) : [0, 60, 15];
  const st = G.annonces.get(m) || { loin: false, moyen: false, pres: false };
  const puis = suivante && suivante.d0 - m.d0 < (voiture ? 120 : 30) && m.type !== 'arrive' ? ', puis ' + minuscule(texteMan(suivante, true)) : '';
  if (m.type === 'arrive') {
    if (!st.moyen && d <= (voiture ? 300 : 80) && d > (voiture ? 60 : 20)) { st.moyen = st.loin = true; parler('Dans ' + distanceVoix(d) + ', vous arriverez à ' + (G.finale ? 'l’arrêt' : 'destination') + '.'); }
  } else if (!st.pres && d <= seuils[2]) { st.pres = st.moyen = st.loin = true; parler(texteMan(m, true) + puis + '.'); }
  else if (!st.moyen && d <= seuils[1] && d > seuils[2] * 1.5) { st.moyen = st.loin = true; parler('Dans ' + distanceVoix(d) + ', ' + minuscule(texteMan(m, true)) + '.'); }
  else if (seuils[0] && !st.loin && d <= seuils[0] && d > seuils[1] * 1.6) { st.loin = true; parler('Dans ' + distanceVoix(d) + ', ' + minuscule(texteMan(m, true)) + '.'); }
  G.annonces.set(m, st);
}
G.position = function (p) {
  if (!G.actif || G.arrive) return;
  const r = G.route;
  if (G.depart && dist(p, G.depart) > 300 && G.s === 0) {
    /* départ choisi ailleurs : aperçu du trajet tant qu'on n'est pas dessus */
    const pr0 = projeter(r, p, 0);
    if (pr0.d > 150) { $('ici').hidden = false; $('ici').textContent = 'Rejoignez le départ : ' + fmtD(dist(p, G.depart)); return; }
  }
  const pr = projeter(r, p, G.i);
  const seuilHors = r.mode === 'voiture' ? Math.max(40, Math.min(p.acc * 1.5, 80)) : Math.max(25, Math.min(p.acc * 1.2, 60));
  /* une position rattachée à un bout du trajet loin de là où l'on était (boucle, saut du GPS) compte comme hors trajet :
     mieux vaut recalculer que sauter des manœuvres. Sauf un bond en avant plausible : au retour dans l'appli, le GPS
     s'était arrêté pendant qu'on roulait (au plus 45 m/s en moyenne depuis la dernière position sur le trajet) */
  const ecart = G.tDernier ? Math.max(0, (p.t - G.tDernier) / 1000) : 0;
  const bond = pr.s > G.s && pr.s - G.s <= 300 + ecart * 45;
  const saut = pr.loin && Math.abs(pr.s - G.s) > 300 && !bond;
  if (pr.d > seuilHors || saut) { G.hors++; G.pt = null; }
  else { G.hors = 0; G.i = pr.i; G.s = Math.max(G.s - 30, pr.s); G.pt = pr.pt; G.tDernier = p.t; majTraceRestant(pr); }
  /* sur le trajet, la flèche est posée sur la ligne et suit sa direction (le GPS dérive d'une voie à l'autre) ;
     hors du trajet, elle suit le GPS */
  const cap = G.pt ? capDevant(r, pr) : p.vit !== null && p.vit > 1.5 ? (p.cap !== null ? p.cap : (fini(p.capCalc) ? p.capCalc : pr.cap)) : G.cap;
  G.cap = fini(cap) ? cap : G.cap;
  dessinerMoi();
  const s = G.s, rest = r.long - s;
  if (rest < (r.mode === 'voiture' ? 30 : 12) || dist(p, G.dest) < (r.mode === 'voiture' ? 25 : 12)) { arrivee(p); return; }
  if (G.hors >= 3 && !G.recalcul && Date.now() - G.dernierRecalcul > 8000) recalculer(p);
  const k = prochaine(r, s);
  const m = k >= 0 ? r.mans[k] : null, d = m ? m.d0 - s : rest;
  majBandeau(k, d); majBas(s); majVoies();
  if (m) annoncer(m, d, p, r.mans[k + 1]);
  majAlerte();
  const rue = rueActuelle(r, s);
  $('ici').hidden = !rue || G.hors > 0; $('ici').textContent = rue;
  const v = p.vit !== null ? Math.round(p.vit * 3.6) : null;
  $('vit').hidden = v === null || r.mode !== 'voiture'; if (v !== null) { $('vitN').textContent = v; }
  suivreCamera(p);
};
/* la flèche en bas de l'écran, comme sur Waze : aux trois quarts de la hauteur, juste au-dessus du nom de la rue et de la
   barre du bas, pour voir le plus de route possible devant soi. Quand « Que voyez-vous ? » ou « Votre trajet » est ouvert,
   juste au-dessus. */
function cadreGuidage() {
  const H = innerHeight, h = $('gHaut').offsetHeight || 100, b = $('gBas').offsetHeight || 80;
  const fen = SIGNAL.ouvert ? $('signal') : TRAJET.ouvert ? $('trajet') : null, ouvert = !!fen && !desktop();
  const bas = Math.round(ouvert ? fen.offsetHeight + 10 : b + 16);          /* ce qui couvre le bas de la carte */
  const y = Math.max(h + 70, Math.min(H * 0.75, H - bas - (ouvert ? 56 : 96)));       /* hauteur de la flèche à l'écran */
  return { top: Math.max(0, Math.min(Math.round(2 * y - H + bas), H - bas - 40)), bottom: bas, left: 20, right: 20 };
}
function suivreCamera(p) {
  if (!G.suit) return;
  const pied = G.route.mode === 'pieton', v = p.vit || 0;
  const z = pied ? 18 : v > 25 ? 15.4 : v > 14 ? 16.2 : 17;
  map.easeTo({ center: G.pt || [p.lng, p.lat], bearing: G.cap, pitch: pied ? 30 : 50, zoom: z, padding: cadreGuidage(), duration: 900, easing: t => t, essential: true });
}
async function recalculer(p) {
  G.recalcul = true; G.dernierRecalcul = Date.now();
  $('gD').textContent = 'Nouvel itinéraire…';
  try {
    const routes = await calculer({ lat: p.lat, lng: p.lng }, G.dest, G.route.mode, null, true);
    if (!G.actif) return;
    G.route = routes[0]; G.i = 0; G.s = 0; G.hors = 0; G.annonces = new Map(); G.pt = null; G.tDernier = 0;
    dessinerRoutes([G.route], 0); majAlertes();
    $('gVoies').hidden = true; $('gVoies').dataset.s = '';
    if (Date.now() - voiesDerniere > 15000) chargerVoies(G.route, 0); else { G.route.voies = []; G.route.voiesFin = 0; }   // sinon, un peu plus tard
    parler('Nouvel itinéraire.');
  } catch (e) { if (G.actif) toast('Recalcul impossible pour l’instant : nouvel essai dans quelques secondes.'); }
  finally { G.recalcul = false; }
}
function cote(r, dest) {
  const n = r.coords.length; if (n < 2) return '';
  const A = r.coords[n - 2], B = r.coords[n - 1];
  if (dist(pt(B), dest) < 4) return '';
  const kx = 111320 * Math.cos(B[1] * RAD), ky = 110574;
  const ux = (B[0] - A[0]) * kx, uy = (B[1] - A[1]) * ky, vx = (dest.lng - B[0]) * kx, vy = (dest.lat - B[1]) * ky;
  const c = ux * vy - uy * vx;
  return Math.abs(c) < 1 ? '' : c > 0 ? 'gauche' : 'droite';
}
function arrivee(p) {
  G.arrive = true;
  const suite = G.finale; G.finale = null;   /* on allait vers un arrêt : la destination d'origine attend dans la fiche « Arrêt atteint » */
  const c = cote(G.route, G.dest);
  parler(suite ? 'Vous êtes arrivé à l’arrêt' + (c ? ', sur votre ' + c : '') + '.' : 'Vous êtes arrivé' + (c ? ', votre destination est sur votre ' + c : '') + '.');
  quitterEcranGuidage();
  suite ? vueArret(c, suite) : vueArrivee(p, c);
}
function vueArrivee(p, c) {
  const d = G.dest; if (!d) return vueAccueil();
  const ref = p || moi || d;
  const proches = accesProches(d, 90);
  feuille('<div class="sur">' + fleche({ type: 'arrive' }).replace('<svg', '<svg class="ic"') + 'Arrivée' + fermerBt('fX') + '</div><h1>Vous êtes arrivé</h1><div class="l2">' + esc(d.titre + (d.sous ? ', ' + d.sous : '')) + '</div>'
    + (c ? '<p class="info">Destination sur votre ' + c + '.</p>' : '')
    + (G.consigne ? '<div class="code-course"><span class="tx"><small>Code ou consigne du client · effacé à la fin</small><b id="ccTxt">' + '•'.repeat(Math.min(10, G.consigne.length)) + '</b></span><button type="button" class="bt carre" id="ccVoir" aria-label="Afficher">' + ic('oeil') + '</button></div>' : '')
    + '<h3>Dernier mètre</h3>' + listeAcces(proches, d, 'rL')
    + '<div class="actions"><button type="button" class="bt vert" id="arAj">' + ic('porte') + 'Ajouter l’entrée ici</button></div>'
    + '<div class="actions"><button type="button" class="bt" id="arFin">Terminer</button></div>', 'arrivee', true);
  on('ccVoir', () => { const b = $('ccTxt'); const vu = b.dataset.vu === '1'; b.textContent = vu ? '•'.repeat(Math.min(10, G.consigne.length)) : G.consigne; b.dataset.vu = vu ? '0' : '1'; });
  const fin = () => { G.consigne = ''; G.dest = null; if (G.marqueDest) G.marqueDest.remove(); viderRoutes(); vueAccueil(); };
  on('fX', fin); on('arFin', fin);
  on('arAj', () => ouvrirFormAcces({ lat: ref.lat, lng: ref.lng, adresse: d }));
  lierListeAcces(proches, 'rL');
  map.easeTo({ center: [d.lng, d.lat], zoom: 18, pitch: 0, bearing: 0, padding: ZERO, offset: decalage(), duration: 800 });
}
function quitterEcranGuidage() {
  G.actif = false; G.pt = null;
  document.body.classList.remove('guidage');
  ['gHaut', 'gBas', 'gRecentrer', 'vit', 'ici', 'gVoies', 'gSignal', 'gAlerte'].forEach(id => { const e = $(id); if (e) e.hidden = true; });
  fermerSignal(); fermerTrajet(); TRAJET.jeton++;
  if (S.but === 'arret' && !$('recherche').hidden) fermerRecherche();
  libererEcran(); dessinerMoi();
}
G.arreter = function () {
  try { speechSynthesis.cancel(); } catch (e) { /* rien */ }
  quitterEcranGuidage();
  if (G.finale) { G.dest = G.finale.dest; G.finale = null; }
  G.consigne = ''; S.consigne = '';
  if (G.marqueDest) G.marqueDest.remove();
  const d = G.dest; G.dest = null;
  map.easeTo({ pitch: 0, bearing: 0, padding: ZERO, duration: 500 });
  d ? vueAdresse(d) : vueAccueil();
};
$('gFin').onclick = () => G.arreter();
$('gVoix').onclick = () => { G.voix = !G.voix; $('gVoix').setAttribute('aria-pressed', String(G.voix)); if (!G.voix) { try { speechSynthesis.cancel(); } catch (e) { /* rien */ } } toast(G.voix ? 'Voix activée' : 'Voix coupée'); };
const voirEtapes = () => {
  const r = G.route; if (!r) return;
  const k = Math.max(0, prochaine(r, G.s));
  $('mTitre').textContent = 'Étapes restantes';
  $('mTexte').innerHTML = '<ol class="liste" style="padding:0;max-height:52vh;overflow:auto">' + r.mans.slice(k).map(m => '<li style="display:flex;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--line);color:var(--fg)"><span style="color:var(--route)">' + fleche(m).replace('<svg', '<svg class="ic"') + '</span><span style="flex:1">' + esc(texteMan(m, false)) + '</span><span style="white-space:nowrap;color:var(--muted)">' + fmtD(Math.max(0, m.d0 - G.s)) + '</span></li>').join('') + '</ol>';
  $('mActions').innerHTML = '<button type="button" class="bt" id="mNon">Fermer</button>';
  $('modal').hidden = false; on('mNon', () => { $('modal').hidden = true; });
};
$('gEtapes').onclick = voirEtapes; $('gMan').onclick = voirEtapes;
const arretSuivi = e => { if (G.actif && e && e.originalEvent && Date.now() - G.retour > 1500) { G.suit = false; $('gRecentrer').hidden = false; } };
map.on('dragstart', arretSuivi); map.on('rotatestart', arretSuivi);
$('gRecentrer').onclick = () => { G.suit = true; $('gRecentrer').hidden = true; if (moi) suivreCamera(moi); };
async function verrouEcran() { try { if ('wakeLock' in navigator) { G.wake = await navigator.wakeLock.request('screen'); } } catch (e) { G.wake = null; } }
function libererEcran() { try { if (G.wake) G.wake.release(); } catch (e) { /* rien */ } G.wake = null; }
/* retour dans l'appli pendant un guidage : l'écran reste allumé, la carte se recentre seule sur la position
   (sans toucher « Recentrer ») et le GPS repart s'il s'était endormi */
function auRetour() {
  if (document.visibilityState !== 'visible' || !G.actif || Date.now() - G.retour < 800) return;
  G.retour = Date.now(); verrouEcran();
  G.suit = true; $('gRecentrer').hidden = true;
  if (!moi || Date.now() - moi.t > 10000) { arreterSuivi(); demarrerSuivi(); }
  if (moi) suivreCamera(moi);
}
document.addEventListener('visibilitychange', auRetour);
window.addEventListener('pageshow', auRetour);
window.addEventListener('focus', auRetour);

/* ---------- votre trajet : ajouter un arrêt, partager son heure d'arrivée ----------
   Toucher l'heure d'arrivée, en bas, ouvre « Votre trajet ».
   Un arrêt : on y est guidé depuis l'endroit où l'on est ; la destination d'origine (avec le code du client) attend dans
   G.finale, puis « Reprendre le trajet » repart vers elle. Un seul arrêt à la fois.
   Partager : un message avec la destination et l'heure d'arrivée, remis à la feuille de partage du téléphone. Il est écrit
   sur le téléphone, rien ne part chez Itina ; ni la position ni le code du client n'y figurent. */
const TRAJET = { ouvert: false, fermeT: 0, jeton: 0 };
const nomLieu = l => l.titre + (l.sous ? ', ' + l.sous : '');
function majTrajet() {
  const e = $('tjEta'), r = $('tjRest'); if (!e || !r) return;
  e.textContent = $('gEta').textContent; r.textContent = $('gRest').textContent;
}
function ouvrirTrajet() {
  const el = $('trajet'), corps = $('tjCorps');
  if (!el || !corps || !G.actif || !G.dest) return;   /* page plus ancienne que ce script, ou pas de guidage */
  fermerSignal();
  const d = G.dest, f = G.finale;
  const ligne = (cls, icone, titre, sous) => '<li class="tj-l"><span class="pastille ' + cls + '">' + ic(icone) + '</span><span class="tx"><b>' + esc(titre) + '</b><small>' + esc(sous || '') + '</small></span></li>';
  corps.innerHTML = '<div class="tj-eta"><b id="tjEta"></b><small id="tjRest"></small></div>'
    + '<ul class="liste">' + (f ? ligne('e-poi', 'plus', 'Arrêt : ' + d.titre, d.sous) + ligne('e-histo', 'pin', 'Puis : ' + f.dest.titre, f.dest.sous) : ligne('e-poi', 'pin', d.titre, d.sous)) + '</ul>'
    + '<div class="actions"><button type="button" class="bt vert" id="tjArret">' + ic(f ? 'crayon' : 'plus') + (f ? 'Changer l’arrêt' : 'Ajouter un arrêt') + '</button>'
    + (f ? '<button type="button" class="bt" id="tjSans">Retirer l’arrêt</button>' : '') + '</div>'
    + '<div class="actions"><button type="button" class="bt" id="tjPartage">' + ic('partage') + 'Partager mon heure d’arrivée</button></div>';
  on('tjArret', () => { fermerTrajet(); ouvrirRecherche('arret'); });
  on('tjSans', () => { fermerTrajet(); if (G.finale) allerA(G.finale.dest, false); });
  on('tjPartage', partagerArrivee);
  el.hidden = false; TRAJET.ouvert = true; majTrajet();
  clearTimeout(TRAJET.fermeT); TRAJET.fermeT = setTimeout(fermerTrajet, 20000);   /* en roulant : elle se referme seule */
  if (moi) suivreCamera(moi);
}
function fermerTrajet() {
  clearTimeout(TRAJET.fermeT);
  if (!TRAJET.ouvert) return;
  $('trajet').hidden = true; TRAJET.ouvert = false;
  if (G.actif && moi) suivreCamera(moi);
}
function partagerArrivee() {
  if (!G.actif || !G.route || !G.dest) return;
  const h = heure(new Date(Date.now() + resteTemps(G.route, G.s) * 1000)), f = G.finale, cible = f ? f.dest : G.dest;
  const texte = f ? 'Je suis en route vers ' + nomLieu(f.dest) + '. Je fais d’abord un arrêt : ' + nomLieu(G.dest) + ', où j’arrive vers ' + h + '.'
    : 'Je suis en route vers ' + nomLieu(G.dest) + '. Arrivée prévue vers ' + h + '.';
  const url = location.origin + location.pathname + '#@' + cible.lat.toFixed(6) + ',' + cible.lng.toFixed(6);
  const secours = () => copier(texte + ' ' + url, 'Message copié : collez-le dans une conversation');
  fermerTrajet();
  if (typeof navigator.share !== 'function') { secours(); return; }
  try { navigator.share({ title: 'Mon heure d’arrivée', text: texte, url }).catch(e => { if (!e || e.name !== 'AbortError') secours(); }); }
  catch (e) { secours(); }
}
function ajouterArret(lieu) {
  if (!G.actif) { vueAdresse(lieu); return; }
  const fin = G.finale ? G.finale.dest : G.dest;
  if (fin && dist(fin, lieu) < 30) { toast('C’est déjà votre destination.'); return; }
  allerA(lieu, true);
}
/* changer de destination sans quitter le guidage. arret = true : vers un arrêt, la destination d'origine est gardée pour la
   suite ; false : on retire l'arrêt et on repart vers elle. Un seul calcul à la fois, partagé avec le recalcul hors trajet
   (G.recalcul) ; un résultat qui arrive après la fin du guidage est ignoré (TRAJET.jeton). */
async function allerA(lieu, arret) {
  if (!G.actif || !lieu || !okLatLng(+lieu.lat, +lieu.lng)) return;
  const jeton = TRAJET.jeton, vivant = () => G.actif && jeton === TRAJET.jeton;
  toast(arret ? 'Calcul de l’itinéraire vers l’arrêt…' : 'Calcul de l’itinéraire…', 12000);
  for (let k = 0; k < 40 && G.recalcul && vivant(); k++) await new Promise(r => setTimeout(r, 250));
  if (!vivant()) return;
  if (G.recalcul) { toast('Un autre calcul est en cours : réessayez dans un instant.'); return; }
  const p = G.pt ? { lat: G.pt[1], lng: G.pt[0] } : moi && Date.now() - moi.t < 120000 ? { lat: moi.lat, lng: moi.lng } : null;
  if (!p) { toast('Position GPS inconnue pour l’instant : réessayez dans un instant.'); return; }
  G.recalcul = true; G.dernierRecalcul = Date.now();
  try {
    const routes = await calculer(p, lieu, G.route.mode, null, true);
    if (!vivant()) return;
    if (arret) { if (!G.finale) G.finale = { dest: G.dest, consigne: G.consigne }; G.consigne = ''; }
    else if (G.finale) { G.consigne = G.finale.consigne; G.finale = null; }
    G.dest = lieu; G.depart = null;
    G.route = routes[0]; G.i = 0; G.s = 0; G.hors = 0; G.annonces = new Map(); G.pt = null; G.tDernier = 0;
    dessinerRoutes([G.route], 0); majAlertes();
    if (G.marqueDest) G.marqueDest.setLngLat([lieu.lng, lieu.lat]);
    $('gVoies').hidden = true; $('gVoies').dataset.s = '';
    if (Date.now() - voiesDerniere > 15000) chargerVoies(G.route, 0); else { G.route.voies = []; G.route.voiesFin = 0; }   // sinon, un peu plus tard
    G.suit = true; $('gRecentrer').hidden = true;
    const m0 = G.route.mans[0];
    parler((arret ? 'Arrêt ajouté. ' : 'Arrêt retiré. ') + (m0 && m0.type !== 'arrive' ? 'Dans ' + distanceVoix(m0.d0) + ', ' + minuscule(texteMan(m0, true)) + '.' : ''));
    if (m0) G.annonces.set(m0, { loin: true, moyen: m0.d0 < 600, pres: false });
    toast(arret ? 'Arrêt ajouté : ' + lieu.titre : 'Arrêt retiré. Direction : ' + lieu.titre, 4500);
    if (moi) G.position(moi); else { majBandeau(0, m0 ? m0.d0 : G.route.long); majBas(0); }
  } catch (e) { if (vivant()) toast(arret ? 'Itinéraire vers l’arrêt introuvable pour l’instant. Votre trajet continue.' : 'Calcul impossible pour l’instant. Réessayez.', 5000); }
  finally { if (jeton === TRAJET.jeton) G.recalcul = false; }
}
/* arrivé à l'arrêt. « Reprendre le trajet » calcule l'itinéraire depuis l'endroit où l'on est jusqu'à la destination d'origine. */
function vueArret(c, suite) {
  const a = G.dest; if (!a) return vueAccueil();
  const mode = G.route ? G.route.mode : REG.mode;
  feuille('<div class="sur">' + ic('pin') + 'Arrêt' + fermerBt('fX') + '</div><h1>Arrêt atteint</h1><div class="l2">' + esc(nomLieu(a)) + '</div>'
    + (c ? '<p class="info">Sur votre ' + c + '.</p>' : '')
    + '<p class="info">Ensuite : ' + esc(nomLieu(suite.dest)) + '.</p>'
    + '<div class="actions"><button type="button" class="bt vert" id="asGo">' + ic('gps') + 'Reprendre le trajet</button></div>'
    + '<div class="actions"><button type="button" class="bt" id="asFin">Terminer ici</button></div>', 'arret');
  const fin = () => { annulerCalcul(); G.consigne = ''; G.dest = null; if (G.marqueDest) G.marqueDest.remove(); viderRoutes(); vueAccueil(); };
  on('fX', fin); on('asFin', fin);
  on('asGo', async () => {
    const b = $('asGo'); if (!b || b.disabled) return;
    b.disabled = true; b.textContent = 'Calcul de l’itinéraire…';
    annulerCalcul(); const ctl = S.calcul = new AbortController();
    const quitte = () => ctl.signal.aborted || S.vue !== 'arret';
    let d0;
    try { const q = await maPosition(8000); d0 = { lat: q.lat, lng: q.lng }; } catch (e) { d0 = { lat: a.lat, lng: a.lng }; }
    try {
      if (quitte()) return;
      const routes = await calculer(d0, suite.dest, mode, ctl.signal, true);
      if (quitte()) return;
      S.calcul = null;
      G.demarrer(routes[0], suite.dest, suite.consigne, null);
    } catch (e) {
      if (quitte()) return;
      S.calcul = null;
      const b2 = $('asGo'); if (b2) { b2.disabled = false; b2.innerHTML = ic('gps') + 'Reprendre le trajet'; }
      toast('Le service d’itinéraire ne répond pas pour l’instant. Réessayez.', 5000);
    }
  });
  map.easeTo({ center: [a.lng, a.lat], zoom: 18, pitch: 0, bearing: 0, padding: ZERO, offset: decalage(), duration: 800 });
}
on('gTrajet', ouvrirTrajet); on('tjFermer', fermerTrajet);

/* ---------- signalements : ce que les conducteurs voient sur la route, comme sur Waze ----------
   Le bouton triangle (pendant le guidage, et sur la carte) ouvre « Que voyez-vous ? ». Un signalement est gardé sur ce
   téléphone, montré sur la carte et annoncé pendant un guidage quand il est sur le trajet. Il est partagé avec les autres
   conducteurs par Itina Geo Connect (la fonction « lieux », comme en Guinée) dès qu'elle accepte la France : seuls le type
   et l'endroit de l'événement partent, jamais le nom, la position de la personne ou un identifiant du téléphone.
   Durée de vie, la même que sur le serveur : police 2 h, embouteillage 3 h, accident 6 h, danger et route inondée 24 h,
   route fermée 3 jours, travaux 7 jours ; chaque « Toujours là » la prolonge. */
const SIGS = {
  bouchon: { nom: 'Embouteillage', court: 'Bouchon', voix: 'Embouteillage signalé', c: '#f97316', ttl: 3, ic: '<path d="M6 17V12l1.5-4h9l1.5 4v5M6 17h12M6 17v2M18 17v2M8.5 14h.01M15.5 14h.01M3 9h2M19 9h2"/>' },
  police: { nom: 'Contrôle de police', court: 'Police', voix: 'Contrôle de police signalé', c: '#2563eb', ttl: 2, ic: '<path d="M12 3 4 6v5c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6z"/><path d="M9 12l2 2 4-4"/>' },
  accident: { nom: 'Accident', court: 'Accident', voix: 'Accident signalé', c: '#e5383b', ttl: 6, ic: '<path d="M5 17V12l1.5-4h7M5 17h9M5 17v2M17 4l1 3 3 .5-2 2 .5 3-2.5-1.5L14.5 12l.5-3-2-2 3-.5z"/>' },
  danger: { nom: 'Danger sur la route', court: 'Danger', voix: 'Danger signalé', c: '#ca8a04', ttl: 24, ic: '<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17v.5"/>' },
  coupee: { nom: 'Route fermée', court: 'Route fermée', voix: 'Route fermée signalée', c: '#b91c1c', ttl: 72, ic: '<circle cx="12" cy="12" r="9"/><path d="M7 12h10"/>' },
  travaux: { nom: 'Travaux', court: 'Travaux', voix: 'Travaux signalés', c: '#f59e0b', ttl: 168, ic: '<path d="M10 4h4l4 16H6z"/><path d="M8.5 10h7M7.5 15h9M4 20h16"/>' },
  inondation: { nom: 'Route inondée', court: 'Inondation', voix: 'Route inondée signalée', c: '#0891b2', ttl: 24, ic: '<path d="M3 15c2 0 2-1.5 4.5-1.5S9.5 15 12 15s2.5-1.5 4.5-1.5S19 15 21 15M3 19c2 0 2-1.5 4.5-1.5S9.5 19 12 19s2.5-1.5 4.5-1.5S19 19 21 19M12 3s4 4.5 4 7a4 4 0 0 1-8 0c0-2.5 4-7 4-7z"/>' }
};
const estSig = t => typeof t === 'string' && Object.prototype.hasOwnProperty.call(SIGS, t);
const SID = /^S-[a-z2-9]{10}$/;
/* France métropolitaine, Corse et leurs abords, en carrés d'un degré : « fr- » et deux lettres (Paris : « fr-hi »).
   Ailleurs, pas de carré : le signalement reste sur ce téléphone */
const zoneFr = (lat, lng) => lat >= 41 && lat < 52 && lng >= -6 && lng < 10 ? 'fr-' + String.fromCharCode(97 + Math.floor(lat) - 41) + String.fromCharCode(97 + Math.floor(lng) + 6) : '';
/* partage : null tant qu'on ne sait pas, true quand le serveur a répondu pour la France, false quand il la refuse encore */
const SIGNAL = { serveur: '', partage: null, ouvert: false, pos: null, fermeT: 0, enCours: false, pause: 0, zones: '', cle: '', masq: {} };
/* un signalement relu de la mémoire du téléphone ou reçu du serveur : tout est revérifié */
function sigValide(x) {
  if (!x || typeof x !== 'object' || !estSig(x.type) || !okLatLng(+x.lat, +x.lng)) return null;
  const n = Date.now(), t = fini(+x.t) && +x.t > 0 ? Math.min(+x.t, n) : n, vu = fini(+x.vu) ? Math.min(Math.max(+x.vu, t), n) : t;
  const sid = typeof x.sid === 'string' && SID.test(x.sid) ? x.sid : '';
  const id = typeof x.id === 'string' && /^[A-Za-z0-9-]{3,40}$/.test(x.id) ? x.id : 's' + n.toString(36) + Math.random().toString(36).slice(2, 8);
  return { id, sid, type: x.type, lat: +(+x.lat).toFixed(6), lng: +(+x.lng).toFixed(6), t, vu, par: x.par === 'moi' ? 'moi' : 'autre', z: zoneFr(+x.lat, +x.lng), attente: x.attente === true && !sid, local: x.local === true };
}
let SIG = (() => { const l = lire(CLE.sig, []); return Array.isArray(l) ? l.slice(0, 800).map(sigValide).filter(Boolean) : []; })();
(() => { const m = lire(CLE.sigm, {}), n = Date.now(); if (m && typeof m === 'object') for (const [k, v] of Object.entries(m).slice(0, 500)) if (SID.test(k) && fini(v) && n - v < 7 * 86400000) SIGNAL.masq[k] = v; })();
const finSig = s => s.vu + SIGS[s.type].ttl * 3600000;
const actifs = () => { const n = Date.now(); return SIG.filter(s => finSig(s) > n); };
function garderSig() { SIG = actifs().slice(-600); ecrire(CLE.sig, SIG); }
const ilya = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'à l’instant' : m < 60 ? 'il y a ' + m + ' min' : 'il y a ' + Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''); };
const svgSig = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + SIGS[k].ic + '</svg>';

/* les repères sur la carte : seulement ceux de la zone affichée, redessinés quand la liste change */
let marquesSig = [];
function dessinerSignaux(force) {
  if (!map) return;
  let l = [];
  if (REG.signaux && map.getZoom() >= 9) {
    const b = map.getBounds(), ou = (b.getEast() - b.getWest()) * 0.3, ns = (b.getNorth() - b.getSouth()) * 0.3;
    l = actifs().filter(a => a.lng > b.getWest() - ou && a.lng < b.getEast() + ou && a.lat > b.getSouth() - ns && a.lat < b.getNorth() + ns).slice(-150);
  }
  const cle = l.map(x => x.id + ':' + x.type).join('|');
  if (!force && cle === SIGNAL.cle) return;
  SIGNAL.cle = cle;
  marquesSig.forEach(m => m.remove()); marquesSig = [];
  for (const x of l) {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'mk-acc mk-sig';
    el.style.background = SIGS[x.type].c; el.setAttribute('aria-label', 'Signalement : ' + SIGS[x.type].nom);
    el.innerHTML = svgSig(x.type);
    el.addEventListener('click', e => { e.stopPropagation(); ficheSignal(x.id); });
    marquesSig.push(new maplibregl.Marker({ element: el }).setLngLat([x.lng, x.lat]).addTo(map));
  }
}
/* un repère touché : « Toujours là ? » */
function ficheSignal(id) {
  const x = SIG.find(y => y.id === id); if (!x) return;
  $('mTitre').textContent = SIGS[x.type].nom;
  $('mTexte').textContent = 'Signalé ' + ilya(x.t) + (x.vu - x.t > 60000 ? ', confirmé ' + ilya(x.vu) : '') + (x.par === 'moi' ? ', par vous' : ', par un conducteur') + '. '
    + (x.sid ? 'Votre réponse aide tous les conducteurs.' : 'Il est gardé sur ce téléphone.');
  $('mActions').innerHTML = '<button type="button" class="bt vert" id="sgOui">Toujours là</button><button type="button" class="bt" id="sgNon">Plus là</button><button type="button" class="bt" id="mNon">Fermer</button>';
  $('modal').hidden = false;
  on('mNon', () => { $('modal').hidden = true; });
  on('sgOui', () => { $('modal').hidden = true; avisSignal(x.id, true); toast('Merci ! Signalement confirmé.'); });
  on('sgNon', () => { $('modal').hidden = true; avisSignal(x.id, false); toast('Merci ! Signalement retiré.'); });
}

/* la fenêtre « Que voyez-vous ? » : l'endroit est celui où l'on était en touchant le bouton (on roule pendant qu'on choisit) */
function ouvrirSignal() {
  if (!$('signal') || !$('sgGrille') || !$('sgTexte')) return;   /* page plus ancienne que ce script, encore en mémoire du navigateur */
  menuFond(false); fermerTrajet();
  const frais = !!moi && Date.now() - moi.t < 120000;
  SIGNAL.pos = G.actif && G.pt ? { lat: G.pt[1], lng: G.pt[0] } : frais ? { lat: moi.lat, lng: moi.lng } : null;
  if (G.actif && !SIGNAL.pos) { toast('Position GPS inconnue pour l’instant : réessayez dans un instant.'); return; }
  $('sgGrille').innerHTML = Object.keys(SIGS).map(k => '<button type="button" class="sg-b" data-sig="' + k + '"><span class="sg-r" style="background:' + SIGS[k].c + '">' + svgSig(k) + '</span>' + esc(SIGS[k].court) + '</button>').join('');
  $('sgTexte').textContent = (SIGNAL.pos ? 'À votre position. ' : 'Choisissez, puis touchez la carte à l’endroit de l’événement. ')
    + (SIGNAL.partage === true ? 'Partagé avec les autres conducteurs : seuls le type et l’endroit partent.' : 'Gardé sur ce téléphone : le partage entre conducteurs n’est pas encore en ligne.');
  $('sgGrille').querySelectorAll('[data-sig]').forEach(b => { b.onclick = () => choisirSignal(b.dataset.sig); });
  $('signal').hidden = false; SIGNAL.ouvert = true;
  clearTimeout(SIGNAL.fermeT);
  if (G.actif) { SIGNAL.fermeT = setTimeout(fermerSignal, 15000); if (moi) suivreCamera(moi); }   /* en roulant : elle se referme seule */
}
function fermerSignal() {
  clearTimeout(SIGNAL.fermeT);
  if (!SIGNAL.ouvert) return;
  $('signal').hidden = true; SIGNAL.ouvert = false;
  if (G.actif && moi) suivreCamera(moi);
}
function choisirSignal(type) {
  const pos = SIGNAL.pos;
  fermerSignal();
  if (!estSig(type)) return;
  if (pos) { ajouterSignal(type, pos); return; }
  S.retourPick = null;
  choisirSurCarte('Touchez la carte à l’endroit : ' + SIGS[type].nom.toLowerCase(), p => ajouterSignal(type, p));
}
function ajouterSignal(type, p) {
  if (!estSig(type) || !p || !okLatLng(+p.lat, +p.lng)) return;
  const n = Date.now(), lat = +(+p.lat).toFixed(6), lng = +(+p.lng).toFixed(6);
  /* le même type à moins de 60 m, encore actif : c'est une confirmation, pas un doublon */
  const meme = actifs().find(x => x.type === type && dist(x, { lat, lng }) < 60);
  if (meme) { avisSignal(meme.id, true); toast('Merci ! Signalement confirmé.'); return; }
  const x = { id: 'm' + n.toString(36) + Math.random().toString(36).slice(2, 8), sid: '', type, lat, lng, t: n, vu: n, par: 'moi', z: zoneFr(lat, lng), attente: false, local: false };
  SIG.push(x); garderSig(); dessinerSignaux(true); majAlertes();
  toast('Merci ! ' + SIGS[type].voix + '.');
  if (SIGNAL.serveur && x.z) envoyerSignal(x);
}

/* partage : seuls le carré, le type et l'endroit de l'événement partent */
async function posterSignal(chemin, corps) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(SIGNAL.serveur + chemin, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(corps), signal: ctl.signal, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' });
    let j = null; try { j = await r.json(); } catch (e) { /* réponse sans JSON */ }
    return { st: r.status, j };
  } finally { clearTimeout(t); }
}
async function envoyerSignal(x, silencieux) {
  const ici = () => SIG.find(y => y.id === x.id);
  try {
    const { st, j } = await posterSignal('/v1/signalement', { ville: x.z, type: x.type, lat: x.lat, lng: x.lng });
    const y = ici(); if (!y) return;
    if ((st === 200 || st === 201) && j && typeof j.id === 'string' && SID.test(j.id)) {
      SIG = SIG.filter(z => z === y || z.sid !== j.id);      /* un autre l'avait déjà signalé : un seul repère */
      y.sid = j.id; y.attente = false; SIGNAL.partage = true;
    } else if (st >= 400 && st < 500 && st !== 408 && st !== 429) {
      y.attente = false; y.local = true;                     /* refusé : il reste sur ce téléphone, sans nouvel essai */
      if (st === 400 && j && j.erreur && j.erreur.code === 'VILLE_INCONNUE') SIGNAL.partage = false;   /* le serveur n'accepte pas encore la France */
    } else y.attente = true;                                 /* serveur occupé ou pas encore prêt : nouvel essai plus tard */
  } catch (e) { const y = ici(); if (y) y.attente = true; }  /* pas de réseau : nouvel essai plus tard */
  garderSig(); if (!silencieux) dessinerSignaux(true);
}
/* ceux des autres conducteurs, autour de soi */
async function chargerSignaux(force) {
  const n = Date.now();
  if (!SIGNAL.serveur || !REG.signaux || SIGNAL.enCours || !map || document.visibilityState !== 'visible') return;
  const c = moi && n - moi.t < 600000 ? moi : map.getCenter();
  /* les carrés à moins de 20 km : un à quatre */
  const zs = [...new Set([[-0.18, -0.27], [-0.18, 0.27], [0.18, -0.27], [0.18, 0.27]].map(([a, b]) => zoneFr(c.lat + a, c.lng + b)).filter(Boolean))];
  if (!zs.length) return;
  const cle = zs.join(',');
  if (!force && n < SIGNAL.pause && (cle === SIGNAL.zones || SIGNAL.partage === false)) return;
  SIGNAL.enCours = true; SIGNAL.zones = cle;
  let ok = 0;
  try {
    /* ceux faits sans réseau repartent ; au premier qui ne passe pas, on s'arrête là jusqu'à la prochaine lecture */
    for (const x of SIG.filter(y => y.par === 'moi' && y.attente && !y.sid && !y.local && y.z)) { await envoyerSignal(x, true); if (x.attente) break; }
    for (const z of zs) {
      let j;
      try { j = await fetchJSON(SIGNAL.serveur + '/v1/signalements?ville=' + encodeURIComponent(z), null, 8000); }
      catch (e) { if (e && e.status === 400) { SIGNAL.partage = false; break; } continue; }
      const L = j && Array.isArray(j.signalements) ? j.signalements : null; if (!L) continue;
      ok++; SIGNAL.partage = true;
      const vus = new Set(), m = Date.now();
      for (const r of L.slice(0, 2000)) {
        if (!r || typeof r.id !== 'string' || !SID.test(r.id) || !estSig(r.type) || !okLatLng(+r.lat, +r.lng) || zoneFr(+r.lat, +r.lng) !== z) continue;
        vus.add(r.id); if (SIGNAL.masq[r.id]) continue;
        const t = Math.min(fini(+r.t) && +r.t > 0 ? +r.t : m, m), vu = Math.min(Math.max(fini(+r.vu) ? +r.vu : t, t), m), x = SIG.find(y => y.sid === r.id);
        if (x) { if (vu > x.vu) x.vu = vu; }
        else SIG.push({ id: 'p' + r.id, sid: r.id, type: r.type, lat: +(+r.lat).toFixed(6), lng: +(+r.lng).toFixed(6), t, vu, par: 'autre', z, attente: false, local: false });
      }
      /* absent de la liste du serveur : fini, ou retiré pour tous. Sauf le mien, envoyé ou confirmé il y a moins de 2 minutes :
         la liste reçue peut dater d'avant (le serveur et le navigateur la gardent 20 secondes) */
      SIG = SIG.filter(y => !(y.sid && y.z === z && !vus.has(y.sid) && !(y.par === 'moi' && m - y.vu < 120000)));
    }
  } finally {
    SIGNAL.enCours = false;
    /* prochaine lecture : dans 3 minutes ; 10 si le serveur n'a pas répondu ; 30 s'il n'accepte pas encore la France */
    SIGNAL.pause = Date.now() + (ok ? 170000 : SIGNAL.partage === false ? 1800000 : 600000);
  }
  garderSig(); dessinerSignaux(true); majAlertes();
}
/* « Toujours là ? » : la réponse met à jour ce téléphone et, s'il est partagé, le signalement de tous */
function avisSignal(id, encore) {
  const x = SIG.find(y => y.id === id); if (!x) return;
  if (encore) x.vu = Date.now();
  else { SIG = SIG.filter(y => y !== x); if (x.sid) { SIGNAL.masq[x.sid] = Date.now(); ecrire(CLE.sigm, SIGNAL.masq); } }
  garderSig(); dessinerSignaux(true); majAlertes();
  if (x.sid && x.z && SIGNAL.serveur) posterSignal('/v1/signalement/avis', { id: x.sid, ville: x.z, encore: !!encore }).catch(() => {});
}

/* pendant le guidage : les signalements posés sur le trajet (à 45 m au plus de la ligne), annoncés quand on approche */
function majAlertes() {
  G.alertes = [];
  if (G.actif && G.route && REG.signaux) {
    for (const x of actifs()) {
      const pr = projeter(G.route, { lat: x.lat, lng: x.lng, vit: null, cap: null }, 0);
      if (pr.d <= 45) G.alertes.push({ id: x.id, type: x.type, s: pr.s });
    }
    G.alertes.sort((a, b) => a.s - b.s);
  }
  majAlerte();
}
const voixLibre = () => { try { return !speechSynthesis.speaking && !speechSynthesis.pending; } catch (e) { return true; } };
function majAlerte() {
  const el = $('gAlerte'); if (!el) return;
  const a = G.actif && !G.arrive && !G.hors && Array.isArray(G.alertes) ? G.alertes.find(x => x.s > G.s + 15) : null;
  const d = a ? a.s - G.s : Infinity;
  if (!a || d > 1000) { el.hidden = true; el.dataset.id = ''; return; }
  const T = SIGS[a.type];
  if (el.dataset.id !== a.id) { el.innerHTML = '<span class="sg-r" style="background:' + T.c + '">' + svgSig(a.type) + '</span><span id="gAlerteT"></span>'; el.dataset.id = a.id; }
  $('gAlerteT').textContent = T.court + ' · ' + fmtD(d);
  el.setAttribute('aria-label', T.nom + ' dans ' + fmtD(d));
  el.hidden = false;
  /* la voix, une fois, à moins de 700 m, sans couper une consigne de direction en cours */
  if (!G.sigDits.has(a.id) && d <= 700 && d > 60 && voixLibre()) { G.sigDits.add(a.id); parler(T.voix + ' dans ' + distanceVoix(d) + '.'); }
}
on('gSignal', ouvrirSignal); on('fabSignal', ouvrirSignal); on('sgFermer', fermerSignal);
on('gAlerte', () => { const id = $('gAlerte').dataset.id; if (id) ficheSignal(id); });
/* chaque minute : les signalements trop vieux s'effacent, ceux des autres sont relus (toutes les 3 minutes au plus) */
setInterval(() => { if (document.visibilityState !== 'visible') return; dessinerSignaux(); if (G.actif) majAlertes(); chargerSignaux(false); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') chargerSignaux(false); });

/* ---------- paramètres ---------- */
function ouvrirParam() { rendreParam(); $('param').hidden = false; }
function rendreParam() {
  const seg = (id, val, opts) => '<div class="segs" role="group" id="' + id + '">' + opts.map(([k, n]) => '<button type="button" data-v="' + k + '" aria-pressed="' + (val === k) + '">' + n + '</button>').join('') + '</div>';
  const inter = (id, val) => '<button type="button" class="inter" role="switch" id="' + id + '" aria-checked="' + val + '"></button>';
  const e = enregistres(), n = accesTous().length;
  const enr = (k, nom) => '<div class="r-ligne"><span>' + nom + '<small>' + esc(e[k] ? e[k].titre + (e[k].sous ? ', ' + e[k].sous : '') : 'Pas encore enregistré') + '</small></span><span style="display:flex;gap:6px"><button type="button" class="bt" data-chg="' + k + '" style="min-height:40px;width:auto">Changer</button>' + (e[k] ? '<button type="button" class="bt rouge carre" data-ret="' + k + '" aria-label="Retirer" style="min-height:40px">' + ic('fermer') + '</button>' : '') + '</span></div>';
  $('pCorps').innerHTML = '<h3>Itinéraire</h3>'
    + '<div class="reglage"><div class="r-ligne">Moyen de transport</div>' + seg('sMode', REG.mode, [['voiture', 'Voiture'], ['pieton', 'À pied']]) + '</div>'
    + '<div class="reglage"><div class="r-ligne"><span>Guidage vocal<small>' + (VOIX.ok ? 'Les annonces en français' : 'Pas de voix sur ce navigateur') + '</small></span>' + inter('sVoix', REG.voix) + '</div></div>'
    + '<h3>Carte</h3>'
    + '<div class="reglage"><div class="r-ligne">Fond de carte</div>' + seg('sFond', REG.fond, [['plan', 'Plan'], ['ign', 'Plan IGN'], ['photo', 'Photo']]) + '</div>'
    + '<div class="reglage"><div class="r-ligne"><span>Thème<small>Auto : clair le jour, sombre la nuit</small></span></div>' + seg('sTheme', REG.theme, [['auto', 'Auto'], ['jour', 'Jour'], ['nuit', 'Nuit']]) + '</div>'
    + '<div class="reglage"><div class="r-ligne"><span>Montrer le dernier mètre<small>Les accès enregistrés, à partir du zoom de la rue</small></span>' + inter('sAcc', REG.acces) + '</div></div>'
    + '<div class="reglage"><div class="r-ligne"><span>Signalements de la route<small>Embouteillage, police, accident… : sur la carte et annoncés pendant le guidage</small></span>' + inter('sSig', REG.signaux) + '</div></div>'
    + '<h3>Adresses enregistrées</h3><div class="reglage">' + enr('domicile', 'Domicile') + enr('travail', 'Travail') + '<div class="r-ligne"><span>Favoris<small>' + e.favoris.length + ' adresse' + (e.favoris.length > 1 ? 's' : '') + '</small></span></div></div>'
    + '<h3>Mes données</h3><div class="reglage">'
    + '<div class="r-ligne"><span>Mes accès<small>' + n + ' enregistré' + (n > 1 ? 's' : '') + ' sur ce téléphone</small></span></div>'
    + '<button type="button" class="bt" id="dExp">' + ic('copier') + 'Copier mes accès (sauvegarde)</button>'
    + '<label class="f-l" for="dImp" style="margin:4px 0 0">Importer des accès <small>(collez une sauvegarde)</small></label><textarea class="champ-txt" id="dImp" spellcheck="false" autocomplete="off" placeholder="{&quot;format&quot;:&quot;itina-geo-france-acces&quot;,…}"></textarea>'
    + '<button type="button" class="bt" id="dImpOk">Importer</button><p class="f-err" id="dErr" role="alert"></p>'
    + '<button type="button" class="bt rouge" id="dSup">' + ic('poubelle') + 'Tout effacer sur ce téléphone</button></div>'
    + '<h3>À propos</h3><div class="apropos">'
    + '<p><b style="color:var(--fg)">Itina Geo France</b>, l’édition française d’Itina Geo, la carte de navigation d’Itina (Aïssam Tech).</p>'
    + '<ul><li>Adresses : <a href="https://adresse.data.gouv.fr" target="_blank" rel="noopener">Base Adresse Nationale</a>, par le service de géocodage de la Géoplateforme (IGN), licence ouverte Etalab.</li>'
    + '<li>Itinéraires : calcul d’itinéraire de la Géoplateforme (IGN, BD TOPO). En secours, pour la voiture : serveur de démonstration <a href="https://project-osrm.org" target="_blank" rel="noopener">OSRM</a> (données OpenStreetMap). Voies à prendre : même serveur, qui reçoit des points du trajet, jamais le départ ni l’arrivée.</li>'
    + '<li>Cartes : ' + ATTR_OFM + ' ; Plan IGN et photographies aériennes © IGN.</li></ul>'
    + '<p><b style="color:var(--fg)">Vos données.</b> Vos recherches, positions et trajets partent vers ces services pour être calculés. Rien n’est envoyé à Itina, sauf vos signalements de la route : le type et l’endroit de l’événement, sans nom, sans compte et sans identifiant du téléphone, pour que les autres conducteurs les voient. Vos accès, adresses enregistrées et récents restent sur ce téléphone. Aucun code d’accès ni numéro de téléphone n’est enregistré. « Partager mon heure d’arrivée » écrit un message sur ce téléphone (la destination et l’heure d’arrivée, jamais votre position ni le code du client) et le remet à l’application que vous choisissez.</p>'
    + '<p><a href="../index.html">Itina Geo · Guinée</a></p></div>';
  const segs = (id, f) => $(id).querySelectorAll('button').forEach(b => { b.onclick = () => { f(b.dataset.v); rendreParam(); }; });
  segs('sMode', v => { REG.mode = v; S.mode = null; sauverReg(); });
  segs('sFond', v => { REG.fond = v; sauverReg(); appliquerFond(); });
  segs('sTheme', v => { REG.theme = v; sauverReg(); nuitPeinte = nuitActive(); appliquerTheme(); appliquerPalette(); });
  on('sVoix', () => { REG.voix = !REG.voix; sauverReg(); rendreParam(); });
  on('sAcc', () => { REG.acces = !REG.acces; sauverReg(); majMarquesAcces(); rendreParam(); });
  on('sSig', () => { REG.signaux = !REG.signaux; sauverReg(); dessinerSignaux(true); majAlertes(); if (REG.signaux) chargerSignaux(true); rendreParam(); });
  $('pCorps').querySelectorAll('[data-chg]').forEach(b => { b.onclick = () => { $('param').hidden = true; ouvrirRecherche(b.dataset.chg); }; });
  $('pCorps').querySelectorAll('[data-ret]').forEach(b => { b.onclick = () => { const e2 = enregistres(); e2[b.dataset.ret] = null; sauverEnr(e2); rendreParam(); if (S.vue === 'accueil') vueAccueil(); }; });
  on('dExp', () => copier(JSON.stringify({ format: 'itina-geo-france-acces', version: 1, acces: accesTous() }), 'Accès copiés : collez-les dans Itina Geo France sur l’autre téléphone (Paramètres › Importer).'));
  on('dImpOk', () => {
    const err = m => { $('dErr').textContent = m; };
    let j; try { j = JSON.parse($('dImp').value); } catch (e) { return err('Ce texte n’est pas une sauvegarde d’accès.'); }
    if (!j || j.format !== 'itina-geo-france-acces' || !Array.isArray(j.acces)) return err('Ce texte n’est pas une sauvegarde d’accès.');
    const tous = accesTous(), ids = new Set(tous.map(a => a.id));
    let ajout = 0, refus = 0;
    for (const x of j.acces.slice(0, 2000)) { const a = accesValide(x); if (!a) { refus++; continue; } if (ids.has(a.id)) continue; tous.push(a); ids.add(a.id); ajout++; }
    if (!sauverAcces(tous)) return err('Mémoire du téléphone pleine ou bloquée.');
    $('dImp').value = ''; majMarquesAcces(); rendreParam();
    toast(ajout + ' accès importé' + (ajout > 1 ? 's' : '') + (refus ? ' · ' + refus + ' refusé' + (refus > 1 ? 's' : '') + ' (invalides, ou avec un code ou un numéro)' : ''), 5000);
  });
  on('dSup', () => confirmer('Tout effacer ?', 'Vos accès, adresses enregistrées, récents, signalements et réglages seront effacés de ce téléphone.', 'Tout effacer', () => {
    Object.values(CLE).forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* rien */ } });
    SIG = []; SIGNAL.masq = {}; dessinerSignaux(true);
    toast('Tout est effacé'); majMarquesAcces(); rendreParam(); vueAccueil();
  }));
}
$('btnParam').onclick = ouvrirParam;
$('pRetour').onclick = () => { $('param').hidden = true; if (S.vue === 'accueil') vueAccueil(); };

/* ---------- touches, liens, bienvenue ---------- */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('modal').hidden) $('modal').hidden = true;
  else if (SIGNAL.ouvert) fermerSignal();
  else if (TRAJET.ouvert) fermerTrajet();
  else if (!$('recherche').hidden) fermerRecherche();
  else if (!$('pAcces').hidden) $('pAcces').hidden = true;
  else if (!$('param').hidden) $('param').hidden = true;
  else if (PICK) { const r = S.retourPick; finPick(); if (r) r(); }
  else if (!$('menuFond').hidden) menuFond(false);
});
/* lien d'une adresse : …/france/#@48.856600,2.352200 */
function lienOuvert() {
  const m = location.hash.match(/^#@?(-?\d{1,2}\.\d{2,8}),(-?\d{1,3}\.\d{2,8})$/);
  if (!m) return;
  const lat = +m[1], lng = +m[2];
  if (!okLatLng(lat, lng)) return;
  history.replaceState(null, '', location.pathname + location.search);
  map.jumpTo({ center: [lng, lat], zoom: 17 });
  pointCarte(lat, lng);
}
window.addEventListener('hashchange', () => { if (stylePret) lienOuvert(); });
function bienvenue() {
  if (lire(CLE.bv, 0)) return;
  const b = $('bienvenue');
  b.innerHTML = '<svg class="fond" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="M-20 520 420 430M120 -20 170 820M300 -20 340 820M-20 250 420 200" stroke="#174d34" stroke-width="26" stroke-linecap="round" fill="none"/><path d="M140 820 158 470 330 437 318 250" stroke="#fcd116" stroke-width="7" stroke-dasharray="16 14" fill="none" stroke-linecap="round"/><circle cx="318" cy="240" r="16" fill="#ce1126" stroke="#fff" stroke-width="5"/></svg>'
    + '<div><span class="bv-nom">Itina Geo · France</span><h1 id="bvT">La bonne adresse, jusqu’à la bonne porte</h1>'
    + '<p>Les adresses officielles de la Base Adresse Nationale, les itinéraires de l’IGN avec le guidage vocal.</p>'
    + '<p>Et le dernier mètre : notez l’entrée exacte, le bon bâtiment, l’endroit où s’arrêter. Vos données restent sur ce téléphone.</p>'
    + '<button type="button" id="bvGo">Commencer</button></div>';
  b.hidden = false;
  on('bvGo', () => { ecrire(CLE.bv, 1); b.hidden = true; });
}

vueAccueil();
bienvenue();
})();
