/**
 * Mode « hébergé » : le serveur n'a PAS accès au disque de l'utilisateur.
 * L'import passe alors uniquement par le navigateur (sélection de dossier, dépôt de fichiers).
 * Activer avec NEXT_PUBLIC_CRATEKEY_MODE=hosted (au build).
 */
export const HOSTED = process.env.NEXT_PUBLIC_CRATEKEY_MODE === "hosted";
