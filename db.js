// Stockage local (IndexedDB).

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

export function lireTout(magasin) {
  return transaction([magasin], 'readonly', (tx) => attendre(tx.objectStore(magasin).getAll()));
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

// Remplace une ligne (ancienneCle) par une autre, qui peut avoir une cle differente.
// Sans ancienneCle, c'est un ajout. Une cle deja prise provoque une erreur : rien n'est ecrase.
export function enregistrer(magasin, ancienneCle, ligne) {
  return transaction([magasin], 'readwrite', async (tx) => {
    const lignes = tx.objectStore(magasin);
    if (ancienneCle !== null) await attendre(lignes.delete(ancienneCle));
    await attendre(lignes.add({ ...ligne, modifie: Date.now() }));
  });
}

export function supprimer(magasin, cle) {
  return transaction([magasin], 'readwrite', (tx) => attendre(tx.objectStore(magasin).delete(cle)));
}

export function mettreAJourTrajets(trajets) {
  return transaction(['trajets'], 'readwrite', async (tx) => {
    for (const t of trajets) await attendre(tx.objectStore('trajets').put({ ...t, modifie: Date.now() }));
  });
}

// Ajoute ce qui manque. Ce qui est deja sur le telephone n'est jamais remplace.
export function importer(trajets, distances) {
  return transaction(['trajets', 'distances'], 'readwrite', async (tx) => {
    const ajouter = async (magasin, cle, lignes) => {
      const presents = new Set(await attendre(tx.objectStore(magasin).getAllKeys()));
      let ajoutes = 0;
      for (const ligne of lignes) {
        if (presents.has(ligne[cle])) continue;
        await attendre(tx.objectStore(magasin).add({ ...ligne, modifie: Date.now() }));
        presents.add(ligne[cle]);
        ajoutes++;
      }
      return ajoutes;
    };
    await ajouter('distances', 'depuis', distances);
    return ajouter('trajets', 'date', trajets);
  });
}
