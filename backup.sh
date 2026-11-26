#!/usr/bin/env bash
# Sauvegarde des données (comptes + bibliothèques) dans ~/cratekey-backups, garde les 14 dernières.
set -euo pipefail
cd "$(dirname "$0")"
dest="$HOME/cratekey-backups"
mkdir -p "$dest"
[ -d data ] || { echo "Pas de dossier data : rien à sauvegarder."; exit 0; }
file="$dest/cratekey-$(date +%Y%m%d-%H%M%S).tar.gz"
tar -czf "$file" data
chmod 600 "$file"
ls -1t "$dest"/cratekey-*.tar.gz | tail -n +15 | xargs -r rm -f
echo "Sauvegarde : $file"
