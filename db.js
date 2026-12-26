// Stockage local (IndexedDB) et fusion des donnees entre appareils.

const NOM_BASE = 'velo-boulot';
// N'augmenter cette version que pour changer la structure, sans jamais supprimer un magasin.
const VERSION_BASE = 1;

let promesseBase = null;

function ouvrir() {
  if (!promesseBase) {
    promesseBase = new Promise((resoudre, rejeter) => {
      const demande = indexedDB.open(NOM_BASE, VERSION_BASE);
      demande.onupgradeneeded = () => {
        const base = demande.result;
        // La date sert de cle : il ne peut pas y avoir deux lignes pour le meme jour.
        base.createObjectStore('trajets', { keyPath: 'date' });
        base.createObjectStore('distances', { keyPath: 'depuis' });
        base.createObjectStore('reglages');
      };
      demande.onsuccess = () => {
        const base = demande.result;
        base.onversionchange = () => { base.close(); promesseBase = null; };
        base.onclose = () => { promesseBase = null; };
        resoudre(base);
      };
      demande.onerror = () => { promesseBase = null; rejeter(demande.error); };
    });
  }
  return promesseBase;
}

function attendre(demande) {
  return new Promise((resoudre, rejeter) => {
    demande.onsuccess = () => resoudre(demande.result);
    demande.onerror = () => rejeter(demande.error);
  });
}

// Execute une action dans une seule transaction : tout est enregistre, ou rien.
async function transaction(magasins, mode, action) {
  const base = await ouvrir();
  const tx = base.transaction(magasins, mode);
  const fin = new Promise((resoudre, rejeter) => {
    tx.oncomplete = () => resoudre();
    tx.onabort = () => rejeter(tx.error || new Error('Transaction annulee'));
  });
  fin.catch(() => {});
  let resultat;
  try {
    resultat = await action(tx);
  } catch (erreur) {
    try { tx.abort(); } catch { /* deja terminee */ }
    throw erreur;
  }
  await fin;
  return resultat;
}

export async function lireTout(magasin) {
  const lignes = await transaction([magasin], 'readonly', (tx) => attendre(tx.objectStore(magasin).getAll()));
  return lignes.filter((l) => !l.supprime);
}

export function lireReglage(cle) {
  return transaction(['reglages'], 'readonly', (tx) => attendre(tx.objectStore('reglages').get(cle)));
}

export function ecrireReglage(cle, valeur) {
  return transaction(['reglages'], 'readwrite', (tx) => attendre(tx.objectStore('reglages').put(valeur, cle)));
}

export function supprimerReglage(cle) {
  return transaction(['reglages'], 'readwrite', (tx) => attendre(tx.objectStore('reglages').delete(cle)));
}

// --- Modifications ---

// Toujours plus recent que la version precedente, meme si l'horloge de l'appareil retarde.
function horodatage(ancienne) {
  return Math.max(Date.now(), ancienne ? ancienne.modifie + 1 : 0);
}

// La ligne reste en base avec un marqueur, pour que la suppression se propage.
async function marquerSupprimee(lignes, cle) {
  const ancienne = await attendre(lignes.get(cle));
  if (ancienne) await attendre(lignes.put({ ...ancienne, supprime: true, modifie: horodatage(ancienne) }));
}

// Remplace une ligne (ancienneCle) par une autre, qui peut avoir une cle differente.
// Sans ancienneCle, c'est un ajout. Une cle deja prise provoque une erreur : rien n'est ecrase.
export function enregistrer(magasin, ancienneCle, ligne) {
  return transaction([magasin], 'readwrite', async (tx) => {
    const lignes = tx.objectStore(magasin);
    if (ancienneCle !== null) await marquerSupprimee(lignes, ancienneCle);
    const presente = await attendre(lignes.get(ligne[lignes.keyPath]));
    if (presente && !presente.supprime) throw new Error('Cle deja prise');
    await attendre(lignes.put({ ...ligne, supprime: false, modifie: horodatage(presente) }));
  });
}

export function supprimer(magasin, cle) {
  return transaction([magasin], 'readwrite', (tx) => marquerSupprimee(tx.objectStore(magasin), cle));
}

export function mettreAJourTrajets(trajets) {
  return transaction(['trajets'], 'readwrite', async (tx) => {
    for (const t of trajets) await attendre(tx.objectStore('trajets').put({ ...t, modifie: horodatage(t) }));
  });
}

// Ajoute ce qui manque. Ce qui est deja sur l'appareil n'est jamais remplace.
export function importer(trajets, distances) {
  return transaction(['trajets', 'distances'], 'readwrite', async (tx) => {
    const ajouter = async (magasin, nouvelles) => {
      const lignes = tx.objectStore(magasin);
      let ajoutes = 0;
      for (const ligne of nouvelles) {
        const presente = await attendre(lignes.get(ligne[lignes.keyPath]));
        if (presente && !presente.supprime) continue;
        await attendre(lignes.put({ ...ligne, supprime: false, modifie: horodatage(presente) }));
        ajoutes++;
      }
      return ajoutes;
    };
    await ajouter('distances', distances);
    return ajouter('trajets', trajets);
  });
}

// --- Fusion ---

const MOTIF_DATE = /^\d{4}-\d{2}-\d{2}$/;

function ligneValide(l) {
  return Boolean(l) && Number.isFinite(l.km) && l.km > 0
    && Number.isFinite(l.modifie) && typeof l.supprime === 'boolean';
}

// Refuse tout fichier inattendu : mieux vaut une erreur qu'une perte de donnees.
export function distantValide(d) {
  return Boolean(d) && d.version === 1 && Array.isArray(d.trajets) && Array.isArray(d.distances)
    && d.trajets.every((t) => ligneValide(t) && MOTIF_DATE.test(t.date) && typeof t.allerSimple === 'boolean')
    && d.distances.every((l) => ligneValide(l) && (l.depuis === '' || MOTIF_DATE.test(l.depuis)));
}

// Les lignes creees avant la synchronisation n'ont pas de marqueur "supprime".
const canoniques = {
  trajets: (t) => ({
    date: t.date, allerSimple: t.allerSimple, km: t.km, modifie: t.modifie, supprime: Boolean(t.supprime),
  }),
  distances: (d) => ({ depuis: d.depuis, km: d.km, modifie: d.modifie, supprime: Boolean(d.supprime) }),
};

// La modification la plus recente gagne. A egalite, le choix est le meme sur tous les appareils.
function plusRecente(a, b) {
  if (a.modifie !== b.modifie) return a.modifie > b.modifie ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

// Fusionne les donnees distantes dans la base, sans perdre une saisie faite en meme temps.
export function fusionnerDansBase(distant) {
  return transaction(['trajets', 'distances'], 'readwrite', async (tx) => {
    const resultat = { version: 1 };
    for (const magasin of ['trajets', 'distances']) {
      const lignes = tx.objectStore(magasin);
      const cle = lignes.keyPath;
      const parCle = new Map((await attendre(lignes.getAll())).map((l) => [l[cle], canoniques[magasin](l)]));
      for (const l of distant[magasin].map(canoniques[magasin])) {
        const locale = parCle.get(l[cle]);
        const gagnante = locale ? plusRecente(locale, l) : l;
        if (gagnante === locale) continue;
        parCle.set(l[cle], gagnante);
        await attendre(lignes.put(gagnante));
      }
      resultat[magasin] = [...parCle.values()].sort((a, b) => (a[cle] < b[cle] ? -1 : 1));
    }
    return resultat;
  });
}
