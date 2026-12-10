// Temporaire : montre la structure réelle des données ouvertes Bison Futé (trafic sur le réseau national non concédé).
import { readFileSync, statSync } from 'node:fs';
const dir = process.argv[2];
const lire = n => readFileSync(`${dir}/${n}`);
for (const n of ['vitesses.xml', 'agglos.xml']) {
  const b = lire(n), s = b.toString('utf8');
  console.log(`\n===== ${n} : ${statSync(`${dir}/${n}`).size} octets`);
  console.log(s.slice(0, 2500));
  const noms = {};
  for (const m of s.matchAll(/<([A-Za-z][\w.:-]*)[\s>\/]/g)) noms[m[1]] = (noms[m[1]] || 0) + 1;
  console.log('--- balises :', JSON.stringify(Object.entries(noms).sort((a, b) => b[1] - a[1]).slice(0, 60)));
  const t = [...s.matchAll(/xsi:type="([^"]+)"/g)].reduce((o, m) => (o[m[1]] = (o[m[1]] || 0) + 1, o), {});
  console.log('--- xsi:type :', JSON.stringify(t));
  const i = s.indexOf('<siteMeasurements'); if (i >= 0) console.log('--- premier siteMeasurements :\n' + s.slice(i, s.indexOf('</siteMeasurements>', i) + 19));
  const j = s.lastIndexOf('<siteMeasurements'); if (j > i) console.log('--- dernier siteMeasurements :\n' + s.slice(j, s.indexOf('</siteMeasurements>', j) + 19));
}
const c = lire('stations.csv');
console.log(`\n===== stations.csv : ${c.length} octets, UTF-8 valide : ${!c.toString('utf8').includes('�')}`);
const lignes = c.toString('latin1').split(/\r?\n/);
console.log(lignes.slice(0, 8).join('\n'));
console.log('--- lignes :', lignes.length);
