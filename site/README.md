# Site de présentation de MyKey

Une page statique (`index.html`, `style.css`, `frise.js`) : aucune dépendance, aucun suivi, clair et sombre automatiques, accessible au clavier. Les morceaux de l'illustration sont **inventés**.

## Voir le site
```
cd site
python -m http.server 8898
# puis ouvrir http://127.0.0.1:8898/
```
(ou ouvrir `index.html` directement dans un navigateur.)

## Publier sur GitHub Pages
Le fichier `.github/workflows/pages.yml` publie le dossier `site/` à chaque poussée sur `main` ; il faut seulement, une fois, dans le dépôt : *Settings → Pages → Source : GitHub Actions*.

## À compléter quand le dépôt public existe
- Le bouton « Téléchargement » (page *Releases* du dépôt).
- Le lien « Voir le code ».
- La licence (voir `docs/LICENCE.md`).
