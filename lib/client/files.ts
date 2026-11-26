"use client";
/**
 * Fichiers audio choisis dans le navigateur : on garde une URL locale (blob) par fichier pour la pré-écoute.
 * Rien n'est envoyé au serveur. Clé = nom + taille ; la liste est vide après un rechargement de la page
 * (il faut alors « relier » le dossier).
 */
const urls = new Map<string, string>();
// NFC : macOS enregistre les noms accentués décomposés (NFD), Windows composés (NFC). Sans normalisation, un même fichier ne serait pas reconnu d'un système à l'autre.
export const fileKey = (name: string, size: number) => `${name.normalize("NFC")}|${size}`;
export function registerFile(f: File): void {
  const k = fileKey(f.name, f.size);
  if (!urls.has(k)) urls.set(k, URL.createObjectURL(f));
}
export const localAudioUrl = (name: string, size: number): string | undefined => urls.get(fileKey(name, size));
