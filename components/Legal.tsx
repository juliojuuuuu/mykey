import { LEGAL } from "@/lib/legal";

/** Champ à compléter par l'éditeur : visible, jamais deviné. */
export function Fill({ value, label }: { value?: string; label: string }) {
  return value ? <>{value}</> : <mark className="rounded bg-[rgba(255,181,71,.25)] px-1 text-[var(--warn)]">[{label} : à compléter]</mark>;
}

export function Contact() {
  return LEGAL.contactEmail ? <a className="underline" href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a> : <Fill label="adresse e-mail de contact" />;
}

/** Cadre commun des textes légaux : titre, bandeau « brouillon », date. */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl space-y-4 text-[14.5px] leading-relaxed [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
      <h1 className="page-title">{title}</h1>
      <p className="faint text-xs">Dernière mise à jour : {LEGAL.updated}</p>
      <p role="note" className="rounded border border-[rgba(255,181,71,.4)] p-3 text-[13px]">
        <b>Brouillon à valider.</b> Ce texte a été rédigé pour décrire fidèlement le fonctionnement actuel de MyKey (bêta gratuite) ; il n&apos;a pas été relu par un juriste.
        Les champs surlignés sont à compléter par l&apos;éditeur.
      </p>
      {children}
    </article>
  );
}
