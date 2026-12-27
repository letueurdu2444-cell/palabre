# Palabre 0.10.0

Messagerie, vocal, caméra et partage d'écran, avec un serveur intégré à l'application.

## Mises à jour et site

Le dépôt GitHub contient le dossier `code-source` et, à la racine, `.github/workflows/publier.yml` (copie dans `build/publier-github.yml`).
Pour publier : dépose le dossier `code-source` entier (Add file, Upload files) avec un nouveau numéro de version dans `package.json`.
GitHub met le site à jour, fabrique l'installateur, vérifie qu'il démarre, puis le publie.
Ne renomme pas le dépôt : son adresse est inscrite dans les applis installées.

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
- `src/ui/js/profil.js` : profil du serveur
- `src/server/garde.js`, `src/guard/` et `src/ui/js/garde.js` : âge, avertissements, détection des contenus sexuels (côté serveur). `docs/protection.json` : liste commune, voir plus bas
- `src/games.js`, `src/web.js` et `src/ui/js/activite.js` : jeux en cours, sites web isolés, temps en vocal
- `src/server/sons.js` et `src/ui/js/sons.js` : boîte à sons
- `src/ui/js/look.js` : thèmes, polices, formes, décorations
- `src/ui/js/plus.js` : écrans des fonctions ci-dessus
- `src/server/bots.js` et `src/ui/js/plugins.js` : plugins, bots, packs et widgets
- `src/server/salon.js` et `src/ui/js/salon.js` : décors et types de salon (règlement, porte, galerie, page)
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


## Bannir ou débloquer quelqu'un sur tous les serveurs

Le bannissement automatique ferme tous les serveurs hébergés sur un même PC. Pour l'étendre à toute l'appli, modifie `docs/protection.json` sur GitHub : mets l'identifiant de la personne (bouton « Copier son identifiant », Panel → Protection) dans `bannis`. Pour corriger une erreur partout, mets-le dans `debloques`. Chaque Palabre relit cette liste toutes les 3 heures. N'y écris jamais d'adresse IP ni de nom : la page est publique.
