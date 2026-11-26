import { Contact, Fill, LegalPage } from "@/components/Legal";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Mentions légales", description: "Éditeur, hébergeur et propriété intellectuelle de MyKey." };

export default function MentionsPage() {
  return (
    <LegalPage title="Mentions légales">
      <h2>Éditeur</h2>
      <p>
        <Fill value={LEGAL.editorName} label="nom, prénom ou dénomination" /><br />
        Adresse : <Fill value={LEGAL.editorAddress} label="adresse postale, ou mention d'anonymat si l'éditeur est un particulier" /><br />
        Contact : <Contact />
      </p>
      <p>Directeur de la publication : <Fill value={LEGAL.editorName} label="nom" />.</p>
      <p className="faint text-xs">
        Un particulier qui édite un site à titre non professionnel peut ne pas publier son identité, à condition d&apos;avoir communiqué ses coordonnées à l&apos;hébergeur : à valider avant publication.
      </p>

      <h2>Hébergeur</h2>
      <p>
        OVH SAS, 2 rue Kellermann, 59100 Roubaix, France. Site : ovhcloud.com.
      </p>

      <h2>Propriété intellectuelle</h2>
      <p>
        Le site, son code, son interface et ses textes sont la propriété de l&apos;éditeur. MyKey n&apos;héberge ni ne diffuse aucune œuvre musicale : les fichiers audio analysés restent sur l&apos;ordinateur de l&apos;utilisateur.
      </p>
      <p>
        « Rekordbox », « Pioneer DJ » et « AlphaTheta » sont des marques de leurs propriétaires respectifs. MyKey est un outil indépendant, non affilié à AlphaTheta et non approuvé par elle ; ces noms sont cités uniquement pour décrire la compatibilité du fichier produit.
      </p>

      <h2>Données personnelles</h2>
      <p>Voir la <a href="/confidentialite" className="underline">politique de confidentialité</a>.</p>
    </LegalPage>
  );
}
