# Palabre 0.18.0

Messagerie, vocal, caméra et partage d'écran, avec un serveur intégré à l'application.

## Mises à jour et site

Le dépôt GitHub contient le dossier `code-source` et, à la racine, `.github/workflows/publier.yml` (copie dans `build/publier-github.yml`).
Pour publier : dépose le dossier `code-source` entier (Add file, Upload files) avec un nouveau numéro de version dans `package.json`.
GitHub met le site à jour, fabrique l'installateur, vérifie qu'il démarre, puis le publie.
Ne renomme pas le dépôt : son adresse est inscrite dans les applis installées.

## Version téléphone (Android et iPhone)
Elle est dans `docs/app` et part avec le site : rien à faire de plus que publier. Adresse : celle du site, suivie de `app/`.
Elle est fabriquée à partir de l'interface du PC (`src/ui`) et de `src/mobile`. Après un changement : `npm run telephone`.
Un téléphone n'héberge pas de serveur : ceux que tu crées restent sur ton PC, qui doit être allumé avec Palabre ouvert.
Essai automatique : `xvfb-run node test/mobile.js` (demande Chrome et le réseau local d'essai).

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
- `src/club.js`, `src/createur.js`, `src/server/club.js` et `src/ui/js/club.js` : le Club (codes signés, avantages, boosts, vitrine)
- `src/quetes.js` et `src/ui/js/cristaux.js` : quêtes du jour, cristaux et boutique (récompenses, idées de jeux et prix en haut du fichier)
- `src/games.js`, `src/web.js` et `src/ui/js/activite.js` : jeux en cours, sites web isolés, temps en vocal
- `src/server/sons.js` et `src/ui/js/sons.js` : boîte à sons
- `src/ui/js/look.js` : thèmes, polices, formes, décorations
- `src/ui/js/plus.js` : écrans des fonctions ci-dessus
- `src/server/bots.js` et `src/ui/js/plugins.js` : plugins, bots, packs et widgets
- `src/server/salon.js` et `src/ui/js/salon.js` : décors et types de salon (règlement, porte, galerie, page)
- `src/accounts.js` : comptes chiffrés de ce PC
- `src/updates.js` et `.github/workflows/publier.yml` : mises à jour automatiques
- `reseau/` : réseau Palabre (Cloudflare), annuaire des pseudos et passage entre les PC
- `src/ui/js/passe.js` : passerelle vocale, utilisée quand la liaison directe échoue
- `src/server/accueil.js`, `src/ui/js/accueil.js` : bot d'accueil (arrivées, retours, départs)
- `src/ui/js/camera.js` : contours, animations de voix et mini-fenêtre
- `src/ui/js/schemas.js` : liste des réglages des 9 bots complets ; `src/server/grands.js` les fait marcher, `src/ui/js/grands.js` les affiche
- `src/ui/js/ambiance.js` : ambiances, thème jour et nuit, réglages des messages
- `src/tunnel.js` : liaison entre ce PC et le réseau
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

Le bannissement automatique ferme tous les serveurs hébergés sur un même PC. Pour l'étendre à toute l'appli, modifie `code-source/docs/protection.json` sur GitHub (crée-le s'il n'existe pas, avec `{ "bannis": [], "debloques": [] }`) : mets l'identifiant de la personne (bouton « Copier son identifiant », Panel → Protection) dans `bannis`. Pour corriger une erreur partout, mets-le dans `debloques`. Chaque Palabre relit cette liste toutes les 3 heures. N'y écris jamais d'adresse IP ni de nom : la page est publique.


## Ouvrir et gérer le Club

1. Crée un lien de paiement de 10 € (par exemple un Payment Link Stripe, paiement unique). Avec Stripe, l'identifiant du client est ajouté tout seul : tu le retrouves dans le paiement sous « client_reference_id ». Avec un autre service, ajoute un champ « Identifiant Palabre ».
2. Dans Palabre : Ctrl + K, tape « gérer le club », puis « Créer la clé du Club ». Clique tout de suite sur « Sauvegarder la clé » et range ce fichier hors de GitHub. **Ne la montre à personne** : elle permet de fabriquer des codes gratuits. Si tu la perds, tu ne pourras plus en fabriquer.
3. Colle ton lien de paiement, enregistre, puis « Publier sur GitHub ». Le Club s'ouvre partout en 3 heures au plus.
4. À chaque paiement : vérifie qu'il est bien arrivé, colle l'identifiant du client dans « Fabriquer un code », et envoie-lui le code. Il dure 30 jours et ne marche que pour son compte. Un deuxième code pour la même personne s'ajoute à la suite.
5. Remboursement : annule le code, puis publie de nouveau.
6. Vitrine : un membre t'envoie sa demande (VITRINE-…). Regarde son serveur, ajoute-le, puis publie.

`club.json` et `protection.json` ne sont pas dans le zip, exprès : sinon, chaque mise à jour effacerait les tiens sur GitHub.

Avant de vendre : il faut une activité déclarée (micro-entreprise par exemple), des conditions de vente et une adresse de contact.


## Publier une mise à jour avec le panneau

Ouvre https://letueurdu2444-cell.github.io/palabre/admin.html (ou `Publier.html`, dans le zip), connecte-toi avec ta clé GitHub, puis dépose `Palabre.zip` sans l'extraire. Le panneau vérifie la version, met les fichiers au bon endroit et suit la fabrication jusqu'à la mise en ligne.

La clé GitHub permet de modifier l'appli que tout le monde installe : ne la donne à personne. Si elle a pu être vue, supprime-la sur https://github.com/settings/personal-access-tokens et crées-en une autre.

## Ouvrir le réseau Palabre (une seule fois)

Il permet d'ajouter un ami avec son pseudo, d'inviter par pseudo et de rejoindre avec un code, à travers les box.

1. Publie la dernière version avec l'espace admin (`admin.html` sur le site, ou `Publier.html`).
2. Sur la même page, section « Passerelle Palabre », clique sur « Ouvre la passerelle sur Cloudflare » et suis les étapes (compte gratuit).
3. Colle l'adresse en `.workers.dev` obtenue et clique sur « Activer la passerelle ».

L'offre gratuite de Cloudflare a une limite par jour. Une fois atteinte, le réseau s'arrête jusqu'au lendemain, sans rien facturer.
Le réseau enregistre les pseudos, les listes d'amis, les invitations en attente et qui est en ligne. Les messages et les fichiers le traversent sans y être gardés : ils restent sur le PC qui héberge.
Son adresse est dans `docs/reseau.json` sur GitHub. Ce fichier n'est pas dans le zip, pour qu'une mise à jour ne l'efface pas.

Quand la liaison directe échoue, le vocal, la caméra et le partage d'écran passent aussi par le PC hôte et par ce réseau, sans être enregistrés. L'image y est plus légère (environ 8 à 10 images par seconde) et le son d'un partage d'écran ne passe pas.
