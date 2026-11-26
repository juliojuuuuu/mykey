// ck_import <dossier data du site> <fichier .db> : verse la bibliotheque du site dans la base native et compte.
#include <filesystem>
#include <iostream>

#include "library.hpp"
#include "relink.hpp"

int main(int argc, char** argv) {
  if (argc != 3) {
    std::cerr << "usage : ck_import <dossier data> <fichier .db>\n";
    return 2;
  }
  try {
    ck::Library lib(ck::pathFromUtf8(argv[2]));
    const auto n = lib.importLots(ck::pathFromUtf8(argv[1]));
    std::cout << "morceaux : " << n << "\nanalyses : " << lib.count("analysis-cache") << "\n";
  } catch (const std::exception& e) {
    std::cerr << "ECHEC : " << e.what() << "\n";
    return 1;
  }
  return 0;
}
