/**
 * Informations de l'éditeur affichées dans les pages légales.
 * Valeurs vides = la page affiche « [à compléter] » en évidence : on ne devine ni ne publie jamais une identité à la place du propriétaire.
 * À remplir par le propriétaire (nom, adresse ou mode d'hébergement anonyme, e-mail de contact).
 */
export const LEGAL = {
  /** Nom et prénom de l'éditeur (personne physique) ou dénomination (société). */
  editorName: "",
  /** Adresse postale, ou vide si l'éditeur choisit l'anonymat (alors les coordonnées de l'hébergeur doivent figurer). */
  editorAddress: "",
  /** Adresse e-mail publique de contact (demandes d'invitation, droits sur les données). */
  contactEmail: "",
  /** Date de dernière mise à jour des textes. */
  updated: "15 novembre 2026",
} as const;
