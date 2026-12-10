// Temporaire : le secours du trafic (fonction « trafic ») sur les vraies données Bison Futé du moment.
import { readFileSync } from 'node:fs';
import { lireVitesses, lireStations, construire, creerServeur, SOURCES } from './serveur.js';
const dir = process.argv[2], lire = n => readFileSync(`${dir}/${n}`, 'utf8');
const st = lireStations(lire('stations.csv')), vi = lireVitesses(lire('vitesses.xml'));
const lignes = lire('stations.csv').split(/\r?\n/).length - 2;
console.log(`\n===== secours trafic\nstations du référentiel : ${lignes}, avec coordonnées : ${st.size}, dont tronçon début+fin : ${[...st.values()].filter(s => s.deb && s.fin).length}`);
console.log(`mesures : ${vi.mesures.size}, publication : ${vi.publication}`);
const g = construire(vi, st);
const n1 = g.features.filter(f => f.properties.niveau === 1).length, n2 = g.features.filter(f => f.properties.niveau === 2).length;
console.log(`mesures placées sur la carte : ${g.meta.stations} ; ralentis (orange) : ${n1}, bouchons (rouge) : ${n2} ; JSON : ${JSON.stringify(g).length} octets`);
const vit = [...vi.mesures.values()].map(m => m.vitesse).sort((a, b) => a - b);
console.log('vitesses (min, 10 %, médiane, 90 %, max) :', vit[0], vit[Math.floor(vit.length * 0.1)], vit[Math.floor(vit.length / 2)], vit[Math.floor(vit.length * 0.9)], vit[vit.length - 1]);
console.log('exemples :', JSON.stringify(g.features.slice(0, 4)));
const hors = [...st.values()].flatMap(s => [s.deb, s.fin]).filter(Boolean).filter(([x, y]) => x < -5.2 || x > 9.6 || y < 41.3 || y > 51.1).length;
console.log('points hors de la France métropolitaine :', hors);
const longs = [...st.values()].filter(s => s.deb && s.fin).map(s => { const k = 111320 * Math.cos(s.deb[1] * Math.PI / 180); return Math.hypot((s.fin[0] - s.deb[0]) * k, (s.fin[1] - s.deb[1]) * 110574); }).sort((a, b) => a - b);
console.log('longueur des tronçons (m, médiane / 90 % / max) :', Math.round(longs[longs.length >> 1]), Math.round(longs[Math.floor(longs.length * 0.9)]), Math.round(longs[longs.length - 1]));
const axes = {}; for (const s of st.values()) axes[(s.axe || '?')[0]] = (axes[(s.axe || '?')[0]] || 0) + 1; console.log('axes :', JSON.stringify(axes));
const ile = [...st.values()].filter(s => { const p = s.deb || s.fin; return p[1] > 48.1 && p[1] < 49.25 && p[0] > 1.4 && p[0] < 3.6; }).length;
console.log('stations en Île-de-France :', ile);
// de bout en bout : le service avec un faux réseau qui lit les fichiers téléchargés
const faux = async url => new Response(url === SOURCES.stations ? lire('stations.csv') : lire('vitesses.xml'), { status: 200 });
const servir = creerServeur({ origines: ['https://liousax.github.io'] }, { fetch: faux });
const r = await servir(new Request('https://x.supabase.co/functions/v1/trafic', { headers: { origin: 'https://liousax.github.io' } }));
const j = await r.json();
console.log('service :', r.status, r.headers.get('access-control-allow-origin'), r.headers.get('cache-control'), 'tronçons :', j.features.length);
const r2 = await servir(new Request('https://x.supabase.co/functions/v1/trafic', { headers: { origin: 'https://exemple.com' } }));
console.log('autre site :', r2.status);
