// Ecrans et actions de l'application.

import * as db from './db.js';
import * as dropbox from './dropbox.js';
import { genererCsv, analyserCsv, decoder } from './csv.js';
import {
  afficherDate, afficherJour, afficherKm, dateLocale, kmPrevus, lireKm, totalKm, trajetsACorriger,
} from './calculs.js';

const $ = (id) => document.getElementById(id);

// Un iPad recent se presente comme un Mac, mais avec un ecran tactile.
const estIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let trajets = [];
let distances = [];
let anneeAffichee = dateLocale().slice(0, 4);
let jourAffiche = dateLocale();
let trajetOuvert = null;
let distanceOuverte = null;
let kmAutomatiques = true;
let erreurSync = '';
let syncEnCours = false;

// --- Messages ---

let minuterieMessage;

function afficherMessage(texte) {
  const zone = $('message');
  zone.textContent = texte;
  // Refermer puis rouvrir place le message au-dessus de la fenetre ouverte.
  if (zone.matches(':popover-open')) zone.hidePopover();
  zone.showPopover();
  clearTimeout(minuterieMessage);
  minuterieMessage = setTimeout(() => zone.hidePopover(), Math.max(4000, texte.length * 80));
}

// Lance une action et affiche son erreur eventuelle.
function essayer(action) {
  return async (evenement) => {
    try {
      await action(evenement);
    } catch (erreur) {
      console.error(erreur);
      afficherMessage(erreur instanceof dropbox.ErreurDropbox
        ? `${erreur.message}.` : 'L\u2019op\u00E9ration a \u00E9chou\u00E9, r\u00E9essaie.');
    }
  };
}

function poserQuestion({ titre, detail, non, oui, danger = false }) {
  const fenetre = $('fenetre-question');
  $('titre-question').textContent = titre;
  $('detail-question').textContent = detail;
  $('refuser').textContent = non;
  $('accepter').textContent = oui;
  $('accepter').classList.toggle('danger', danger);
  fenetre.returnValue = '';
  fenetre.showModal();
  return new Promise((resoudre) => {
    fenetre.addEventListener('close', () => resoudre(fenetre.returnValue === 'oui'), { once: true });
  });
}

// --- Affichage ---

async function recharger() {
  [trajets, distances] = await Promise.all([db.lireTout('trajets'), db.lireTout('distances')]);
  afficherJournee();
  afficherAnnee();
  afficherDistances();
  await afficherDropbox();
  const sauvegarde = await db.lireReglage('derniereSauvegarde');
  $('derniere-sauvegarde').textContent = sauvegarde
    ? `Dernier fichier cr\u00E9\u00E9 : ${afficherDate(dateLocale(new Date(sauvegarde)))}`
    : 'Aucun fichier cr\u00E9\u00E9 pour l\u2019instant.';
}

// A appeler apres chaque ajout, modification ou suppression.
async function apresChangement() {
  await recharger();
  synchroniser();
}

function trajetDuJour() {
  return trajets.find((t) => t.date === dateLocale());
}

function afficherJournee() {
  const trajet = trajetDuJour();
  const pret = distances.length > 0;
  $('ajouter').classList.toggle('fait', Boolean(trajet));
  if (trajet) $('ajouter').textContent = `\u2713 Not\u00E9 aujourd\u2019hui : ${afficherKm(trajet.km)} km`;
  else $('ajouter').textContent = pret ? 'Je suis venu en v\u00E9lo aujourd\u2019hui' : 'R\u00E9gler ma distance maison-travail';
  $('zone-aller-simple').hidden = Boolean(trajet) || !pret;
  $('aide-debut').hidden = pret || trajets.length > 0;
  $('ajouter-jour').hidden = !pret;
}

function creer(balise, classe, texte) {
  const element = document.createElement(balise);
  element.className = classe;
  element.textContent = texte;
  return element;
}

function creerLigne(cle, gauche, droite, note) {
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.dataset.cle = cle;
  const resume = creer('span', 'resume', '');
  resume.append(creer('span', '', gauche), creer('span', '', droite));
  bouton.append(resume);
  if (note) bouton.append(creer('span', 'note', note));
  const ligne = document.createElement('li');
  ligne.append(bouton);
  return ligne;
}

function trajetsDeLAnnee() {
  return trajets.filter((t) => t.date.startsWith(anneeAffichee));
}

function afficherAnnee() {
  const annees = new Set([dateLocale().slice(0, 4), ...trajets.map((t) => t.date.slice(0, 4))]);
  if (!annees.has(anneeAffichee)) anneeAffichee = dateLocale().slice(0, 4);
  $('annee').replaceChildren(...[...annees].sort().reverse().map((a) => new Option(a, a)));
  $('annee').value = anneeAffichee;

  const liste = trajetsDeLAnnee();
  $('total-km').textContent = afficherKm(totalKm(liste));
  $('total-jours').textContent = `${liste.length} jour${liste.length > 1 ? 's' : ''} \u00E0 v\u00E9lo`;
  $('exporter').disabled = liste.length === 0;
  $('historique-vide').hidden = liste.length > 0;
  $('historique').replaceChildren(...liste.sort((a, b) => (a.date < b.date ? 1 : -1)).map((t) =>
    creerLigne(t.date, afficherJour(t.date), `${afficherKm(t.km)} km`, t.allerSimple ? 'Aller simple' : '')));
}

function afficherDistances() {
  $('distances').replaceChildren(...distances.map((d) => creerLigne(
    d.depuis,
    `${afficherKm(d.km)} km l\u2019aller`,
    d.depuis ? `depuis le ${afficherDate(d.depuis)}` : 'au d\u00E9part',
  )));
  $('ajouter-distance').textContent = distances.length ? 'Ma distance a chang\u00E9' : 'R\u00E9gler ma distance';
}

async function afficherDropbox() {
  const [connexion, synchro, compte] = await Promise.all([
    dropbox.etatConnexion(), db.lireReglage('derniereSynchro'), dropbox.lireCompte(),
  ]);
  let etat = 'Dropbox n\u2019est pas connect\u00E9.';
  if (!dropbox.estConfigure()) etat = 'Dropbox n\u2019est pas encore configur\u00E9 : suis le guide.';
  else if (connexion === 'expire') etat = 'Dropbox d\u00E9connect\u00E9 : reconnecte-toi dans les r\u00E9glages.';
  else if (connexion === 'oui') {
    if (syncEnCours) etat = 'Synchronisation avec Dropbox\u2026';
    else if (!navigator.onLine) etat = 'Hors ligne : synchronisation d\u00E8s le retour du r\u00E9seau.';
    else if (erreurSync) etat = `${erreurSync}. Nouvel essai \u00E0 la prochaine ouverture.`;
    else if (synchro) {
      const moment = new Date(synchro);
      const heure = moment.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      etat = `Synchronis\u00E9 avec Dropbox le ${afficherDate(dateLocale(moment))} \u00E0 ${heure}.`;
    } else etat = 'Dropbox est connect\u00E9.';
  }
  $('compte-dropbox').hidden = connexion !== 'oui';
  $('compte-dropbox').textContent = compte ? `Connect\u00E9 (${compte})` : 'Connect\u00E9';
  $('etat-dropbox').textContent = etat;
  $('etat-envoi').textContent = etat;
  $('etat-envoi').hidden = connexion === 'non';
  $('dropbox-connecte').hidden = connexion !== 'oui';
  $('connexion').hidden = connexion === 'oui' || !dropbox.estConfigure();
  $('aide-retour').hidden = connexion === 'oui';
}

// --- Formulaires ---

// Relie chaque message d'erreur a son champ pour les lecteurs d'ecran.
function annoncerErreurs(formulaire) {
  for (const champ of formulaire.querySelectorAll('[data-error]')) {
    const invalide = champ.matches(':user-invalid');
    champ.setAttribute('aria-invalid', String(invalide));
    if (invalide) champ.setAttribute('aria-describedby', champ.dataset.error);
    else champ.removeAttribute('aria-describedby');
  }
}

function verifierKm(champ) {
  champ.setCustomValidity(champ.value === '' || lireKm(champ.value) !== null ? '' : 'Indique une distance, par exemple 12,5.');
}

function verifierDate(champ, dejaPrise, texteDejaPrise) {
  champ.setCustomValidity(dejaPrise ? texteDejaPrise : '');
  $(champ.dataset.error).textContent = `Erreur : ${dejaPrise ? texteDejaPrise : 'choisis une date valable, pas dans le futur.'}`;
}

function brancherFormulaire(formulaire, verifier, enregistrer) {
  formulaire.addEventListener('input', verifier);
  for (const type of ['input', 'focusout', 'change']) formulaire.addEventListener(type, () => annoncerErreurs(formulaire));
  formulaire.addEventListener('invalid', () => setTimeout(() => annoncerErreurs(formulaire)), true);
  formulaire.addEventListener('submit', essayer(async (evenement) => {
    evenement.preventDefault();
    const bouton = formulaire.querySelector('[type="submit"]');
    if (bouton.disabled) return;
    bouton.disabled = true;
    try {
      await enregistrer();
    } finally {
      bouton.disabled = false;
    }
  }));
}

// --- Trajets ---

async function noterAujourdhui() {
  if (!distances.length) { ouvrirDistance(null); return; }
  const trajet = trajetDuJour();
  if (trajet) { ouvrirTrajet(trajet); return; }
  const date = dateLocale();
  const allerSimple = $('aller-simple-jour').checked;
  const km = kmPrevus(distances, date, allerSimple);
  $('ajouter').disabled = true;
  try {
    await db.enregistrer('trajets', null, { date, allerSimple, km });
  } finally {
    $('ajouter').disabled = false;
  }
  $('aller-simple-jour').checked = false;
  anneeAffichee = date.slice(0, 4);
  await apresChangement();
  afficherMessage(`Bravo, ${afficherKm(km)} km not\u00E9s !`);
  demanderStockagePersistant();
}

function ouvrirTrajet(trajet) {
  trajetOuvert = trajet;
  $('form-trajet').reset();
  $('titre-trajet').textContent = trajet ? 'Modifier le trajet' : 'Ajouter un jour oubli\u00E9';
  $('supprimer-trajet').hidden = !trajet;
  $('date').max = trajet && trajet.date > dateLocale() ? trajet.date : dateLocale();
  kmAutomatiques = !trajet || trajet.km === kmPrevus(distances, trajet.date, trajet.allerSimple);
  if (trajet) {
    $('date').value = trajet.date;
    $('aller-simple').checked = trajet.allerSimple;
    $('km').value = afficherKm(trajet.km);
  }
  verifierTrajet();
  annoncerErreurs($('form-trajet'));
  $('fenetre-trajet').showModal();
}

function verifierTrajet(evenement) {
  const date = $('date').value;
  // Des km saisis a la main ne sont plus recalcules.
  if (evenement && evenement.target === $('km')) kmAutomatiques = false;
  else if (evenement && kmAutomatiques && date) $('km').value = afficherKm(kmPrevus(distances, date, $('aller-simple').checked));
  verifierKm($('km'));
  const dejaNote = trajets.some((t) => t.date === date && !(trajetOuvert && trajetOuvert.date === date));
  verifierDate($('date'), dejaNote, 'ce jour est d\u00E9j\u00E0 not\u00E9.');
}

async function enregistrerTrajet() {
  const date = $('date').value;
  await db.enregistrer('trajets', trajetOuvert ? trajetOuvert.date : null, {
    date,
    allerSimple: $('aller-simple').checked,
    km: lireKm($('km').value),
  });
  $('fenetre-trajet').close();
  anneeAffichee = date.slice(0, 4);
  await apresChangement();
  afficherMessage(trajetOuvert ? 'Trajet modifi\u00E9.' : 'Trajet ajout\u00E9.');
}

async function supprimerTrajet() {
  const { date, km } = trajetOuvert;
  const accord = await poserQuestion({
    titre: 'Supprimer ce trajet ?',
    detail: `${afficherKm(km)} km, le ${afficherDate(date)}.`,
    non: 'Annuler',
    oui: 'Supprimer',
    danger: true,
  });
  if (!accord) return;
  await db.supprimer('trajets', date);
  $('fenetre-trajet').close();
  await apresChangement();
  afficherMessage('Trajet supprim\u00E9.');
}

// --- Distances ---

function ouvrirDistance(distance) {
  distanceOuverte = distance;
  // La toute premiere distance s'applique depuis toujours : elle n'a pas de date.
  const premiere = distance ? distance.depuis === '' : distances.length === 0;
  $('form-distance').reset();
  $('titre-distance').textContent = distance || premiere ? 'Distance maison-travail' : 'Nouvelle distance';
  $('zone-depuis').hidden = premiere;
  $('depuis').disabled = premiere;
  $('supprimer-distance').hidden = !distance || premiere;
  $('depuis').value = distance ? distance.depuis : dateLocale();
  if (distance) $('km-aller').value = afficherKm(distance.km);
  verifierDistance();
  annoncerErreurs($('form-distance'));
  $('fenetre-distance').showModal();
}

function verifierDistance() {
  verifierKm($('km-aller'));
  const depuis = $('depuis').value;
  const dejaPrise = distances.some((d) => d.depuis === depuis && !(distanceOuverte && distanceOuverte.depuis === depuis));
  verifierDate($('depuis'), dejaPrise, 'une distance commence d\u00E9j\u00E0 \u00E0 cette date.');
}

async function enregistrerDistance() {
  const anciennes = distances;
  await db.enregistrer('distances', distanceOuverte ? distanceOuverte.depuis : null, {
    depuis: $('depuis').disabled ? '' : $('depuis').value,
    km: lireKm($('km-aller').value),
  });
  await apresDistance(anciennes, 'Distance enregistr\u00E9e.');
}

async function supprimerDistance() {
  const accord = await poserQuestion({
    titre: 'Supprimer cette distance ?',
    detail: 'La distance pr\u00E9c\u00E9dente s\u2019appliquera de nouveau \u00E0 cette p\u00E9riode.',
    non: 'Annuler',
    oui: 'Supprimer',
    danger: true,
  });
  if (!accord) return;
  const anciennes = distances;
  await db.supprimer('distances', distanceOuverte.depuis);
  await apresDistance(anciennes, 'Distance supprim\u00E9e.');
}

// Propose de corriger les trajets deja notes que le changement concerne.
async function apresDistance(anciennes, message) {
  $('fenetre-distance').close();
  await apresChangement();
  const aCorriger = trajetsACorriger(trajets, anciennes, distances);
  if (aCorriger.length) {
    const nombre = aCorriger.length > 1 ? `${aCorriger.length} trajets d\u00E9j\u00E0 not\u00E9s` : '1 trajet d\u00E9j\u00E0 not\u00E9';
    const accord = await poserQuestion({
      titre: 'Recalculer les trajets ?',
      detail: `Ce changement concerne ${nombre}. Veux-tu recalculer leurs km ?`,
      non: 'Ne rien changer',
      oui: 'Recalculer',
    });
    if (accord) {
      await db.mettreAJourTrajets(aCorriger);
      await apresChangement();
    }
  }
  afficherMessage(message);
}

// --- Fichiers ---

function telecharger(fichier) {
  const adresse = URL.createObjectURL(fichier);
  const lien = document.createElement('a');
  lien.href = adresse;
  lien.download = fichier.name;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 60000);
}

// Renvoie false si le partage a ete annule.
async function fournirFichier(nom, contenu) {
  const fichier = new File([contenu], nom, { type: 'text/csv' });
  // Sur iPhone, le partage permet de choisir "Enregistrer dans Fichiers".
  if (estIOS && navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier] });
      return true;
    } catch (erreur) {
      if (erreur.name === 'AbortError') return false;
    }
  }
  telecharger(fichier);
  return true;
}

async function sauvegarder() {
  if (!await fournirFichier(`velo-boulot_sauvegarde_${dateLocale()}.csv`, genererCsv(trajets, distances))) return;
  await db.ecrireReglage('derniereSauvegarde', Date.now());
  await recharger();
}

async function restaurer() {
  const champ = $('fichier-import');
  const fichier = champ.files[0];
  if (!fichier) return;
  const lus = analyserCsv(decoder(await fichier.arrayBuffer()));
  champ.value = '';
  const ajoutes = await db.importer(lus.trajets, lus.distances);
  await apresChangement();
  let bilan = `Trajets ajout\u00E9s : ${ajoutes}. D\u00E9j\u00E0 pr\u00E9sents : ${lus.trajets.length - ajoutes}.`;
  if (lus.erreurs.length) bilan += ` Lignes illisibles : ${lus.erreurs.slice(0, 5).join(', ')}${lus.erreurs.length > 5 ? '\u2026' : ''}.`;
  afficherMessage(bilan);
}

// --- Dropbox ---

// Renvoie true si tout est a jour. L'erreur eventuelle est affichee dans l'etat.
async function synchroniser() {
  if (await dropbox.etatConnexion() !== 'oui') return false;
  if (navigator.onLine) {
    syncEnCours = true;
    erreurSync = '';
    await afficherDropbox();
    try {
      await dropbox.synchroniser();
      await dropbox.retenirCompte();
    } catch (erreur) {
      console.error(erreur);
      erreurSync = erreur instanceof dropbox.ErreurDropbox ? erreur.message : 'La synchronisation a \u00E9chou\u00E9';
    }
    syncEnCours = false;
  }
  await recharger();
  return navigator.onLine && !erreurSync;
}

async function apresConnexion() {
  await recharger();
  const reussi = await synchroniser();
  afficherMessage(reussi ? 'Dropbox est connect\u00E9 et \u00E0 jour.' : 'Dropbox est connect\u00E9, mais la synchronisation a \u00E9chou\u00E9.');
}

async function validerCode(evenement) {
  evenement.preventDefault();
  await dropbox.validerCodeManuel($('code').value.trim());
  $('code').value = '';
  $('connexion-code').open = false;
  await apresConnexion();
}

async function demanderStockagePersistant() {
  if (!navigator.storage || !navigator.storage.persist) return;
  $('etat-stockage').textContent = await navigator.storage.persist()
    ? 'Stockage prot\u00E9g\u00E9 : le navigateur n\u2019effacera pas les trajets de lui-m\u00EAme.'
    : 'Stockage non garanti par le navigateur : pense \u00E0 sauvegarder.';
}

// --- Demarrage ---

function brancher() {
  $('ajouter').addEventListener('click', essayer(noterAujourdhui));
  $('ajouter-jour').addEventListener('click', () => ouvrirTrajet(null));
  $('historique').addEventListener('click', (e) => {
    const bouton = e.target.closest('button');
    if (bouton) ouvrirTrajet(trajets.find((t) => t.date === bouton.dataset.cle));
  });
  $('distances').addEventListener('click', (e) => {
    const bouton = e.target.closest('button');
    if (bouton) ouvrirDistance(distances.find((d) => d.depuis === bouton.dataset.cle));
  });
  $('ajouter-distance').addEventListener('click', () => ouvrirDistance(null));
  $('ouvrir-reglages').addEventListener('click', () => $('fenetre-reglages').showModal());
  for (const bouton of document.querySelectorAll('.fermer')) {
    bouton.addEventListener('click', () => bouton.closest('dialog').close());
  }
  $('annee').addEventListener('change', () => {
    anneeAffichee = $('annee').value;
    afficherAnnee();
  });

  brancherFormulaire($('form-trajet'), verifierTrajet, enregistrerTrajet);
  brancherFormulaire($('form-distance'), verifierDistance, enregistrerDistance);
  $('supprimer-trajet').addEventListener('click', essayer(supprimerTrajet));
  $('supprimer-distance').addEventListener('click', essayer(supprimerDistance));

  $('exporter').addEventListener('click', essayer(() =>
    fournirFichier(`velo-boulot_${anneeAffichee}.csv`, genererCsv(trajetsDeLAnnee()))));
  $('sauvegarder').addEventListener('click', essayer(sauvegarder));
  $('fichier-import').addEventListener('change', essayer(restaurer));

  $('connecter').addEventListener('click', essayer(dropbox.ouvrirConnexion));
  $('connexion-code').addEventListener('toggle', essayer(async () => {
    if ($('connexion-code').open) $('lien-code').href = await dropbox.preparerCodeManuel();
  }));
  $('form-code').addEventListener('submit', essayer(validerCode));
  $('synchroniser').addEventListener('click', essayer(async () => {
    if (await synchroniser()) afficherMessage('Synchronisation termin\u00E9e.');
    else afficherMessage(navigator.onLine ? `${erreurSync}.` : 'Hors ligne : synchronisation d\u00E8s le retour du r\u00E9seau.');
  }));
  $('deconnecter').addEventListener('click', essayer(async () => {
    await dropbox.deconnecter();
    await recharger();
    afficherMessage('Dropbox d\u00E9connect\u00E9. Tes trajets restent sur cet appareil.');
  }));

  // L'application peut rester ouverte d'un jour a l'autre : le bouton doit suivre la date.
  document.addEventListener('visibilitychange', essayer(async () => {
    if (document.visibilityState !== 'visible') return;
    if (jourAffiche !== dateLocale()) {
      jourAffiche = dateLocale();
      anneeAffichee = jourAffiche.slice(0, 4);
      await recharger();
    }
    await synchroniser();
  }));
  addEventListener('online', essayer(synchroniser));
  addEventListener('offline', essayer(afficherDropbox));
}

async function demarrer() {
  brancher();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
  $('adresse-retour').textContent = dropbox.adresseRetour;
  demanderStockagePersistant();
  await recharger();
  if (await dropbox.terminerConnexion()) await apresConnexion();
  else await synchroniser();
}

essayer(demarrer)();
