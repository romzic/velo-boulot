// Calculs et mise en forme. Les dates sont des textes AAAA-MM-JJ, sans fuseau horaire.

const formatKm = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, useGrouping: false });
const formatDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatJour = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

function enDate(date) {
  return new Date(`${date}T00:00:00Z`);
}

export function dateLocale(d = new Date()) {
  const deux = (nombre) => String(nombre).padStart(2, '0');
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

export function afficherKm(km) {
  return formatKm.format(km);
}

export function afficherDate(date) {
  return formatDate.format(enDate(date));
}

export function afficherJour(date) {
  return formatJour.format(enDate(date));
}

export function lireKm(texte) {
  const propre = texte.replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,4}(\.\d+)?$/.test(propre)) return null;
  const km = Math.round(Number(propre) * 100) / 100;
  return km > 0 ? km : null;
}

// Chaque distance s'applique a partir de sa date "depuis". La premiere a une date vide.
export function kmPrevus(distances, date, allerSimple) {
  let distance = null;
  for (const d of distances) {
    if (d.depuis <= date && (!distance || d.depuis > distance.depuis)) distance = d;
  }
  return distance && Math.round(distance.km * (allerSimple ? 100 : 200)) / 100;
}

// Trajets calcules avec les anciennes distances et dont les km changent avec les nouvelles.
// Un trajet dont les km ont ete saisis a la main n'est pas concerne.
export function trajetsACorriger(trajets, anciennes, nouvelles) {
  return trajets.flatMap((t) => {
    const km = kmPrevus(nouvelles, t.date, t.allerSimple);
    const automatique = t.km === kmPrevus(anciennes, t.date, t.allerSimple);
    return automatique && km && km !== t.km ? [{ ...t, km }] : [];
  });
}

export function totalKm(trajets) {
  // Somme en centiemes de km pour eviter les erreurs d'arrondi.
  return trajets.reduce((somme, t) => somme + Math.round(t.km * 100), 0) / 100;
}
