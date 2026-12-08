"""Captures de Kaloum, avant (fond Esri) et après (fond OpenFreeMap), de jour et de nuit, à trois niveaux de zoom.
Écrit captures/*.png et captures/rapport.json (temps de chargement, erreurs)."""
import json, os, time
from playwright.sync_api import sync_playwright
os.makedirs('captures', exist_ok=True)
VUES = [('z12', [-13.69, 9.555], 12), ('z15', [-13.7105, 9.5115], 15), ('z17', [-13.7085, 9.5125], 17)]
rapport = []
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for version, port in (('apres', 8000), ('avant', 8001)):
        for theme in ('jour', 'nuit'):
            c = br.new_context(viewport={'width': 412, 'height': 860}, device_scale_factor=1, locale='fr-FR', service_workers='block')
            c.add_init_script("try{localStorage.setItem('itina-geo-bienvenue','1');localStorage.setItem('itina-geo-jour','1');"
                              "localStorage.setItem('itina-geo-reglages',JSON.stringify({theme:'%s',sat:false}))}catch(e){}" % theme)
            pg = c.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
            pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
            t0 = time.time()
            pg.goto(f'http://127.0.0.1:{port}/?ville=conakry')
            for _ in range(240):
                try:
                    if pg.evaluate("document.getElementById('status').hidden&&!!window.__itinaGeo&&!!window.__itinaGeo.map.getLayer('voies')"): break
                except Exception: pass
                pg.wait_for_timeout(250)
            pret = round(time.time() - t0, 1)
            for nom, centre, z in VUES:
                pg.evaluate("([c,z])=>window.__itinaGeo.map.jumpTo({center:c,zoom:z,bearing:0,pitch:0})", [centre, z])
                t1 = time.time()
                for _ in range(120):
                    if pg.evaluate("window.__itinaGeo.map.loaded()"): break
                    pg.wait_for_timeout(250)
                attente = round(time.time() - t1, 1)
                pg.wait_for_timeout(max(0, int((7.0 - (time.time() - t0)) * 1000)) + 800)   # crédits repliés (5 s), dernières tuiles
                pg.screenshot(path=f'captures/{version}-{theme}-{nom}.png')
                info = pg.evaluate("""(()=>{const m=window.__itinaGeo.map,s=m.getSource('ofm');const e=document.querySelector('#map .cr');
                  return {fondOFM:!!s,ofmCharge:!!s&&s.loaded(),couchesOFM:m.getStyle().layers.filter(l=>l.id.startsWith('ofm-')).length,
                  creditsOuverts:!!e&&e.classList.contains('ouvert'),mention:e?(e.querySelector('.cr-court').hidden?'':e.querySelector('.cr-court').textContent):null}})()""")
                rapport.append(dict(version=version, theme=theme, vue=nom, pret_s=pret, tuiles_s=attente, **info))
            rapport[-1]['erreurs'] = errs[:5]
            c.close()
    br.close()
json.dump(rapport, open('captures/rapport.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps(rapport, ensure_ascii=False)[:3000])
