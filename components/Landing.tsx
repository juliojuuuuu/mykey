import Link from "next/link";
import { LEGAL } from "@/lib/legal";

const STEPS = [
  { n: 1, t: "Importe", d: "Choisis ton dossier de musique. L'analyse se fait dans ton navigateur : BPM, tonalité, énergie, volume et structure de chaque morceau." },
  { n: 2, t: "Vérifie", d: "MyKey signale les morceaux douteux (tempo ambigu, grille décalée). Tu corriges en deux clics, il retient tes corrections." },
  { n: 3, t: "Compose", d: "Un ordre de passage est proposé, avec une note pour chaque enchaînement (vert, orange, rouge) et le point de mix conseillé." },
  { n: 4, t: "Exporte", d: "Tu télécharges un fichier rekordbox.xml, tu l'importes dans Rekordbox, qui prépare ta clé USB comme d'habitude." },
];

const FEATURES = [
  ["Analyse précise", "BPM au dixième, grille de temps, tonalité en notation Camelot, énergie de 1 à 10, volume (LUFS) et découpage en sections."],
  ["Set qui s'enchaîne", "Règles harmoniques et de tempo réglables, courbe d'énergie, durée cible, morceaux d'ouverture et de clôture épinglés."],
  ["Cues posés pour toi", "Hot cues colorés, memory cues et boucles générés à partir de la structure du morceau. Tu valides ou tu ajustes avant l'export."],
  ["Sorties utiles", "rekordbox.xml avec playlists par set, BPM, tonalité et énergie ; playlist M3U8 de secours ; fiche de set en PDF."],
] as const;

const FAQ = [
  ["Combien ça coûte ?", "Rien pour l'instant : MyKey est en bêta gratuite, sur invitation. Il n'y a aucun paiement."],
  ["Mes fichiers audio sont-ils envoyés quelque part ?", "Non. L'analyse tourne dans ton navigateur et la musique ne quitte jamais ton ordinateur. Le serveur ne garde que les résultats (titres, BPM, tonalités, cues, sets)."],
  ["MyKey écrit-il sur ma clé USB ?", "Non. MyKey produit uniquement le fichier rekordbox.xml officiel. C'est Rekordbox qui prépare la clé, donc rien ne peut abîmer son contenu depuis MyKey."],
  ["Quel navigateur ?", "Chrome ou Edge, pour la sélection de dossier. Firefox et Safari n'ont pas été essayés."],
  ["Quels formats audio ?", "MP3, WAV et AIFF ont été importés pour de vrai. FLAC et M4A ne sont pas encore testés."],
  ["Comment avoir un accès ?", "L'inscription demande un code d'invitation, donné par l'éditeur."],
] as const;

/** Page de présentation (visiteur sans compte). Rendue côté serveur : le contenu est dans le HTML. */
export function Landing() {
  return (
    <div className="space-y-14">
      <section className="panel relative overflow-hidden p-7 lg:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-40 blur-3xl" style={{ background: "radial-gradient(circle, var(--accent), transparent 70%)" }} />
        <span className="chip chip-ok mb-4">Bêta gratuite · sur invitation</span>
        <h1 className="max-w-[18ch] text-4xl font-extrabold leading-[1.05] tracking-tight lg:text-6xl">Ta clé USB DJ prête, sans y passer la nuit.</h1>
        <p className="muted mt-5 max-w-[62ch] text-base leading-relaxed">
          MyKey écoute tes morceaux, propose l&apos;ordre de ton set, pose les cues pour toi et génère le fichier à importer dans Rekordbox.
          Ta musique reste sur ton ordinateur.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/connexion" className="btn btn-primary !px-5 !py-2.5 !text-[15px]">Se connecter ou créer un compte</Link>
          <Link href="/guide" className="btn !px-5 !py-2.5 !text-[15px]">Voir le guide Rekordbox</Link>
        </div>
      </section>

      <section aria-labelledby="how">
        <h2 id="how" className="panel-title mb-4">Comment ça marche</h2>
        <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <li key={s.n} className="panel p-5">
              <span className="rail-num !h-7 !w-7 !text-[13px]">{s.n}</span>
              <h3 className="mt-3 text-lg font-semibold">{s.t}</h3>
              <p className="muted mt-1 text-[13.5px] leading-relaxed">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="what">
        <h2 id="what" className="panel-title mb-4">Ce que MyKey fait</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {FEATURES.map(([t, d]) => (
            <div key={t} className="panel p-5">
              <h3 className="text-lg font-semibold">{t}</h3>
              <p className="muted mt-1 text-[14px] leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="privacy" className="panel p-6 lg:p-8">
        <h2 id="privacy" className="text-2xl font-bold tracking-tight">Ta musique reste chez toi</h2>
        <p className="muted mt-2 max-w-[70ch] leading-relaxed">
          L&apos;analyse est faite par ton navigateur. Aucun fichier audio n&apos;est envoyé sur internet : MyKey n&apos;héberge ni ne diffuse aucune œuvre.
          Sur ton compte, seuls les résultats d&apos;analyse sont enregistrés, et tu peux demander la suppression de tes données.
          Détails dans la <Link href="/confidentialite" className="underline">politique de confidentialité</Link>.
        </p>
      </section>

      <section aria-labelledby="honest" className="panel flex gap-3 border-[rgba(255,181,71,.3)] p-5 text-sm">
        <span className="chip chip-warn h-fit shrink-0">Projet jeune</span>
        <p id="honest" className="leading-relaxed">
          <b>Où en est MyKey, honnêtement.</b> L&apos;analyse et l&apos;interface fonctionnent. Le fichier <span className="mono">rekordbox.xml</span> suit la documentation officielle, mais
          sa validation avec de vrais Rekordbox est <b>en cours</b> : fais d&apos;abord un essai avec quelques morceaux avant de préparer une clé pour une soirée.
        </p>
      </section>

      <section aria-labelledby="faq">
        <h2 id="faq" className="panel-title mb-4">Questions fréquentes</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {FAQ.map(([q, a]) => (
            <div key={q} className="panel p-5">
              <h3 className="font-semibold">{q}</h3>
              <p className="muted mt-1 text-[14px] leading-relaxed">{a}</p>
            </div>
          ))}
        </div>
        {LEGAL.contactEmail && <p className="muted mt-4 text-sm">Une question ou une demande d&apos;invitation : <a className="underline" href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a></p>}
      </section>
    </div>
  );
}
