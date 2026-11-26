import { Contact, Fill, LegalPage } from "@/components/Legal";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Politique de confidentialité", description: "Quelles données MyKey enregistre, pourquoi, combien de temps, et comment exercer tes droits." };

export default function ConfidentialitePage() {
  return (
    <LegalPage title="Politique de confidentialité">
      <h2>1. Qui est responsable ?</h2>
      <p><Fill value={LEGAL.editorName} label="nom de l'éditeur" />, éditeur de MyKey. Contact : <Contact />.</p>

      <h2>2. Ce que ton navigateur fait, et ce qui part au serveur</h2>
      <p>
        L&apos;analyse de la musique est faite <b>dans ton navigateur</b>. <b>Aucun fichier audio n&apos;est envoyé au serveur.</b> Seuls les résultats sont enregistrés sur ton compte, pour que tu retrouves ta bibliothèque d&apos;une visite à l&apos;autre.
      </p>

      <h2>3. Données enregistrées</h2>
      <ul>
        <li><b>Compte</b> : adresse e-mail, mot de passe (<b>haché</b> avec scrypt, jamais conservé en clair), date de création, date de dernière connexion.</li>
        <li><b>Bibliothèque</b> : pour chaque morceau, titre, artiste, genre, nom du fichier, durée, résultats d&apos;analyse (BPM, tonalité, énergie, volume, grille, sections), cues, notes ; ainsi que tes sets, ton historique de sets joués et tes réglages.</li>
        <li><b>Chemin de ton dossier de musique</b> que tu saisis pour Rekordbox : il peut contenir ton nom d&apos;utilisateur d&apos;ordinateur.</li>
        <li><b>Journal d&apos;activité</b> : type d&apos;évènement (inscription, connexion, connexion refusée, suspension…), date et e-mail du compte. <b>Pas d&apos;adresse IP dans ce journal.</b></li>
      </ul>
      <p>Aucun outil de mesure d&apos;audience, aucune publicité, aucun traceur tiers.</p>

      <h2>4. Pourquoi (bases légales)</h2>
      <ul>
        <li>Fournir le service que tu demandes en créant un compte (exécution du contrat) : compte, bibliothèque, sets.</li>
        <li>Sécuriser le service et limiter les abus (intérêt légitime) : journal d&apos;activité, limites d&apos;essais de connexion, limites d&apos;usage.</li>
      </ul>

      <h2>5. Cookie</h2>
      <p>Un seul cookie, <code>ck_session</code> : il garde ta connexion ouverte (30 jours maximum), il est strictement nécessaire au service, protégé (HttpOnly, Secure, SameSite). Il ne sert à aucun suivi, donc aucun bandeau de consentement n&apos;est requis.</p>

      <h2>6. Durée de conservation</h2>
      <ul>
        <li>Données du compte et de la bibliothèque : tant que le compte existe, supprimées à ta demande ou à la suppression du compte.</li>
        <li>Sauvegardes quotidiennes du serveur : les 14 plus récentes sont conservées, donc une donnée supprimée peut rester jusqu&apos;à 14 jours dans une sauvegarde.</li>
        <li>Journal d&apos;activité : durée de conservation <Fill label="à définir" />.</li>
        <li>Journaux techniques du serveur web (qui peuvent contenir l&apos;adresse IP des visiteurs) : <Fill label="durée et contenu à vérifier" />.</li>
      </ul>

      <h2>7. Qui voit tes données ?</h2>
      <p>
        L&apos;éditeur, en tant qu&apos;administrateur : il voit la liste des comptes et des totaux (nombre de morceaux, espace utilisé), pas le contenu de ta bibliothèque dans l&apos;outil d&apos;administration.
        Le serveur est hébergé chez OVH (serveur VPS), lieu du serveur : <Fill label="pays/centre de données à vérifier" />. Les données ne sont ni vendues ni cédées.
        Seule exception : si tu utilises « Mot de passe oublié », ton adresse e-mail est transmise au service d&apos;envoi d&apos;e-mails Brevo, uniquement pour t&apos;envoyer le lien de réinitialisation (rien d&apos;autre n&apos;est transmis).
      </p>

      <h2>8. Tes droits</h2>
      <p>
        Tu peux demander l&apos;accès à tes données, leur rectification, leur effacement, leur portabilité, ou t&apos;opposer à leur traitement, en écrivant à <Contact />.
        <b> Tu peux supprimer ton compte et toutes tes données toi-même</b> dans « Mon compte » (mot de passe demandé) ; l&apos;évènement est consigné dans le journal d&apos;activité sans ton e-mail. Tu peux aussi <b>télécharger toutes tes données</b> (fichier JSON) au même endroit. Pour les autres droits, écris à l&apos;adresse ci-dessus. Tu peux aussi saisir la CNIL (cnil.fr) en cas de difficulté.
      </p>

      <h2>9. Sécurité</h2>
      <p>Connexion chiffrée (HTTPS), mots de passe hachés, session signée, données de chaque compte séparées, accès d&apos;administration restreint. Aucun système n&apos;est infaillible : choisis un mot de passe unique et long.</p>
    </LegalPage>
  );
}
