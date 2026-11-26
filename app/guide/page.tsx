import Link from "next/link";
import { PageHeader } from "@/components/widgets";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="panel space-y-2 p-5">
      <div className="flex items-center gap-3">
        <span className="rail-num !h-7 !w-7 !text-[13px]">{n}</span>
        <h2 className="text-lg font-semibold">{title}</h2>
      </div>
      <div className="space-y-2 pl-10 text-[14.5px] leading-relaxed">{children}</div>
    </section>
  );
}

const Path = ({ children }: { children: React.ReactNode }) => <code className="rounded bg-[var(--panel2)] px-1.5 py-0.5 text-[13px]">{children}</code>;

export default function AidePage() {
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Aide : de ta musique à ta clé USB" sub="Neuf étapes, dans l'ordre. Les quatre premières se font dans MyKey, les suivantes dans Rekordbox." />

      <div className="panel flex gap-3 border-[rgba(255,181,71,.3)] p-4 text-sm">
        <span className="chip chip-warn h-fit shrink-0">À savoir</span>
        <p className="leading-relaxed">
          MyKey <b>ne touche jamais à ta clé USB</b> : il prépare un fichier <Path>rekordbox.xml</Path> et c&apos;est Rekordbox qui prépare la clé.
          Les noms de menus de Rekordbox peuvent varier un peu selon ta version. <b>Fais d&apos;abord un essai avec 3 ou 4 morceaux</b> avant ta première vraie clé.
        </p>
      </div>

      <h2 className="panel-title pt-2">Dans MyKey</h2>

      <Step n={1} title="Dis où est ta musique et comment tu la ranges">
        <p>Dans <Link href="/import" className="underline">Ma musique</Link>, étape 1, ajoute le dossier qui contient ta musique (plusieurs disques possibles), par exemple <Path>F:\music\Telechager par moi</Path>.</p>
        <p>Choisis comment il est rangé (« Genre / Artiste (ou playlist) » est le réglage habituel) : MyKey lit tes dossiers pour trouver le <b>genre</b>, l&apos;<b>artiste</b>, l&apos;<b>album</b> et la <b>playlist</b> de chaque morceau. Il t&apos;affiche ce qu&apos;il a compris : vérifie, puis clique <b>« Appliquer l&apos;organisation à ma bibliothèque »</b>.</p>
        <p className="muted">Un disque débranché apparaît « Hors ligne » : rien n&apos;est perdu, il suffit de le rebrancher.</p>
      </Step>

      <Step n={2} title="Analyse ta musique">
        <p>Toujours dans <Link href="/import" className="underline">Ma musique</Link>, étape 2 : choisis quoi analyser (tout le dossier, ou un genre) puis clique <b>Analyser</b>. MyKey écoute chaque morceau pour trouver son <b>tempo (BPM)</b>, sa <b>tonalité</b> et son <b>énergie</b>. C&apos;est ce qui permet de composer un set.</p>
        <p>Commence par 50 morceaux pour voir le résultat : l&apos;analyse prend un moment. Chaque morceau n&apos;est analysé qu&apos;une fois. « Chercher les nouveaux fichiers » repère ce que tu as ajouté sur le disque.</p>
      </Step>

      <Step n={3} title="Vérifie dans la Bibliothèque">
        <p>La <Link href="/library" className="underline">Bibliothèque</Link> montre tous tes morceaux. Ceux marqués <b>« à vérifier »</b> ont une analyse peu sûre : écoute-les, corrige le BPM ou la tonalité si besoin. Tu peux aussi poser des repères (cues).</p>
      </Step>

      <Step n={4} title="Crée ton set">
        <p>Dans <Link href="/set" className="underline">Set</Link>, choisis la durée, l&apos;ambiance (Montée, Vague, Plateau) et éventuellement les BPM et le style, puis <b>« Créer mon set »</b>. La frise montre les morceaux dans l&apos;ordre ; un point orange ou rouge marque un passage à surveiller. Clique un morceau pour lire le conseil de passage vers le suivant. Glisse ou décale les morceaux pour ajuster.</p>
      </Step>

      <Step n={5} title="Exporte pour Rekordbox">
        <p>Dans <Link href="/export" className="underline">Export</Link>, clique <b>« Exporter pour Rekordbox »</b>. Une fenêtre montre la progression, puis « Réussi » ou « Échec ». Si des fichiers sont introuvables, tu peux <b>les ignorer</b> ou utiliser <b>« Retrouver mes fichiers »</b>. Le fichier est écrit dans <Path>%LOCALAPPDATA%\MyKey\exports\rekordbox.xml</Path> (ou à l&apos;endroit que tu indiques). Garde-le dans un endroit stable.</p>
      </Step>

      <h2 className="panel-title pt-2">Dans Rekordbox</h2>

      <Step n={6} title="Indique à Rekordbox où est le fichier">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Ouvre Rekordbox, puis les <b>Préférences</b> (roue dentée ou menu Fichier).</li>
          <li>Onglet <b>Avancé</b> (Advanced), puis sous-onglet <b>Base de données</b> (Database).</li>
          <li>Dans la zone <b>« rekordbox xml »</b>, à <b>« Bibliothèque importée »</b> (Imported Library), clique <b>Parcourir</b> et choisis ton fichier <Path>rekordbox.xml</Path>.</li>
        </ol>
        <p>Si tu ne vois pas « rekordbox xml » dans la colonne de gauche : Préférences, onglet <b>Affichage</b> (View), <b>Disposition</b> (Layout), coche <b>« rekordbox xml »</b>.</p>
      </Step>

      <Step n={7} title="Importe les playlists dans ta collection">
        <p>Dans « rekordbox xml », ouvre <b>Playlists</b> : tu y retrouves celles de MyKey. <b>Clic droit sur une playlist</b>, puis <b>« Importer la playlist »</b>, ou <b>glisse</b>-la vers « Collection ». Les morceaux arrivent avec leur BPM, leur tonalité, leur grille et leurs repères.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Un morceau affiche-t-il bien son <b>BPM</b> et sa <b>tonalité</b> ?</li>
          <li>La <b>grille</b> tombe-t-elle sur les temps ? Les <b>hot cues</b> sont-ils au bon endroit ?</li>
          <li>Aucun morceau « introuvable » (point d&apos;exclamation) ? Sinon, le chemin enregistré dans MyKey ne correspond plus à ta musique : utilise « Retrouver mes fichiers » dans Export, ré-exporte, et recommence l&apos;étape 6.</li>
        </ul>
      </Step>

      <Step n={8} title="Mets-les sur la clé USB">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Branche ta clé. Elle doit être formatée en <b>FAT32</b> ou <b>exFAT</b> (l&apos;écran Export te dit ce qui convient à ta platine). Formater efface la clé.</li>
          <li>Dans la colonne de gauche, section <b>Appareils</b> (Devices), ta clé apparaît.</li>
          <li><b>Glisse tes playlists</b> sur la clé (ou clic droit, <b>Exporter</b>). Rekordbox copie les morceaux et écrit lui-même la base lisible par les platines.</li>
          <li><b>Éjecte la clé depuis Rekordbox</b> (clic droit sur la clé, « Éjecter ») avant de la débrancher.</li>
        </ol>
      </Step>

      <Step n={9} title="Teste sur la platine">
        <p>Branche la clé sur la platine, charge 2 ou 3 morceaux, vérifie le BPM, la grille et les repères. Fais-le <b>avant</b> la soirée.</p>
      </Step>

      <h2 className="panel-title pt-2">Si ça ne marche pas</h2>
      <div className="panel space-y-3 p-5 text-[14.5px] leading-relaxed">
        <p><b>L&apos;export vers la clé affiche « le fichier n&apos;existe pas » (erreur [1]).</b> Rekordbox cherche chaque morceau à l&apos;endroit écrit dans le fichier. MyKey vérifie les fichiers avant d&apos;exporter : s&apos;il dit que des fichiers sont introuvables, utilise « Retrouver mes fichiers » (Export), puis ré-exporte.</p>
        <p><b>Mes genres ou mes artistes sont faux.</b> Dans « Ma musique », vérifie l&apos;organisation choisie pour ton dossier et ce que MyKey en comprend, puis clique « Appliquer l&apos;organisation ». Un genre ou un artiste corrigé à la main n&apos;est jamais écrasé.</p>
        <p><b>Un disque est « Hors ligne ».</b> Il est débranché ou la lettre de lecteur a changé. Rebranche-le ; si la lettre a changé, retire le dossier et ajoute-le avec sa nouvelle lettre dans « Ma musique », puis « Retrouver mes fichiers » dans Export.</p>
        <p><b>La page semble figée.</b> Un message « Calcul en cours » s&apos;affiche pour les gros calculs ; ils durent quelques secondes.</p>
        <p><b>Rekordbox refuse le fichier ou affiche une erreur.</b> Note le message exact et signale-le avec le fichier : c&apos;est un test qu&apos;il reste à confirmer sur l&apos;application native.</p>
        <p><b>Tout effacer et recommencer.</b> Réglages, puis « Supprimer toutes mes données » : cela vide la base de MyKey, jamais tes fichiers de musique.</p>
        <p className="muted">MyKey n&apos;écrit jamais lui-même sur la clé USB : il passe uniquement par le fichier XML officiel, et c&apos;est Rekordbox qui prépare la clé.</p>
      </div>
    </div>
  );
}
