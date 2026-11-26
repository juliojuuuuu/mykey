/** Aides indépendantes du système (Windows / Mac) : exemple de chemin, vérification du chemin de la musique. */
import { isAbsolutePath } from "./export";

/** Vrai pour macOS (et iPadOS qui se présente comme un Mac). `ua` = navigator.platform ou userAgent. */
export const looksLikeMac = (ua: string) => /Mac|iPhone|iPad|iPod/i.test(ua);

/** Exemple de chemin complet adapté au système de l'utilisateur. */
export const examplePath = (mac: boolean) => (mac ? "/Users/toi/Music/MesMorceaux" : "C:\\Users\\toi\\Music\\MesMorceaux");

/** Disque externe : exemple adapté au système (utile à la clé ou au disque de musique). */
export const exampleExternal = (mac: boolean) => (mac ? "/Volumes/MonDisque/Musique" : "E:\\Musique");

/**
 * Le chemin saisi pour Rekordbox est-il utilisable ? Renvoie un message d'aide, ou null si le champ est vide ou correct.
 * Rekordbox retrouve les fichiers par leur chemin COMPLET : « ~ » (raccourci du dossier personnel, Mac/Linux) et les chemins relatifs ne marchent pas.
 */
export function rootProblem(root: string, mac: boolean): string | null {
  const r = root.trim();
  if (!r) return null;
  if (r.startsWith("~")) return `« ~ » n'est pas compris par Rekordbox : écris le chemin complet, par exemple ${examplePath(mac)}.`;
  if (!isAbsolutePath(r)) return `Ce n'est pas un chemin complet. Il commence par ${mac ? "/ (par exemple " : "C:\\ (par exemple "}${examplePath(mac)}).`;
  return null;
}
