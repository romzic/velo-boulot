// Lecture et ecriture du fichier CSV (separateur ";", compatible Excel en francais).

import { lireKm, totalKm } from './calculs.js';

const BOM = '\uFEFF';
const ENTETE = 'date;trajet;km';

function versDate(date) {
  return date.split('-').reverse().join('/');
}

function versKm(km) {
  return String(km).replace('.', ',');
}

// Avec des distances, le fichier est une sauvegarde complete, sinon un releve avec total.
export function genererCsv(trajets, distances = null) {
  const lignes = [...trajets].sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((t) => `${versDate(t.date)};${t.allerSimple ? 'aller simple' : 'aller-retour'};${versKm(t.km)}`);
  if (distances) lignes.push(...distances.map((d) => `Distance;${versDate(d.depuis)};${versKm(d.km)}`));
  else lignes.push(`Total;${trajets.length} jour${trajets.length > 1 ? 's' : ''};${versKm(totalKm(trajets))}`);
  return `${BOM + [ENTETE, ...lignes].join('\r\n')}\r\n`;
}

// Excel peut reenregistrer le fichier en Windows-1252 : on accepte les deux encodages.
export function decoder(octets) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder('windows-1252').decode(octets);
  }
}

function lireDate(texte) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texte);
  if (!m) return null;
  const [jour, mois, annee] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (date.getUTCMonth() !== mois - 1 || date.getUTCDate() !== jour) return null;
  return date.toISOString().slice(0, 10);
}

// Les lignes vides et celles qui commencent par # sont ignorees.
export function analyserCsv(texte) {
  const trajets = [];
  const distances = [];
  const erreurs = [];
  texte.replace(/^\uFEFF/, '').split(/\r\n?|\n/).forEach((ligne, index) => {
    if (ligne.startsWith('#') || /^[\s;]*$/.test(ligne)) return;
    const [debut, milieu = '', fin = ''] = ligne.split(';').map((c) => c.trim());
    const type = debut.toLowerCase();
    if (type === 'date' || type === 'total') return;
    const km = lireKm(fin);
    if (type === 'distance') {
      const depuis = milieu === '' ? '' : lireDate(milieu);
      if (km !== null && depuis !== null) distances.push({ depuis, km });
      else erreurs.push(index + 1);
      return;
    }
    const date = lireDate(debut);
    const sens = /^aller[ -](simple|retour)$/i.exec(milieu);
    if (date && sens && km !== null) trajets.push({ date, allerSimple: sens[1].toLowerCase() === 'simple', km });
    else erreurs.push(index + 1);
  });
  return { trajets, distances, erreurs };
}
