// Temporaire : les voies (turn:lanes d'OpenStreetMap) renvoyées par le serveur de démonstration d'OSRM, à Paris.
const OSRM = 'https://router.project-osrm.org';
const voir = async (nom, url) => {
  const r = await fetch(url, { headers: { 'user-agent': 'ItinaGeo-essai/1.0' } });
  const j = await r.json().catch(() => null);
  console.log(`\n===== ${nom} : HTTP ${r.status}, code ${j && j.code}`);
  if (!j || j.code !== 'Ok') { console.log(JSON.stringify(j).slice(0, 400)); return; }
  const legs = (j.routes || j.matchings || []).flatMap(x => x.legs || []);
  let n = 0, choix = 0;
  for (const l of legs) for (const s of l.steps || []) for (const it of s.intersections || []) {
    if (!it.lanes) continue; n++;
    const ok = it.lanes.filter(v => v.valid).length;
    if (ok && ok < it.lanes.length) {
      choix++;
      if (choix <= 6) console.log(`  ${it.location.map(x => x.toFixed(5)).join(',')}  rue « ${s.name || ''} » (${s.maneuver.type}/${s.maneuver.modifier || ''}) : ` + it.lanes.map(v => (v.valid ? '[' : '(') + v.indications.join('+') + (v.valid_indication ? '>' + v.valid_indication : '') + (v.valid ? ']' : ')')).join(' '));
    }
  }
  console.log(`  intersections avec voies : ${n}, dont avec un choix de voie : ${choix}`);
  const ex = legs.flatMap(l => l.steps || []).flatMap(s => s.intersections || []).find(i => i.lanes);
  if (ex) console.log('  exemple brut :', JSON.stringify(ex).slice(0, 500));
};
// Porte Maillot → Porte de Saint-Cloud par le périphérique ; Saint-Denis (A1) → Porte de la Chapelle
await voir('route Maillot → Saint-Cloud', `${OSRM}/route/v1/driving/2.2830,48.8784;2.2564,48.8378?steps=true&overview=false`);
await voir('route Saint-Denis A1 → La Chapelle', `${OSRM}/route/v1/driving/2.3585,48.9200;2.3600,48.8990?steps=true&overview=false`);
// map matching sur des points espacés (comme on le ferait avec le tracé de l'IGN)
const pts = [[2.2795,48.8774],[2.2768,48.8742],[2.2742,48.8706],[2.2716,48.8669],[2.2689,48.8632],[2.2661,48.8594],[2.2633,48.8556],[2.2605,48.8517],[2.2580,48.8478],[2.2560,48.8440]];
await voir('match (10 points, ~450 m)', `${OSRM}/match/v1/driving/${pts.map(p => p.join(',')).join(';')}?steps=true&overview=false&radiuses=${pts.map(() => 25).join(';')}&tidy=true`);
