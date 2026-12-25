# Vélo boulot

Petite application pour noter les trajets domicile-travail à vélo. Elle s'installe sur le téléphone, fonctionne hors ligne et garde les trajets sur l'appareil.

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

Les trajets sont rangés dans Brave : effacer les données du site ou désinstaller Brave les efface aussi. Pense à sauvegarder.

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

## 4. Fichiers

- **Fichier de l'année pour Excel** crée `velo-boulot_2026.csv`, à ouvrir directement dans Excel : une ligne par jour (date, trajet, km), puis le total.
- **Sauvegarder tout** (dans les réglages) crée un fichier avec toutes les années et les distances. Range-le hors du téléphone.
- **Restaurer une sauvegarde** ajoute les jours absents et ne remplace rien. Les lignes qui commencent par `#` sont des commentaires, ignorés.

## 5. Modifier l'application

Après tout changement de fichier, augmente `VERSION` au début de `sw.js`. Le téléphone reçoit la nouvelle version en ouvrant l'application deux fois. Les trajets sont conservés.
