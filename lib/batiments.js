/* Itina Geo · bâtiments vus par satellite (Google Open Buildings v3, licence CC BY 4.0).
   Le studio lit le fichier « polygons » téléchargé sur le site d'Open Buildings (sur l'appareil, sans l'envoyer nulle part),
   ne garde que les bâtiments du plan et les range en tuiles ; Itina Geo ne charge que les tuiles visibles, à partir du zoom 15.
   Tuile (data/<ville>/batiments/14-x-y.json) : { v, z, x, y, o: [lat, lng] du coin sud-ouest en 1e-5 degré, b: [[dlat, dlng, …], …] }
   Chaque bâtiment : son premier point par rapport à o, les suivants par rapport au point d'avant (de petits entiers, légers une
   fois compressés ; 1e-5 degré, environ 1 m). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BatimentsItina = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const Z = 14, Q = 1e5;
const SOURCE = 'Google Open Buildings v3', LICENCE = 'CC BY 4.0', LIEN = 'https://sites.research.google/open-buildings/';
const rad = d => d * Math.PI / 180;

/* tuile (x, y) au zoom z qui contient un point, et coin sud-ouest d'une tuile */
function tuileDe(lat, lng, z) {
  z = z || Z; const n = 2 ** z, s = Math.sin(rad(Math.max(-85, Math.min(85, lat))));
  const x = Math.floor((lng + 180) / 360 * n), y = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n);
  return [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))];
}
function coin(x, y, z) {
  z = z || Z; const n = 2 ** z;
  return [Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 1) / n))) * 180 / Math.PI, x / n * 360 - 180];
}
/* tuiles qui couvrent un cadre (sud, ouest, nord, est) */
function tuilesDans(sud, ouest, nord, est, z) {
  z = z || Z; const [x0, y0] = tuileDe(nord, ouest, z), [x1, y1] = tuileDe(sud, est, z), l = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) l.push(x + '/' + y);
  return l;
}

/* anneau extérieur d'un POLYGON en WKT (« POLYGON((lng lat, lng lat, …)) »), sans le point de fermeture */
function anneau(wkt) {
  if (typeof wkt !== 'string') return null;
  const i = wkt.indexOf('(('); if (i < 0) return null;
  const j = wkt.indexOf(')', i); if (j < 0) return null;
  const r = [];
  for (const p of wkt.slice(i + 2, j).split(',')) {
    const s = p.trim().split(/\s+/), lng = +s[0], lat = +s[1];
    if (!isFinite(lng) || !isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    r.push([lng, lat]);
  }
  if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  return r.length >= 3 && r.length <= 2000 ? r : null;
}
function encoder(r, o) {
  const out = []; let pa = o[0], pg = o[1];
  for (const [lng, lat] of r) {
    const a = Math.round(lat * Q), g = Math.round(lng * Q);
    if (out.length && a === pa && g === pg) continue;
    out.push(a - pa, g - pg); pa = a; pg = g;
  }
  return out.length >= 6 ? out : null;
}
/* une tuile → anneaux fermés [[lng, lat], …] */
function decoder(t) {
  const res = [];
  if (!t || !Array.isArray(t.o) || !Array.isArray(t.b)) return res;
  for (const b of t.b) {
    if (!Array.isArray(b)) continue;
    let a = t.o[0], g = t.o[1]; const r = [];
    for (let i = 0; i + 1 < b.length; i += 2) { a += b[i]; g += b[i + 1]; r.push([g / Q, a / Q]); }
    if (r.length >= 3) { r.push(r[0]); res.push(r); }
  }
  return res;
}
function versGeoJSON(t) { return decoder(t).map(r => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [r] } })); }

/* en-tête du fichier : la place des colonnes utiles */
function colonnes(l) {
  const c = l.replace(/^﻿/, '').trim().split(',').map(x => x.trim().replace(/^"|"$/g, ''));
  return { lat: c.indexOf('latitude'), lng: c.indexOf('longitude'), conf: c.indexOf('confidence'), geo: c.indexOf('geometry') };
}
/* une ligne : les champs simples, la géométrie entre guillemets (elle contient des virgules) */
function champs(l) {
  const q = l.indexOf('"');
  if (q < 0) return l.split(',');
  const q2 = l.indexOf('"', q + 1); if (q2 < 0) return null;
  const avant = l.slice(0, q).split(','); avant.pop();
  const apres = q2 + 1 < l.length ? l.slice(q2 + 2).split(',') : [];
  return avant.concat([l.slice(q + 1, q2)], apres);
}

/* lit un fichier Open Buildings (.csv ou .csv.gz) morceau par morceau, sans tout charger en mémoire.
   opts : garder(lat, lng) → vrai pour un bâtiment du plan ; confiance (0,65 à 1) ; progres(part lue, bilan) ; arret() → vrai pour arrêter */
async function lire(fichier, opts) {
  opts = opts || {};
  const garder = opts.garder || (() => true), confiance = +opts.confiance || 0.7;
  const tete = new Uint8Array(await fichier.slice(0, 2).arrayBuffer());
  let lus = 0; const total = fichier.size || 1;
  let flux = fichier.stream().pipeThrough(new TransformStream({ transform(m, c) { lus += m.byteLength; c.enqueue(m); } }));
  if (tete[0] === 0x1f && tete[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('ce navigateur ne sait pas ouvrir les fichiers .gz : décompressez-le d\'abord, ou prenez Chrome');
    flux = flux.pipeThrough(new DecompressionStream('gzip'));
  }
  const lecteur = flux.pipeThrough(new TextDecoderStream()).getReader();
  const tuiles = new Map(), st = { lignes: 0, gardes: 0, confiance: 0, dehors: 0, invalides: 0 };
  let reste = '', C = null, dernier = 0;
  for (;;) {
    const { value, done } = await lecteur.read();
    const L = (reste + (done ? '\n' : value)).split('\n'); reste = done ? '' : L.pop();
    for (const l of L) {
      if (!l.trim()) continue;
      if (!C) {
        C = colonnes(l);
        if (C.lat < 0 || C.lng < 0 || C.geo < 0) throw new Error('ce n\'est pas un fichier « polygons » d\'Open Buildings (colonnes latitude, longitude, geometry introuvables)');
        continue;
      }
      st.lignes++;
      const f = champs(l), lat = f ? +f[C.lat] : NaN, lng = f ? +f[C.lng] : NaN;
      if (!f || !isFinite(lat) || !isFinite(lng)) { st.invalides++; continue; }
      if (C.conf >= 0 && !(+f[C.conf] >= confiance)) { st.confiance++; continue; }
      if (!garder(lat, lng)) { st.dehors++; continue; }
      const r = anneau(f[C.geo]); if (!r) { st.invalides++; continue; }
      const [x, y] = tuileDe(lat, lng), cle = x + '/' + y;
      let t = tuiles.get(cle);
      if (!t) { const [la, lo] = coin(x, y); t = { x, y, o: [Math.round(la * Q), Math.round(lo * Q)], b: [] }; tuiles.set(cle, t); }
      const e = encoder(r, t.o); if (!e) { st.invalides++; continue; }
      t.b.push(e); st.gardes++;
    }
    if (opts.progres && (done || Date.now() - dernier > 250)) { dernier = Date.now(); opts.progres(Math.min(1, lus / total), st); await new Promise(r => setTimeout(r, 0)); }
    if (opts.arret && opts.arret()) { try { await lecteur.cancel(); } catch (e) { } throw new Error('arrêté'); }
    if (done) break;
  }
  if (!C) throw new Error('fichier vide');
  return { tuiles, st };
}

/* fiche d'index de la ville : la source, la licence et le nombre de bâtiments de chaque tuile */
function index(ville, tuiles, confiance, date) {
  const t = {}; let n = 0;
  for (const [k, v] of tuiles) { t[k] = v.b.length; n += v.b.length; }
  return { v: 1, ville, source: SOURCE, licence: LICENCE, lien: LIEN, confiance, date, z: Z, n, tuiles: t };
}
/* fichiers à publier dans le dossier de la ville ; l'index en dernier (les applis ne le voient qu'une fois les tuiles en ligne) */
function fichiers(dossier, idx, tuiles) {
  const f = [];
  for (const [, t] of tuiles) f.push({ name: dossier + 'batiments/' + Z + '-' + t.x + '-' + t.y + '.json', data: JSON.stringify({ v: 1, z: Z, x: t.x, y: t.y, o: t.o, b: t.b }) });
  f.push({ name: dossier + 'batiments/index.json', data: JSON.stringify(idx) });
  return f;
}

return { Z, Q, SOURCE, LICENCE, LIEN, tuileDe, coin, tuilesDans, anneau, encoder, decoder, versGeoJSON, colonnes, champs, lire, index, fichiers };
}));
