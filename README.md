# Vélo boulot

Petite application pour noter les trajets domicile-travail à vélo. Elle s'installe sur le téléphone, fonctionne hors ligne et garde les trajets sur l'appareil. Dropbox est facultatif : il synchronise plusieurs appareils et sert de sauvegarde.

Ce dépôt ne contient que le code, jamais la distance ni les trajets.

## 1. Mettre en ligne sur GitHub Pages

Avec un compte GitHub gratuit, le dépôt doit être public.

1. Ouvre les [réglages du dépôt](https://github.com/romzic/velo-boulot/settings).
2. Tout en bas, dans **Danger Zone**, choisis **Change visibility**, puis **Change to public**, et confirme.
3. Ouvre la [page Pages](https://github.com/romzic/velo-boulot/settings/pages).
4. Dans **Build and deployment**, règle **Source** sur **Deploy from a branch**.
5. Choisis la branche **main** et le dossier **/ (root)**, puis **Save**.
6. Attends une ou deux minutes, puis ouvre <https://romzic.github.io/velo-boulot/>.

## 2. Installer sur le téléphone

### Android (Brave)

1. Ouvre <https://romzic.github.io/velo-boulot/> dans Brave.
2. Ouvre le menu **⋮**, puis **Installer l'application** ou **Ajouter à l'écran d'accueil** (le nom varie selon la version).
3. Confirme, puis ouvre l'application depuis son icône.

Les trajets sont rangés dans Brave : effacer les données du site ou désinstaller Brave les efface aussi. Connecte Dropbox ou pense à sauvegarder.

### iPhone (Safari)

1. Ouvre <https://romzic.github.io/velo-boulot/> dans Safari.
2. Touche **Partager**, puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Ouvre l'application depuis son icône **avant** de noter quoi que ce soit : ses données sont séparées de celles de Safari.

## 3. Utiliser

- **Première ouverture** : touche **Régler ma distance maison-travail** et saisis la distance d'un aller.
- **Chaque jour** : touche **Je suis venu en vélo aujourd'hui**. L'aller-retour est compté, sauf si tu coches **Aller simple** avant.
- **Corriger ou supprimer** : touche la ligne dans l'historique, ou le bouton du jour une fois qu'il est coché.
- **Jour oublié** : le bouton **Ajouter un jour oublié** calcule les km avec la distance valable à cette date.

### Changer de distance (déménagement)

1. Ouvre **Réglages**, puis touche **Ma distance a changé**.
2. Saisis la nouvelle distance et la date à partir de laquelle elle s'applique.
3. Si des trajets sont déjà notés depuis cette date, l'application propose de les recalculer. Les km saisis à la main ne sont jamais recalculés.

Pour une simple erreur de saisie, touche la distance dans la liste et corrige-la.

## 4. Synchronisation avec Dropbox

Une fois connectés au même compte Dropbox, tes appareils (téléphones, ordinateur) partagent les mêmes trajets et les mêmes distances.

L'application synchronise à l'ouverture, quand tu y reviens, après chaque saisie et au retour du réseau. Elle ne fait rien quand elle est fermée. Une page déjà affichée sur l'autre appareil ne se met pas à jour toute seule : quitte-la et reviens, ou touche **Réglages**, puis **Synchroniser maintenant**.

### Créer l'application Dropbox (une seule fois)

Une seule application Dropbox peut servir à Vélo boulot et à Conduite accompagnée : les fichiers ont des noms différents. Si tu l'as déjà créée, passe directement à l'étape 5.

1. Ouvre la [console Dropbox](https://www.dropbox.com/developers/apps), connecte-toi, puis touche **Create app**.
2. Choisis **Scoped access**, puis **App folder**.
3. Donne un nom, par exemple `trajets-` suivi d'un mot à toi (il doit être unique), puis **Create app**.
4. Dans l'onglet **Permissions**, coche `files.metadata.read`, `files.content.read` et `files.content.write`, puis enregistre **avant** de connecter le téléphone.
5. Dans l'onglet **Settings**, sous **Redirect URIs**, ajoute exactement cette adresse, avec le `/` final :

   ```
   https://romzic.github.io/velo-boulot/
   ```

   Pour l'appli conduite, ajoute aussi `https://romzic.github.io/conduite-accompagnee/`.
6. Si **Allow public clients** apparaît, laisse-le sur **Allow**.
7. Copie l'**App key**. N'utilise jamais l'**App secret**.

### Mettre la clé dans l'application

1. Ouvre [config.js](https://github.com/romzic/velo-boulot/edit/main/config.js) sur GitHub.
2. Colle l'App key entre les deux apostrophes : `CLE_DROPBOX = 'ta_cle';`
3. Touche **Commit changes**.
4. Attends quelques minutes, puis ouvre l'application, ferme-la complètement et rouvre-la.

### Connecter chaque appareil

1. Dans l'application installée, ouvre **Réglages**, puis touche **Connecter Dropbox** et autorise l'accès.
2. Si le retour vers l'application échoue, ouvre **Connexion par code** et suis les deux étapes.
3. L'écran principal affiche ensuite la date de la dernière synchronisation.
4. Les réglages affichent l'adresse e-mail du compte connecté. Elle reste sur l'appareil. S'il n'y a que « Connecté », vérifie que `account_info.read` est coché dans l'onglet **Permissions** (Dropbox le coche d'office), puis reconnecte-toi.

Les fichiers se trouvent dans Dropbox, dans **Applications** (ou **Apps**), puis dans le dossier de ton application :

- `velo-boulot.csv` : pour Excel, réécrit à chaque changement. Le modifier ne change rien dans l'application.
- `velo-boulot-sync.json` : sert à la synchronisation. Ne le modifie pas.

### À savoir

- Les trajets des appareils sont fusionnés. Si le même jour diffère, la modification la plus récente gagne.
- Un trajet supprimé sur un appareil l'est aussi sur les autres.
- Tous les appareils doivent avoir la même version de l'application : après une mise à jour, ouvre-la deux fois sur chacun.

## 5. Fichiers

- **Fichier de l'année pour Excel** crée `velo-boulot_2026.csv`, à ouvrir directement dans Excel : une ligne par jour (date, trajet, km), puis le total.
- **Sauvegarder tout** (dans les réglages) crée un fichier avec toutes les années et les distances. Range-le hors du téléphone.
- **Restaurer une sauvegarde** ajoute les jours absents et ne remplace rien. Les lignes qui commencent par `#` sont des commentaires, ignorés.

## 6. Modifier l'application

Après tout changement de fichier (sauf `config.js`), augmente `VERSION` au début de `sw.js`. Le téléphone reçoit la nouvelle version en ouvrant l'application deux fois. Les trajets sont conservés.
