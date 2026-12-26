// Connexion a Dropbox (OAuth avec PKCE, sans serveur) et synchronisation.

import { CLE_DROPBOX } from './config.js';
import { lireReglage, ecrireReglage, supprimerReglage, distantValide, fusionnerDansBase } from './db.js';
import { genererCsv, analyserCsv, decoder } from './csv.js';

// Noms propres a cette application : le dossier Dropbox peut etre partage avec une autre.
const FICHIER_SYNC = '/velo-boulot-sync.json';
const FICHIER_CSV = '/velo-boulot.csv';
const API = 'https://api.dropboxapi.com';
const CONTENU = 'https://content.dropboxapi.com';

// Erreur dont le message est destine a l'ecran.
export class ErreurDropbox extends Error {}

async function requete(adresse, options) {
  try {
    return await fetch(adresse, options);
  } catch {
    throw new ErreurDropbox('Dropbox est injoignable');
  }
}

export const adresseRetour = new URL('./', location.href).href.split(/[?#]/)[0];

export function estConfigure() {
  return CLE_DROPBOX !== '';
}

// Renvoie "non", "oui" ou "expire".
export async function etatConnexion() {
  const jetons = await lireReglage('dropbox');
  if (!estConfigure() || !jetons) return 'non';
  return jetons.expire ? 'expire' : 'oui';
}

// --- Connexion ---

function base64url(octets) {
  return btoa(String.fromCharCode(...octets)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function aleatoire() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function preparer(parametres) {
  const verificateur = aleatoire();
  const empreinte = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificateur));
  const adresse = new URL('https://www.dropbox.com/oauth2/authorize');
  adresse.search = new URLSearchParams({
    client_id: CLE_DROPBOX,
    response_type: 'code',
    token_access_type: 'offline',
    code_challenge: base64url(new Uint8Array(empreinte)),
    code_challenge_method: 'S256',
    ...parametres,
  });
  return { verificateur, adresse: adresse.href };
}

export async function ouvrirConnexion() {
  const etat = aleatoire();
  const { verificateur, adresse } = await preparer({ redirect_uri: adresseRetour, state: etat });
  await ecrireReglage('connexionEnCours', { verificateur, etat });
  location.assign(adresse);
}

// Sans adresse de retour, Dropbox affiche un code a copier dans l'application.
export async function preparerCodeManuel() {
  const { verificateur, adresse } = await preparer({});
  await ecrireReglage('connexionManuelle', { verificateur });
  return adresse;
}

async function demanderJetons(parametres) {
  const reponse = await requete(`${API}/oauth2/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: CLE_DROPBOX, ...parametres }),
  });
  if (!reponse.ok) {
    const erreur = new ErreurDropbox(`Dropbox a refus\u00E9 la connexion (${reponse.status})`);
    erreur.refus = reponse.status === 400 || reponse.status === 401;
    throw erreur;
  }
  return reponse.json();
}

async function echangerCode(code, verificateur, parametres) {
  const jetons = await demanderJetons({
    grant_type: 'authorization_code', code, code_verifier: verificateur, ...parametres,
  });
  await ecrireReglage('csvAFaire', true);
  await ecrireReglage('dropbox', {
    renouvellement: jetons.refresh_token,
    acces: jetons.access_token,
    finAcces: Date.now() + jetons.expires_in * 1000,
  });
}

// A appeler au demarrage. Renvoie true si une connexion vient d'aboutir.
export async function terminerConnexion() {
  const parametres = new URLSearchParams(location.search);
  if (!parametres.has('code') && !parametres.has('error')) return false;
  history.replaceState(null, '', adresseRetour);
  const enCours = await lireReglage('connexionEnCours');
  await supprimerReglage('connexionEnCours');
  if (parametres.has('error')) throw new ErreurDropbox('Connexion \u00E0 Dropbox annul\u00E9e');
  if (!enCours || enCours.etat !== parametres.get('state')) {
    throw new ErreurDropbox('Retour de Dropbox non reconnu. Dans l\u2019application, utilise \u00AB Connexion par code \u00BB');
  }
  await echangerCode(parametres.get('code'), enCours.verificateur, { redirect_uri: adresseRetour });
  return true;
}

export async function validerCodeManuel(code) {
  const enCours = await lireReglage('connexionManuelle');
  if (!enCours) throw new ErreurDropbox('Ouvre d\u2019abord la page Dropbox');
  await echangerCode(code, enCours.verificateur, {});
  await supprimerReglage('connexionManuelle');
}

export async function deconnecter() {
  const jetons = await lireReglage('dropbox');
  await supprimerReglage('dropbox');
  await supprimerReglage('dernierEnvoi');
  await supprimerReglage('derniereSynchro');
  if (!jetons || jetons.expire) return;
  try {
    await fetch(`${API}/2/auth/token/revoke`, {
      method: 'POST', headers: { Authorization: `Bearer ${jetons.acces}` },
    });
  } catch { /* hors ligne : les jetons locaux sont deja effaces */ }
}

// --- Appels a l'API ---

async function jetonAcces(forcer) {
  const jetons = await lireReglage('dropbox');
  if (!jetons || jetons.expire) throw new ErreurDropbox('Dropbox n\u2019est plus connect\u00E9');
  if (!forcer && jetons.finAcces > Date.now() + 60000) return jetons.acces;
  try {
    const nouveaux = await demanderJetons({
      grant_type: 'refresh_token', refresh_token: jetons.renouvellement,
    });
    await ecrireReglage('dropbox', {
      ...jetons, acces: nouveaux.access_token, finAcces: Date.now() + nouveaux.expires_in * 1000,
    });
    return nouveaux.access_token;
  } catch (erreur) {
    if (erreur.refus) {
      await ecrireReglage('dropbox', { ...jetons, expire: true });
      throw new ErreurDropbox('Connexion Dropbox expir\u00E9e : reconnecte-toi dans les r\u00E9glages');
    }
    throw erreur;
  }
}

async function appeler(adresse, options) {
  const envoyer = (jeton) => requete(adresse, {
    ...options,
    method: 'POST',
    headers: { ...options.headers, Authorization: `Bearer ${jeton}` },
  });
  let reponse = await envoyer(await jetonAcces(false));
  if (reponse.status === 401) reponse = await envoyer(await jetonAcces(true));
  return reponse;
}

async function erreurDe(reponse) {
  const texte = await reponse.text();
  let resume = '';
  try { resume = JSON.parse(texte).error_summary || ''; } catch { /* reponse sans JSON */ }
  if (reponse.status === 401 && resume.startsWith('missing_scope')) {
    return { resume, erreur: new ErreurDropbox('Autorisations Dropbox manquantes (onglet Permissions), puis reconnecte-toi') };
  }
  return { resume, erreur: new ErreurDropbox(`Erreur Dropbox (${reponse.status})`) };
}

// Adresse e-mail du compte connecte, gardee sur le telephone pour l'afficher aussi hors ligne.
// Rangee avec les jetons : elle disparait a la deconnexion et a chaque nouvelle connexion.
export async function lireCompte() {
  const jetons = await lireReglage('dropbox');
  return (jetons && jetons.compte) || '';
}

// Demande l'adresse une seule fois. Un echec est sans consequence : nouvel essai plus tard.
export async function retenirCompte() {
  if (await lireCompte()) return;
  try {
    const reponse = await appeler(`${API}/2/users/get_current_account`, {});
    if (!reponse.ok) return;
    const { email } = await reponse.json();
    const jetons = await lireReglage('dropbox');
    if (jetons && email) await ecrireReglage('dropbox', { ...jetons, compte: email });
  } catch (erreur) {
    console.error(erreur);
  }
}

// Renvoie null seulement si Dropbox confirme que le fichier n'existe pas.
async function lireFichier(chemin) {
  const reponse = await appeler(`${CONTENU}/2/files/download`, {
    headers: { 'Dropbox-API-Arg': JSON.stringify({ path: chemin }) },
  });
  if (!reponse.ok) {
    const { resume, erreur } = await erreurDe(reponse);
    if (reponse.status === 409 && resume.startsWith('path/not_found')) return null;
    throw erreur;
  }
  const { rev } = JSON.parse(reponse.headers.get('Dropbox-API-Result'));
  return { rev, texte: decoder(await reponse.arrayBuffer()) };
}

// Renvoie la nouvelle version, ou null si un autre appareil a ecrit entre-temps.
async function ecrireFichier(chemin, contenu, mode) {
  const reponse = await appeler(`${CONTENU}/2/files/upload`, {
    headers: {
      'Dropbox-API-Arg': JSON.stringify({ path: chemin, mode, autorename: false, mute: true }),
      'Content-Type': 'application/octet-stream',
    },
    body: new Blob([contenu]),
  });
  if (reponse.ok) return (await reponse.json()).rev;
  const { resume, erreur } = await erreurDe(reponse);
  if (reponse.status === 409 && /^path\/(conflict|not_found)/.test(resume)) return null;
  throw erreur;
}

async function versionDistante() {
  const reponse = await appeler(`${API}/2/files/get_metadata`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: FICHIER_SYNC }),
  });
  if (!reponse.ok) throw (await erreurDe(reponse)).erreur;
  return (await reponse.json()).rev;
}

// --- Synchronisation ---

async function lireDistant() {
  const fichier = await lireFichier(FICHIER_SYNC);
  if (!fichier) return null;
  let donnees;
  try { donnees = JSON.parse(fichier.texte); } catch { donnees = null; }
  if (!distantValide(donnees)) throw new ErreurDropbox('Fichier de synchronisation illisible dans Dropbox');
  return { rev: fichier.rev, donnees };
}

// Premiere synchronisation : le CSV peut contenir des trajets envoyes par un autre appareil avec
// une ancienne version. Sans date de modification connue, ils cedent devant toute autre version.
async function lireAncienneSauvegarde() {
  const fichier = await lireFichier(FICHIER_CSV);
  if (!fichier) return { trajets: [], distances: [] };
  const { trajets, distances, erreurs } = analyserCsv(fichier.texte);
  if (erreurs.length) {
    throw new ErreurDropbox('Le fichier velo-boulot.csv de Dropbox est illisible : renomme-le, puis r\u00E9essaie');
  }
  const dater = (ligne) => ({ ...ligne, modifie: 0, supprime: false });
  return { trajets: trajets.map(dater), distances: distances.map(dater) };
}

const ESSAIS_MAX = 6;

// Toujours dans cet ordre : lire, fusionner, puis envoyer. Une lecture en echec bloque l'envoi.
async function synchroniserUneFois() {
  for (let essai = 0; essai < ESSAIS_MAX; essai++) {
    if (essai > 1) await new Promise((suite) => setTimeout(suite, 300 * essai * Math.random()));
    const distant = await lireDistant();
    const fusion = await fusionnerDansBase(distant ? distant.donnees : await lireAncienneSauvegarde());
    if (!distant && !fusion.trajets.length && !fusion.distances.length) return;

    let version = distant && distant.rev;
    const contenu = JSON.stringify(fusion);
    if (!distant || contenu !== JSON.stringify(distant.donnees)) {
      await ecrireReglage('csvAFaire', true);
      const mode = distant ? { '.tag': 'update', update: distant.rev } : { '.tag': 'add' };
      version = await ecrireFichier(FICHIER_SYNC, contenu, mode);
      if (!version) continue;
    }
    if (await lireReglage('csvAFaire')) {
      const actifs = (lignes) => lignes.filter((l) => !l.supprime);
      const csv = genererCsv(actifs(fusion.trajets), actifs(fusion.distances));
      await ecrireFichier(FICHIER_CSV, csv, { '.tag': 'overwrite' });
      // Si un autre appareil a synchronise pendant ce temps, le CSV est peut-etre deja ancien.
      if (await versionDistante() !== version) continue;
      await ecrireReglage('csvAFaire', false);
    }
    await ecrireReglage('derniereSynchro', Date.now());
    return;
  }
  throw new ErreurDropbox('Dropbox est occup\u00E9');
}

let enCours = null;
let relancer = false;

// Une seule synchronisation a la fois ; une saisie faite pendant l'envoi en relance une.
export function synchroniser() {
  if (enCours) {
    relancer = true;
    return enCours;
  }
  enCours = (async () => {
    try {
      do {
        relancer = false;
        await synchroniserUneFois();
      } while (relancer);
    } finally {
      enCours = null;
    }
  })();
  return enCours;
}
