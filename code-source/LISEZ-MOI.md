# Palabre 0.4.0

Messagerie, vocal, caméra et partage d'écran, avec un serveur intégré à l'application.

## Mises à jour automatiques

Mise en place, une seule fois :

1. Sur github.com, crée un dépôt **public** (bouton New), sans rien cocher d'autre.
2. Clique sur « uploading an existing file » et glisse **le contenu** de ce dossier, `.github` compris. Commit changes.
3. Onglet Actions : attends le rond vert (10 à 20 minutes).
4. L'installateur est là : `https://github.com/TON-PSEUDO/TON-DEPOT/releases/latest/download/Palabre-Installation.exe`

Pour chaque nouvelle version : augmente `"version"` dans `package.json` (0.4.0 devient 0.4.1), puis dépose les fichiers modifiés au même endroit.
GitHub fabrique, vérifie que l'appli démarre sur Windows, publie. Les PC cherchent au démarrage puis toutes les 3 heures.

Ne renomme pas et ne supprime pas le dépôt : c'est son adresse qui est inscrite dans les applis installées.
Protège ton compte GitHub (double authentification) : celui qui y entre peut envoyer une mise à jour à tout le monde.

## Le site

Le dossier `docs` est le site. Pour le mettre en ligne : Settings, Pages, Source « Deploy from a branch », branche `main`, dossier `/docs`, Save.
Il apparaît à `https://TON-PSEUDO.github.io/TON-DEPOT/` et donne toujours la dernière version publiée.
À chaque version, ajoute une entrée en haut de `docs/nouveautes.json`.

## Microsoft Store (gratuit, sans avertissement Windows)

1. Crée un compte développeur gratuit : https://storedeveloper.microsoft.com
2. Dans l'Espace partenaires, crée une application et réserve son nom.
3. Dans la page « Identité du produit », copie les trois valeurs, puis sur GitHub : Settings, Secrets and variables, Actions, onglet Variables :
   - `STORE_IDENTITE` : Package/Identity/Name
   - `STORE_EDITEUR` : Package/Identity/Publisher (commence par `CN=`)
   - `STORE_NOM_EDITEUR` : Package/Properties/PublisherDisplayName
4. Augmente la version. Dans Actions, le fichier `Palabre-Store` apparaît en bas de la page : envoie-le dans l'Espace partenaires.

La version du Store garde ses données à part : sauvegarde ton compte avant (Réglages, Compte).

## Lancer depuis le code

1. Installer Node.js 22 ou plus récent.
2. `npm install`
3. `npm start`

## Refaire le .exe

`npm run exe`, le résultat est dans `dist/Palabre.exe`.
`npm run assets` régénère icônes et polices (ImageMagick nécessaire), seulement si tu les changes.

## Serveur seul (machine en ligne)

`PORT=4780 DATA=./donnees npm run server`

Mets un proxy HTTPS devant (Caddy, nginx) : sans lui, les messages circulent en clair (le mot de passe, lui, ne quitte jamais le PC).
L'adresse à donner devient alors `https://ton-domaine/CODE`.
Sur un serveur neuf, le premier compte connecté entre sans invitation : connecte le tien tout de suite.

## Tester

`xvfb-run node test/e2e.js` (Linux) : trois comptes, deux PC simulés.
`xvfb-run node test/perso.js` : personnalisation.

## Où est quoi

- `src/server/index.js` : droits, messages, salons
- `src/server/extra.js` : amis, groupes, fils, événements, modération, webhooks
- `src/server/plus.js` : niveaux, commandes, tableaux, rappels, messages programmés, favoris
- `src/ui/js/look.js` : thèmes, polices, formes, décorations
- `src/ui/js/plus.js` : écrans des fonctions ci-dessus
- `src/accounts.js` : comptes chiffrés de ce PC
- `src/updates.js` et `.github/workflows/publier.yml` : mises à jour automatiques
- `src/lan.js` : découverte des serveurs du réseau local
- `src/ui/js/net.js` : connexions aux différents serveurs
- `src/main.js` : fenêtre Windows, icône près de l'horloge, hébergement
- `src/ui/js/view.js` : grandes zones de l'écran
- `src/ui/js/chat.js` : conversation
- `src/ui/js/panel.js` : panel d'administration
- `src/ui/js/voice.js` : vocal, caméra, écran
- `src/ui/app.css` : couleurs et mise en page (thèmes en haut du fichier)

Les données sont dans `%APPDATA%\palabre\serveur` (bouton dans Réglages, Serveur).
