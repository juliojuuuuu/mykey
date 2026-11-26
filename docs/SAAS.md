# CrateKey en service payant : comptes et abonnement

## Décisions prises (14/11/2026)

- **Service 100 % en ligne** : voie A (web). L'analyse reste dans le navigateur, le serveur n'a jamais la musique.
- **Pas d'entreprise pour l'instant** : on valide d'abord la demande (voir [`VALIDATION.md`](VALIDATION.md)). Donc **pas de paiement, pas de Stripe** pour le moment : bêta gratuite.
- **Nom : CrateKey, définitif.** (Une vérification de marque et de nom de domaine reste conseillée avant d'investir dans un logo.)
- Conséquence sur le plan : les étapes « Stripe » et « pages légales de vente » passent après la validation ; les comptes ne servent d'abord qu'à sauvegarder sa bibliothèque.

> État : **plan, comptes et paiement ne sont pas implémentés.** Aucun code de compte ni de paiement n'existe aujourd'hui. Ce document pose le problème, recommande une voie et liste les décisions qui t'appartiennent.

## 1. Le point dur : l'app lit aujourd'hui le disque du serveur

Aujourd'hui CrateKey tourne sur ta machine. Les routes `/api/scan` et `/api/audio` lisent les dossiers de l'ordinateur où le serveur tourne, et c'est ce qui donne les **vrais chemins** (`Location` du XML Rekordbox) et la pré-écoute.

Dans un service hébergé, le serveur est ailleurs : il **ne verra jamais** la musique de l'utilisateur. Trois voies :

| Voie | Principe | Pour | Contre |
|---|---|---|---|
| **A. Web hébergé** | Le navigateur lit les fichiers (sélecteur de dossier), analyse localement (déjà le cas), le serveur ne stocke que comptes + résultats d'analyse | Rien à installer, simple à partager, l'audio ne quitte jamais l'ordinateur (argument vie privée et juridique) | Le navigateur ne donne pas le chemin complet des fichiers : l'utilisateur doit indiquer son dossier racine pour le XML. Sélecteur de dossier : Chrome/Edge seulement |
| **B. Application de bureau** (Tauri ou Electron autour de l'app actuelle) | L'app lit le disque, le compte sert à vérifier l'abonnement | Vrais chemins, écriture directe du XML, tout comme aujourd'hui | Installateur à signer (Windows/macOS), mises à jour à gérer, plus de travail de distribution |
| **C. Mixte** | Compte + facturation sur le web, analyse et fichiers dans une app locale | Le meilleur des deux | Le plus de travail |

**Recommandation : A pour démarrer** (le plus rapide à mettre devant tes potes), en gardant la porte ouverte vers B : toute la logique métier est déjà dans `lib/` sans dépendance serveur. Si le problème des chemins gêne les testeurs, on passe à B.

## 2. Ce qu'il faut construire (voie A)

1. **Import sans disque serveur** : `showDirectoryPicker()` (File System Access API), lecture des `File`, pré-écoute via `URL.createObjectURL`. Les routes `/api/scan` et `/api/audio` disparaissent du service hébergé (elles restent pour la version locale auto-hébergée).
2. **Comptes** : e-mail + lien magique ou mot de passe, et « Se connecter avec Google ». Bibliothèque ouverte seulement connecté.
3. **Stockage par utilisateur** : aujourd'hui `data/*.json` pour une seule personne. Il faut une base (Postgres) avec une table par type (`tracks`, `sets`, `history`, `settings`, `analysis_cache`), toutes filtrées par `user_id`. L'interface `lib/storage` est le seul point à remplacer.
4. **Abonnement** : Stripe Billing (Checkout + portail client + webhooks). La base garde un état d'abonnement mis à jour **uniquement par les webhooks** (jamais par le navigateur).
5. **Droits par offre** (« entitlements ») : un module unique qui répond « cet utilisateur peut-il faire X ? », appelé côté serveur ET reflété dans l'interface.
6. **Pages publiques** : accueil marketing, tarifs, connexion, CGV, mentions légales, politique de confidentialité.

## 3. Pile recommandée

- **Next.js** (déjà en place), hébergé sur **Vercel**.
- **Auth + base** : **Supabase** (Postgres + Auth + règles d'accès par ligne) : un seul service au lieu de deux, beaucoup d'auth déjà faite. Alternative : Auth.js + Neon.
- **Paiement** : **Stripe** (cartes, SEPA, TVA de l'UE via Stripe Tax).
- Les gros calculs restent **dans le navigateur de l'utilisateur** : coût de serveur quasi nul, donc marge élevée.

## 4. Offres : proposition de départ (à ajuster)

| | Gratuit | Pro |
|---|---|---|
| Morceaux dans la bibliothèque | 30 | illimité |
| Analyse, cues, ordre de passage | oui | oui |
| Export `rekordbox.xml` | oui, sans les playlists par BPM / tonalité / énergie | complet |
| Fiche PDF, copie renommée, tags | non | oui |
| Prix | 0 € | environ 8 à 12 €/mois, ou environ 80 à 100 €/an |

Ce sont des hypothèses, pas des chiffres étudiés : à confronter à ce que tes potes DJ paieraient vraiment.

## 5. Points juridiques et de risque à traiter avant d'encaisser

- **Nom « Rekordbox »** : c'est une marque d'AlphaTheta (ex-Pioneer DJ). On peut dire « compatible avec Rekordbox » de façon factuelle, mais pas l'utiliser dans le nom du produit ni le logo. À relire avant la mise en vente.
- **Format XML** : il suit la doc officielle, mais **n'a jamais été importé dans un vrai Rekordbox**. Il ne faut pas vendre avant ce test.
- **RGPD** : comptes = données personnelles (e-mail). Il faut une politique de confidentialité, un moyen de supprimer son compte et ses données, et un hébergeur dans l'UE (Supabase région UE).
- **Facturation France / UE** : statut (micro-entreprise ou société), TVA (Stripe Tax aide), CGV avec droit de rétractation et résiliation facile, mentions légales.
- **Musique protégée** : l'audio ne quittant pas l'ordinateur de l'utilisateur, CrateKey n'héberge ni ne diffuse aucune œuvre. C'est un avantage à garder et à écrire noir sur blanc.
- **Fiabilité** : un service payant doit sauvegarder les données (sauvegardes Supabase) et avoir un moyen de contact/support.

## 6. Étapes proposées

1. ~~Import sans disque serveur~~ **fait en v0.5.0** (mode hébergé, sélection de dossier dans le navigateur, écoute depuis les fichiers locaux).
2. **v0.6** : abstraction du stockage par utilisateur + module d'offres (`lib/plans`), toujours en local, avec tests. Aucun compte encore.
3. **v0.7** : comptes (Supabase) + base Postgres + migration des données locales vers un compte.
4. **v0.8** : Stripe (mode test), droits par offre, page tarifs.
5. **v0.9** : pages légales, suppression de compte, e-mails transactionnels, test avec un petit groupe de DJ.
6. **v1.0** : Stripe en production, uniquement après un import réussi dans un vrai Rekordbox.

## 7. Décisions encore ouvertes

1. **Offres et prix** : le tableau du §4 reste une hypothèse ; la validation (phases 3 et 4) dira ce que les DJ paieraient.
2. **Comptes Supabase et Vercel** : je ne peux pas les créer à ta place. Quand tu voudras mettre la bêta en ligne, ouvre-les et donne-moi seulement ce qui est nécessaire (jamais de clés de production dans une conversation).
3. **Stripe et statut** : seulement après la validation.
