import { Contact, Fill, LegalPage } from "@/components/Legal";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Conditions d'utilisation", description: "Conditions générales d'utilisation de MyKey (bêta gratuite)." };

export default function CguPage() {
  return (
    <LegalPage title="Conditions générales d'utilisation">
      <h2>1. Objet</h2>
      <p>
        MyKey est un service en ligne qui aide les DJ à préparer leurs morceaux pour Rekordbox : analyse de la musique, composition d&apos;un set, pose de cues et génération d&apos;un fichier <code>rekordbox.xml</code>.
        Les présentes conditions encadrent l&apos;utilisation du service, édité par <Fill value={LEGAL.editorName} label="nom de l'éditeur" /> (« l&apos;éditeur »).
      </p>

      <h2>2. Bêta gratuite, sur invitation</h2>
      <ul>
        <li>Le service est en <b>bêta</b> : il est <b>gratuit</b>, il peut contenir des erreurs, changer ou être interrompu.</li>
        <li>L&apos;inscription demande un <b>code d&apos;invitation</b> fourni par l&apos;éditeur. Le compte est personnel : ne partage pas ton mot de passe.</li>
        <li>Tu confirmes avoir 16 ans ou plus <Fill label="âge minimal à valider" />.</li>
        <li>Aucun paiement n&apos;est demandé. Si une offre payante existe un jour, elle fera l&apos;objet de conditions distinctes que tu devras accepter.</li>
      </ul>

      <h2>3. Ta musique</h2>
      <p>
        L&apos;analyse est réalisée par ton navigateur : <b>tes fichiers audio ne sont jamais envoyés au serveur</b>. Tu restes seul responsable des morceaux que tu analyses et du droit de les utiliser.
        MyKey n&apos;héberge, ne copie et ne diffuse aucune œuvre.
      </p>

      <h2>4. Utilisation acceptable</h2>
      <p>Tu t&apos;engages à ne pas : tenter d&apos;accéder aux comptes ou aux données d&apos;autres utilisateurs, perturber le service (envois massifs, tentatives de saturation), contourner les limites du compte, ni utiliser le service pour une activité illicite.</p>

      <h2>5. Limites du compte, suspension, suppression</h2>
      <p>
        Chaque compte a des limites d&apos;usage (nombre de morceaux, espace de stockage) qui peuvent être ajustées par l&apos;éditeur.
        L&apos;éditeur peut suspendre ou supprimer un compte en cas de non-respect des présentes conditions ou d&apos;usage abusif.
        Tu peux demander la suppression de ton compte et de tes données à tout moment : <Contact />.
      </p>

      <h2>6. Aucune garantie : vérifie avant une soirée</h2>
      <p>
        Les résultats d&apos;analyse (BPM, grille, tonalité, énergie, cues, ordre de passage) sont des <b>aides</b>, pas des vérités. Le fichier <code>rekordbox.xml</code> suit la documentation officielle mais sa compatibilité avec toutes les versions de Rekordbox n&apos;est pas garantie.
        Le service est fourni « en l&apos;état ». <b>Teste toujours ta clé avant un événement.</b> Des sauvegardes quotidiennes des données des comptes sont faites sur le serveur, sans garantie de restauration : garde tes propres copies.
      </p>

      <h2>7. Responsabilité</h2>
      <p>Dans la limite permise par la loi, l&apos;éditeur n&apos;est pas responsable des dommages indirects (perte de données, de prestation, de revenu) liés à l&apos;usage ou à l&apos;indisponibilité du service gratuit. Les droits impératifs dont tu bénéficies en tant que consommateur ne sont pas affectés.</p>

      <h2>8. Propriété intellectuelle et marques</h2>
      <p>
        Le service, son code et son interface appartiennent à l&apos;éditeur. Tes données restent les tiennes.
        « Rekordbox », « Pioneer DJ » et « AlphaTheta » sont des marques de leurs propriétaires ; MyKey leur est indépendant et n&apos;est ni affilié à eux ni approuvé par eux. Ces noms ne sont cités que pour décrire la compatibilité.
      </p>

      <h2>9. Données personnelles</h2>
      <p>Le traitement de tes données est décrit dans la <a href="/confidentialite" className="underline">politique de confidentialité</a>.</p>

      <h2>10. Modification des conditions</h2>
      <p>Les conditions peuvent évoluer pendant la bêta ; la date de mise à jour figure en haut de la page. L&apos;usage du service après modification vaut acceptation.</p>

      <h2>11. Droit applicable</h2>
      <p>Droit français. En cas de litige, une solution amiable est recherchée en premier ; à défaut, les tribunaux compétents seront ceux déterminés par la loi <Fill label="à valider" />.</p>

      <h2>12. Contact</h2>
      <p><Contact /></p>
    </LegalPage>
  );
}
