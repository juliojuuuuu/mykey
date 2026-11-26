#pragma once
#include <cstddef>
#include <filesystem>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace ck {

using json = nlohmann::json;

struct Entry {
  std::string k;
  json v;
};

/**
 * Base SQLite de CrateKey (un seul fichier).
 * Collections a entrees : "library" (cle = id du morceau) et "analysis-cache" (cle = empreinte).
 * Documents entiers : "history" (defaut []) et "settings" (defaut {}).
 * Le JSON d'un morceau est garde tel quel : aucun champ perdu. L'ordre de lecture est l'ordre d'insertion.
 */
class Library {
 public:
  explicit Library(const std::filesystem::path& dbFile);
  ~Library();
  Library(const Library&) = delete;
  Library& operator=(const Library&) = delete;

  static bool isCollection(const std::string& name);
  static bool isDocument(const std::string& name);

  std::size_t count(const std::string& collection);
  std::vector<Entry> page(const std::string& collection, std::size_t offset, std::size_t limit);
  /** Ajoute/remplace puis retire, dans une seule transaction. */
  void apply(const std::string& collection, const std::vector<Entry>& upserts, const std::vector<std::string>& removes);
  /** Remplace toute la collection (PUT). */
  void replace(const std::string& collection, const std::vector<Entry>& entries);

  /** Chemins (champ filePath) de tous les morceaux, lus par SQL sans analyser le JSON de chacun. */
  std::vector<std::string> filePaths();

  /** Un morceau de la bibliotheque a-t-il exactement ce chemin ? */
  bool hasFilePath(const std::string& path);

  /** Supprime TOUTES les donnees : morceaux, analyses, sets, historique, reglages, dossiers declares (jamais les fichiers de musique). */
  void clearAll();

  json doc(const std::string& name);
  void setDoc(const std::string& name, const json& value);

  /** Verse les lots du site (`<dataDir>/library/lot-*.json` et `analysis-cache/`) ; renvoie le nombre de morceaux. Rejouable sans doublon. */
  std::size_t importLots(const std::filesystem::path& dataDir);

  /** Corps JSON -> entrees. library : tableau de morceaux avec `id` ; analysis-cache : objet cle -> analyse. Leve std::invalid_argument. */
  static std::vector<Entry> entriesFromBody(const std::string& collection, const json& body);

 private:
  struct Impl;
  std::unique_ptr<Impl> impl_;
};

}  // namespace ck
