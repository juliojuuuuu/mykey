# Licence de MyKey : AGPL-3.0 (décidée le 26/11/2026)

**Statut : décidée par l'auteur le 26/11/2026 : AGPL-3.0** (fichier `LICENSE` à la racine). Ce document résume pourquoi.

## Pourquoi AGPL-3.0 est la piste la plus cohérente
L'analyse des morceaux utilise **Essentia.js**, publié sous **AGPL-3.0** (métadonnée `license` de son paquet npm, et fichier `LICENSE` fourni). Un projet qui l'embarque et le distribue doit rester compatible avec l'AGPL-3.0 : choisir **AGPL-3.0** pour MyKey est le choix le plus simple. Une licence permissive (MIT, par exemple) ne serait possible qu'en remplaçant Essentia.js (ou en obtenant une licence commerciale d'Essentia).

*(Ceci est un résumé technique, pas un avis juridique ; vérifier les textes de licence avant publication.)*

## Licences des composants
| Composant | Rôle | Licence |
|---|---|---|
| Essentia.js | analyse (BPM, tonalité, énergie) | **AGPL-3.0** |
| Next.js, React, jsPDF, fast-xml-parser, music-metadata, node-id3 | interface | MIT |
| SQLite | base de données | domaine public |
| cpp-httplib, nlohmann/json, pugixml, WIL | cœur C++ | MIT |
| Catch2 | tests C++ | Boost Software License 1.0 |
| WebView2 (SDK) | fenêtre | licence Microsoft (le *runtime* WebView2 est installé par Windows, il n'est pas redistribué) |
| mpg123-decoder, tailwindcss, vitest, TypeScript, tsx | outils de développement | à relire avant publication |

## À faire quand la licence est choisie
1. Ajouter le fichier `LICENSE` à la racine.
2. Mettre à jour `README.md`, `site/index.html` (encart « Licence »), `CONTRIBUTING.md` et la page « Réglages > À propos ».
3. Ajouter un fichier `THIRD-PARTY-NOTICES` avec les mentions des composants ci-dessus, et l'inclure dans le paquet de la bêta.
