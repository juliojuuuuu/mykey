# CrateKey : plan d'architecture (étape 1)

## Principes
- Tout local : aucun audio envoyé à un service externe. Pas de base de données, JSON seulement.
- Analyse dans le navigateur (Web Audio + essentia.js WASM + Chromaprint WASM) dans des Web Workers.
- Le serveur Next.js (routes API) ne fait QUE : lire/écrire `/data/*.json`, écrire les exports sur disque, écrire les tags.
- Export Rekordbox = `rekordbox.xml` uniquement. Jamais `export.pdb` / ANLZ.
- Logique métier = fonctions pures dans `lib/*`, testables sans UI.

## Arborescence

```
CrateKey/
├─ app/
│  ├─ layout.tsx
│  ├─ page.tsx                    # redirige vers /import
│  ├─ import/page.tsx             # écran 1
│  ├─ library/page.tsx            # écran 2 (+ roue Camelot, validation des cues)
│  ├─ set/page.tsx                # écran 3 (ordre + transitions)
│  ├─ export/page.tsx             # écran 4 (+ sécurité avant soirée)
│  └─ api/
│     ├─ cache/route.ts           # GET/PUT data/analysis-cache.json
│     ├─ tracks/route.ts          # bibliothèque
│     ├─ sets/route.ts            # data/sets/*.json
│     ├─ history/route.ts         # data/history.json
│     ├─ settings/route.ts        # data/settings.json
│     └─ export/route.ts          # écrit xml / m3u8 / pdf / renommage / tags
├─ components/                    # Dropzone, TrackTable, Waveform, CamelotWheel,
│                                 # CueEditor, EnergyCurveEditor, TransitionBadge, Player
├─ lib/
│  ├─ models.ts                   # types (fourni)
│  ├─ analysis/                   # fingerprint, tags, bpm, key, energy, lufs, queue
│  │  └─ workers/                 # analyze.worker.ts, chromaprint.worker.ts
│  ├─ structure/                  # sections + alignement phrases 8/16/32
│  ├─ cues/                       # génération auto, couleurs, fusion non destructive
│  ├─ camelot/                    # conversion clé↔Camelot, compatibilité, couleurs roue
│  ├─ sequencer/                  # graphe de coûts, glouton + 2-opt, transitions, ponts
│  ├─ rekordbox/                  # writer XML, reader XML, tempo/cues, import/fusion
│  ├─ export/                     # M3U8, renommage, tags, fiche PDF
│  ├─ devices/                    # profils platines, vérifs chemins/formats/espace, diff clés
│  └─ storage/                    # accès JSON (côté serveur), historique des sets
├─ data/                          # analysis-cache.json, history.json, settings.json, sets/
├─ sample/rekordbox.xml
├─ tests/                         # Vitest
├─ README.md  DEVLOG.md  versions/
```

## Flux de données
1. **Import** : dépôt → empreinte SHA-1 (1er Mo + taille) → cache ? oui = réutilisé ; non = tags
   (music-metadata-browser) → worker d'analyse → écriture cache via `/api/cache`.
   Chromaprint détecte les doublons audio indépendamment du nom.
2. **Analyse** (worker) : décodage → BPM + grille (avec candidats ×2/÷2) → tonalité → énergie →
   LUFS → sections alignées phrases → forme d'onde. Confiances ; `needsReview` si sous seuil.
3. **Bibliothèque** : édition (champs listés dans `manualFields`, jamais écrasés), grille et cues
   déplaçables, import `rekordbox.xml` existant avec fusion : cues `manual`/`imported` jamais écrasés.
4. **Cues** : 8 hot cues max sur sections (bleu/jaune/rouge/vert/violet), memory cues tous les
   16/32 temps, boucles intro/outro ; écran de validation avant export.
5. **Set** : coût d'arête = somme pondérée (harmonie, BPM, énergie vs courbe, structure) ;
   glouton puis 2-opt ; badge, point de mix, type de transition, mashup, morceau pont.
6. **Export** : XML (COLLECTION, TEMPO, POSITION_MARK, PLAYLISTS) + extras.
7. **Sécurité** : profil de platine, chemins/caractères/espace, FAT32/exFAT, diff de clés, historique.

## Choix à valider
| Sujet | Proposition | Alternative |
|---|---|---|
| Chemin des fichiers | Le navigateur ne donne pas le chemin absolu : l'utilisateur indique un **dossier racine de musique** dans les réglages, et on le combine au nom de fichier (ou on lit le dossier via l'API serveur). | Saisie manuelle par morceau |
| Écriture des tags / renommage | Fait côté serveur Node (accès disque), opt-in, avec aperçu avant. | Désactivé |
| Décodage FLAC/ALAC/AIFF | `decodeAudioData` du navigateur (FLAC OK ; AIFF/ALAC selon navigateur, repli ffmpeg.wasm si besoin). | Imposer Chrome |
| Chromaprint | WASM (fpcalc compilé) dans un worker. | Comparaison MD5 du PCM |
| Tests | Vitest : Camelot, séquenceur, XML, aller-retour, fusion cues. | : |
| Spec XML | **Avant d'écrire l'export**, je récupère la spec officielle AlphaTheta (rekordbox XML format) et je m'y conforme balise par balise. | : |

## Étapes (arrêt à chaque fin pour test)
0. Scaffold Next/TS strict/Tailwind/Vitest + modèles (après ta validation)
1. Analyse  2. Bibliothèque  3. Cues  4. Ordre de passage  5. Export Rekordbox  6. Sécurité
