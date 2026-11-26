#pragma once
#include <filesystem>
#include <map>
#include <string>
#include <vector>

namespace ck {

struct RelinkTrack { std::string id, fileName; long long sizeBytes = 0; };
struct DiskFile { std::string path, name; long long size = 0; };  // chemins et noms en UTF-8
struct RelinkResult {
  std::map<std::string, std::string> found;  // id -> nouveau chemin
  std::size_t notFound = 0, ambiguous = 0;
};

/** Chemin Windows depuis une chaine UTF-8 (accents, emoji, chemins longs). */
std::filesystem::path pathFromUtf8(const std::string& utf8);

/** Cle de comparaison d'un chemin : separateur unique, sans separateur final, sans casse ni forme Unicode. */
std::string pathKey(std::string path);

/** Nom compare sans tenir compte de la casse ni de la forme Unicode (accent compose ou decompose) : NFC + minuscules. */
std::string foldName(const std::string& utf8);

/**
 * Retrouve des fichiers deplaces : meme nom, depart age par la taille. Meme resultat que lib/relink.ts.
 * Deux candidats de meme taille = « ambigu » : on ne devine pas.
 */
RelinkResult relinkPlan(const std::vector<RelinkTrack>& missing, const std::vector<DiskFile>& files);

/** Fichiers audio (mp3, wav, flac, aif, aiff, m4a) sous `dir`, tries par chemin ; dossiers illisibles ignores. */
std::vector<DiskFile> scanDir(const std::filesystem::path& dir);

}  // namespace ck
