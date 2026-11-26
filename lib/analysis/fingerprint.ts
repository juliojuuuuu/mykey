/** Empreinte de cache : SHA-1 du premier Mo + "-" + taille du fichier. */
export async function fileFingerprint(bytes: Uint8Array, totalSize: number = bytes.length): Promise<string> {
  const first = bytes.subarray(0, 1024 * 1024);
  const digest = await crypto.subtle.digest("SHA-1", first as unknown as BufferSource);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex}-${totalSize}`;
}
