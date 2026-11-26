// ck_relink <fichier .db> <dossier> : compte les morceaux introuvables et ce que « Retrouver mes fichiers » en retrouverait (rien n'est modifie).
#include <filesystem>
#include <iostream>

#include "library.hpp"
#include "relink.hpp"

int main(int argc, char** argv) {
  if (argc != 3) {
    std::cerr << "usage : ck_relink <fichier .db> <dossier>\n";
    return 2;
  }
  try {
    ck::Library lib(ck::pathFromUtf8(argv[1]));
    std::vector<ck::RelinkTrack> missing;
    const auto total = lib.count("library");
    for (std::size_t off = 0; off < total; off += 5000) {
      for (const auto& e : lib.page("library", off, 5000)) {
        std::error_code ec;
        const std::string path = e.v.value("filePath", std::string());
        if (std::filesystem::is_regular_file(ck::pathFromUtf8(path), ec)) continue;
        missing.push_back({e.k, e.v.value("fileName", std::string()), e.v.value("sizeBytes", 0LL)});
      }
    }
    const auto files = ck::scanDir(ck::pathFromUtf8(argv[2]));
    const auto r = ck::relinkPlan(missing, files);
    std::cout << "morceaux " << total << " ; introuvables " << missing.size() << " ; fichiers dans le dossier " << files.size()
              << "\nretrouves " << r.found.size() << " ; absents " << r.notFound << " ; ambigus " << r.ambiguous << "\n";
  } catch (const std::exception& e) {
    std::cerr << "ECHEC : " << e.what() << "\n";
    return 1;
  }
  return 0;
}
