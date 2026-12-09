# Règles de sécurité de ce dépôt

- Aucun secret dans le code, les scripts ou les applis : variables d'environnement ou coffre seulement.
- Tout est fermé par défaut ; le compte vient du jeton, jamais de la requête.
- Prix, montants et plafonds calculés et vérifiés par le serveur, dans la transaction.
- Clé d'idempotence sur toute opération qui change quelque chose.
- RLS sur chaque table ; aucune clé secrète dans une appli mobile ou web.
- Même message pour tout refus de connexion ; compteurs d'erreurs atomiques.
- Administrateurs : passkey obligatoire, réseau restreint, actions sensibles à deux personnes.
- Conteneurs sans root ; base jamais exposée sur internet ; sauvegardes chiffrées hors du serveur.
- Aucune vraie donnée sur un serveur d'essai ; données de démonstration interdites en production.
- Chaque action d'administration est tracée hors du serveur.
- Avant chaque mise en ligne : relecture de sécurité des changements.
