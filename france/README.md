# Itina Geo France

L'édition française d'Itina Geo : la carte de navigation d'Itina, sur les données officielles françaises.

- **Adresses** : la Base Adresse Nationale (BAN), par le service de géocodage de la Géoplateforme de l'IGN (`data.geopf.fr/geocodage`), sans clé. Les lieux (gares, aéroports, mairies…) viennent du même service (index `poi`).
- **Itinéraires** : le service de calcul d'itinéraire de la Géoplateforme (`data.geopf.fr/navigation/itineraire`, ressource `bdtopo-osrm`, BD TOPO de l'IGN), en voiture et à pied, le plus rapide et le plus court. En secours, pour la voiture seulement, le serveur de démonstration OSRM (données OpenStreetMap).
- **Guidage** : comme Waze et Coyote. La position GPS suit le trajet, le bandeau donne la prochaine manœuvre et la suivante, l'heure d'arrivée et le temps restant, la voix annonce en français (loin, à mi-distance, juste avant). Un nouvel itinéraire se calcule tout seul quand on s'écarte du trajet. L'écran reste allumé pendant le guidage. Si l'IGN n'envoie pas la consigne d'une étape, le virage est déduit du tracé (angle entre les deux tronçons).
- **Compteur de vitesse** : sur l'écran d'accueil quand le GPS suit la position (comme Itina Geo Guinée), et pendant le guidage en voiture.
- **Flèche de position** : rouge, posée sur la ligne du trajet et orientée comme elle (le GPS dérive d'une voie à l'autre) ; hors du trajet, elle suit le GPS. Le trajet déjà parcouru s'efface. Pendant le guidage elle se tient en bas de l'écran, comme sur Waze : aux trois quarts de la hauteur, au-dessus du nom de la rue, pour voir le plus de route possible devant soi.
- **Retour dans l'appli** pendant un guidage : la carte se recentre seule sur la position, le GPS repart s'il s'était endormi, et la progression reprend là où l'on est arrivé (bond en avant accepté s'il est plausible, au plus 45 m/s en moyenne).
- **Noms des rues** : les noms de la BD TOPO (« R DE VAUGIRARD ») sont remis en forme (« Rue de Vaugirard »).
- **Dernier mètre** : entrées, bâtiments et escaliers, accès parking, endroits où s'arrêter, points de prise en charge et de remise. Ils s'affichent sur la carte à partir du zoom de la rue et à l'arrivée.
- **Trafic en temps réel** : les bouchons en orange et en rouge, sur la carte et pendant le guidage (interrupteur dans le menu des fonds de carte). Source : TomTom (toutes les routes, mis à jour chaque minute, seulement les routes ralenties), avec une clé de page web dans `config.json`, limitée dans le tableau de bord TomTom au site et au produit « Traffic API » ; sans carte bancaire, TomTom bloque au-delà du quota gratuit, sans rien facturer. Secours quand TomTom refuse (quota atteint, clé refusée) : les vitesses de Bison Futé (données ouvertes de l'État) servies par la fonction « trafic » d'Itina Geo Connect, sur les routes nationales et autoroutes non concédées hors Île-de-France. Comme pour tout fond de carte, TomTom voit les zones de carte affichées ; aucune position ni donnée de la personne ne lui est envoyée.
- **Voies à prendre** : pendant le guidage en voiture, sous le bandeau vert, les flèches des voies avant la prochaine manœuvre (à moins d'un kilomètre), en gras celles à suivre et estompées les autres, comme sur Waze. Source : les flèches au sol cartographiées dans OpenStreetMap, lues par le serveur de démonstration d'OSRM à partir de points du trajet (par tranches de 25 km, jamais le départ ni l'arrivée : les 150 premiers et derniers mètres ne sont pas envoyés). Là où OpenStreetMap n'a pas ces flèches, rien ne s'affiche.
- **Signalements de la route**, comme sur Waze : le bouton triangle, pendant le guidage (en bas à droite) et sur la carte, ouvre « Que voyez-vous ? » : embouteillage, contrôle de police, accident, danger, route fermée, travaux, route inondée. Un toucher suffit ; l'endroit est celui où l'on était en touchant le bouton. Le signalement s'affiche sur la carte, il est annoncé (bandeau et voix) quand il est sur le trajet, et un toucher sur son repère demande « Toujours là ? ». Il vit le temps de son type (police 2 h, embouteillage 3 h, accident 6 h, danger et inondation 24 h, route fermée 3 jours, travaux 7 jours). Il est partagé avec les autres conducteurs par Itina Geo Connect (fonction « lieux » 1.7 et fichier SQL 07, les mêmes routes que pour la Guinée) ; tant que le serveur n'accepte pas la France, il reste sur le téléphone. Interrupteur dans les paramètres.
- **Votre trajet**, comme sur Waze : pendant le guidage, toucher l'heure d'arrivée (en bas à gauche) ouvre « Votre trajet ». **Ajouter un arrêt** : on choisit une adresse ou un lieu (recherche, enregistrés, récents) et le guidage y mène depuis l'endroit où l'on est ; à l'arrêt, « Reprendre le trajet » recalcule l'itinéraire vers la destination d'origine. Un seul arrêt à la fois, qu'on peut changer ou retirer. Le code du client est mis de côté pendant l'arrêt et revient ensuite. **Partager mon heure d'arrivée** : un message (« Je suis en route vers … Arrivée prévue vers 14:32. ») avec un lien vers la destination, remis à la feuille de partage du téléphone (Messages, WhatsApp…) ; sans feuille de partage, il est copié.
- **Thème « Auto »** : clair le jour, sombre la nuit, d'après la hauteur du soleil là où l'on est (et non le mode sombre du téléphone). « Jour » ou « Nuit » le fixent.
- **Fonds de carte** : plan OpenFreeMap (données OpenStreetMap, jour et nuit), Plan IGN, photographies aériennes de l'IGN. Si OpenFreeMap ne répond pas, la carte s'ouvre quand même : le trajet se dessine et les autres fonds restent disponibles.

La page ne marche que sur un vrai site en https (GitHub Pages par exemple) : le GPS et les services de l'IGN y sont permis. Dans l'aperçu de Claude, la carte, le GPS et les services sont bloqués.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | La page et son style (design « Phare » d'Itina Geo) |
| `app.js` | Toute la logique : carte, recherche, itinéraire, guidage, dernier mètre, paramètres |
| `itina-geo-france.webmanifest` | Pour l'installer sur l'écran d'accueil |

Elle reprend des fichiers du dossier parent : `../lib/maplibre-gl.js` (MapLibre GL JS 4.7.1), `../fonts/saira.woff2`, `../glyphs/NotoSansMedium/` et les icônes `../geo-icone*`.

Lien d'une adresse : `…/france/#@48.856600,2.352200` ouvre l'adresse officielle la plus proche de ce point.

Itina Geo Guinée propose cette édition quand la position du téléphone est en France (bouton dans l'accueil, lien dans le menu des villes, fiche « Où suis-je ? »).

## Sécurité

Les données sensibles, qui pourrait les vouloir, le pire scénario :

1. Données sensibles : la position GPS du chauffeur pendant le trajet, les adresses cherchées (le domicile d'un client), les accès d'un immeuble, et les codes d'accès que donne un client.
2. Qui pourrait les vouloir : un cambrioleur (codes, entrées), un harceleur (l'adresse ou les trajets d'une personne), un concurrent (les données de terrain).
3. Pire scénario : une base de codes d'accès rattachés à des adresses qui fuit, ou le suivi des trajets d'une personne.
4. Protections dans cette version : aucun code, numéro de téléphone ni e-mail n'est accepté dans le dernier mètre (refusés à la saisie, à la relecture et à l'import) ; le code donné par le client pour une course reste en mémoire et s'efface à la fin ; rien n'est envoyé à Itina ; tout reste sur le téléphone ; aucune clé ni secret ; politique de sécurité stricte (CSP : scripts du site seulement, services listés un par un) ; tout texte venu d'un service ou de l'utilisateur est échappé ; les données relues depuis le téléphone sont revérifiées.
5. Pour le partage entre chauffeurs (serveur Itina, à venir) : RLS sur chaque table, chaque accès vérifié par l'équipe avant d'être visible (comme les lieux d'Itina Geo), carte publique séparée des liens personne-adresse, codes envoyés par le client pour une seule course et effacés à la fin.

Ce qui part vers des services extérieurs : les recherches et les positions touchées vont au géocodage de l'IGN ; les points de départ et d'arrivée vont au calcul d'itinéraire de l'IGN (et au serveur OSRM si l'IGN ne répond pas) ; les tuiles de carte viennent d'OpenFreeMap et de l'IGN.

Signalements de la route : seuls le type et l'endroit de l'événement vont à Itina Geo Connect, rangés par carré d'un degré (« fr-hi » pour Paris), sans nom, sans compte, sans cookie et sans identifiant du téléphone ; le serveur ne garde pas l'adresse IP. Pour les lire, la carte demande seulement les carrés autour de soi (jusqu'à quatre), jamais la position. Ce que le serveur renvoie est revérifié avant d'être affiché (identifiant, type connu, position dans le bon carré).

Partage de l'heure d'arrivée : le message est écrit sur le téléphone et remis à l'application que la personne choisit. Il contient la destination, l'heure d'arrivée prévue et un lien vers la destination ; jamais la position, le point de départ ni le code du client. Rien ne part chez Itina. Ajouter un arrêt lance un calcul d'itinéraire à l'IGN, comme un trajet normal.

## Ce qui est gardé sur le téléphone

`localStorage`, clés préfixées `igf-` (pour ne rien mélanger avec Itina Geo Guinée) : réglages, dernière vue de la carte, domicile, travail et favoris, recherches récentes, accès du dernier mètre, signalements de la route. « Paramètres › Tout effacer » vide tout. « Copier mes accès » et « Importer » servent à passer les accès d'un téléphone à l'autre.

## Limites de cette version

- Le dernier mètre reste sur le téléphone : pas encore de partage entre chauffeurs.
- Pas de radars, pas de limitations de vitesse.
- Signalements : pas encore de question « Toujours là ? » posée toute seule en passant devant, et les itinéraires ne les contournent pas (le calcul vient de l'IGN). Hors de France métropolitaine et de ses abords, ils restent sur le téléphone. Avant d'ouvrir l'appli au public en France : l'article L. 130-11 du code de la route permet aux préfets d'interdire un temps la rediffusion des contrôles signalés dans une zone ; il faudra pouvoir appliquer ces interdictions.
- Votre trajet : un seul arrêt à la fois ; pas de recherche par catégorie (station-service, parking, restaurant) le long du trajet ; le partage donne une heure d'arrivée, pas un suivi en direct de la position (il faudrait un serveur, et l'accord de la personne à chaque trajet).
- Les voies à prendre passent par le serveur de démonstration d'OSRM, fait pour des essais : pour beaucoup d'utilisateurs, il faudra notre propre serveur OSRM (données OpenStreetMap) ou un service payant.
- Les services de l'IGN ont des limites d'usage (50 requêtes par seconde pour le géocodage, 5 pour l'itinéraire, par adresse IP) : largement assez pour un téléphone, à revoir pour un serveur.

## Licences

- Adresses : Base Adresse Nationale, licence ouverte Etalab.
- Itinéraires, Plan IGN, photographies aériennes : © IGN, licence ouverte Etalab.
- Fond de carte : OpenFreeMap © OpenMapTiles, données © les contributeurs d'OpenStreetMap (ODbL).
- MapLibre GL JS : licence BSD-3. Polices Saira et Noto Sans : licence SIL OFL.
