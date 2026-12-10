/* Conakry Adresses : guidage pas à pas sur la carte du plan d'adressage, sans Google Maps.
   - Le moteur suit la position GPS le long de l'itinéraire, donne la prochaine manœuvre, prépare les annonces
     vocales, recalcule l'itinéraire quand on s'en écarte, repère l'arrivée et le côté de la porte.
   - L'écran montre la carte plein écran, orientée dans le sens de la marche, avec le bandeau de la manœuvre,
     le temps restant et l'heure d'arrivée.
   Le guidage n'utilise pas internet : les rues viennent du référentiel déjà chargé. Avec { fond: true }, un fond de carte
   OpenFreeMap (eau, verdure, grandes routes) se pose dessous quand le réseau le permet ; sans lui, le guidage marche pareil.
   Utilisation :  GuidageConakry.ouvrir(conteneur, referentiel, adresse, { mode: 'moto' })
   Dans une appli, la position peut venir du GPS du téléphone : { positions: 'externe' }, puis guidage.position({ lat, lng, … }).
   Comme sur Google Maps et Waze :
   - guidage en direct (par défaut) : il suit le GPS ; si l'on est loin de la ville, il attend la personne et démarre tout seul
     quand elle arrive (jamais de faux guidage « à 4 690 km ») ;
   - aperçu du trajet ({ vue: 'apercu' }) : étape par étape, sans position simulée ;
   - { demonstration: true } (facultatif, désactivé par défaut) : « Démonstration », qui joue le trajet avec une position simulée.
   Comme sur Waze (options facultatives) :
   - { signalements: [{ id, type, lat, lng }] } : embouteillage, accident, police, travaux, route inondée ou coupée, danger ;
     ceux qui sont sur l'itinéraire sont montrés et annoncés à l'approche (« Accident signalé dans 300 mètres ») ;
   - { eviter: [{ lat, lng, r, facteur }] } : zones que le recalcul évite (voir referentiel.itineraire) ;
   - { surSignalement(type, position) } : bouton jaune pour signaler pendant la conduite ;
     { surAvis(id, toujoursLa) } : « Toujours là ? » à l'approche d'un signalement ;
   - { surPartage({ arrivee, duree, distance, destination }) } : « Partager l'arrivée » ;
   - { theme: 'clair' | 'sombre' } (sinon d'après le téléphone).
   Écran de guidage (options facultatives) :
   - { ville: 'Conakry' } : sous le nom de la rue où l'on roule, la commune et la ville (« Kaloum, Conakry ») ;
   - { lieux: [{ nom, lat, lng, cat }], categories: { cat: { couleur, ic } } } : les lieux (pharmacies, écoles…) en pastilles nettes ;
   - { enregistres: [{ type: 'domicile' | 'travail' | 'favori', nom, lat, lng }] } : les lieux enregistrés, plus visibles que le reste.
   L'écran montre aussi la manœuvre d'après avec sa distance, la liste de toutes les étapes (toucher le bandeau),
   l'heure d'arrivée avec « Fin du trajet », et le trajet en couleur là où des conducteurs signalent un bouchon ou un accident. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GuidageConakry = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const RAD = Math.PI / 180;
const SCRIPT = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : null;

/* ---------- outils ---------- */
const plan = lat0 => { const kx = 111320 * Math.cos(lat0 * RAD), ky = 110574; return p => ({ x: p.lng * kx, y: p.lat * ky }); };
const capDe = (dx, dy) => (Math.atan2(dx, dy) / RAD + 360) % 360;          /* 0 = nord, 90 = est */
const ecartCap = (a, b) => { let d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
const POINTS = ['le nord', 'le nord-est', 'l\'est', 'le sud-est', 'le sud', 'le sud-ouest', 'l\'ouest', 'le nord-ouest'];
const versCap = c => POINTS[Math.round(((c % 360) + 360) % 360 / 45) % 8];
const minuscule = t => t ? t[0].toLowerCase() + t.slice(1) : t;
const nombre = (x, d) => (d ? x.toFixed(d) : String(Math.round(x))).replace('.', ',');
function distanceTexte(m) {
  if (m < 1000) return (m < 100 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50) + ' m';
  return nombre(Math.round(m / 100) / 10, m < 10000 ? 1 : 0) + ' km';
}
function distanceVoix(m) {
  if (m >= 950) { const k = Math.round(m / 100) / 10; return nombre(k, k % 1 ? 1 : 0) + (k >= 2 ? ' kilomètres' : ' kilomètre'); }
  const r = m < 100 ? Math.max(10, Math.round(m / 10) * 10) : m < 300 ? Math.round(m / 50) * 50 : Math.round(m / 100) * 100;
  return r + ' mètres';
}
function dureeTexte(s) {
  if (s < 90) return '1 min';
  /* minutes arrondies d'abord : 1 h 59 min 40 s donne « 2 h 00 », jamais « 1 h 60 » (ni « 60 min ») */
  const m = Math.round(s / 60);
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0');
}
/* « Tournez à droite sur Rue X » → « Tournez à droite » */
const verbeDe = e => e.nom && e.instruction.endsWith(' sur ' + e.nom) ? e.instruction.slice(0, -(e.nom.length + 5)) : e.instruction;

/* adresse de la bibliothèque (ou simple point) → destination du guidage ; on vise la rue devant la porte */
function destination(a) {
  if (!a) return null;
  const pos = a.position || a.Position;
  if (pos) {
    const rue = a.pointRue || a.PointRue || pos;
    return { lat: +rue.lat, lng: +rue.lng, titre: a.ligne1 || a.Ligne1 || '', sousTitre: a.ligne2 || a.Ligne2 || '', porte: { lat: +pos.lat, lng: +pos.lng } };
  }
  return { lat: +a.lat, lng: +a.lng, titre: a.titre || '', sousTitre: a.sousTitre || '', porte: a.porte || null };
}

/* ---------- itinéraire prêt pour le suivi : points en mètres, distances cumulées, début de chaque étape ---------- */
function preparer(it) {
  const xy = plan(it.ligne[0][0]);
  const pts = it.ligne.map(q => { const p = { lat: q[0], lng: q[1] }; return Object.assign(p, xy(p)); });
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const etapes = []; let j = 0;
  for (const e of it.etapes) {
    const q = xy(e.position); let best = j, bd = Infinity;
    for (let i = j; i < pts.length; i++) { const d = Math.hypot(pts[i].x - q.x, pts[i].y - q.y); if (d < bd) { bd = d; best = i; } if (d < 0.5) break; }
    j = best; etapes.push(Object.assign({}, e, { debut: cum[best], verbe: verbeDe(e) }));
  }
  return { it, xy, pts, cum, total: cum[cum.length - 1], etapes };
}
/* premier point dont la distance cumulée atteint s */
function indice(P, s) { let lo = 1, hi = P.cum.length - 1; if (s <= 0) return 1; while (lo < hi) { const m = (lo + hi) >> 1; if (P.cum[m] < s) lo = m + 1; else hi = m; } return lo; }
/* point de l'itinéraire le plus proche de p, sur les tronçons [de, a[ */
function projeter(P, p, de, a) {
  let b = null;
  for (let i = Math.max(1, de); i < Math.min(P.pts.length, a); i++) {
    const A = P.pts[i - 1], B = P.pts[i], vx = B.x - A.x, vy = B.y - A.y, L2 = vx * vx + vy * vy;
    let t = L2 ? ((p.x - A.x) * vx + (p.y - A.y) * vy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(p.x - (A.x + t * vx), p.y - (A.y + t * vy));
    if (!b || d < b.d - 0.01) b = { i, t, d, s: P.cum[i - 1] + t * Math.sqrt(L2), lat: A.lat + t * (B.lat - A.lat), lng: A.lng + t * (B.lng - A.lng), cap: L2 ? capDe(vx, vy) : null };
  }
  return b;
}
/* point de l'itinéraire à la distance s du départ */
function pointA(P, s) {
  const i = indice(P, s), A = P.pts[i - 1], B = P.pts[i], L = P.cum[i] - P.cum[i - 1], t = L ? Math.max(0, Math.min(1, (s - P.cum[i - 1]) / L)) : 0;
  return { x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) };
}

/* point (lat, lng) et cap de l'itinéraire à la distance s du départ */
function pointLL(P, s) {
  s = Math.max(0, Math.min(P.total, s));
  const i = indice(P, s), A = P.pts[i - 1], B = P.pts[i], L = P.cum[i] - P.cum[i - 1], t = L ? Math.max(0, Math.min(1, (s - P.cum[i - 1]) / L)) : 0;
  const s0 = Math.max(0, Math.min(s, P.total - 12)), a = pointA(P, s0), b = pointA(P, Math.min(P.total, s0 + 12));
  const cap = Math.hypot(b.x - a.x, b.y - a.y) > 1 ? capDe(b.x - a.x, b.y - a.y) : L ? capDe(B.x - A.x, B.y - A.y) : null;
  return { lat: A.lat + t * (B.lat - A.lat), lng: A.lng + t * (B.lng - A.lng), cap };
}
/* distance en kilomètres sur la Terre (pour « vous êtes à 4 690 km de Conakry ») */
function km(a, b) {
  const dLat = (b.lat - a.lat) * RAD, dLng = (b.lng - a.lng) * RAD;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}
/* mètres entre un point et le plan de la ville (0 dans le plan) */
function horsPlan(ref, p) {
  const b = ref && ref.bbox; if (!b) return 0;
  return km(p, { lat: Math.max(b[1], Math.min(b[3], p.lat)), lng: Math.max(b[0], Math.min(b[2], p.lng)) }) * 1000;
}
/* sans itinéraire connu (appli ouverte loin de la ville) : un trajet de démonstration depuis une rue proche de la destination */
function departDemo(ref, dest, mode) {
  if (!ref || !dest || !ref.adresse || !ref.itineraire) return null;
  const kx = 111320 * Math.cos(dest.lat * RAD);
  for (const r of [1500, 900, 2500]) for (const c of [0, 90, 180, 270, 45, 135, 225, 315]) {
    const a = ref.adresse(dest.lat + r * Math.cos(c * RAD) / 110574, dest.lng + r * Math.sin(c * RAD) / kx);
    if (!a || a.precision !== 'porte') continue;
    const de = a.pointRue || a.position, it = ref.itineraire({ lat: de.lat, lng: de.lng }, { lat: dest.lat, lng: dest.lng }, { mode: mode || 'voiture' });
    if (it && it.ligne && it.ligne.length > 1 && it.distance >= 400 && it.distance <= 6000) return it;
  }
  return null;
}

/* ---------- signalements de la route (comme sur Waze) : nom, phrase de la voix, couleur, icône 24 × 24 ---------- */
const SIGNALEMENTS = {
  bouchon: { nom: 'Embouteillage', voix: 'Embouteillage signalé', c: '#f97316', ic: '<path d="M6 17V12l1.5-4h9l1.5 4v5M6 17h12M6 17v2M18 17v2M8.5 14h.01M15.5 14h.01M3 9h2M19 9h2"/>' },
  accident: { nom: 'Accident', voix: 'Accident signalé', c: '#e5383b', ic: '<path d="M5 17V12l1.5-4h7M5 17h9M5 17v2M17 4l1 3 3 .5-2 2 .5 3-2.5-1.5L14.5 12l.5-3-2-2 3-.5z"/>' },
  police: { nom: 'Contrôle de police', voix: 'Contrôle de police signalé', c: '#2563eb', ic: '<path d="M12 3 4 6v5c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6z"/><path d="M9 12l2 2 4-4"/>' },
  travaux: { nom: 'Travaux', voix: 'Travaux signalés', c: '#f59e0b', ic: '<path d="M10 4h4l4 16H6z"/><path d="M8.5 10h7M7.5 15h9M4 20h16"/>' },
  inondation: { nom: 'Route inondée', voix: 'Route inondée signalée', c: '#0891b2', ic: '<path d="M3 15c2 0 2-1.5 4.5-1.5S9.5 15 12 15s2.5-1.5 4.5-1.5S19 15 21 15M3 19c2 0 2-1.5 4.5-1.5S9.5 19 12 19s2.5-1.5 4.5-1.5S19 19 21 19M12 3s4 4.5 4 7a4 4 0 0 1-8 0c0-2.5 4-7 4-7z"/>' },
  coupee: { nom: 'Route coupée', voix: 'Route coupée signalée', c: '#b91c1c', ic: '<circle cx="12" cy="12" r="9"/><path d="M7 12h10"/>' },
  danger: { nom: 'Danger sur la route', voix: 'Danger signalé', c: '#ca8a04', ic: '<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17v.5"/>' }
};

/* signalements qui ferment le passage (les itinéraires les contournent) */
const FERMETURES = { coupee: true, inondation: true };

/* ---------- moteur ---------- */
class Moteur {
  /* ref : référentiel chargé ; dest : adresse de la bibliothèque ou { lat, lng, titre } ;
     opts : { mode: 'voiture' | 'moto' | 'pied', itineraire: trajet déjà calculé (facultatif) } */
  constructor(ref, dest, opts) {
    opts = opts || {};
    this.ref = ref; this.mode = opts.mode || 'voiture'; this.dest = destination(dest);
    this.P = opts.itineraire && opts.itineraire.ligne && opts.itineraire.ligne.length > 1 ? preparer(opts.itineraire) : null;
    this.s = 0; this.nHors = 0; this.horsDepuis = 0; this.tCalcul = -1e12; this.dit = new Set(); this.fini = false;
    this.premier = true; this.cap = null; this.nContre = 0; this.tContre = -1e12; this.dernier = null; this.ecartDepart = 0;
    this.eviter = Array.isArray(opts.eviter) && opts.eviter.length ? opts.eviter : null;
    /* réseau national : on part d'une petite rue, on va vers un village loin des grandes routes (rayons d'accroche élargis) */
    this.rayon = +opts.rayon || 0; this.rayonArrivee = +opts.rayonArrivee || 0; this.repliSens = !!opts.repliSens;
    /* étape d'un trajet en plusieurs parties (les rues de la ville de départ, avant la route) : sa fin n'est pas la destination */
    this.etape = !!opts.etape;
    this.annoncerSig = opts.annoncerSignalements !== false; this.ditSig = new Set(); this.signalements(opts.signalements);
  }
  /* signalements connus [{ id, type, lat, lng }] : ceux de l'itinéraire sont montrés et annoncés à l'approche */
  signalements(l) {
    this.sig = (Array.isArray(l) ? l : []).filter(g => g && SIGNALEMENTS[g.type] && isFinite(g.lat) && isFinite(g.lng)).slice(0, 300)
      .map(g => ({ id: g.id != null ? String(g.id) : g.type + ':' + (+g.lat).toFixed(5) + ',' + (+g.lng).toFixed(5), type: g.type, lat: +g.lat, lng: +g.lng }));
    this._sigP = null; return this.sig;
  }
  /* signalements à moins de 40 m de l'itinéraire P, avec leur distance depuis le départ (calculés une fois par itinéraire).
     Route coupée ou inondée : l'itinéraire ne la franchit jamais ; elle n'est « sur le trajet » que s'il passe tout près
     (12 m : départ ou arrivée juste avant la coupure), pas quand il la contourne par une rue voisine. */
  _sigSur(P) {
    if (!P) return [];
    if (this._sigP && this._sigP.P === P) return this._sigP.l;
    const l = [];
    for (const g of this.sig) { const pr = projeter(P, P.xy(g), 1, P.pts.length); if (pr && pr.d <= (FERMETURES[g.type] ? 12 : 40)) l.push({ g, s: pr.s }); }
    l.sort((a, b) => a.s - b.s); this._sigP = { P, l }; return l;
  }
  _calculer(pos, t) {
    this.tCalcul = t;
    const o = { mode: this.mode }; if (this.eviter) o.eviter = this.eviter; if (this.rayon) o.rayon = this.rayon; if (this.rayonArrivee) o.rayonArrivee = this.rayonArrivee; if (this.repliSens) o.repliSens = true;
    const it = this.ref.itineraire({ lat: pos.lat, lng: pos.lng }, { lat: this.dest.lat, lng: this.dest.lng }, o);
    if (!it || !it.ligne || it.ligne.length < 2) return false;
    this.P = preparer(it); this.s = 0; this.nHors = 0; this.horsDepuis = 0; this.nContre = 0;
    /* distance entre la position et la rue de départ (cour, parking…) : pas encore « hors de l'itinéraire » */
    const d0 = projeter(this.P, this.P.xy(pos), 1, Math.min(this.P.pts.length, 8)); this.ecartDepart = d0 ? d0.d : 0;
    return true;
  }
  /* point de l'itinéraire où l'on se trouve : d'abord près de la dernière position, sinon plus loin (raccourci) */
  _suivre(P, p, v, seuil) {
    let pr = projeter(P, p, indice(P, this.s - 40), indice(P, this.s + 300 + (v || 0) * 4) + 1);
    if (!pr || pr.d > seuil) { const g = projeter(P, p, 1, P.pts.length); if (g && g.d <= seuil && g.s > this.s) pr = g; else if (!pr || (g && g.d < pr.d)) pr = pr || g; }
    return pr;
  }
  /* côté de la porte, dans le sens d'arrivée */
  cote() {
    const P = this.P, d = this.dest && this.dest.porte; if (!P || !d) return null;
    const B = P.pts[P.pts.length - 1], A = pointA(P, Math.max(0, P.total - 15)), D = P.xy(d);
    const vx = B.x - A.x, vy = B.y - A.y, wx = D.x - B.x, wy = D.y - B.y;
    if (Math.hypot(wx, wy) < 2.5 || Math.hypot(vx, vy) < 1) return null;
    return vx * wy - vy * wx > 0 ? 'gauche' : 'droite';
  }
  /* sans chemin sur le plan : distance et direction à vol d'oiseau */
  _direct(pos, annonces) {
    const xy = plan(pos.lat), a = xy(pos), b = xy(this.dest), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), c = capDe(dx, dy);
    if (pos.vitesse > 2 && pos.cap != null) this.cap = pos.cap;
    if (!this.dit.has('sans')) { this.dit.add('sans'); annonces.push({ texte: 'Aucun chemin trouvé sur le plan. La destination est à ' + distanceVoix(d) + ', vers ' + versCap(c) + '.', prio: 2 }); }
    return this.dernier = { etat: 'sans-chemin', bandeau: { icone: 'direct', distance: d, verbe: 'Pas de chemin sur le plan', nom: 'Destination vers ' + versCap(c), capDirect: c },
      suite: null, restant: { distance: d, duree: null }, position: { lat: pos.lat, lng: pos.lng }, cap: this.cap, ligne: [[pos.lng, pos.lat], [this.dest.lng, this.dest.lat]],
      annonces, cote: null, imprecis: pos.precision > 100, vitesse: pos.vitesse == null || !isFinite(pos.vitesse) ? null : pos.vitesse, rue: null, alerte: null };
  }
  /* nouvelle position : { lat, lng, precision (m), cap (degrés), vitesse (m/s), t (ms) } → état du guidage */
  maj(pos) {
    if (!pos || !isFinite(pos.lat) || !isFinite(pos.lng)) return this.dernier;
    if (this.fini) return this.dernier;
    const t = pos.t || Date.now(), acc = pos.precision == null || !isFinite(pos.precision) ? 15 : pos.precision;
    const v = pos.vitesse == null || !isFinite(pos.vitesse) ? null : pos.vitesse, capGps = pos.cap == null || !isFinite(pos.cap) ? null : pos.cap;
    const annonces = [], pied = this.mode === 'pied';
    /* 1. itinéraire : calculé à la première position, recalculé quand on s'en écarte */
    let recalcul = false;
    if (!this.P) {
      if (t - this.tCalcul < 8000) return this._direct(pos, annonces);
      if (!this._calculer(pos, t)) return this._direct(pos, annonces);
      recalcul = this.dit.has('start') || this.dit.has('sans');
    }
    let P = this.P, p = P.xy(pos);
    const seuil = (pied ? 25 : 35) + Math.min(acc, 50) * 0.5;
    let pr = this._suivre(P, p, v, seuil);
    /* hors de l'itinéraire ? (au départ, on peut être loin de la rue : cour, parking) */
    const dehors = q => !(q && (q.d <= seuil || (q.s < 30 && q.d <= this.ecartDepart + 25)));
    if (acc <= 100 && dehors(pr)) {
      if (!this.horsDepuis) this.horsDepuis = t;
      this.nHors++;
      const loin = pr ? pr.d : Infinity;
      if (((this.nHors >= 2 && t - this.horsDepuis >= 2500) || loin > 150 || (this.premier && loin > 60)) && t - this.tCalcul >= 4000) {
        const avant = this.P;
        if (this._calculer(pos, t)) { P = this.P; p = P.xy(pos); pr = this._suivre(P, p, v, seuil); recalcul = true; }
        else this.P = avant;
      }
    } else if (!dehors(pr)) { this.nHors = 0; this.horsDepuis = 0; }
    this.premier = false;
    const surRoute = !dehors(pr);
    /* loin de l'itinéraire et aucun nouveau chemin (pas de rue du plan à proximité) : rejoindre l'itinéraire */
    if (!surRoute && pr && pr.d > 150 && !recalcul) {
      const c = capDe(P.xy(pr).x - p.x, P.xy(pr).y - p.y);
      if (!this.dit.has('rejoindre') || t - (this.tRejoindre || 0) > 60000) { this.dit.add('rejoindre'); this.dit.add('start'); this.tRejoindre = t; annonces.push({ texte: 'Rejoignez l\'itinéraire, à ' + distanceVoix(pr.d) + ' vers ' + versCap(c) + '.', prio: 2 }); }
      if (capGps != null && v != null && v > 2) this.cap = capGps;
      const resteR = Math.max(0, P.total - this.s);
      return this.dernier = { etat: 'hors-route', bandeau: { icone: 'direct', distance: pr.d, verbe: 'Rejoignez l\'itinéraire', nom: 'vers ' + versCap(c), capDirect: c }, suite: null,
        restant: { distance: resteR + pr.d, duree: (P.total ? Math.round(P.it.duree * resteR / P.total) : 0) + Math.round(pr.d / (pied ? 1.3 : 6)) }, position: { lat: pos.lat, lng: pos.lng }, gps: { lat: pos.lat, lng: pos.lng, precision: acc }, cap: this.cap,
        ligne: [[pos.lng, pos.lat]].concat(P.pts.slice(pr.i - 1).map(q => [q.lng, q.lat])), annonces, cote: null, ecart: Math.round(pr.d), imprecis: acc > 100, vitesse: v, rue: null, alerte: null };
    }
    if (surRoute && (pr.s >= this.s || this.s - pr.s > 12)) this.s = pr.s;        /* petits reculs du GPS ignorés */
    const s = this.s, reste = Math.max(0, P.total - s), E = P.etapes;
    /* on remonte l'itinéraire à contresens */
    if (surRoute && v != null && v > 3 && capGps != null && pr.cap != null && Math.abs(ecartCap(capGps, pr.cap)) > 130) this.nContre++; else this.nContre = 0;
    /* 2. prochaine manœuvre */
    let k = 1; while (k < E.length && E[k].debut <= s + 3) k++;
    const prochaine = k < E.length ? E[k] : null, D = prochaine ? prochaine.debut - s : reste;
    const B = P.pts[P.pts.length - 1], dFin = Math.hypot(p.x - B.x, p.y - B.y);
    /* trajet sans étape (départ et arrivée au même endroit) : on est déjà à destination */
    const arrive = !E.length || (acc <= 60 && (reste <= (pied ? 10 : 18) || (dFin <= 15 && reste <= 60)));
    const cote = this.cote();
    const vit = v == null ? (pied ? 1.4 : 7) : v;
    const pres = pied ? 18 : Math.min(90, Math.max(35, vit * 5)), loin = pied ? 70 : vit > 12 ? 600 : 300;
    /* 3. annonces */
    const debut = !this.dit.has('start');
    if (recalcul && !debut) this.dit = new Set(['start']);
    if ((debut || recalcul) && !E.length) this.dit.add('start');          /* déjà à destination : seule l'arrivée est annoncée */
    else if (debut || recalcul) {
      this.dit.add('start');
      const cap0 = P.pts.length > 1 ? capDe(P.pts[1].x - P.pts[0].x, P.pts[1].y - P.pts[0].y) : null;
      const demiTour = capGps != null && v != null && v > 3 && cap0 != null && Math.abs(ecartCap(capGps, cap0)) > 120;
      let tx = debut ? 'C\'est parti.' : 'Nouvel itinéraire.';
      if (demiTour) tx += ' Faites demi-tour dès que possible.';
      else if (debut && E.length) tx += ' ' + E[0].instruction + '.';
      if (prochaine && D <= 400) { tx += ' Dans ' + distanceVoix(D) + ', ' + minuscule(prochaine.instruction) + '.'; this.dit.add('loin:' + k); if (D <= pres) this.dit.add('pres:' + k); }
      else if (prochaine && !debut && !demiTour) tx += ' Suivez ' + E[k - 1].nom + ' sur ' + distanceVoix(D) + '.';
      annonces.push({ texte: tx, prio: 2 });
    } else if (this.nContre >= 4 && t - this.tContre > 30000) {
      this.tContre = t; annonces.push({ texte: 'Faites demi-tour dès que possible.', prio: 2 });
    } else if (prochaine && !arrive) {
      const avant = prochaine.debut - E[k - 1].debut;
      if (D <= pres && !this.dit.has('pres:' + k)) {
        this.dit.add('pres:' + k); this.dit.add('loin:' + k);
        let tx = prochaine.instruction; const suite = E[k + 1];
        if (suite && suite.debut - prochaine.debut <= 60) { tx += ', puis ' + minuscule(suite.instruction); this.dit.add('loin:' + (k + 1)); }
        else if (!suite && !this.etape && P.total - prochaine.debut <= 60) { tx += ', puis vous serez à destination'; this.dit.add('fin'); }
        annonces.push({ texte: tx + '.', prio: 2 });
      } else if (D <= loin && D > pres + 40 && !this.dit.has('loin:' + k) && prochaine.manoeuvre !== 'tout-droit' && avant > pres + 60) {
        this.dit.add('loin:' + k);
        annonces.push({ texte: 'Dans ' + distanceVoix(D) + ', ' + minuscule(prochaine.instruction) + '.', prio: 1 });
      }
    }
    if (!this.etape && !prochaine && !arrive && reste <= (pied ? 40 : 120) && reste > (pied ? 15 : 30) && !this.dit.has('fin')) {
      this.dit.add('fin');
      annonces.push({ texte: 'Dans ' + distanceVoix(reste) + ', vous serez à destination' + (cote ? ', porte à votre ' + cote : '') + '.', prio: 1 });
    }
    /* signalement devant soi sur l'itinéraire : montré jusqu'à 1,2 km (250 m à pied), annoncé une fois à l'approche */
    let alerte = null;
    if (!arrive && this.sig.length) {
      const dev = this._sigSur(P).find(x => x.s > s - 8), hz = pied ? 250 : 1200;
      if (dev && dev.s - s <= hz) {
        const d = Math.max(0, dev.s - s), info = SIGNALEMENTS[dev.g.type], tard = pied ? 5 : 15, tot = pied ? 120 : vit > 12 ? 700 : 450;
        alerte = { id: dev.g.id, type: dev.g.type, nom: info.nom, distance: Math.round(d) };
        if (!this.ditSig.has(dev.g.id) && d <= tot) { this.ditSig.add(dev.g.id); if (this.annoncerSig && d >= tard) annonces.push({ texte: info.voix + ' dans ' + distanceVoix(d) + '.', prio: 1 }); }
      }
    }
    if (arrive) {
      this.fini = true;
      if (!this.etape) annonces.push({ texte: 'Vous êtes à destination' + (this.dest.titre ? ' : ' + this.dest.titre : '') + '.' + (cote ? ' La porte est à votre ' + cote + '.' : ''), prio: 3 });
    }
    /* 4. affichage */
    if (surRoute && pr.cap != null) { const a = pointA(P, s), b = pointA(P, Math.min(P.total, s + 12)); this.cap = Math.hypot(b.x - a.x, b.y - a.y) > 2 ? capDe(b.x - a.x, b.y - a.y) : pr.cap; }
    else if (capGps != null && v != null && v > 2) this.cap = capGps;
    if (this.cap == null && P.pts.length > 1) this.cap = capDe(P.pts[1].x - P.pts[0].x, P.pts[1].y - P.pts[0].y);
    const aff = surRoute && pr.d <= seuil ? { lat: pr.lat, lng: pr.lng } : { lat: pos.lat, lng: pos.lng };
    const vers = this.etape ? { icone: 'tout-droit', distance: arrive ? null : reste, verbe: 'Continuez', nom: 'vers ' + (this.dest.titre || 'la destination'), sous: this.dest.sousTitre || '' } : null;
    const bandeau = vers && (arrive || !prochaine) ? vers
      : arrive ? { icone: 'arrivee', distance: null, verbe: 'Vous êtes à destination', nom: this.dest.titre || '', sous: cote ? 'Porte à votre ' + cote : (this.dest.sousTitre || '') }
      : this.nContre >= 4 ? { icone: 'demi-tour', distance: null, verbe: 'Faites demi-tour', nom: 'dès que possible' }
      : prochaine ? { icone: prochaine.manoeuvre, distance: D, verbe: prochaine.verbe, nom: prochaine.nom }
      : { icone: 'arrivee', distance: reste, verbe: 'Destination', nom: this.dest.titre || '', sous: cote ? 'Porte à votre ' + cote : '' };
    const sv = prochaine && E[k + 1] && E[k + 1].debut - prochaine.debut <= 100 ? { icone: E[k + 1].manoeuvre, verbe: E[k + 1].verbe, nom: E[k + 1].nom }
      : prochaine && !this.etape && k === E.length - 1 && P.total - prochaine.debut <= 100 ? { icone: 'arrivee', verbe: 'Destination', nom: 'destination' } : null;
    const ens = prochaine ? (E[k + 1] ? { icone: E[k + 1].manoeuvre, verbe: E[k + 1].verbe, nom: E[k + 1].nom, distance: E[k + 1].debut - prochaine.debut }
      : !this.etape ? { icone: 'arrivee', verbe: 'Destination', nom: this.dest.titre || 'Destination', distance: Math.max(0, P.total - prochaine.debut) } : null) : null;
    const debutLigne = surRoute && pr ? pr.i : indice(P, s);
    const ligne = [[aff.lng, aff.lat]].concat(P.pts.slice(debutLigne).map(q => [q.lng, q.lat]));
    const etat = arrive ? 'arrive' : recalcul && !debut ? 'recalcul' : surRoute ? 'route' : 'hors-route';
    return this.dernier = { etat, bandeau, suite: arrive ? null : sv, ensuite: arrive ? null : ens, restant: { distance: reste, duree: P.total ? Math.round(P.it.duree * reste / P.total) : 0 },
      position: aff, gps: { lat: pos.lat, lng: pos.lng, precision: acc }, cap: this.cap, ligne, annonces, cote, ecart: pr ? Math.round(pr.d) : null, imprecis: acc > 100,
      vitesse: v, rue: E[k - 1] && E[k - 1].nom ? E[k - 1].nom : null, alerte };
  }
}

/* ---------- écran de guidage ---------- */
const SVG = {
  'tout-droit': '<path d="M24 41V9M12 21 24 9l12 12"/>',
  depart: '<path d="M24 41V9M12 21 24 9l12 12"/>',
  droite: '<path d="M15 41V25a7 7 0 0 1 7-7h17M30 9l9 9-9 9"/>',
  gauche: '<path d="M33 41V25a7 7 0 0 0-7-7H9M18 9l-9 9 9 9"/>',
  'legerement-droite': '<path d="M18 41V27l15-15M22 11h12v12"/>',
  'legerement-gauche': '<path d="M30 41V27L15 12M26 11H14v12"/>',
  'demi-tour': '<path d="M15 41V19a9 9 0 0 1 18 0v15M26 28l7 7 7-7"/>',
  arrivee: '<path d="M24 43s13-13.4 13-23.5a13 13 0 0 0-26 0C11 29.6 24 43 24 43z"/><circle cx="24" cy="19.5" r="4.5"/>',
  direct: '<path d="M24 41V9M12 21 24 9l12 12"/>',
  gps: '<circle cx="24" cy="24" r="8"/><path d="M24 4v8M24 36v8M4 24h8M36 24h8"/>',
  apercu: '<path d="M11 38c6-13 13-3 16-14s8-6 10-14"/><circle cx="11" cy="38" r="4"/><circle cx="37" cy="10" r="4"/>'
};
/* icônes des boutons (24 × 24) */
const ic24 = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
const BT = {
  prec: ic24('<path d="M15 5l-7 7 7 7"/>'),
  suiv: ic24('<path d="M9 5l7 7-7 7"/>'),
  jouer: ic24('<path class="plein" d="M8 5.5v13l10.5-6.5z"/>'),
  pause: ic24('<path class="plein" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>'),
  ensemble: ic24('<path d="M6 18c2.5-6 6-1.5 8-6.5S17.5 7 18 6"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/>'),
  centre: ic24('<path d="M12 3.5 18.5 19 12 15.8 5.5 19z"/>'),
  son: ic24('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  muet: ic24('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  boussole: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 15.5 12h-7z" fill="#e5383b" stroke="none"/><path d="M12 21.5 8.5 12h7z" fill="currentColor" stroke="none" opacity=".45"/></svg>',
  chevron: ic24('<path d="M6 15l6-6 6 6"/>'),
  partager: ic24('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5"/>'),
  fermer: ic24('<path d="M6 6l12 12M18 6 6 18"/>'),
  signaler: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 5 36 33H4z"/><path d="M20 15v11M14.5 20.5h11"/></svg>',
  alerte: ic24('<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17v.5"/>'),
  liste: ic24('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
  ok: ic24('<path d="m5 12 5 5L20 7"/>')
};
const icSig = t => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (SIGNALEMENTS[t] ? SIGNALEMENTS[t].ic : '') + '</svg>';
const MODE_TXT = { voiture: 'en voiture', moto: 'à moto', pied: 'à pied' };
/* démonstration : vitesse du point simulé (m/s), plus rapide que la réalité pour voir tout le trajet */
const VITESSE_DEMO = { voiture: 16, moto: 16, pied: 5 };
const LOIN = 25000;          /* au-delà de 25 km du plan : pas de guidage en direct, mais l'aperçu */
const FONT = 'var(--body,"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif)', TITRE = 'var(--display,"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif)';
const CSS = `.gc{--gc-ui:#fff;--gc-tx:#0a1220;--gc-mu:#526073;--gc-bt:rgba(10,22,40,.07);--gc-li:#e2e8ef;--gc-band:#0a111b;--gc-puis:#05090f;--gc-ac:#0a7a47;--gc-vif:#19d67c;--gc-fil:rgba(10,22,40,.1);--gc-ease:cubic-bezier(.23,1,.32,1);position:fixed;inset:0;z-index:60;background:#e9eef2;color:var(--gc-tx);font-family:${FONT};-webkit-tap-highlight-color:transparent;overflow:hidden}
.gc.sombre{--gc-ui:#0c121b;--gc-tx:#e9eff7;--gc-mu:#8d9aae;--gc-bt:rgba(255,255,255,.08);--gc-li:#1b2431;--gc-band:#0c1420;--gc-puis:#070c13;--gc-ac:#3df59e;--gc-vif:#2bf08f;--gc-fil:rgba(255,255,255,.09);background:#070c13;color-scheme:dark}
.gc-carte{position:absolute;inset:0}
.gc-haut{position:absolute;left:10px;right:10px;top:calc(env(safe-area-inset-top,0px) + 10px);z-index:2}
.gc-band{display:flex;gap:14px;align-items:center;background:var(--gc-band);color:#fff;border:1px solid rgba(255,255,255,.08);border-radius:22px;padding:12px 16px 12px 12px;box-shadow:0 14px 30px -10px rgba(0,0,0,.6);min-height:84px}
.gc.sans .gc-band{background:#7a4f00}.gc.arrive .gc-band{background:#0b6b3f}.gc.hors .gc-band{background:#3a4454}.gc.apercu .gc-band{background:#123a66}
.gc-ic{flex:none;width:62px;height:62px;display:grid;place-items:center;border-radius:16px;background:var(--gc-vif);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.gc-ic svg{width:48px;height:48px;fill:none;stroke:#03170c;stroke-width:4.6;stroke-linecap:round;stroke-linejoin:round;transition:transform .4s}
.gc-tx{min-width:0;flex:1}
.gc-d{font:700 34px/1 ${TITRE};font-stretch:87.5%;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.gc-v{font-size:14px;line-height:1.25;color:#7fe3ff;font-weight:600;margin-top:4px;letter-spacing:.01em}
.gc-n{font-weight:700;font-size:22px;line-height:1.15;margin-top:2px;letter-spacing:-.01em;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.gc-s{font-size:14px;opacity:.88;margin-top:3px}
.gc-puis{display:inline-flex;gap:8px;align-items:center;margin:0 0 0 16px;background:var(--gc-puis);color:#fff;border-radius:0 0 14px 14px;padding:6px 14px 7px;font-size:14px;font-weight:700;box-shadow:0 6px 14px rgba(0,0,0,.25);max-width:calc(100% - 32px)}
.gc-puis span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-puis svg{flex:none;width:22px;height:22px;fill:none;stroke:#fff;stroke-width:4.6;stroke-linecap:round;stroke-linejoin:round}
.gc-b{border:0;border-radius:16px;min-height:50px;min-width:50px;padding:0 16px;font:650 15px ${FONT};background:var(--gc-bt);color:var(--gc-tx);cursor:pointer;display:grid;place-items:center;transition:transform .14s var(--gc-ease),background-color .18s}
.gc-b:active,.gc-sigbt:active,.gc-sigb:active{transform:scale(.97)}
.gc-b svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.gc-b svg .plein{fill:currentColor;stroke:none}
.gc-b[disabled]{opacity:.4;cursor:default}
.gc-droite{position:absolute;z-index:2;right:12px;top:calc(env(safe-area-inset-top,0px) + var(--gc-haut,96px) + 18px);display:flex;flex-direction:column;gap:10px}
.gc-rond{width:50px;height:50px;padding:0;border-radius:16px;background:color-mix(in srgb,var(--gc-ui) 84%,transparent);-webkit-backdrop-filter:blur(14px) saturate(1.5);backdrop-filter:blur(14px) saturate(1.5);border:1px solid var(--gc-fil);color:var(--gc-tx);box-shadow:0 10px 24px -10px rgba(0,0,0,.45)}
.gc-boussole svg{width:28px;height:28px;stroke:none;transition:transform .25s}
.gc-boussole[aria-pressed="true"]{outline:3px solid #2bb4f0;outline-offset:-3px}
.gc-alerte{position:absolute;z-index:2;left:10px;top:calc(env(safe-area-inset-top,0px) + var(--gc-haut,96px) + 18px);width:min(330px,calc(100% - 86px));background:var(--gc-ui);color:var(--gc-tx);border-radius:18px;padding:10px 12px;box-shadow:0 6px 18px rgba(0,0,0,.3);display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.gc-at{flex:1;min-width:0}.gc-at b{display:block;font-size:16px;line-height:1.2}.gc-at span{display:block;font-size:13.5px;color:var(--gc-mu);font-weight:600;font-variant-numeric:tabular-nums}
.gc-aa{flex:1 0 100%;display:flex;gap:8px}.gc-aa .gc-b{flex:1;min-height:40px;font-size:14px;padding:0 8px}
.gc-sr{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;color:#fff}
.gc-sr svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.gc-mks{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;color:#fff;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4)}
.gc-mks svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.gc-pied{position:absolute;z-index:2;left:12px;right:12px;bottom:calc(var(--gc-bas,90px) + 12px);display:flex;align-items:flex-end;gap:10px;pointer-events:none}
.gc-pied>*{pointer-events:auto}
.gc-vit{position:relative;flex:none;width:64px;height:64px;border-radius:50%;background:var(--gc-ui);color:var(--gc-tx);box-shadow:0 3px 12px rgba(0,0,0,.3);display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1}
.gc-vit::before{content:"";position:absolute;inset:4px;border-radius:50%;background:conic-gradient(from 225deg,var(--gc-vif) calc(var(--p,0) * 270deg),var(--gc-li) 0 270deg,transparent 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4.5px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4.5px))}
.gc-vit b{font:700 25px/1 ${TITRE};font-stretch:87.5%;font-variant-numeric:tabular-nums}.gc-vit small{font-size:10px;font-weight:700;color:var(--gc-mu);margin-top:3px}
.gc-mid{flex:1;min-width:0;display:flex;justify-content:center;align-items:flex-end;padding-bottom:6px}
.gc-rue{max-width:100%;padding:9px 16px;border-radius:14px;background:rgba(6,10,16,.92);color:#fff;border:1px solid rgba(255,255,255,.1);font-weight:650;font-size:15px;letter-spacing:.01em;box-shadow:0 10px 24px -10px rgba(0,0,0,.55);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-centre{display:flex;gap:6px;align-items:center;border-radius:999px;background:var(--gc-ui);box-shadow:0 3px 12px rgba(0,0,0,.28)}
.gc-sigbt{flex:none;margin-left:auto;width:60px;height:60px;border:0;border-radius:18px;background:#ffc400;color:#2b2100;box-shadow:0 4px 14px rgba(0,0,0,.35);display:grid;place-items:center;cursor:pointer}
.gc-sigbt svg{width:32px;height:32px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linejoin:round;stroke-linecap:round}
.gc-msg{position:absolute;z-index:4;left:50%;transform:translateX(-50%);bottom:calc(var(--gc-bas,90px) + 90px);background:rgba(6,10,16,.94);color:#fff;border:1px solid rgba(255,255,255,.1);padding:10px 16px;border-radius:14px;font-weight:600;font-size:14px;max-width:calc(100% - 32px);text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.35)}
.gc-bas{position:absolute;z-index:3;left:0;right:0;bottom:0;background:var(--gc-ui);color:var(--gc-tx);border-radius:22px 22px 0 0;box-shadow:0 -4px 18px rgba(0,0,0,.22);padding:12px 14px calc(12px + env(safe-area-inset-bottom,0px));display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.gc-ctrl{flex:1 0 100%;order:-2;display:flex;gap:8px;align-items:center;justify-content:center;margin-bottom:2px}
.gc-b.gc-jouer{flex:1;max-width:300px;display:flex;gap:8px;align-items:center;justify-content:center;background:var(--gc-vif);color:#03170c}
.gc-details{flex:1 0 100%;min-width:0;max-width:100%;order:-1;border-bottom:1px solid var(--gc-li);padding:2px 2px 12px;margin-bottom:2px}
.gc-dest b{display:block;font-size:17px;line-height:1.25}.gc-dest span{display:block;font-size:14px;color:var(--gc-mu)}
.gc-et{list-style:none;margin:10px 0 0;padding:0}
.gc-et li{display:flex;align-items:center;gap:12px;padding:7px 0;font-size:14.5px}
.gc-et li svg{flex:none;width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:4.4;stroke-linecap:round;stroke-linejoin:round}
.gc-et li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gc-et li em{font-style:normal;color:var(--gc-mu);font-variant-numeric:tabular-nums}
.gc-ev{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:14px;font-weight:600;color:var(--gc-ac)}.gc-ev.al{color:#c2410c}.gc.sombre .gc-ev{color:var(--gc-ac)}.gc.sombre .gc-ev.al{color:#fdba74}
.gc-ev svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.gc-dact{display:flex;gap:8px;margin-top:10px}.gc-dact .gc-b{flex:1;display:flex;gap:8px;align-items:center;justify-content:center;padding:0 10px}
.gc-etab{flex:1;min-width:0;display:flex;align-items:center;gap:8px;border:0;background:none;color:inherit;text-align:left;padding:2px 0 0;cursor:pointer;font:inherit}
.gc-eta{display:block;flex:1;min-width:0}
.gc-tri{display:grid;grid-template-columns:1fr auto 1fr;align-items:baseline;gap:8px}
.gc-tri b{font:700 22px/1.1 ${TITRE};font-stretch:87.5%;color:var(--gc-tx);font-variant-numeric:tabular-nums;letter-spacing:-.01em;white-space:nowrap}
.gc-tri .gc-du{justify-self:start;color:var(--gc-ac)}.gc-tri .gc-hr{justify-self:center;font-size:29px;letter-spacing:-.02em}.gc-tri .gc-km{justify-self:end}
.gc-sous{display:block;text-align:center;font-size:13.5px;font-weight:600;color:var(--gc-mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px}
.gc-eta small{display:block;text-align:center;font-size:10.5px;color:var(--gc-mu);opacity:.8;margin-top:2px}
.gc-chev{flex:none;width:26px;height:26px;fill:none;stroke:var(--gc-mu);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s}
.gc.details .gc-chev{transform:rotate(180deg)}
.gc-b.gc-fin{flex:none;width:50px;height:50px;padding:0;border-radius:50%;background:#e5383b;color:#fff}.gc-b.gc-fin svg{width:24px;height:24px;stroke-width:2.8}
.gc-prog{position:absolute;left:22px;right:22px;top:0;height:4px;border-radius:0 0 4px 4px;background:var(--gc-li);overflow:hidden}
.gc-prog i{display:block;height:100%;width:0;background:var(--gc-vif);transition:width .9s linear}
.gc-loin{position:absolute;z-index:4;left:12px;right:12px;bottom:calc(var(--gc-bas,90px) + 12px);max-width:460px;margin:0 auto;background:var(--gc-ui);color:var(--gc-tx);border-radius:18px;padding:16px;box-shadow:0 8px 24px rgba(0,0,0,.28)}
.gc-loin b{display:block;font:800 20px/1.2 ${TITRE}}
.gc-loin p{margin:6px 0 12px;font-size:14px;line-height:1.45;color:var(--gc-mu)}
.gc-b.gc-voir{width:100%;background:var(--gc-vif);color:#03170c}
.gc-sig{position:absolute;inset:0;z-index:6;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}
.gc-sigc{width:min(520px,100%);background:var(--gc-ui);color:var(--gc-tx);border-radius:24px 24px 0 0;padding:16px 16px calc(20px + env(safe-area-inset-bottom,0px));box-shadow:0 -8px 30px rgba(0,0,0,.35)}
.gc-sigt{display:flex;align-items:center;justify-content:space-between;font:800 21px ${TITRE};margin-bottom:12px}
.gc-sigt .gc-b{min-height:40px;min-width:40px;width:40px;padding:0;border-radius:50%}
.gc-sigg{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.gc-sigb{border:0;background:var(--gc-bt);color:var(--gc-tx);border-radius:18px;padding:14px 6px 12px;display:flex;flex-direction:column;align-items:center;gap:8px;font:700 13.5px/1.2 ${FONT};cursor:pointer;text-align:center}
.gc-sigb .gc-sr{width:52px;height:52px}.gc-sigb .gc-sr svg{width:28px;height:28px}
.gc [hidden]{display:none!important}
.gc-moi{width:46px;height:46px}.gc-moi svg{width:46px;height:46px;display:block}
.gc-pin{width:30px;height:42px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
@media (min-width:760px){.gc-haut{right:auto;width:min(540px,calc(100% - 20px))}.gc-bas{left:12px;right:auto;bottom:12px;width:min(540px,calc(100% - 24px));border-radius:22px;padding-bottom:12px}.gc-pied{bottom:calc(var(--gc-bas,90px) + 24px)}.gc-msg{bottom:calc(var(--gc-bas,90px) + 100px)}.gc-sig{align-items:center}.gc-sigc{border-radius:24px}}
/* ---- écran de guidage : cartes claires et nettes, texte foncé, la carte reste au premier plan ---- */
.gc-band{position:relative;background:#ffffff;color:#111827;border:1px solid rgba(15,23,42,.08);box-shadow:0 12px 30px -14px rgba(15,23,42,.5);min-height:88px;cursor:pointer;padding-right:58px}
.gc.sombre .gc-band{background:#111827;color:#f3f4f6;border-color:rgba(255,255,255,.08)}
.gc-ic{background:none;box-shadow:none;width:60px;height:60px}
.gc-ic svg{stroke:#111827;width:56px;height:56px;stroke-width:4.2}
.gc.sombre .gc-ic svg{stroke:#f9fafb}
.gc-v{color:#1a56db}.gc.sombre .gc-v{color:#7cc4ff}
.gc.sans .gc-band{background:#fff7e6}.gc.arrive .gc-band{background:#e8f7ef}.gc.hors .gc-band{background:#f1f5f9}.gc.apercu .gc-band{background:#ffffff}
.gc.sombre.sans .gc-band{background:#3b2a07}.gc.sombre.arrive .gc-band{background:#0b3d26}.gc.sombre.hors .gc-band{background:#1f2937}.gc.sombre.apercu .gc-band{background:#111827}
.gc-lb{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:44px;height:44px;border:0;border-radius:12px;background:rgba(15,23,42,.06);color:#374151;display:grid;place-items:center;cursor:pointer}
.gc-lb svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.gc-lb[aria-expanded="true"]{background:#1a56db;color:#fff}
.gc.sombre .gc-lb{background:rgba(255,255,255,.08);color:#e5e7eb}
.gc-haut.avec-puis .gc-band{border-radius:22px 22px 0 0;box-shadow:none}
.gc-puis{display:flex;margin:0;width:100%;max-width:none;border-radius:0 0 18px 18px;background:#ffffff;color:#374151;border:1px solid rgba(15,23,42,.08);border-top:1px solid #e5e7eb;box-shadow:0 12px 26px -14px rgba(15,23,42,.5);padding:10px 18px 11px 22px;font-weight:650;font-size:16px;gap:12px}
.gc-puis svg{stroke:#4b5563;width:26px;height:26px}
.gc-puis .gc-pn{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-puis em{font-style:normal;color:#4b5563;font-weight:650;font-variant-numeric:tabular-nums;flex:none}
.gc-puis.proche{background:#1a56db;color:#fff;border-color:#1a56db}.gc-puis.proche svg{stroke:#fff}.gc-pl{font-weight:800}
.gc.sombre .gc-puis{background:#111827;color:#d1d5db;border-color:rgba(255,255,255,.08);border-top-color:#253041}.gc.sombre .gc-puis svg{stroke:#d1d5db}.gc.sombre .gc-puis em{color:#d1d5db}
.gc.sombre .gc-puis.proche{background:#1d4ed8;border-color:#1d4ed8;color:#fff}
.gc-haut.avec-puis .gc-puis{border-radius:0}
.gc-haut.avec-puis .gc-puis:last-of-type{border-radius:0 0 18px 18px}
.gc-liste{background:#ffffff;border:1px solid rgba(15,23,42,.08);border-top:1px solid #e5e7eb;border-radius:0 0 18px 18px;box-shadow:0 12px 26px -14px rgba(15,23,42,.5);max-height:min(44vh,420px);overflow:auto;overscroll-behavior:contain}
.gc-haut.avec-puis .gc-puis:not([hidden])+.gc-liste:not([hidden]){border-top:1px solid #e5e7eb}
.gc-haut .gc-puis:not([hidden]):has(+ .gc-liste:not([hidden])){border-radius:0}
.gc.sombre .gc-liste{background:#111827;border-color:rgba(255,255,255,.08);border-top-color:#253041}
.gc-liste ul{list-style:none;margin:0;padding:2px 0}
.gc-liste li{display:flex;align-items:center;gap:14px;padding:10px 18px 10px 22px;border-top:1px solid #eef0f3}
.gc-liste li:first-child{border-top:0}
.gc.sombre .gc-liste li{border-top-color:#1f2937}
.gc-liste li svg{flex:none;width:28px;height:28px;fill:none;stroke:#4b5563;stroke-width:4.4;stroke-linecap:round;stroke-linejoin:round}
.gc.sombre .gc-liste li svg{stroke:#cbd5e1}
.gc-liste li span{flex:1;min-width:0}
.gc-liste li b{display:block;font-size:16px;font-weight:650;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-liste li small{display:block;font-size:12.5px;line-height:1.25;color:#6b7280;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-liste li em{flex:none;font-style:normal;font-weight:650;color:#374151;font-variant-numeric:tabular-nums}
.gc.sombre .gc-liste li em{color:#e5e7eb}.gc.sombre .gc-liste li small{color:#9ca3af}
.gc-liste li.gc-lfin svg{stroke:#e5383b}
.gc-rue{background:#ffffff;color:#111827;border:1px solid rgba(15,23,42,.1);padding:8px 16px 9px;text-align:center;line-height:1.2;box-shadow:0 10px 24px -12px rgba(15,23,42,.45)}
.gc-rue b{display:block;font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-rue span{display:block;font-size:13px;font-weight:600;color:#6b7280;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc.sombre .gc-rue{background:rgba(17,24,39,.96);color:#f3f4f6;border-color:rgba(255,255,255,.1)}.gc.sombre .gc-rue span{color:#9ca3af}
/* carte d'arrivée : heure d'arrivée en grand, durée et distance, destination, progression (couleur du trafic), « Fin du trajet » */
.gc-tri{display:flex;grid-template-columns:none;align-items:baseline;justify-content:space-between;gap:12px}
.gc-tri .gc-hr{font-size:31px;justify-self:auto;color:var(--gc-tx)}
.gc-dk{display:flex;gap:12px;align-items:baseline;min-width:0}
.gc-dk b{font:650 19px/1.1 ${TITRE};font-stretch:87.5%;font-variant-numeric:tabular-nums;color:var(--gc-tx);white-space:nowrap}
.gc-tri .gc-du{color:var(--gc-tx)}
.gc-sous{text-align:left;margin-top:2px}
.gc-eta small{text-align:left}
.gc-prog{position:relative;left:auto;right:auto;top:auto;display:block;height:6px;border-radius:6px;margin:8px 0 3px;background:#1a73e8;overflow:hidden}
.gc-prog i{position:absolute;left:0;top:0;bottom:0;display:block;width:0;background:rgba(148,163,184,.9);transition:width .9s linear}
.gc.sombre .gc-prog i{background:rgba(71,85,105,.95)}
.gc-b.gc-fin{width:auto;height:46px;min-height:46px;min-width:0;border-radius:14px;padding:0 15px;background:#fde8e8;color:#b91c1c;font-weight:700;font-size:15px;white-space:nowrap}
.gc.sombre .gc-b.gc-fin{background:rgba(239,68,68,.18);color:#fca5a5}
@media (min-width:760px){.gc-mid{justify-content:flex-end}.gc-droite{top:calc(env(safe-area-inset-top,0px) + 14px)}.gc-alerte{left:calc(min(540px,100% - 20px) + 22px);top:calc(env(safe-area-inset-top,0px) + 14px)}.gc-liste{max-height:calc(100dvh - var(--gc-bh,110px) - var(--gc-bas,130px) - 64px)}}`;
const COUL = {
  clair: { fond: '#eceff3', rue: '#ffffff', rueB: '#cfd6df', maj: '#ffe08a', majB: '#e0b34a', txt: '#3c4043', halo: '#ffffff', impair: '#8a4b0f', route: '#1a73e8', routeB: '#1557b0', moi: '#e0262b', lent: '#f29900', bouche: '#e8453c', coupe: '#8b1111' },
  sombre: { fond: '#0b1018', rue: '#2a3547', rueB: '#05080d', maj: '#4a5a75', majB: '#0b111a', txt: '#d3dbe6', halo: '#0b1018', impair: '#ffb86b', route: '#4c9bff', routeB: '#0b3a7a', moi: '#ff4b50', lent: '#ffb02e', bouche: '#ff5a4f', coupe: '#c0392b' }
};
const glyphOk = c => { const n = c.codePointAt(0); return n < 1024 || (n >= 7680 && n < 7936) || (n >= 8192 && n < 8448); };
const sur = t => [...String(t || '')].map(c => glyphOk(c) ? c : [...c.normalize('NFD')].filter(glyphOk).join('')).join('');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
const MAJ = { trunk: 1, primary: 1, secondary: 1 };
/* ---------- pastilles des lieux, dessinées à la résolution de l'écran (nettes sur téléphone comme sur grand écran) ---------- */
const traceIc = (x, ic) => {
  for (const m of String(ic || '').matchAll(/<(path|circle|rect|line|polyline|ellipse)\s([^>]*?)\/?>/g)) {
    const a = {}; for (const n of m[2].matchAll(/([a-z-]+)="([^"]*)"/g)) a[n[1]] = n[2];
    let p;
    try {
      if (m[1] === 'path') p = new Path2D(a.d);
      else {
        p = new Path2D();
        if (m[1] === 'circle') p.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2);
        else if (m[1] === 'ellipse') p.ellipse(+a.cx, +a.cy, +a.rx, +a.ry, 0, 0, Math.PI * 2);
        else if (m[1] === 'line') { p.moveTo(+a.x1, +a.y1); p.lineTo(+a.x2, +a.y2); }
        else if (m[1] === 'polyline') { const v = String(a.points || '').trim().split(/[\s,]+/).map(Number); for (let i = 0; i + 1 < v.length; i += 2) { if (i) p.lineTo(v[i], v[i + 1]); else p.moveTo(v[i], v[i + 1]); } }
        else if (p.roundRect) p.roundRect(+a.x, +a.y, +a.width, +a.height, +(a.rx || 0)); else p.rect(+a.x, +a.y, +a.width, +a.height);
      }
    } catch (e) { continue; }
    x.stroke(p);
  }
};
/* rond de couleur, liseré blanc, légère ombre, pictogramme blanc (icône 24 × 24) ; forme 'epingle' : avec une pointe (lieux enregistrés) */
function pastille(map, id, couleur, ic, taille, forme) {
  if (!map || typeof document === 'undefined' || map.hasImage(id)) return;
  const pr = Math.max(2, Math.min(4, Math.ceil((typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 2)));
  const epingle = forme === 'epingle', T = taille || 26, L = T + 6, Hh = epingle ? Math.round(T * 1.34) + 6 : L;
  const cv = document.createElement('canvas'); cv.width = Math.ceil(L * pr); cv.height = Math.ceil(Hh * pr);
  const x = cv.getContext('2d'); x.scale(pr, pr);
  const cx = L / 2, cy = T / 2 + 3, r = T / 2 - 1, a = Math.asin(.6);
  const contour = () => { x.beginPath(); if (epingle) { x.arc(cx, cy, r, Math.PI / 2 + a, Math.PI / 2 - a, false); x.lineTo(cx, cy + r * 1.66); x.closePath(); } else x.arc(cx, cy, r, 0, Math.PI * 2); };
  x.save(); x.shadowColor = 'rgba(0,0,0,.32)'; x.shadowBlur = 3; x.shadowOffsetY = 1; contour(); x.fillStyle = couleur || '#64748b'; x.fill(); x.restore();
  contour(); x.lineWidth = epingle ? 2.4 : 2; x.strokeStyle = '#ffffff'; x.stroke();
  const k = r * 1.22 / 24; x.save(); x.translate(cx - 12 * k, cy - 12 * k); x.scale(k, k);
  x.strokeStyle = '#ffffff'; x.lineWidth = 2.2; x.lineCap = 'round'; x.lineJoin = 'round'; traceIc(x, ic); x.restore();
  map.addImage(id, x.getImageData(0, 0, cv.width, cv.height), { pixelRatio: pr });
}
const ENREG = {
  domicile: { c: '#1a73e8', nom: 'Domicile', ic: '<path d="M4 11.5 12 4.5l8 7V20h-5.5v-5.5h-5V20H4z"/>' },
  travail: { c: '#8d5524', nom: 'Travail', ic: '<rect x="3.5" y="8" width="17" height="11.5" rx="2"/><path d="M9 8V6.2A1.7 1.7 0 0 1 10.7 4.5h2.6A1.7 1.7 0 0 1 15 6.2V8M3.5 13.2h17"/>' },
  favori: { c: '#f29900', nom: 'Favori', ic: '<path d="M12 4l2.4 5 5.4.7-4 3.8 1 5.4L12 16.3 7.2 18.9l1-5.4-4-3.8 5.4-.7z"/>' }
};
const eclaircir = h => { const n = parseInt(String(h || '#64748b').slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(v + (255 - v) * .45)); return '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''); };
const FC = f => ({ type: 'FeatureCollection', features: f || [] });
const heureTexte = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function voixNavigateur() {
  const S = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  if (!S || typeof SpeechSynthesisUtterance === 'undefined') return null;
  let voix = null;
  const choisir = () => { try { const l = S.getVoices(); voix = l.find(x => /^fr[-_]FR/i.test(x.lang)) || l.find(x => /^fr/i.test(x.lang)) || null; } catch (e) { } };
  choisir(); try { S.addEventListener('voiceschanged', choisir); } catch (e) { }
  const parler = (texte, prio) => {
    try { if (prio >= 2) S.cancel(); const u = new SpeechSynthesisUtterance(texte); u.lang = voix ? voix.lang : 'fr-FR'; if (voix) u.voice = voix; S.speak(u); } catch (e) { }
  };
  parler.debloquer = () => { try { const u = new SpeechSynthesisUtterance(''); u.volume = 0; S.speak(u); } catch (e) { } };
  parler.taire = () => { try { S.cancel(); } catch (e) { } };
  return parler;
}
/* l'appli appelle debloquerVoix() pendant un toucher (« Y aller ») : sur iPhone, la voix peut ensuite parler même si le guidage
   démarre tout seul quelques secondes plus tard (départ automatique), hors du geste */
let voixPartagee = null;
function debloquerVoix() { try { if (!voixPartagee) voixPartagee = voixNavigateur(); if (voixPartagee && voixPartagee.debloquer) voixPartagee.debloquer(); } catch (e) { } }
const lire = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };

/* ouvre le guidage plein écran dans conteneur (élément ou id) ; renvoie { position(p), arreter(), moteur, apercu(), jouer(), signalements(liste) }
   opts.vue : 'direct' (GPS, par défaut) ou 'apercu' (trajet étape par étape et démonstration, sans GPS)
   trajet en plusieurs parties : opts.etape (cette partie ne finit pas à la destination : ni « vous serez à destination » ni arrivée annoncée)
   et opts.apres { distance, duree } (le reste du trajet après cette partie, compté dans le temps, l'heure d'arrivée et la distance) */
function ouvrir(conteneur, ref, adresse, opts) {
  opts = opts || {};
  const ML = opts.maplibregl || (typeof maplibregl !== 'undefined' ? maplibregl : null);
  if (!ML) throw new Error('MapLibre GL est nécessaire pour le guidage.');
  const box = typeof conteneur === 'string' ? document.getElementById(conteneur) : conteneur;
  let sigs = Array.isArray(opts.signalements) ? opts.signalements.slice() : [];
  const optsMoteur = it => ({ mode: opts.mode, itineraire: it, eviter: opts.eviter, signalements: sigs, annoncerSignalements: opts.annoncesSignalements !== false, rayon: opts.rayon, rayonArrivee: opts.rayonArrivee, repliSens: opts.repliSens, etape: opts.etape });
  const M = new Moteur(ref, adresse, optsMoteur(opts.itineraire));
  if (!document.getElementById('gc-style')) { const st = document.createElement('style'); st.id = 'gc-style'; st.textContent = CSS; document.head.appendChild(st); }
  const th = document.documentElement.dataset.theme;
  const sombre = opts.theme ? opts.theme === 'sombre' : th === 'dark' || (typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches && th !== 'light');
  const C = sombre ? COUL.sombre : COUL.clair;
  const el = document.createElement('div'); el.className = 'gc' + (sombre ? ' sombre' : ''); el.setAttribute('role', 'application'); el.setAttribute('aria-label', 'Guidage');
  const peutSignaler = typeof opts.surSignalement === 'function';
  const DEMO_OK = opts.demonstration === true;          /* position simulée : seulement sur demande explicite */
  el.innerHTML = `<div class="gc-carte"></div>
    <div class="gc-haut"><div class="gc-band" role="status" aria-live="polite"><div class="gc-ic"><svg viewBox="0 0 48 48" aria-hidden="true">${SVG.gps}</svg></div><div class="gc-tx"><div class="gc-d"></div><div class="gc-v">Recherche de votre position…</div><div class="gc-n"></div><div class="gc-s"></div></div><button type="button" class="gc-lb" aria-expanded="false" aria-label="Toutes les étapes" title="Toutes les étapes">${BT.liste}</button></div><div class="gc-puis" hidden></div><div class="gc-liste" hidden></div></div>
    <div class="gc-alerte" hidden><span class="gc-sr"></span><div class="gc-at"><b></b><span></span></div><div class="gc-aa" hidden><button type="button" class="gc-b gc-oui">Toujours là</button><button type="button" class="gc-b gc-non">Plus là</button></div></div>
    <div class="gc-droite"><button type="button" class="gc-b gc-rond gc-boussole" aria-pressed="false" aria-label="Nord en haut" title="Nord en haut ou sens de la marche">${BT.boussole}</button>
      <button type="button" class="gc-b gc-rond gc-son" aria-pressed="true" aria-label="Voix"></button>
      <button type="button" class="gc-b gc-rond gc-ens" aria-label="Vue d'ensemble du trajet" title="Vue d'ensemble">${BT.ensemble}</button></div>
    <div class="gc-msg" hidden></div>
    <div class="gc-pied"><div class="gc-vit" hidden aria-label="Vitesse"><b>0</b><small>km/h</small></div>
      <div class="gc-mid"><div class="gc-rue" hidden><b></b><span></span></div><button type="button" class="gc-b gc-centre" hidden>${BT.centre}Recentrer</button></div>
      ${peutSignaler ? `<button type="button" class="gc-sigbt" aria-label="Signaler un événement">${BT.signaler}</button>` : ''}</div>
    <div class="gc-loin" hidden role="dialog" aria-label="Trop loin pour le guidage"><b></b><p></p>${DEMO_OK ? '<button type="button" class="gc-b gc-voir">Voir l\'aperçu du trajet</button>' : ''}</div>
    <div class="gc-bas"><div class="gc-ctrl" hidden><button type="button" class="gc-b gc-prec" aria-label="Étape précédente">${BT.prec}</button><button type="button" class="gc-b gc-jouer" aria-pressed="false"></button><button type="button" class="gc-b gc-suiv" aria-label="Étape suivante">${BT.suiv}</button></div>
      <div class="gc-details" hidden></div>
      <button type="button" class="gc-etab" aria-expanded="false" aria-label="Détails du trajet"><span class="gc-eta"><span class="gc-tri"><b class="gc-hr">—</b><span class="gc-dk"><b class="gc-du"></b><b class="gc-km"></b></span></span><span class="gc-sous">${esc(M.dest.titre)}</span><span class="gc-prog" hidden aria-hidden="true"><i></i></span><small>Rues © OpenStreetMap · plan provisoire</small></span><svg class="gc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>
      <button type="button" class="gc-b gc-fin" aria-label="Terminer le guidage">Fin du trajet</button></div>
    ${peutSignaler ? `<div class="gc-sig" hidden role="dialog" aria-modal="true" aria-label="Signaler"><div class="gc-sigc"><div class="gc-sigt">Signaler<button type="button" class="gc-b gc-sigx" aria-label="Fermer">${BT.fermer}</button></div>
      <div class="gc-sigg">${Object.keys(SIGNALEMENTS).map(k => `<button type="button" class="gc-sigb" data-sig="${k}"><span class="gc-sr" style="background:${SIGNALEMENTS[k].c}">${icSig(k)}</span>${esc(SIGNALEMENTS[k].nom)}</button>`).join('')}</div></div></div>` : ''}`;
  box.appendChild(el);
  const q = s => el.querySelector(s);
  /* trajet en plusieurs parties : ce qui reste après cette étape ({ distance, duree }) s'ajoute au temps, à l'heure d'arrivée et à la distance */
  const apres = opts.apres && isFinite(opts.apres.distance) ? { distance: Math.max(0, +opts.apres.distance), duree: Math.max(0, +opts.apres.duree || 0) } : null;
  const total = r => apres && r && r.duree != null && isFinite(r.distance) ? { distance: r.distance + apres.distance, duree: r.duree + apres.duree } : r;
  /* barre du bas : durée restante | heure d'arrivée | distance restante, puis la destination (vide = case laissée blanche) */
  const eta = (du, hr, kmTxt, sous) => {
    q('.gc-du').textContent = du || ''; q('.gc-hr').textContent = hr || ''; q('.gc-km').textContent = kmTxt || ''; q('.gc-sous').textContent = sous || '';
    q('.gc-etab').setAttribute('aria-label', [hr && /\d:\d/.test(hr) ? 'Arrivée à ' + hr : hr, du ? 'dans ' + du : '', kmTxt, sous].filter(Boolean).join(', ') + '. Détails du trajet');
  };
  /* progression vers la destination (fine barre en haut de la barre du bas) : part du trajet déjà fait */
  let totalVu = 0;
  const progression = e => {
    const pr = q('.gc-prog'), r = total(e.restant);
    if (e.etat === 'arrive') { pr.hidden = false; q('.gc-prog i').style.width = '100%'; return; }
    if (!r || r.duree == null || !isFinite(r.distance)) { pr.hidden = true; return; }
    totalVu = Math.max(totalVu, r.distance);
    pr.hidden = false; q('.gc-prog i').style.width = (totalVu > 0 ? Math.max(0, Math.min(1, 1 - r.distance / totalVu)) * 100 : 0).toFixed(1) + '%';
  };
  const parlerDefaut = voixNavigateur();
  const parler = opts.parler || parlerDefaut;
  let voixOn = (opts.voix != null ? !!opts.voix : lire('conakry-guidage-voix') !== '0') && !!parler;
  const sonIc = () => { const b = q('.gc-son'); b.setAttribute('aria-pressed', voixOn ? 'true' : 'false'); b.setAttribute('aria-label', voixOn ? 'Couper la voix' : 'Activer la voix'); b.innerHTML = voixOn ? BT.son : BT.muet; };
  sonIc(); if (!parler) q('.gc-son').hidden = true;
  if (parlerDefaut && !opts.parler && parlerDefaut.debloquer) parlerDefaut.debloquer();      /* iPhone : la voix doit démarrer pendant le geste */
  /* les boutons posés sur la carte suivent la hauteur du bandeau et de la barre du bas */
  const hauteurs = () => { el.style.setProperty('--gc-haut', q('.gc-haut').offsetHeight + 'px'); el.style.setProperty('--gc-bas', q('.gc-bas').offsetHeight + 'px'); el.style.setProperty('--gc-bh', q('.gc-band').offsetHeight + (q('.gc-puis').hidden ? 0 : q('.gc-puis').offsetHeight) + 'px'); };
  let ro = null; try { ro = new ResizeObserver(hauteurs); ro.observe(q('.gc-haut')); ro.observe(q('.gc-bas')); } catch (x) { } hauteurs();

  /* carte : seulement les rues du plan (rien à télécharger), avec le fond de carte si opts.fond */
  const glyphs = (opts.glyphs ? new URL(opts.glyphs, location.href).href : new URL('../glyphs/{fontstack}/{range}.pbf', SCRIPT || location.href).href).replace('%7Bfontstack%7D', '{fontstack}').replace('%7Brange%7D', '{range}');
  const z = ['interpolate', ['exponential', 1.6], ['zoom']];
  const W = [[12, 2, .7], [13, 2.8, 1.2], [14, 4, 2], [15, 6, 3.4], [16, 9.5, 6.5], [17, 15, 11], [18, 24, 18], [19, 38, 28]];
  const larg = add => [...z, ...W.flatMap(([zz, Mj, m]) => [zz, ['case', ['==', ['get', 'm'], 1], Mj + add, m + add]])];
  const voies = FC(ref.voies.map(v => ({ type: 'Feature', properties: { n: sur(v.nom), m: MAJ[v.highway] ? 1 : 0 }, geometry: { type: 'MultiLineString', coordinates: v.segs.map(g => g.map(p => [p.lon, p.lat])) } })));
  const cats = opts.categories && typeof opts.categories === 'object' ? opts.categories : {};
  const lieuxF = (Array.isArray(opts.lieux) ? opts.lieux : []).filter(l => l && isFinite(l.lat) && isFinite(l.lng) && l.nom).slice(0, 20000).map(l => {
    const c = (cats[l.cat] || {}).couleur || '#64748b';
    return { type: 'Feature', properties: { n: sur(l.nom), img: 'gl-' + (cats[l.cat] ? l.cat : 'autre'), r: [1, 2, 3].includes(+l.r) ? +l.r : 3, c: sombre ? eclaircir(c) : c }, geometry: { type: 'Point', coordinates: [+l.lng, +l.lat] } };
  });
  const enregF = (Array.isArray(opts.enregistres) ? opts.enregistres : []).filter(l => l && ENREG[l.type] && isFinite(l.lat) && isFinite(l.lng)).slice(0, 80)
    .map(l => ({ type: 'Feature', properties: { n: sur(l.nom || ENREG[l.type].nom), img: 'ge-' + l.type }, geometry: { type: 'Point', coordinates: [+l.lng, +l.lat] } }));
  const sources = { voies: { type: 'geojson', data: voies, tolerance: .3, buffer: 64 }, route: { type: 'geojson', data: FC() }, nums: { type: 'geojson', data: FC() }, lieux: { type: 'geojson', data: FC(lieuxF) }, enreg: { type: 'geojson', data: FC(enregF) } };
  const layers = [{ id: 'fond', type: 'background', paint: { 'background-color': C.fond } }];
  if (opts.fond) { sources.ofm = fondSource(); layers.push(...fondCouches(sombre)); }       /* fond OpenFreeMap, sous nos rues */
  const rond = { 'line-cap': 'round', 'line-join': 'round' };
  layers.push(
    { id: 'bord', type: 'line', source: 'voies', layout: rond, paint: { 'line-color': ['case', ['==', ['get', 'm'], 1], C.majB, C.rueB], 'line-width': larg(2.4) } },
    { id: 'voies', type: 'line', source: 'voies', layout: rond, paint: { 'line-color': ['case', ['==', ['get', 'm'], 1], C.maj, C.rue], 'line-width': larg(0) } },
    { id: 'route-b', type: 'line', source: 'route', layout: rond, paint: { 'line-color': C.routeB, 'line-width': [...z, 12, 7, 16, 16, 19, 34] } },
    { id: 'route', type: 'line', source: 'route', layout: rond, paint: { 'line-color': ['match', ['get', 't'], 1, C.lent, 2, C.bouche, 3, C.coupe, C.route], 'line-width': [...z, 12, 4.5, 16, 11, 19, 25] } },
    { id: 'nums', type: 'symbol', source: 'nums', minzoom: 17.2, layout: { 'text-field': ['get', 't'], 'text-font': ['NotoSansMedium'], 'text-size': 11.5, 'text-padding': 1 }, paint: { 'text-color': ['case', ['==', ['get', 'i'], 1], C.impair, C.txt], 'text-halo-color': C.halo, 'text-halo-width': 1.6 } },
    { id: 'noms', type: 'symbol', source: 'voies', minzoom: 14.5, layout: { 'text-field': ['get', 'n'], 'text-font': ['NotoSansMedium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 15, 11, 18, 15], 'symbol-placement': 'line', 'text-max-angle': 35, 'symbol-spacing': 260, 'text-padding': 2, 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'viewport' }, paint: { 'text-color': C.txt, 'text-halo-color': C.halo, 'text-halo-width': 1.8 } });
  /* lieux de la ville (pastilles nettes, par ordre d'importance comme sur la carte), puis les lieux enregistrés par-dessus */
  const coucheLieux = (id, minz, rang) => ({ id, type: 'symbol', source: 'lieux', minzoom: minz, filter: ['==', ['get', 'r'], rang],
    layout: { 'icon-image': ['get', 'img'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, .74, 16, .9, 18, 1], 'icon-padding': 2, 'symbol-sort-key': ['get', 'r'],
      'text-field': ['step', ['zoom'], '', 15.6, ['get', 'n']], 'text-font': ['NotoSansMedium'], 'text-size': 12.5, 'text-anchor': 'left', 'text-offset': [1.25, 0], 'text-optional': true, 'text-max-width': 9, 'text-padding': 2 },
    paint: { 'text-color': ['get', 'c'], 'text-halo-color': C.halo, 'text-halo-width': 1.7 } });
  layers.push(coucheLieux('lieux-1', 13.5, 1), coucheLieux('lieux-2', 15, 2), coucheLieux('lieux-3', 16.2, 3),
    { id: 'enreg', type: 'symbol', source: 'enreg', minzoom: 10, layout: { 'icon-image': ['get', 'img'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'text-field': ['step', ['zoom'], '', 13.5, ['get', 'n']], 'text-font': ['NotoSansMedium'], 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, .25], 'text-optional': true },
      paint: { 'text-color': C.txt, 'text-halo-color': C.halo, 'text-halo-width': 1.8 } });
  const d0 = M.dest;
  const map = new ML.Map({ container: q('.gc-carte'), style: { version: 8, glyphs, sources, layers }, center: [d0.lng, d0.lat], zoom: 15, attributionControl: false, maxPitch: 65, pitchWithRotate: true });
  /* crédits de la carte : complets à l'ouverture, puis un bouton (i) en haut à gauche, sous le bandeau de la manœuvre (retirés avec la carte) */
  credits(map, { lignes: typeof opts.credits === 'function' ? opts.credits : () => [['Rues', CR_OSM], ['Noms de rues', 'Itina Geo, plan provisoire']].concat(opts.fond ? [['Fond de carte', CR_OFM]] : []),
    coin: 'top-left' });
  const pinEl = document.createElement('div'); pinEl.innerHTML = '<svg class="gc-pin" viewBox="0 0 30 42" aria-hidden="true"><path d="M15 41C15 41 28 25 28 14.5A13 13 0 0 0 2 14.5C2 25 15 41 15 41z" fill="#e5383b" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14.5" r="5" fill="#fff"/></svg>';
  new ML.Marker({ element: pinEl, anchor: 'bottom' }).setLngLat([(d0.porte || d0).lng, (d0.porte || d0).lat]).addTo(map);
  /* pastilles dessinées à la demande, à la résolution de l'écran */
  map.on('styleimagemissing', ev => {
    const id = ev.id;
    if (id.startsWith('gl-')) { const c = cats[id.slice(3)] || { couleur: '#64748b', ic: '<circle cx="12" cy="12" r="4"/>' }; pastille(map, id, c.couleur, c.ic, 26); }
    else if (id.startsWith('ge-') && ENREG[id.slice(3)]) { const E = ENREG[id.slice(3)]; pastille(map, id, E.c, E.ic, 32, 'epingle'); }
  });
  const moiEl = document.createElement('div'); moiEl.className = 'gc-moi';
  moiEl.innerHTML = '<svg viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21" fill="' + C.moi + '" fill-opacity=".22"/><path d="M23 6 34.5 35 23 28.8 11.5 35z" fill="' + C.moi + '" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/></svg>';
  const moi = new ML.Marker({ element: moiEl, rotationAlignment: 'map', pitchAlignment: 'map' });
  /* signalements sur la carte du guidage */
  let marquesSig = [];
  const dessinerSig = () => {
    marquesSig.forEach(m => m.remove()); marquesSig = [];
    for (const g of sigs) {
      if (!g || !SIGNALEMENTS[g.type] || !isFinite(g.lat) || !isFinite(g.lng)) continue;
      const e = document.createElement('div'); e.className = 'gc-mks'; e.style.background = SIGNALEMENTS[g.type].c; e.innerHTML = icSig(g.type); e.title = SIGNALEMENTS[g.type].nom;
      marquesSig.push(new ML.Marker({ element: e }).setLngLat([+g.lng, +g.lat]).addTo(map));
    }
  };
  dessinerSig();
  let tRetour = 0, pret = false, suivre = true, tSuivi = 0, affiche = null, anim = 0, enAttente = null, tPos = 0, fini = false, nordEnHaut = false, detailsOuvert = false;
  /* aperçu : itinéraire préparé (PA), étape montrée (-1 = vue d'ensemble), démonstration (moteur MD, minuterie, position simulée) */
  let vue = 'direct', loin = false, PA = null, etape = -1, MD = null, lecture = null, simS = 0, simT = 0, demoProche = false;
  const actif = () => vue === 'apercu' && MD ? MD : M;
  const coords = P => P.pts.map(p => [p.lng, p.lat]);
  /* signalements sur un itinéraire quelconque (aperçu, démonstration), avec la liste du moteur */
  let cacheSig = { sig: null, _sigP: null };
  const sigSur = P => { if (!P) return []; if (cacheSig.sig !== M.sig) cacheSig = { sig: M.sig, _sigP: null }; return Moteur.prototype._sigSur.call(cacheSig, P); };
  /* prête dès que le style est chargé : on n'attend pas le fond de carte (sans réseau, sa description ne vient jamais :
     « load » et isStyleLoaded() attendraient sans fin) */
  const quandPret = f => { const essai = () => { if (fini) return; if (map.getLayer('fond')) f(); else setTimeout(essai, 80); }; setTimeout(essai, 0); };
  quandPret(() => {
    if (pret) return;
    pret = true;
    if (el.clientWidth >= 1000 && el.clientHeight >= 620 && !listeOuverte) basculerListe(true);
    /* démonstration lancée avant la fin du chargement : elle continue (montrerEtape l'arrêterait) */
    if (vue === 'apercu') { if (lecture) { dessinerTrajet(PA, 0); if (enAttente) { const e = enAttente; enAttente = null; afficher(e); } } else montrerEtape(etape); return; }
    if (M.P) dessinerTrajet(M.P, 0);
    if (loin) { map.jumpTo({ center: [d0.lng, d0.lat], zoom: 15.5, pitch: 0, bearing: 0 }); return; }
    if (enAttente) { const e = enAttente; enAttente = null; afficher(e); } else if (M.P) ensemble(coords(M.P), 0);
  });
  const dessinerRoute = c => { if (pret && map.getSource('route')) map.getSource('route').setData(FC(c && c.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } }] : [])); };
  /* trafic d'après les signalements des conducteurs, en couleurs : orange = ralenti (travaux, route inondée, danger),
     rouge = bouché (embouteillage : la file d'attente en amont ; accident), rouge foncé = route coupée */
  const TRAFIC = { bouchon: { t: 2, avant: 350, apres: 60 }, accident: { t: 2, avant: 250, apres: 60 }, travaux: { t: 1, avant: 120, apres: 120 }, inondation: { t: 1, avant: 100, apres: 100 }, danger: { t: 1, avant: 60, apres: 60 }, coupee: { t: 3, avant: 60, apres: 60 } };
  const trafic = P => { const l = []; for (const x of sigSur(P)) { const r = TRAFIC[x.g.type]; if (r) l.push([Math.max(0, x.s - r.avant), Math.min(P.total, x.s + r.apres), r.t]); } return l; };
  const niveau = (I, m) => { let t = 0; for (const [a, b, tt] of I) if (m >= a && m <= b && tt > t) t = tt; return t; };
  const morceau = (P, a, b) => { const A = pointLL(P, a), B = pointLL(P, b), c = [[A.lng, A.lat]]; for (let i = indice(P, a); i < P.pts.length && P.cum[i] < b; i++) c.push([P.pts[i].lng, P.pts[i].lat]); c.push([B.lng, B.lat]); return c; };
  /* le trajet à partir de s0 (la position affichée en premier point), découpé selon le trafic */
  const dessinerTrajet = (P, s0, debut) => {
    if (!P) return dessinerRoute(null);
    const I = trafic(P), coupes = new Set([s0, P.total]);
    for (const [a, b] of I) { if (a > s0 && a < P.total) coupes.add(a); if (b > s0 && b < P.total) coupes.add(b); }
    const pts = [...coupes].sort((x, y) => x - y), f = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1]; if (b - a < 0.5) continue;
      const c = morceau(P, a, b); if (i === 0 && debut) c[0] = debut;
      if (c.length > 1) f.push({ type: 'Feature', properties: { t: niveau(I, (a + b) / 2) }, geometry: { type: 'LineString', coordinates: c } });
    }
    if (pret && map.getSource('route')) map.getSource('route').setData(FC(f));
    majProgTrafic(P, I);
  };
  /* barre de progression aux couleurs du trafic sur tout le trajet (la partie faite est grisée) */
  const majProgTrafic = (P, I) => {
    const pr = q('.gc-prog'); if (!P || !P.total) { pr.style.background = ''; return; }
    if (!I.length) { pr.style.background = ''; return; }
    const coul = [C.route, C.lent, C.bouche, C.coupe], N = 160, st = []; let prec = -1, debut = 0;
    for (let i = 0; i <= N; i++) { const t = i < N ? niveau(I, (i + .5) / N * P.total) : -2; if (t !== prec) { if (prec >= 0) st.push(coul[prec] + ' ' + (debut / N * 100).toFixed(2) + '% ' + (i / N * 100).toFixed(2) + '%'); prec = t; debut = i; } }
    pr.style.background = 'linear-gradient(90deg,' + st.join(',') + ')';
  };
  const numeros = () => {
    if (!pret || !ref.numerosDans) return;
    const e = actif().dernier, cible = d0.porte || d0;
    const pres = !opts.etape && (vue === 'apercu' && !lecture ? PA && etape >= PA.etapes.length - 1 : e && (e.restant.distance < 400 || e.etat === 'arrive'));
    if (map.getZoom() < 17.2 || !pres) { map.getSource('nums').setData(FC()); return; }
    /* numéros des portes autour de la destination, pour compter les portes à l'arrivée */
    const kx = 111320 * Math.cos(cible.lat * RAD), R = 170, dl = R / 110574, dg = R / kx;
    const n = ref.numerosDans(cible.lat - dl, cible.lng - dg, cible.lat + dl, cible.lng + dg, 600).filter(x => Math.hypot((x.lat - cible.lat) * 110574, (x.lng - cible.lng) * kx) <= R);
    map.getSource('nums').setData(FC(n.map(x => ({ type: 'Feature', properties: { t: String(x.numero), i: x.impair ? 1 : 0 }, geometry: { type: 'Point', coordinates: [x.lng, x.lat] } }))));
  };
  let tNum = 0; map.on('moveend', () => { clearTimeout(tNum); tNum = setTimeout(numeros, 120); });
  /* boussole : suit la rotation de la carte ; la toucher passe du sens de la marche (3D) au nord en haut (2D), comme sur Waze */
  const boussole = () => { const s = q('.gc-boussole svg'); if (s) s.style.transform = 'rotate(' + (-map.getBearing()) + 'deg)'; };
  map.on('rotate', boussole);
  /* rue où l'on roule, en bas de l'écran (cachée quand on a déplacé la carte) */
  const majPied = () => { const r = q('.gc-rue'); r.hidden = !suivre || !r.textContent || !q('.gc-centre').hidden; };
  const lacher = e => { if (e && e.originalEvent && !fini && Date.now() - tRetour > 1500) { suivre = false; tSuivi = Date.now(); q('.gc-centre').hidden = false; majPied(); } };
  ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'].forEach(ev => map.on(ev, lacher));
  const recentrer = () => { suivre = true; q('.gc-centre').hidden = true; majPied(); if (vue === 'apercu' && !lecture) { montrerEtape(etape); return; } const e = actif().dernier; if (e) camera(e, 600); };
  q('.gc-centre').onclick = recentrer;
  q('.gc-boussole').onclick = () => {
    nordEnHaut = !nordEnHaut; const b = q('.gc-boussole'); b.setAttribute('aria-pressed', nordEnHaut ? 'true' : 'false'); b.setAttribute('aria-label', nordEnHaut ? 'Sens de la marche' : 'Nord en haut');
    message(nordEnHaut ? 'Nord en haut' : 'Carte dans le sens de la marche', 1600);
    if (vue === 'apercu' && !lecture) { if (etape >= 0) montrerEtape(etape); else map.easeTo({ bearing: 0, pitch: 0, duration: 500 }); return; }
    suivre = true; q('.gc-centre').hidden = true; majPied(); const e = actif().dernier; if (e) camera(e, 600); else map.easeTo({ bearing: 0, pitch: 0, duration: 500 });
  };
  q('.gc-son').onclick = () => { voixOn = !voixOn; ecrire('conakry-guidage-voix', voixOn ? '1' : '0'); sonIc(); if (!voixOn && parler && parler.taire) parler.taire(); };
  const zoomPour = e => { const v = e && e.vitesse; return actif().mode === 'pied' ? 18 : v == null ? 17.2 : v < 6 ? 17.6 : v < 12 ? 17 : 16.3; };
  let derniereVitesse = null;
  const marges = () => {
    const H = map.getContainer().clientHeight, bas = q('.gc-bas').offsetHeight, haut = q('.gc-haut').offsetHeight;
    return nordEnHaut ? { top: haut + 30, bottom: bas + 90, left: 0, right: 0 } : { top: Math.max(haut + 20, Math.round(H * 0.42)), bottom: bas + 10, left: 0, right: 0 };
  };
  function camera(e, duree) {
    if (!pret) return;
    map.easeTo({ center: [e.position.lng, e.position.lat], bearing: nordEnHaut ? 0 : e.cap == null ? map.getBearing() : e.cap, pitch: nordEnHaut ? 0 : 52, zoom: zoomPour({ vitesse: derniereVitesse }), padding: marges(), duration: duree, easing: x => x });
  }
  /* tout le trajet à l'écran (vue d'ensemble, comme sur Google Maps et Waze) */
  function ensemble(c, duree) {
    if (!pret || !c || c.length < 2) return;
    const xs = c.map(p => p[0]), ys = c.map(p => p[1]), haut = q('.gc-haut').offsetHeight, bas = q('.gc-bas').offsetHeight;
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: haut + 30, bottom: bas + 30, left: 40, right: 72 }, maxZoom: 17, bearing: 0, pitch: 0, duration: duree });
  }
  q('.gc-ens').onclick = () => {
    const e = actif().dernier, c = e && e.ligne && e.ligne.length > 1 ? e.ligne : PA ? coords(PA) : M.P ? coords(M.P) : null;
    if (!c) return;
    suivre = false; tSuivi = Date.now(); q('.gc-centre').hidden = false; majPied(); ensemble(c, 700);
  };
  function bouger(vers, duree) {
    cancelAnimationFrame(anim);
    if (!affiche) { affiche = vers; moi.setLngLat([vers.lng, vers.lat]).addTo(map); return; }
    const de = affiche, t0 = performance.now();
    const pas = now => { const k = Math.min(1, (now - t0) / duree); affiche = { lat: de.lat + (vers.lat - de.lat) * k, lng: de.lng + (vers.lng - de.lng) * k }; moi.setLngLat([affiche.lng, affiche.lat]); if (k < 1) anim = requestAnimationFrame(pas); };
    anim = requestAnimationFrame(pas);
  }
  let tMsg = 0;
  const message = (m, ms) => { const x = q('.gc-msg'); clearTimeout(tMsg); x.textContent = m || ''; x.hidden = !m; if (m && ms) tMsg = setTimeout(() => { x.hidden = true; }, ms); };
  function bandeau(b, suite, ensuite) {
    const ic = q('.gc-ic svg');
    ic.innerHTML = SVG[b.icone] || SVG['tout-droit'];
    ic.style.transform = b.icone === 'direct' && b.capDirect != null && pret ? 'rotate(' + Math.round(b.capDirect - map.getBearing()) + 'deg)' : '';
    q('.gc-d').textContent = b.distance == null ? '' : distanceTexte(b.distance);
    q('.gc-v').textContent = b.verbe || ''; q('.gc-n').textContent = b.nom || ''; q('.gc-s').textContent = b.sous || '';
    const puis = q('.gc-puis'), liste = !q('.gc-liste').hidden;
    if (suite) { puis.hidden = false; puis.className = 'gc-puis proche'; puis.innerHTML = '<span class="gc-pl">Puis</span><svg viewBox="0 0 48 48" aria-hidden="true">' + (SVG[suite.icone] || '') + '</svg><span class="gc-pn">' + esc(suite.nom || suite.verbe || '') + '</span>'; }
    else if (ensuite && !liste) { puis.hidden = false; puis.className = 'gc-puis'; puis.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true">' + (SVG[ensuite.icone] || SVG['tout-droit']) + '</svg><span class="gc-pn">' + esc(ensuite.nom || ensuite.verbe || '') + '</span>' + (ensuite.distance != null ? '<em>' + distanceTexte(ensuite.distance) + '</em>' : ''); }
    else puis.hidden = true;
    q('.gc-haut').classList.toggle('avec-puis', !puis.hidden || liste);
  }
  /* toutes les étapes qui suivent : la longueur de chaque étape, puis la destination */
  let listeOuverte = false;
  function remplirListe() {
    const L = q('.gc-liste'); if (L.hidden) return;
    const A = actif(), apercuFixe = vue === 'apercu' && !lecture, P = apercuFixe ? PA : A.P;
    if (!P) { L.innerHTML = ''; return; }
    const s = apercuFixe ? (PA && etape > 0 && etape < PA.etapes.length ? PA.etapes[etape].debut : 0) : A.s || 0, E = P.etapes, l = [];
    const proche = A.dernier && A.dernier.suite && !apercuFixe;
    let premiere = true;
    for (let i = 0; i < E.length; i++) {
      const x = E[i]; if (x.debut <= s + 3) continue;
      if (premiere) { premiere = false; continue; }                          /* déjà dans le bandeau */
      if (proche && l.length === 0 && E[i - 1] && x.debut - E[i - 1].debut <= 100) continue;   /* déjà dans « Puis » */
      const fin = i + 1 < E.length ? E[i + 1].debut : P.total;
      l.push('<li><svg viewBox="0 0 48 48" aria-hidden="true">' + (SVG[x.manoeuvre] || SVG['tout-droit']) + '</svg><span><b>' + esc(x.nom || x.verbe) + '</b>' + (x.nom ? '<small>' + esc(x.verbe) + '</small>' : '') + '</span><em>' + distanceTexte(Math.max(0, fin - x.debut)) + '</em></li>');
    }
    l.push('<li class="gc-lfin"><svg viewBox="0 0 48 48" aria-hidden="true">' + SVG.arrivee + '</svg><span><b>' + esc(d0.titre || 'Destination') + '</b>' + (d0.sousTitre ? '<small>' + esc(d0.sousTitre) + '</small>' : '') + '</span></li>');
    L.innerHTML = '<ul>' + l.join('') + '</ul>';
  }
  const basculerListe = o => {
    listeOuverte = o == null ? !listeOuverte : o;
    q('.gc-liste').hidden = !listeOuverte; q('.gc-lb').setAttribute('aria-expanded', listeOuverte ? 'true' : 'false'); el.classList.toggle('liste', listeOuverte);
    remplirListe(); const e = actif().dernier; if (e && vue === 'direct') bandeau(e.bandeau, e.suite, e.ensuite); else q('.gc-haut').classList.toggle('avec-puis', listeOuverte || !q('.gc-puis').hidden);
    hauteurs();
  };
  q('.gc-lb').onclick = ev => { ev.stopPropagation(); basculerListe(); };
  q('.gc-band').onclick = () => basculerListe();
  /* rue où l'on roule, avec la commune et la ville (« Kaloum, Conakry »), en bas de l'écran */
  let ici = { t: 0, p: null, txt: '' };
  const lieuDe = p => {
    if (!p || !isFinite(p.lat) || !ref.adresse) return '';
    const n = Date.now();
    if (ici.p && n - ici.t < 4000 && km(ici.p, p) < 0.08) return ici.txt;
    let txt = '';
    try { const a = ref.adresse(p.lat, p.lng); if (a) { const c = a.commune && a.commune.nom, v = a.ville || opts.ville || (ref.ville && ref.ville.nom) || ''; txt = c && v && c !== v ? c + ', ' + v : (c || v || ''); } } catch (x) { }
    ici = { t: n, p: { lat: p.lat, lng: p.lng }, txt }; return txt;
  };
  const rue = (nom, p) => { const r = q('.gc-rue'), t = nom ? lieuDe(p) : ''; r.querySelector('b').textContent = nom || ''; r.querySelector('span').textContent = t; r.querySelector('span').hidden = !t; majPied(); };
  /* signalement devant soi : carte sous le bandeau, avec « Toujours là ? » si l'appli le demande */
  const avisDonnes = new Set();
  let alerteVue = null;
  function montrerAlerte(a) {
    const box = q('.gc-alerte');
    if (!a || avisDonnes.has(a.id)) { box.hidden = true; alerteVue = null; return; }
    if (!alerteVue || alerteVue.id !== a.id) {
      q('.gc-alerte .gc-sr').style.background = SIGNALEMENTS[a.type].c; q('.gc-alerte .gc-sr').innerHTML = icSig(a.type);
      q('.gc-at b').textContent = a.nom; q('.gc-aa').hidden = typeof opts.surAvis !== 'function';
    }
    alerteVue = a; q('.gc-at span').textContent = a.distance < 15 ? 'ici' : 'dans ' + distanceTexte(a.distance);
    box.hidden = false;
  }
  const avis = la => {
    const a = alerteVue; if (!a) return;
    avisDonnes.add(a.id); q('.gc-alerte').hidden = true;
    try { opts.surAvis(a.id, la); } catch (x) { }
    if (!la) { sigs = sigs.filter(g => String(g.id) !== a.id); M.signalements(sigs); if (MD) MD.signalements(sigs); dessinerSig(); }
    message(la ? 'Merci ! Signalement confirmé.' : 'Merci ! Signalement retiré.', 2200);
  };
  q('.gc-oui').onclick = () => avis(true); q('.gc-non').onclick = () => avis(false);
  /* détails du trajet (comme le volet de Waze) : destination, prochaines étapes, signalements, partager l'arrivée */
  function remplirDetails() {
    const D = q('.gc-details'), A = actif(), apercuFixe = vue === 'apercu' && !lecture;
    const P = apercuFixe ? PA : A.P;
    const s = apercuFixe ? (PA && etape > 0 && etape < PA.etapes.length ? PA.etapes[etape].debut : 0) : A.s || 0;
    const prochaines = P ? P.etapes.filter(x => x.debut > s + 3).slice(0, 4) : [];
    const ev = sigSur(P).filter(x => x.s > s - 8);
    const e = A.dernier, r = apercuFixe || !e ? null : total(e.restant);
    D.innerHTML = `<div class="gc-dest"><b>${esc(d0.titre)}</b><span>${esc(d0.sousTitre || '')}${r && r.duree != null && e.etat !== 'arrive' ? ' · arrivée ' + heureTexte(new Date(Date.now() + r.duree * 1000)) : ''}</span></div>
      ${prochaines.length ? `<ul class="gc-et">${prochaines.map(x => `<li><svg viewBox="0 0 48 48" aria-hidden="true">${SVG[x.manoeuvre] || SVG['tout-droit']}</svg><span>${esc(x.verbe)}${x.nom ? ' · <b>' + esc(x.nom) + '</b>' : ''}</span><em>${distanceTexte(Math.max(0, x.debut - s))}</em></li>`).join('')}</ul>` : ''}
      <div class="gc-ev${ev.length ? ' al' : ''}">${ev.length ? BT.alerte + esc(ev.length + (ev.length > 1 ? ' signalements' : ' signalement') + ' sur la suite du trajet : ' + ev.slice(0, 2).map(x => SIGNALEMENTS[x.g.type].nom.toLowerCase() + ' à ' + distanceTexte(Math.max(0, x.s - s))).join(', ')) : BT.ok + 'Aucun événement sur la suite du trajet'}</div>
      ${typeof opts.surPartage === 'function' || peutSignaler ? `<div class="gc-dact">${typeof opts.surPartage === 'function' && !apercuFixe ? `<button type="button" class="gc-b gc-partage">${BT.partager}Partager l'arrivée</button>` : ''}${peutSignaler ? `<button type="button" class="gc-b gc-sig2">${BT.alerte}Signaler</button>` : ''}</div>` : ''}`;
    const pa = q('.gc-partage'); if (pa) pa.onclick = () => { const e2 = actif().dernier, r2 = e2 && total(e2.restant); if (!r2 || r2.duree == null) return; try { opts.surPartage({ arrivee: new Date(Date.now() + r2.duree * 1000), duree: r2.duree, distance: r2.distance, destination: { titre: d0.titre, sousTitre: d0.sousTitre } }); } catch (x) { } };
    const s2 = q('.gc-sig2'); if (s2) s2.onclick = ouvrirSig;
  }
  const basculerDetails = o => { detailsOuvert = o == null ? !detailsOuvert : o; el.classList.toggle('details', detailsOuvert); q('.gc-details').hidden = !detailsOuvert; q('.gc-etab').setAttribute('aria-expanded', detailsOuvert ? 'true' : 'false'); if (detailsOuvert) remplirDetails(); };
  q('.gc-etab').onclick = () => basculerDetails();
  /* signaler pendant la conduite : à la position actuelle (ou simulée, en démonstration) */
  function ouvrirSig() { const s = q('.gc-sig'); if (s) { basculerDetails(false); s.hidden = false; } }
  if (peutSignaler) {
    q('.gc-sigbt').onclick = ouvrirSig;
    q('.gc-sigx').onclick = () => { q('.gc-sig').hidden = true; };
    q('.gc-sig').addEventListener('click', ev => { if (ev.target === q('.gc-sig')) q('.gc-sig').hidden = true; });
    el.querySelectorAll('.gc-sigb').forEach(b => b.onclick = () => {
      q('.gc-sig').hidden = true;
      const e = actif().dernier, demo = vue === 'apercu';
      const p = demo ? (MD && MD.dernier ? MD.dernier.position : PA ? pointLL(PA, etape > 0 && etape < PA.etapes.length ? PA.etapes[etape].debut : 0) : null) : e ? (e.gps || e.position) : null;
      if (!p) { message('Position inconnue : attendez le signal GPS.', 2600); return; }
      const t = b.dataset.sig, pos = { lat: +p.lat, lng: +p.lng };
      try { opts.surSignalement(t, pos); } catch (x) { }
      sigs = sigs.concat([{ id: 'ici-' + Date.now().toString(36), type: t, lat: pos.lat, lng: pos.lng }]); dessinerSig();
      message('Merci ! ' + SIGNALEMENTS[t].nom + ' signalé' + (demo ? ' (démonstration)' : '') + '.', 2600);
    });
  }
  function afficher(e) {
    if (!e) return;
    if (!pret) { enAttente = e; return; }
    el.classList.toggle('sans', e.etat === 'sans-chemin'); el.classList.toggle('arrive', e.etat === 'arrive'); el.classList.toggle('hors', e.etat === 'hors-route');
    bandeau(e.bandeau, e.suite, e.ensuite);
    const r = total(e.restant);
    if (e.etat === 'arrive') eta('', 'Arrivée', '', M.dest.titre + (M.dest.sousTitre ? ' · ' + M.dest.sousTitre : ''));
    else if (r.duree == null) eta('', distanceTexte(r.distance), '', 'à vol d\'oiseau, aucun chemin sur le plan');
    else eta(dureeTexte(r.duree), heureTexte(new Date(Date.now() + r.duree * 1000)), distanceTexte(r.distance), 'vers ' + M.dest.titre);
    progression(e);
    const vt = q('.gc-vit'), v = e.vitesse;
    if (v != null && isFinite(v) && actif().mode !== 'pied' && e.etat !== 'arrive') { const kmh = Math.round(Math.max(0, v) * 3.6); vt.hidden = false; q('.gc-vit b').textContent = kmh; vt.style.setProperty('--p', Math.min(kmh / 130, 1).toFixed(3)); } else vt.hidden = true;
    rue(e.etat === 'arrive' ? '' : e.rue || '', e.position);
    montrerAlerte(e.alerte);
    if (detailsOuvert) remplirDetails();
    if (listeOuverte) remplirListe();
    { const A = actif(); if (e.etat === 'arrive') dessinerRoute([]); else if (A.P && (e.etat === 'route' || e.etat === 'recalcul')) dessinerTrajet(A.P, A.s || 0, [e.position.lng, e.position.lat]); else dessinerRoute(e.ligne); }
    bouger(e.position, 900);
    if (e.cap != null) moi.setRotation(e.cap);
    if (suivre || Date.now() - tSuivi > 15000) { if (!suivre) { suivre = true; q('.gc-centre').hidden = true; majPied(); } camera(e, 900); }
    if (vue === 'direct') message(e.imprecis ? 'Signal GPS faible : position approximative.' : e.etat === 'recalcul' ? 'Nouvel itinéraire' : '');
  }
  /* une position (vraie ou simulée) passe par le moteur : voix, état pour l'appli (jamais en démonstration), écran */
  function traiter(moteur, p, demo) {
    derniereVitesse = p.vitesse == null || !isFinite(p.vitesse) ? derniereVitesse : p.vitesse;
    const e = moteur.maj(p);
    if (!e) return null;
    /* la voix et l'état partent tout de suite, même si la carte n'est pas encore affichée */
    if (voixOn && parler) for (const a of e.annonces) parler(a.texte, a.prio);
    if (!demo && opts.surEtat) try { opts.surEtat(e, p); } catch (x) { }
    afficher(e); return e;
  }
  /* trop loin de la ville (par exemple en France) : pas de faux guidage « à 4 690 km », mais la destination et l'aperçu */
  function montrerLoin(p) {
    const d = km(p, d0), ville = ref.ville && ref.ville.nom ? ref.ville.nom : 'la destination';
    q('.gc-loin b').textContent = 'Vous êtes à ' + (d >= 100 ? Math.round(d).toLocaleString('fr-FR') : nombre(d, d < 10 ? 1 : 0)) + ' km de ' + ville;
    if (loin) return;
    loin = true;
    q('.gc-loin p').textContent = DEMO_OK ? 'Le guidage en direct démarre quand vous êtes sur place, avec le GPS du téléphone. En attendant, regardez le trajet étape par étape, ou jouez-le en démonstration' + (M.P ? '.' : ', depuis une rue proche de la destination.')
      : 'Le guidage démarre tout seul dès que vous arrivez' + (ref.ville && ref.ville.nom ? ' à ' + ref.ville.nom : ' près de la destination') + ', avec le GPS du téléphone. Laissez cet écran ouvert, ou touchez « Terminer » et relancez « Y aller » une fois sur place.';
    q('.gc-loin').hidden = false; message('');
    el.classList.remove('sans', 'hors', 'arrive');
    bandeau({ icone: 'arrivee', distance: null, verbe: 'Destination', nom: d0.titre, sous: d0.sousTitre }, null);
    eta('', '—', '', d0.titre); q('.gc-prog').hidden = true;
    q('.gc-vit').hidden = true; rue(''); montrerAlerte(null);
    moi.remove(); affiche = null;
    if (pret) map.jumpTo({ center: [d0.lng, d0.lat], zoom: 15.5, pitch: 0, bearing: 0 });
  }
  /* vitesse et sens de marche : ceux du GPS ; sinon (certains téléphones ne les donnent pas, iOS envoie -1) estimés d'après
     les deux dernières positions, pour que le compteur et l'orientation de la carte marchent partout, comme sur Waze ou Coyote */
  let precPos = null;
  function completer(p) {
    const t = isFinite(p.t) ? p.t : Date.now(), q0 = precPos, out = Object.assign({}, p);
    const num = x => typeof x === 'number' && isFinite(x) && x >= 0;     /* null >= 0 est vrai en JavaScript : on teste le type */
    if (!num(out.vitesse)) out.vitesse = null;
    if (!num(out.cap)) out.cap = null;
    precPos = { lat: p.lat, lng: p.lng, t };
    if (!q0 || !(p.precision == null || p.precision <= 60)) return out;
    const dt = (t - q0.t) / 1000, d = km(q0, p) * 1000;
    if (!(dt > 0.4 && dt < 15)) return out;
    if (out.vitesse == null) out.vitesse = d < 1.5 ? 0 : Math.min(d / dt, 70);
    if (out.cap == null && d > 4) { const pr = plan(p.lat), a = pr(q0), b = pr(p); out.cap = capDe(b.x - a.x, b.y - a.y); }
    return out;
  }
  function position(p) {
    if (fini || !p || !isFinite(p.lat) || !isFinite(p.lng)) return null;
    p = completer(p);
    tPos = Date.now();
    if (vue === 'apercu') return null;                 /* l'aperçu ne suit pas le GPS */
    if (horsPlan(ref, p) > LOIN) { montrerLoin(p); return null; }
    if (loin) { loin = false; q('.gc-loin').hidden = true; }
    return traiter(M, p, false);
  }

  /* ---------- aperçu du trajet et démonstration ---------- */
  function passerApercu() {
    if (!PA && M.P) PA = M.P;
    if (!PA && DEMO_OK) { const it = departDemo(ref, d0, M.mode); if (it) { PA = preparer(it); demoProche = true; } }
    if (!PA) { message('Aucun trajet à montrer : choisissez un départ sur la carte.'); return false; }
    vue = 'apercu'; loin = false; el.classList.add('apercu');
    q('.gc-loin').hidden = true; q('.gc-ctrl').hidden = false; q('.gc-ens').hidden = false; q('.gc-centre').hidden = true; message('');
    if (idGps != null) { try { navigator.geolocation.clearWatch(idGps); } catch (x) { } idGps = null; }
    suivre = true; montrerEtape(-1); return true;
  }
  const arreterLecture = () => { if (lecture) { clearInterval(lecture); lecture = null; } };
  function majCtrl() {
    const n = PA ? PA.etapes.length : 0, j = q('.gc-jouer');
    j.hidden = !DEMO_OK;
    j.innerHTML = lecture ? BT.pause + 'Pause' : MD && MD.fini ? BT.jouer + 'Rejouer' : BT.jouer + 'Démonstration';
    j.setAttribute('aria-pressed', lecture ? 'true' : 'false');
    q('.gc-prec').disabled = etape <= -1; q('.gc-suiv').disabled = etape >= n;
    q('.gc-eta small').textContent = (lecture ? 'Démonstration : position simulée' : 'Aperçu du trajet' + (demoProche ? ', depuis une rue proche' : '')) + ' · Rues © OpenStreetMap';
  }
  function montrerEtape(i) {
    if (!PA) return;
    arreterLecture(); if (MD && MD.fini) MD = null;
    const n = PA.etapes.length; etape = Math.max(-1, Math.min(n, i));
    el.classList.remove('sans', 'hors'); el.classList.toggle('arrive', etape === n);
    let b, pt;
    if (etape === -1) {
      b = { icone: 'apercu', distance: PA.total, verbe: 'Aperçu du trajet ' + (MODE_TXT[M.mode] || ''), nom: d0.titre, sous: dureeTexte(PA.it.duree) + ' par la route · ' + n + (n > 1 ? ' étapes' : ' étape') };
      pt = pointLL(PA, 0);
    } else if (etape < n) {
      const e = PA.etapes[etape];
      b = { icone: e.manoeuvre, distance: null, verbe: e.verbe, nom: e.nom, sous: 'Étape ' + (etape + 1) + ' sur ' + n + ' · ' + distanceTexte(e.distance) };
      pt = pointLL(PA, e.debut);
    } else {
      const cote = Moteur.prototype.cote.call({ P: PA, dest: d0 });
      b = { icone: 'arrivee', distance: null, verbe: 'Vous êtes à destination', nom: d0.titre, sous: cote ? 'Porte à votre ' + cote : d0.sousTitre };
      pt = pointLL(PA, PA.total);
    }
    bandeau(b, null);
    eta(dureeTexte(PA.it.duree), '', distanceTexte(PA.total), 'par la route · ' + (MODE_TXT[M.mode] || ''));
    q('.gc-vit').hidden = true; rue(etape >= 0 && etape < n ? PA.etapes[etape].nom || '' : '', etape >= 0 && etape < n ? PA.etapes[etape].position : null);
    if (listeOuverte) remplirListe();
    const devant = etape >= 0 && etape < n ? sigSur(PA).find(x => x.s > (etape > 0 ? PA.etapes[etape].debut : 0) - 8) : null;
    montrerAlerte(devant ? { id: devant.g.id, type: devant.g.type, nom: SIGNALEMENTS[devant.g.type].nom, distance: Math.round(Math.max(0, devant.s - PA.etapes[etape].debut)) } : null);
    majCtrl(); if (detailsOuvert) remplirDetails();
    if (!pret) return;                                   /* la carte se placera à son chargement */
    dessinerTrajet(PA, 0);
    bouger(pt, 500); if (pt.cap != null) moi.setRotation(pt.cap);
    suivre = true; q('.gc-centre').hidden = true; majPied();
    if (etape === -1) ensemble(coords(PA), 700);
    else map.easeTo({ center: [pt.lng, pt.lat], bearing: nordEnHaut || pt.cap == null ? (nordEnHaut ? 0 : map.getBearing()) : pt.cap, pitch: nordEnHaut ? 0 : 50, zoom: etape === n ? 18 : M.mode === 'pied' ? 18 : 17.3, padding: marges(), duration: 800 });
  }
  /* démonstration : un point simulé suit le trajet ; le vrai moteur donne bandeau, voix et arrivée, comme en direct */
  function tic() {
    if (!PA || !MD) return;
    const v = +opts.vitesseDemo || VITESSE_DEMO[M.mode] || 16, p = pointLL(PA, simS);
    simT += 1000;
    traiter(MD, { lat: p.lat, lng: p.lng, precision: 5, cap: p.cap, vitesse: v, t: simT }, true);
    const n = PA.etapes.length; let k = 0; while (k + 1 < n && PA.etapes[k + 1].debut <= simS + 1) k++; etape = k;
    if (MD.fini || simS >= PA.total) { arreterLecture(); etape = n; majCtrl(); return; }
    simS = Math.min(PA.total, simS + v);
  }
  function jouer() {
    if (!DEMO_OK) return false;                          /* pas de position simulée sans { demonstration: true } */
    if (!PA && !passerApercu()) return;
    if (lecture) { arreterLecture(); majCtrl(); return; }
    const n = PA.etapes.length;
    simS = etape > 0 && etape < n ? PA.etapes[etape].debut : 0;
    MD = new Moteur(ref, adresse, optsMoteur(PA.it));
    if (simS > 15) { MD.s = simS; MD.dit.add('start'); MD.premier = false; }
    simT = Date.now(); suivre = true; q('.gc-centre').hidden = true;
    if (parlerDefaut && !opts.parler && parlerDefaut.debloquer) parlerDefaut.debloquer();
    lecture = setInterval(tic, 1000); majCtrl(); tic();
  }
  q('.gc-prec').onclick = () => montrerEtape(etape - 1);
  q('.gc-suiv').onclick = () => montrerEtape(etape + 1);
  q('.gc-jouer').onclick = jouer;
  if (q('.gc-voir')) q('.gc-voir').onclick = passerApercu;

  /* GPS du navigateur, sauf si l'appli donne la position elle-même (pas de GPS pour l'aperçu) */
  let veille = null, idGps = null;
  if (opts.vue === 'apercu') passerApercu();
  else if ((opts.positions || 'navigateur') === 'navigateur') {
    if (!navigator.geolocation) message('Ce navigateur ne donne pas la position.');
    else lancerGps();
  }
  function lancerGps() {
    idGps = navigator.geolocation.watchPosition(g => position({ lat: g.coords.latitude, lng: g.coords.longitude, precision: g.coords.accuracy, cap: g.coords.heading, vitesse: g.coords.speed, t: g.timestamp }),
      err => message(err.code === 1 ? 'Localisation refusée : autorisez-la pour être guidé.' : 'Recherche du signal GPS…'), { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  }
  const perdu = setInterval(() => { if (!fini && vue === 'direct' && !loin && tPos && Date.now() - tPos > 15000) message('Signal GPS perdu…'); }, 5000);
  /* écran toujours allumé pendant le guidage */
  let verrou = null;
  const garder = async () => { try { if (navigator.wakeLock && document.visibilityState === 'visible') verrou = await navigator.wakeLock.request('screen'); } catch (x) { } };
  /* retour dans l'appli : l'écran reste allumé, la carte se recentre seule sur la position (sans toucher « Recentrer ») et
     le GPS repart s'il s'était endormi pendant que l'appli était fermée ; la progression reprend là où l'on est arrivé */
  const vis = () => {
    if (document.visibilityState !== 'visible' || fini) return;
    garder();
    if (vue !== 'direct' || Date.now() - tRetour < 800) return;
    tRetour = Date.now();
    if (idGps != null && (!tPos || Date.now() - tPos > 10000)) { try { navigator.geolocation.clearWatch(idGps); } catch (x) { } idGps = null; lancerGps(); }
    recentrer();
  };
  garder(); document.addEventListener('visibilitychange', vis); window.addEventListener('pageshow', vis); window.addEventListener('focus', vis);
  function arreter(raison) {
    if (fini && !el.isConnected) return;
    fini = true; arreterLecture(); cancelAnimationFrame(anim); clearInterval(perdu); clearTimeout(tNum); clearTimeout(tMsg);
    if (idGps != null) try { navigator.geolocation.clearWatch(idGps); } catch (x) { }
    if (ro) try { ro.disconnect(); } catch (x) { }
    document.removeEventListener('visibilitychange', vis); window.removeEventListener('pageshow', vis); window.removeEventListener('focus', vis);
    try { if (verrou) verrou.release(); } catch (x) { }
    if (parler && parler.taire) parler.taire();
    try { map.remove(); } catch (x) { }
    el.remove();
    if (opts.surFin) try { opts.surFin(raison || 'termine', vue === 'apercu' ? null : M.dernier); } catch (x) { }
  }
  q('.gc-fin').onclick = () => arreter(vue === 'apercu' ? 'apercu' : M.fini ? 'arrive' : 'termine');
  /* nouveaux signalements pendant le guidage (par exemple reçus du serveur) */
  const signalements = l => { sigs = Array.isArray(l) ? l.slice() : []; M.signalements(sigs); if (MD) MD.signalements(sigs); dessinerSig(); if (detailsOuvert) remplirDetails(); };
  const api = { position, arreter, moteur: M, carte: map, recentrer, apercu: passerApercu, jouer, signalements, get vue() { return vue; }, get demo() { return MD; } };
  el.guidage = api;
  return api;
}

/* ---------- fond de carte « plan » : OpenFreeMap ----------
   Tuiles vectorielles d'OpenFreeMap (schéma OpenMapTiles, données OpenStreetMap) : gratuites, sans clé ni compte, sans limite.
   Seules les couches de fond sont gardées (eau, verdure, routes, voies ferrées, frontières des pays), d'après les styles
   Positron (jour) et Dark (nuit) d'OpenFreeMap (github.com/hyperknot/openfreemap-styles, licence MIT ; dessin OpenMapTiles
   sous CC BY 4.0) : ni noms, ni bâtiments, ni fond uni, pour que nos rues, nos noms et nos bâtiments se posent dessus.
   Le crédit à afficher (« OpenFreeMap © OpenMapTiles, données © OpenStreetMap ») est dans CR_OFM.
   fond.source() : la source « ofm » ; fond.couches(nuit, visible) : ses couches (identifiants « ofm-… ») ;
   fond.poser(carte, nuit, avant, visible) : remplace les couches (changement jour / nuit) ; fond.voir(carte, oui) : affiche ou cache ;
   fond.relancer(carte, nuit, avant, visible) : nouvel essai si le fond n'a pas pu se charger (à appeler quand le réseau revient).
   Ne pas attendre map.isStyleLoaded() ni l'événement « load » : sans réseau, la description du fond ne vient jamais. */
const OFM_URL = 'https://tiles.openfreemap.org/planet';
const OFM_COUCHES = {"jour":[{"id":"ofm-park","type":"fill","source":"ofm","source-layer":"park","filter":["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],"paint":{"fill-color":"rgb(230, 233, 229)"}},{"id":"ofm-water","type":"fill","source":"ofm","source-layer":"water","filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["!=",["get","brunnel"],"tunnel"]],"paint":{"fill-antialias":true,"fill-color":"rgb(194, 200, 202)"}},{"id":"ofm-landuse_residential","type":"fill","source":"ofm","source-layer":"landuse","maxzoom":16,"filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["==",["get","class"],"residential"]],"paint":{"fill-color":"rgb(234, 234, 230)","fill-opacity":["interpolate",["exponential",0.6],["zoom"],8,0.8,9,0.6]}},{"id":"ofm-landcover_wood","type":"fill","source":"ofm","source-layer":"landcover","minzoom":10,"filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["==",["get","class"],"wood"]],"paint":{"fill-color":"rgb(220,224,220)","fill-opacity":["interpolate",["linear"],["zoom"],8,0,12,1]}},{"id":"ofm-waterway","type":"line","source":"ofm","source-layer":"waterway","filter":["match",["geometry-type"],["LineString","MultiLineString"],true,false],"paint":{"line-color":"hsl(195,17%,78%)"}},{"id":"ofm-tunnel_motorway_casing","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","brunnel"],"tunnel"],["==",["get","class"],"motorway"]]],"layout":{"line-cap":"butt","line-join":"miter"},"paint":{"line-color":"rgb(213, 213, 213)","line-opacity":1,"line-width":["interpolate",["exponential",1.4],["zoom"],5.8,0,6,3,20,40]}},{"id":"ofm-tunnel_motorway_inner","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","brunnel"],"tunnel"],["==",["get","class"],"motorway"]]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"rgb(234,234,234)","line-width":["interpolate",["exponential",1.4],["zoom"],4,2,6,1.3,20,30]}},{"id":"ofm-aeroway-taxiway","type":"line","source":"ofm","source-layer":"aeroway","minzoom":12,"filter":["match",["get","class"],["taxiway"],true,false],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"hsl(0,0%,88%)","line-opacity":1,"line-width":["interpolate",["exponential",1.55],["zoom"],13,1.8,20,20]}},{"id":"ofm-aeroway-runway-casing","type":"line","source":"ofm","source-layer":"aeroway","minzoom":11,"filter":["match",["get","class"],["runway"],true,false],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"hsl(0,0%,88%)","line-opacity":1,"line-width":["interpolate",["exponential",1.5],["zoom"],11,6,17,55]}},{"id":"ofm-aeroway-area","type":"fill","source":"ofm","source-layer":"aeroway","minzoom":4,"filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["match",["get","class"],["runway","taxiway"],true,false]],"paint":{"fill-color":"rgba(255, 255, 255, 1)","fill-opacity":["interpolate",["linear"],["zoom"],13,0,14,1]}},{"id":"ofm-aeroway-runway","type":"line","source":"ofm","source-layer":"aeroway","minzoom":11,"filter":["all",["match",["get","class"],["runway"],true,false],["match",["geometry-type"],["LineString","MultiLineString"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"rgba(255, 255, 255, 1)","line-opacity":1,"line-width":["interpolate",["exponential",1.5],["zoom"],11,4,17,50]}},{"id":"ofm-road_area_pier","type":"fill","source":"ofm","source-layer":"transportation","filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["==",["get","class"],"pier"]],"paint":{"fill-antialias":true,"fill-color":"rgb(242,243,240)"}},{"id":"ofm-road_pier","type":"line","source":"ofm","source-layer":"transportation","filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["pier"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"rgb(242,243,240)","line-width":["interpolate",["exponential",1.2],["zoom"],15,1,17,4]}},{"id":"ofm-highway_path","type":"line","source":"ofm","source-layer":"transportation","filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"path"]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"rgb(234, 234, 234)","line-opacity":0.9,"line-width":["interpolate",["exponential",1.2],["zoom"],13,1,20,10]}},{"id":"ofm-highway_minor","type":"line","source":"ofm","source-layer":"transportation","minzoom":8,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["minor","service","track"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"hsl(0,0%,88%)","line-opacity":0.9,"line-width":["interpolate",["exponential",1.55],["zoom"],13,1.8,20,20]}},{"id":"ofm-highway_major_casing","type":"line","source":"ofm","source-layer":"transportation","minzoom":11,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["primary","secondary","tertiary","trunk"],true,false]],"layout":{"line-cap":"butt","line-join":"miter"},"paint":{"line-color":"rgb(213, 213, 213)","line-dasharray":[12,0],"line-width":["interpolate",["exponential",1.3],["zoom"],10,3,20,23]}},{"id":"ofm-highway_major_inner","type":"line","source":"ofm","source-layer":"transportation","minzoom":11,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["primary","secondary","tertiary","trunk"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"#fff","line-width":["interpolate",["exponential",1.3],["zoom"],10,2,20,20]}},{"id":"ofm-highway_major_subtle","type":"line","source":"ofm","source-layer":"transportation","maxzoom":11,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["primary","secondary","tertiary","trunk"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"hsla(0,0%,85%,0.69)","line-width":2}},{"id":"ofm-highway_motorway_casing","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["match",["get","brunnel"],["bridge","tunnel"],false,true],["==",["get","class"],"motorway"]]],"layout":{"line-cap":"butt","line-join":"miter"},"paint":{"line-color":"rgb(213, 213, 213)","line-dasharray":[2,0],"line-opacity":1,"line-width":["interpolate",["exponential",1.4],["zoom"],5.8,0,6,3,20,40]}},{"id":"ofm-highway_motorway_inner","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["match",["get","brunnel"],["bridge","tunnel"],false,true],["==",["get","class"],"motorway"]]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":["interpolate",["linear"],["zoom"],5.8,"hsla(0,0%,85%,0.53)",6,"#fff"],"line-width":["interpolate",["exponential",1.4],["zoom"],4,2,6,1.3,20,30]}},{"id":"ofm-highway_motorway_subtle","type":"line","source":"ofm","source-layer":"transportation","maxzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"motorway"]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"hsla(0,0%,85%,0.53)","line-width":["interpolate",["exponential",1.4],["zoom"],4,2,6,1.3]}},{"id":"ofm-railway_transit","type":"line","source":"ofm","source-layer":"transportation","minzoom":16,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","class"],"transit"],["match",["get","brunnel"],["tunnel"],false,true]]],"layout":{"line-join":"round"},"paint":{"line-color":"#dddddd","line-width":3}},{"id":"ofm-railway_transit_dashline","type":"line","source":"ofm","source-layer":"transportation","minzoom":16,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","class"],"transit"],["match",["get","brunnel"],["tunnel"],false,true]]],"layout":{"line-join":"round"},"paint":{"line-color":"#fafafa","line-dasharray":[3,3],"line-width":2}},{"id":"ofm-railway_service","type":"line","source":"ofm","source-layer":"transportation","minzoom":16,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","class"],"rail"],["has","service"]]],"layout":{"line-join":"round"},"paint":{"line-color":"#dddddd","line-width":3}},{"id":"ofm-railway_service_dashline","type":"line","source":"ofm","source-layer":"transportation","minzoom":16,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"rail"],["has","service"]],"layout":{"line-join":"round"},"paint":{"line-color":"#fafafa","line-dasharray":[3,3],"line-width":2}},{"id":"ofm-railway","type":"line","source":"ofm","source-layer":"transportation","minzoom":13,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["!",["has","service"]],["==",["get","class"],"rail"]]],"layout":{"line-join":"round"},"paint":{"line-color":"#dddddd","line-width":["interpolate",["exponential",1.3],["zoom"],16,3,20,7]}},{"id":"ofm-railway_dashline","type":"line","source":"ofm","source-layer":"transportation","minzoom":13,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["!",["has","service"]],["==",["get","class"],"rail"]]],"layout":{"line-join":"round"},"paint":{"line-color":"#fafafa","line-dasharray":[3,3],"line-width":["interpolate",["exponential",1.3],["zoom"],16,2,20,6]}},{"id":"ofm-highway_motorway_bridge_casing","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","brunnel"],"bridge"],["==",["get","class"],"motorway"]]],"layout":{"line-cap":"butt","line-join":"miter"},"paint":{"line-color":"rgb(213, 213, 213)","line-dasharray":[2,0],"line-opacity":1,"line-width":["interpolate",["exponential",1.4],["zoom"],5.8,0,6,5,20,45]}},{"id":"ofm-highway_motorway_bridge_inner","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","brunnel"],"bridge"],["==",["get","class"],"motorway"]]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":["interpolate",["linear"],["zoom"],5.8,"hsla(0,0%,85%,0.53)",6,"#fff"],"line-width":["interpolate",["exponential",1.4],["zoom"],4,2,6,1.3,20,30]}},{"id":"ofm-boundary_2","type":"line","source":"ofm","source-layer":"boundary","filter":["all",["==",["get","admin_level"],2],["!=",["get","maritime"],1],["!=",["get","disputed"],1],["!",["has","claimed_by"]]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"hsl(0,0%,70%)","line-opacity":["interpolate",["linear"],["zoom"],0,0.4,4,1],"line-width":["interpolate",["linear"],["zoom"],3,1,5,1.2,12,3]}},{"id":"ofm-boundary_disputed","type":"line","source":"ofm","source-layer":"boundary","filter":["all",["!=",["get","maritime"],1],["==",["get","disputed"],1]],"paint":{"line-color":"hsl(0,0%,70%)","line-dasharray":[1,2],"line-width":["interpolate",["linear"],["zoom"],3,1,5,1.2,12,3]}}],"nuit":[{"id":"ofm-water","type":"fill","source":"ofm","source-layer":"water","filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["!=",["get","brunnel"],"tunnel"]],"paint":{"fill-antialias":false,"fill-color":"rgb(27 ,27 ,29)"}},{"id":"ofm-landuse_residential","type":"fill","source":"ofm","source-layer":"landuse","maxzoom":9,"filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["==",["get","class"],"residential"]],"paint":{"fill-color":"hsl(0,2%,5%)","fill-opacity":0.4}},{"id":"ofm-landcover_wood","type":"fill","source":"ofm","source-layer":"landcover","minzoom":10,"filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["==",["get","class"],"wood"]],"paint":{"fill-color":"rgb(32,32,32)","fill-opacity":["interpolate",["exponential",0.3],["zoom"],8,0,10,0.8,13,0.4],"fill-translate":[0,0]}},{"id":"ofm-landuse_park","type":"fill","source":"ofm","source-layer":"landuse","filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["==",["get","class"],"park"]],"paint":{"fill-color":"rgb(32,32,32)"}},{"id":"ofm-waterway","type":"line","source":"ofm","source-layer":"waterway","filter":["match",["geometry-type"],["LineString","MultiLineString"],true,false],"paint":{"line-color":"rgb(27 ,27 ,29)"}},{"id":"ofm-aeroway-taxiway","type":"line","source":"ofm","source-layer":"aeroway","minzoom":12,"filter":["match",["get","class"],["taxiway"],true,false],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"#181818","line-opacity":1,"line-width":["interpolate",["exponential",1.55],["zoom"],13,1.8,20,20]}},{"id":"ofm-aeroway-runway-casing","type":"line","source":"ofm","source-layer":"aeroway","minzoom":11,"filter":["match",["get","class"],["runway"],true,false],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"rgba(60,60,60,0.8)","line-opacity":1,"line-width":["interpolate",["exponential",1.5],["zoom"],11,5,17,55]}},{"id":"ofm-aeroway-area","type":"fill","source":"ofm","source-layer":"aeroway","minzoom":4,"filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["match",["get","class"],["runway","taxiway"],true,false]],"paint":{"fill-color":"#000","fill-opacity":1}},{"id":"ofm-aeroway-runway","type":"line","source":"ofm","source-layer":"aeroway","minzoom":11,"filter":["all",["match",["get","class"],["runway"],true,false],["match",["geometry-type"],["LineString","MultiLineString"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"#000","line-opacity":1,"line-width":["interpolate",["exponential",1.5],["zoom"],11,4,17,50]}},{"id":"ofm-road_area_pier","type":"fill","source":"ofm","source-layer":"transportation","filter":["all",["match",["geometry-type"],["MultiPolygon","Polygon"],true,false],["==",["get","class"],"pier"]],"paint":{"fill-antialias":true,"fill-color":"rgb(12,12,12)"}},{"id":"ofm-road_pier","type":"line","source":"ofm","source-layer":"transportation","filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["pier"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"rgb(12,12,12)","line-width":["interpolate",["exponential",1.2],["zoom"],15,1,17,4]}},{"id":"ofm-highway_path","type":"line","source":"ofm","source-layer":"transportation","filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"path"]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"rgb(27 ,27 ,29)","line-dasharray":[1.5,1.5],"line-opacity":0.9,"line-width":["interpolate",["exponential",1.2],["zoom"],13,1,20,10]}},{"id":"ofm-highway_minor","type":"line","source":"ofm","source-layer":"transportation","minzoom":8,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["minor","service","track"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"#181818","line-opacity":0.9,"line-width":["interpolate",["exponential",1.55],["zoom"],13,1.8,20,20]}},{"id":"ofm-highway_major_casing","type":"line","source":"ofm","source-layer":"transportation","minzoom":11,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["primary","secondary","tertiary","trunk"],true,false]],"layout":{"line-cap":"butt","line-join":"miter"},"paint":{"line-color":"rgba(60,60,60,0.8)","line-dasharray":[12,0],"line-width":["interpolate",["exponential",1.3],["zoom"],10,3,20,23]}},{"id":"ofm-highway_major_inner","type":"line","source":"ofm","source-layer":"transportation","minzoom":11,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["primary","secondary","tertiary","trunk"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"hsl(0,0%,7%)","line-width":["interpolate",["exponential",1.3],["zoom"],10,2,20,20]}},{"id":"ofm-highway_major_subtle","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"maxzoom":11,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["match",["get","class"],["primary","secondary","tertiary","trunk"],true,false]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"#2a2a2a","line-width":["interpolate",["linear"],["zoom"],6,0,8,2]}},{"id":"ofm-highway_motorway_casing","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"motorway"]],"layout":{"line-cap":"butt","line-join":"miter"},"paint":{"line-color":"rgba(60,60,60,0.8)","line-dasharray":[2,0],"line-opacity":1,"line-width":["interpolate",["exponential",1.4],["zoom"],5.8,0,6,3,20,40]}},{"id":"ofm-highway_motorway_inner","type":"line","source":"ofm","source-layer":"transportation","minzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"motorway"]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":["interpolate",["linear"],["zoom"],5.8,"hsla(0,0%,85%,0.53)",6,"#000"],"line-width":["interpolate",["exponential",1.4],["zoom"],4,2,6,1.3,20,30]}},{"id":"ofm-highway_motorway_subtle","type":"line","source":"ofm","source-layer":"transportation","maxzoom":6,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"motorway"]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-color":"#181818","line-width":["interpolate",["exponential",1.4],["zoom"],4,2,6,1.3]}},{"id":"ofm-railway_transit","type":"line","source":"ofm","source-layer":"transportation","minzoom":16,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","class"],"transit"],["match",["get","brunnel"],["tunnel"],false,true]]],"layout":{"line-join":"round"},"paint":{"line-color":"rgb(35,35,35)","line-width":3}},{"id":"ofm-railway_transit_dashline","type":"line","source":"ofm","source-layer":"transportation","minzoom":16,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","class"],"transit"],["match",["get","brunnel"],["tunnel"],false,true]]],"layout":{"line-join":"round"},"paint":{"line-color":"rgb(12,12,12)","line-dasharray":[3,3],"line-width":2}},{"id":"ofm-railway_minor","type":"line","source":"ofm","source-layer":"transportation","minzoom":16,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","class"],"rail"],["has","service"]]],"layout":{"line-join":"round"},"paint":{"line-color":"rgb(35,35,35)","line-width":3}},{"id":"ofm-railway_minor_dashline","type":"line","source":"ofm","source-layer":"transportation","minzoom":16,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["all",["==",["get","class"],"rail"],["has","service"]]],"layout":{"line-join":"round"},"paint":{"line-color":"rgb(12,12,12)","line-dasharray":[3,3],"line-width":2}},{"id":"ofm-railway","type":"line","source":"ofm","source-layer":"transportation","minzoom":13,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"rail"],["!",["has","service"]]],"layout":{"line-join":"round"},"paint":{"line-color":"rgb(35,35,35)","line-width":["interpolate",["exponential",1.3],["zoom"],16,3,20,7]}},{"id":"ofm-railway_dashline","type":"line","source":"ofm","source-layer":"transportation","minzoom":13,"filter":["all",["match",["geometry-type"],["LineString","MultiLineString"],true,false],["==",["get","class"],"rail"],["!",["has","service"]]],"layout":{"line-join":"round"},"paint":{"line-color":"rgb(12,12,12)","line-dasharray":[3,3],"line-width":["interpolate",["exponential",1.3],["zoom"],16,2,20,6]}},{"id":"ofm-boundary_country_z0-4","type":"line","source":"ofm","source-layer":"boundary","maxzoom":5,"filter":["all",["==",["get","admin_level"],2],["!",["has","claimed_by"]]],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-blur":["interpolate",["linear"],["zoom"],0,0.4,22,4],"line-color":"hsl(0,0%,23%)","line-opacity":1,"line-width":["interpolate",["exponential",1.1],["zoom"],3,1,22,20]}},{"id":"ofm-boundary_country_z5-","type":"line","source":"ofm","source-layer":"boundary","minzoom":5,"filter":["==",["get","admin_level"],2],"layout":{"line-cap":"round","line-join":"round"},"paint":{"line-blur":["interpolate",["linear"],["zoom"],0,0.4,22,4],"line-color":"hsl(0,0%,23%)","line-opacity":1,"line-width":["interpolate",["exponential",1.1],["zoom"],3,1,22,20]}}]};
const fondSource = () => ({ type: 'vector', url: OFM_URL });
const fondCouches = (nuit, visible) => JSON.parse(JSON.stringify(nuit ? OFM_COUCHES.nuit : OFM_COUCHES.jour)).map(l => {
  if (visible === false) l.layout = Object.assign({}, l.layout, { visibility: 'none' });
  return l;
});
const idsFond = map => ((map.getStyle() || {}).layers || []).filter(l => l.id.indexOf('ofm-') === 0).map(l => l.id);
function poserFond(map, nuit, avant, visible) {
  if (!map.getSource('ofm')) map.addSource('ofm', fondSource());
  for (const id of idsFond(map)) map.removeLayer(id);
  const av = avant && map.getLayer(avant) ? avant : undefined;
  for (const l of fondCouches(nuit, visible)) map.addLayer(l, av);
}
/* fond qui n'a pas pu se charger (sa description n'est jamais venue, faute de réseau) : on le retire et on le repose */
function relancerFond(map, nuit, avant, visible) {
  const s = map.getSource('ofm');
  if (!s || typeof s.loaded !== 'function' || s.loaded()) return false;
  for (const id of idsFond(map)) map.removeLayer(id);
  map.removeSource('ofm');
  poserFond(map, nuit, avant, visible);
  return true;
}
function voirFond(map, oui) { for (const id of idsFond(map)) map.setLayoutProperty(id, 'visibility', oui ? 'visible' : 'none'); }

/* ---------- crédits de la carte (règles d'OpenStreetMap de 2021, et d'Esri) ----------
   À l'ouverture : les crédits complets, lisibles (12 px), avec leurs liens. Ils se replient tout seuls, ou dès qu'on
   déplace, zoome ou touche la carte ; il reste un bouton rond (i) dans le coin, et la mention courte (« © OpenStreetMap ·
   Esri ») tant que le fond est affiché. Le bouton (i) les rouvre ; un nouvel appui, un appui sur la carte ou Échap les replient.
   Repli tout seul : après 1 seconde quand la mention courte nomme OpenStreetMap (elle reste visible, la mention n'est donc
   jamais cachée) ; sinon après 5 secondes, le délai que les règles d'OpenStreetMap acceptent pour une mention repliée.
   credits(carte, { lignes: () => [[titre, html], …], court: () => 'texte visible replié', coin: 'bottom-left',
                    delai: (1000 ou 5000, voir ci-dessus), attendre: false, tout: () => … })
   attendre : la minuterie ne part qu'à l'appel de demarrer() (quand la carte devient visible).
   Les textes viennent du code de l'appli, jamais de l'utilisateur : ils peuvent contenir des liens. */
const LIEN = (u, t) => '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + t + '</a>';
const CR_OSM = '© les contributeurs d’' + LIEN('https://www.openstreetmap.org/copyright', 'OpenStreetMap') + ', licence ODbL';
const CR_ESRI = { plan: 'Esri, HERE, Garmin, (c) OpenStreetMap contributors, and the GIS user community', satellite: 'Esri, Maxar, Earthstar Geographics, and the GIS User Community' };
const creditsEsri = sat => 'Powered by ' + LIEN('https://www.esri.com', 'Esri') + ' · ' + (sat ? CR_ESRI.satellite : CR_ESRI.plan);
const CR_OFM = LIEN('https://openfreemap.org', 'OpenFreeMap') + ' © ' + LIEN('https://openmaptiles.org', 'OpenMapTiles') + ', données © ' + LIEN('https://www.openstreetmap.org/copyright', 'OpenStreetMap');
const CR_CSS = `:where(.cr){--cr-fond:#fff;--cr-tx:#0a1220;--cr-fil:rgba(10,22,40,.16);--cr-ac:#0a7a47;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.cr{display:flex;flex-direction:column;align-items:flex-start;gap:4px;max-width:min(340px,calc(100vw - 92px));font-size:12px;line-height:1.45;font-weight:400;color:var(--cr-tx);pointer-events:none;-webkit-tap-highlight-color:transparent}
.cr>*{pointer-events:auto}
.cr-liste{display:none;margin-left:8px;background:var(--cr-fond);background:color-mix(in srgb,var(--cr-fond) 96%,transparent);border:1px solid var(--cr-fil);border-radius:12px;padding:8px 11px;box-shadow:0 4px 14px rgba(0,0,0,.18)}
.cr.ouvert .cr-liste{display:block}
.cr-liste p{margin:0}.cr-liste b{font-weight:700}
.cr-liste a,.cr-tout{color:inherit;text-decoration:underline;text-underline-offset:2px}
.cr-tout{display:inline;font:inherit;font-weight:700;background:none;border:0;margin:0;padding:3px 0;cursor:pointer;white-space:nowrap}
.cr-pied{display:flex;align-items:center}
.cr-i{flex:none;width:48px;height:48px;margin:0;padding:0;border:0;background:none;display:grid;place-items:center;cursor:pointer;border-radius:50%}
.cr-i span{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--cr-fond);color:var(--cr-tx);border:1px solid var(--cr-fil);box-shadow:0 2px 8px rgba(0,0,0,.22);font:italic 700 16px/1 Georgia,"Times New Roman",serif}
.cr.ouvert .cr-i span{background:var(--cr-tx);color:var(--cr-fond);border-color:transparent}
.cr-i:focus:not(:focus-visible),.cr-i:focus-visible{outline:none}.cr-i:focus-visible span{outline:3px solid var(--cr-ac);outline-offset:2px}
.cr-court{margin-left:2px;background:var(--cr-fond);background:color-mix(in srgb,var(--cr-fond) 92%,transparent);border:1px solid var(--cr-fil);border-radius:999px;padding:3px 9px;font-weight:600;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.14)}
.cr.ouvert .cr-court{display:none}
.cr.cr-haut{flex-direction:column-reverse}
@media (prefers-reduced-motion:no-preference){.cr.ouvert .cr-liste{animation:cr-in .18s ease-out}.cr.cr-haut.ouvert .cr-liste{animation-name:cr-in-haut}}
@keyframes cr-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes cr-in-haut{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.gc .cr{--cr-fond:var(--gc-ui);--cr-tx:var(--gc-tx);--cr-fil:var(--gc-fil);--cr-ac:var(--gc-ac);font-family:inherit}
.gc .maplibregl-ctrl-top-left{top:calc(env(safe-area-inset-top,0px) + 10px + var(--gc-haut,96px))}`;
let crN = 0;
function credits(map, o) {
  o = o || {};
  if (!map || typeof document === 'undefined') return null;
  if (!document.getElementById('cr-style')) { const st = document.createElement('style'); st.id = 'cr-style'; st.textContent = CR_CSS; document.head.appendChild(st); }
  const id = 'cr-' + (++crN);
  const coin = o.coin || 'bottom-left';
  const el = document.createElement('div'); el.className = 'maplibregl-ctrl cr ouvert' + (/^top/.test(coin) ? ' cr-haut' : '') + (o.classe ? ' ' + o.classe : '');
  el.innerHTML = '<div class="cr-liste" id="' + id + '" role="region" aria-label="Crédits de la carte"></div><div class="cr-pied"><button type="button" class="cr-i" aria-controls="' + id + '" aria-expanded="true" aria-label="Afficher les crédits de la carte"><span aria-hidden="true">i</span></button><span class="cr-court" hidden></span></div>';
  const liste = el.querySelector('.cr-liste'), bt = el.querySelector('.cr-i'), court = el.querySelector('.cr-court');
  let ouvert = true, lance = false, t = null, vu = '', vuC = null;
  const poser = v => { ouvert = v; el.classList.toggle('ouvert', v); bt.setAttribute('aria-expanded', v ? 'true' : 'false'); };
  const replier = () => { clearTimeout(t); t = null; lance = true; if (!ouvert) return; const dedans = el.contains(document.activeElement); poser(false); if (dedans) try { bt.focus(); } catch (x) { } };
  const maj = () => {
    let l = []; try { l = (o.lignes && o.lignes()) || []; } catch (x) { }
    /* un seul paragraphe, les sources séparées par « · » : complet mais peu haut, la carte reste visible dessous */
    const h = '<p>' + l.map(x => '<span class="cr-s"><b>' + x[0] + '</b>&nbsp;: ' + x[1] + '</span>').join('<span aria-hidden="true">&nbsp;· </span>') + (o.tout ? ' <button type="button" class="cr-tout">Tous les crédits</button>' : '') + '</p>';
    if (h !== vu) {
      vu = h; liste.innerHTML = h;
      liste.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
      const b = liste.querySelector('.cr-tout'); if (b) b.onclick = () => { replier(); o.tout(); };
    }
    let c = ''; try { c = (o.court && o.court()) || ''; } catch (x) { }
    if (c !== vuC) { vuC = c; court.textContent = c; court.hidden = !c; }
  };
  const ouvrir = () => { clearTimeout(t); t = null; lance = true; maj(); poser(true); };
  /* 1 s si « © OpenStreetMap… » reste affiché à côté du (i), sinon 5 s (règles d'OpenStreetMap de 2021) */
  const delai = () => o.delai != null ? +o.delai : (vuC && /OpenStreetMap/.test(vuC) ? 1000 : 5000);
  const demarrer = () => { if (!lance && !t && ouvert) t = setTimeout(replier, delai()); };
  bt.addEventListener('click', e => { e.preventDefault(); if (ouvert) replier(); else ouvrir(); });
  /* un appui sur les crédits ne doit ni bouger la carte ni la toucher */
  ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart', 'wheel', 'contextmenu'].forEach(n => el.addEventListener(n, e => e.stopPropagation(), { passive: true }));
  const bouge = e => { if (e && e.originalEvent) replier(); };              /* un geste de la personne (la molette passe par « wheel »), pas un recentrage de l'appli */
  const clavier = e => { if (e.key !== 'Escape' || !ouvert || !(lance || t)) return; const dedans = el.contains(document.activeElement); replier(); if (dedans) e.stopPropagation(); };
  map.on('movestart', bouge); map.on('mousedown', replier); map.on('touchstart', replier); map.on('wheel', replier); map.on('styledata', maj);
  document.addEventListener('keydown', clavier, true);
  const fin = () => { clearTimeout(t); t = null; document.removeEventListener('keydown', clavier, true); try { map.off('movestart', bouge); map.off('mousedown', replier); map.off('touchstart', replier); map.off('wheel', replier); map.off('styledata', maj); } catch (x) { } };
  const ctrl = { onAdd: () => el, onRemove: () => { fin(); el.remove(); } };
  map.addControl(ctrl, coin);
  maj();
  if (!o.attendre) demarrer();
  return { el, maj, ouvrir, replier, demarrer, retirer: () => { try { map.removeControl(ctrl); } catch (x) { fin(); el.remove(); } }, get ouvert() { return ouvert; } };
}
credits.lien = LIEN; credits.OSM = CR_OSM; credits.ESRI = CR_ESRI; credits.esri = creditsEsri; credits.OFM = CR_OFM;
const fond = { source: fondSource, couches: fondCouches, poser: poserFond, voir: voirFond, relancer: relancerFond, ids: idsFond };

return { ouvrir, Moteur, preparer, destination, distanceTexte, distanceVoix, dureeTexte, versCap, pointLL, km, horsPlan, departDemo, debloquerVoix, SIGNALEMENTS, pastille, ENREG, credits, fond };
}));
