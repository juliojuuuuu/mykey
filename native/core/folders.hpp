#pragma once
#include <string>
#include <vector>

#include "library.hpp"

namespace ck {

struct FolderInfo {
  std::string path;
  bool online = false;      // le dossier existe en ce moment (disque branche)
  std::size_t tracks = 0;   // morceaux de la bibliotheque rangés dessous (jamais supprimes si hors ligne)
};

/** Dossiers de musique declares (plusieurs disques possibles), gardes dans le document « folders ». */
class Folders {
 public:
  explicit Folders(Library& lib) : lib_(lib) {}
  std::vector<FolderInfo> list();
  /** Seulement les chemins declares (rapide : ne compte pas les morceaux). */
  std::vector<std::string> roots();
  /** Leve std::invalid_argument si ce n'est pas un dossier existant. Un doublon est ignore. */
  void add(const std::string& path);
  void remove(const std::string& path);

 private:
  Library& lib_;
};

}  // namespace ck
