// Itina Geo · Trafic de secours : les ralentissements et bouchons du réseau national, d'après Bison Futé.
// Données ouvertes de l'État (licence ouverte 2.0) : vitesses moyennes mesurées par les stations de comptage des
// routes nationales et autoroutes non concédées, mises à jour toutes les 6 minutes. La carte d'Itina Geo France
// s'en sert quand TomTom ne répond plus (quota du jour atteint, clé refusée).
//
// Lecture seule, sans compte et sans secret : la fonction télécharge les données publiques, garde seulement les
// tronçons ralentis (orange) ou bouchés (rouge) et les renvoie en GeoJSON. Elle ne reçoit et ne garde aucune donnée
// des personnes : la carte ne lui envoie rien d'autre que la demande.
//   GET /trafic            → { type: 'FeatureCollection', features: [...], meta: {...} }
//   GET /trafic/etat       → état du service (sans les données)
export const VERSION = '1.0';

/* adresses permanentes de data.gouv.fr (jeu « État de circulation en temps réel sur le réseau national routier non concédé ») */
export const SOURCES = {
  vitesses: 'https://www.data.gouv.fr/api/1/datasets/r/625048a9-9d8f-4a6b-a7bf-b62094fb2c2e',
  stations: 'https://www.data.gouv.fr/api/1/datasets/r/501e1cee-2961-41dc-b229-d14ba96819a8',
};
const DUREE_VITESSES = 3 * 60e3, DUREE_STATIONS = 24 * 3600e3, ATTENTE_RESEAU = 20e3;
const TAILLE_MAX = { vitesses: 12e6, stations: 4e6 };

/* ---------- Lambert-93 (RGF93, EPSG:2154) → longitude, latitude (WGS84 à moins d'un mètre près) ---------- */
const L93 = (() => {
  const a = 6378137, e = 0.0818191910428158, RAD = Math.PI / 180;
  const m = p => Math.cos(p) / Math.sqrt(1 - e * e * Math.sin(p) ** 2);
  const t = p => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
  const p1 = 44 * RAD, p2 = 49 * RAD, p0 = 46.5 * RAD, l0 = 3 * RAD;
  const n = Math.log(m(p1) / m(p2)) / Math.log(t(p1) / t(p2)), F = m(p1) / (n * t(p1) ** n), r0 = a * F * t(p0) ** n;
  return { a, e, n, F, r0, l0, RAD };
})();
export function lambert93(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const { a, e, n, F, r0, l0, RAD } = L93;
  const dx = x - 700000, dy = r0 - (y - 6600000), r = Math.sign(n) * Math.hypot(dx, dy);
  const tt = (r / (a * F)) ** (1 / n), th = Math.atan2(dx, dy);
  let p = Math.PI / 2 - 2 * Math.atan(tt);
  for (let i = 0; i < 8; i++) p = Math.PI / 2 - 2 * Math.atan(tt * ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2));
  const lng = (th / n + l0) / RAD, lat = p / RAD;
  return lat > 41 && lat < 51.5 && lng > -5.5 && lng < 10 ? [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6] : null;
}

/* ---------- lecture des données ---------- */
const ID = /^[A-Za-z0-9._-]{3,40}$/;
/* DATEX II 2.0, MeasuredDataPublication : une mesure par station (débit TrafficFlow, vitesse TrafficSpeed) */
export function lireVitesses(xml) {
  const sortie = new Map();
  const pub = (/<publicationTime>([^<]{10,40})<\/publicationTime>/.exec(xml) || [])[1] || '';
  for (const bloc of xml.split('<siteMeasurements>').slice(1)) {
    const fin = bloc.indexOf('</siteMeasurements>'); if (fin < 0) continue;
    const b = bloc.slice(0, fin);
    const id = (/<measurementSiteReference\b[^>]*\bid="([^"]+)"/.exec(b) || [])[1];
    if (!id || !ID.test(id)) continue;
    const v = (/xsi:type="TrafficSpeed"[\s\S]*?<speed>([0-9.]+)<\/speed>/.exec(b) || [])[1];
    const q = (/xsi:type="TrafficFlow"[\s\S]*?<vehicleFlowRate>([0-9.]+)<\/vehicleFlowRate>/.exec(b) || [])[1];
    const vitesse = v === undefined ? NaN : +v, debit = q === undefined ? NaN : +q;
    if (!Number.isFinite(vitesse) || vitesse < 0 || vitesse > 250) continue;
    sortie.set(id, { vitesse, debit: Number.isFinite(debit) ? debit : null });
  }
  return { publication: /^\d{4}-\d{2}-\d{2}T[\d:.+-]+$/.test(pub) ? pub : '', mesures: sortie };
}
/* référentiel des stations (CSV « ; ») : début et fin du tronçon mesuré en Lambert-93, dans les 5 dernières colonnes
   (certaines lignes ont une colonne de moins au milieu : on compte depuis la fin) */
export function lireStations(csv) {
  const sortie = new Map();
  const lignes = csv.replace(/^﻿/, '').split(/\r?\n/);
  for (const l of lignes.slice(1)) {
    const c = l.split(';'); if (c.length < 10) continue;
    const id = c[0].trim(); if (!ID.test(id)) continue;
    const [xd, yd, xf, yf] = c.slice(-5, -1).map(s => s.trim() === '' ? NaN : +s.trim());
    const deb = lambert93(xd, yd), fin = lambert93(xf, yf);
    if (!deb && !fin) continue;
    const axe = (c.slice(1, 8).map(s => s.trim()).find(s => /^(A|N|M|D|RN)\d{1,4}[A-Z]?$/.test(s)) || '').replace(/^([A-Z]+)0+(\d)/, '$1$2');
    sortie.set(id, { deb, fin, axe });
  }
  return sortie;
}
/* niveau : 1 = ralenti (orange), 2 = bouchon (rouge), 0 = rien à signaler. Sur ces routes rapides (autoroutes,
   nationales), moins de 30 km/h de moyenne est un bouchon, moins de 60 km/h un ralentissement. Sans véhicule
   mesuré, on ne conclut rien. */
export function niveauTrafic(m) {
  if (!m || !Number.isFinite(m.vitesse) || m.vitesse <= 0 || (m.debit !== null && m.debit <= 0)) return 0;
  return m.vitesse < 30 ? 2 : m.vitesse < 60 ? 1 : 0;
}
export function construire(vitesses, stations) {
  const features = [];
  let mesurees = 0;
  for (const [id, m] of vitesses.mesures) {
    const s = stations.get(id); if (!s) continue;
    mesurees++;
    const niveau = niveauTrafic(m); if (!niveau) continue;
    const geometry = s.deb && s.fin && (s.deb[0] !== s.fin[0] || s.deb[1] !== s.fin[1]) ? { type: 'LineString', coordinates: [s.deb, s.fin] } : { type: 'Point', coordinates: s.deb || s.fin };
    features.push({ type: 'Feature', geometry, properties: { niveau, vitesse: Math.round(m.vitesse), axe: s.axe || undefined } });
  }
  return { type: 'FeatureCollection', features, meta: { source: 'Bison Futé (données ouvertes de l’État, licence ouverte 2.0)', publication: vitesses.publication, stations: mesurees } };
}

/* ---------- le service ---------- */
export function lireConfig(lire) {
  const liste = n => String(lire(n) || '').split(',').map(s => s.trim()).filter(s => /^https?:\/\/[^/\s]+$/.test(s));
  const t = liste('ITINA_TRAFIC_ORIGINES');
  return { origines: t.length ? t : liste('ITINA_LIEUX_ORIGINES') };
}
export function creerServeur(cfg, outils) {
  const o = Object.assign({ fetch: (...a) => fetch(...a), maintenant: () => Date.now() }, outils || {});
  const origines = (cfg && cfg.origines) || [];
  const cache = { vitesses: null, tv: 0, stations: null, ts: 0, enCours: null };
  const visites = new Map();
  async function telecharger(url, max) {
    const ctl = new AbortController(), minuteur = setTimeout(() => ctl.abort(), ATTENTE_RESEAU);
    try {
      const r = await o.fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': 'ItinaGeo-trafic/' + VERSION } });
      if (!r.ok) throw new Error('source ' + r.status);
      const t = await r.text();
      if (t.length > max) throw new Error('source trop grosse');
      return t;
    } finally { clearTimeout(minuteur); }
  }
  async function donnees() {
    const t = o.maintenant();
    if (cache.vitesses && t - cache.tv < DUREE_VITESSES) return cache.reponse;
    if (cache.enCours) return cache.enCours;
    cache.enCours = (async () => {
      try {
        if (!cache.stations || t - cache.ts > DUREE_STATIONS) {
          const s = lireStations(await telecharger(SOURCES.stations, TAILLE_MAX.stations));
          if (s.size) { cache.stations = s; cache.ts = t; }
        }
        if (!cache.stations) throw new Error('référentiel des stations vide');
        const v = lireVitesses(await telecharger(SOURCES.vitesses, TAILLE_MAX.vitesses));
        if (!v.mesures.size) throw new Error('aucune mesure');
        cache.vitesses = v; cache.tv = t; cache.reponse = JSON.stringify(construire(v, cache.stations));
        return cache.reponse;
      } catch (e) {
        if (cache.reponse) return cache.reponse;   // les données précédentes valent mieux que rien (moins de 24 h)
        throw e;
      } finally { cache.enCours = null; }
    })();
    return cache.enCours;
  }
  /* au plus 30 demandes par minute et par adresse : la carte en fait une toutes les 3 minutes */
  function tropDeDemandes(req) {
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'inconnu', t = o.maintenant();
    const v = visites.get(ip);
    if (!v || t - v.debut > 60e3) { visites.set(ip, { debut: t, n: 1 }); if (visites.size > 5000) visites.clear(); return false; }
    return ++v.n > 30;
  }
  return async function servir(req) {
    const origine = req.headers.get('origin');
    const cors = origine && origines.includes(origine) ? { 'access-control-allow-origin': origine, vary: 'Origin' } : {};
    const repondre = (statut, corps, plus) => new Response(corps, { status: statut, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }, cors, plus || {}) });
    const erreur = (statut, code, message) => repondre(statut, JSON.stringify({ erreur: { code, message } }), { 'cache-control': 'no-store' });
    if (req.method === 'OPTIONS') return origine && cors['access-control-allow-origin'] ? new Response(null, { status: 204, headers: Object.assign({ 'access-control-allow-methods': 'GET', 'access-control-allow-headers': 'accept', 'access-control-max-age': '86400' }, cors) }) : erreur(403, 'ORIGINE_REFUSEE', 'Page web non autorisée.');
    if (req.method !== 'GET') return erreur(405, 'METHODE', 'Lecture seule.');
    if (origine && !cors['access-control-allow-origin']) return erreur(403, 'ORIGINE_REFUSEE', 'Page web non autorisée : ajoutez son adresse à ITINA_TRAFIC_ORIGINES (ou ITINA_LIEUX_ORIGINES).');
    if (tropDeDemandes(req)) return erreur(429, 'TROP_DE_DEMANDES', 'Trop de demandes : réessayez dans une minute.');
    const chemin = new URL(req.url).pathname.replace(/\/+$/, '');
    if (/\/etat$/.test(chemin)) return repondre(200, JSON.stringify({ service: 'itina-geo-trafic', version: VERSION, statut: 'ok', site_autorise: origines.length > 0, donnees_age_s: cache.tv ? Math.round((o.maintenant() - cache.tv) / 1000) : null }), { 'cache-control': 'no-store' });
    try {
      return repondre(200, await donnees(), { 'cache-control': 'public, max-age=120' });
    } catch (e) {
      return erreur(502, 'SOURCE_INDISPONIBLE', 'Les données de Bison Futé ne répondent pas pour l’instant.');
    }
  };
}
