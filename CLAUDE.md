# CLAUDE.md — CrateKey

S'ajoute à `../../CLAUDE.md` (base devia) ; celui-ci prime en cas de conflit.

- Outil pour DJ : analyse de morceaux (dans le navigateur), set, cues, export `rekordbox.xml`. Dépôt privé `juliojuuuuu/CreateKey` (sic).
- **Deux modes** : local (aucun compte) et hébergé (`NEXT_PUBLIC_CRATEKEY_MODE=hosted` fixé au build, comptes obligatoires). Toute route qui touche le disque du serveur doit être fermée en mode hébergé.
- Toute route de données passe par `gate()` (`lib/auth`) et lit/écrit avec `uid` ; ne jamais lire `DATA_DIR` directement hors `lib/storage`.
- En ligne : `https://cratekey.julioju.com`, dossier `~/cratekey` sur le VPS, déploiement `./deploy.sh` (pas de tag). Secrets dans `.env` sur le serveur uniquement.
- Vérifications avant push : `npx tsc --noEmit`, `npx vitest run`, build + `node scripts/smoke-hosted.mjs` sur la sortie standalone. (`npm run lint` est cassé : `next lint` n'existe plus.)
- Journal de versions : `versions/vX.Y.Z.md` + index ; `DEVLOG.md` ; `README.md` avec l'état réel.
- Administration : `/admin` + `/api/admin/*`, réservé à `CRATEKEY_ADMIN_EMAIL`. Toute nouvelle route d'admin passe par `adminGate()` ; toute écriture de données d'un compte passe par `checkQuota()`. Le journal d'activité ne contient jamais d'IP.
- Textes légaux (`/cgu`, `/confidentialite`, `/mentions-legales`) : décisions du propriétaire ; champs éditeur dans `lib/legal.ts`, jamais d'identité devinée. Décrire ce que le code fait réellement et mettre à jour ces pages quand le traitement des données change.
