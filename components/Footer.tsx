import Link from "next/link";

/** Pied de page commun (application et pages publiques) : version, bêta, pages légales. */
export function Footer({ compact = false }: { compact?: boolean }) {
  // Application native : pas de pages légales (rien n'est en ligne), seulement la version et la mention Rekordbox.
  if (process.env.NEXT_PUBLIC_CRATEKEY_NATIVE === "1") {
    return (
      <footer className="faint mt-10 border-t border-[var(--line)] pt-4 text-[12px] leading-relaxed">
        <span><b className="font-semibold text-[var(--muted)]">MyKey</b> <span data-testid="app-version">{`v${process.env.NEXT_PUBLIC_APP_VERSION ?? "?"}`}</span> · bêta · tout reste sur ton ordinateur</span>
        <p className="mt-1">Rekordbox est une marque d&apos;AlphaTheta Corporation. MyKey n&apos;est ni affilié à AlphaTheta ni approuvé par elle.</p>
      </footer>
    );
  }
  const version = process.env.NEXT_PUBLIC_APP_VERSION ?? "?";
  return (
    <footer className={`faint text-[12px] leading-relaxed ${compact ? "mt-10 border-t border-[var(--line)] pt-4" : "mt-16 border-t border-[var(--line)] py-6"}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span><b className="font-semibold text-[var(--muted)]">MyKey</b> <span data-testid="app-version">{`v${version}`}</span> · bêta</span>
        <Link href="/guide" className="underline">Guide Rekordbox</Link>
        <Link href="/cgu" className="underline">Conditions d&apos;utilisation</Link>
        <Link href="/confidentialite" className="underline">Confidentialité</Link>
        <Link href="/mentions-legales" className="underline">Mentions légales</Link>
      </div>
      {compact && <p className="mt-1">Analyse faite sur ton ordinateur. Aucun fichier audio n&apos;est envoyé sur internet.</p>}
      <p className="mt-1">Rekordbox est une marque d&apos;AlphaTheta Corporation. MyKey n&apos;est ni affilié à AlphaTheta ni approuvé par elle.</p>
    </footer>
  );
}
