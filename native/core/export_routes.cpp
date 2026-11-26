#include "export_routes.hpp"

#include <algorithm>
#include <cctype>
#include <fstream>
#include <set>

#include "relink.hpp"
#include "rekordbox.hpp"

namespace ck {

namespace {
constexpr std::size_t kBlock = 1000;

void reply(httplib::Response& res, int status, const json& body) {
  res.status = status;
  res.set_content(body.dump(), "application/json");
}

/** Chemin complet : « C:\ », « C:/ », « \\serveur\ » ou « / » (meme regle que isAbsolutePath du site). */
bool isAbsolute(const std::string& p) {
  if (p.size() >= 3 && std::isalpha(static_cast<unsigned char>(p[0])) && p[1] == ':' && (p[2] == '\\' || p[2] == '/')) return true;
  if (p.size() >= 2 && p[0] == '\\' && p[1] == '\\') return true;
  return !p.empty() && p[0] == '/';
}

std::string joinRoot(std::string base, const std::string& path) {
  while (!base.empty() && (base.back() == '\\' || base.back() == '/')) base.pop_back();
  std::size_t i = 0;
  while (i < path.size() && (path[i] == '\\' || path[i] == '/')) ++i;
  return base + "/" + path.substr(i);
}

void writeAtomically(const std::filesystem::path& target, const std::string& content) {
  std::filesystem::create_directories(target.parent_path());
  const auto tmp = std::filesystem::path(target.native() + L".tmp");
  {
    std::ofstream out(tmp, std::ios::binary | std::ios::trunc);
    out.write(content.data(), static_cast<std::streamsize>(content.size()));
    if (!out) throw std::runtime_error("Le fichier n'a pas pu être écrit : " + target.string());
  }
  std::error_code ec;
  std::filesystem::rename(tmp, target, ec);
  if (ec) {  // la cible existe deja : on la remplace
    std::filesystem::remove(target, ec);
    std::filesystem::rename(tmp, target);
  }
}

void runExport(JobCtx& c, Library& lib, const json& b, const std::filesystem::path& defaultDir) {
  const bool skipMissing = b.value("skipMissing", false);
  const std::string root = b.value("musicRoot", std::string());
  std::set<std::string> scope;
  const bool scoped = b.contains("trackIds") && b["trackIds"].is_array();
  if (scoped) for (const auto& id : b["trackIds"]) scope.insert(id.get<std::string>());

  // 1. morceaux analyses de la source
  c.line("Lecture de la bibliothèque");
  std::vector<json> tracks;
  const std::size_t total = lib.count("library");
  for (std::size_t off = 0; off < total; off += 5000) {
    c.progress(off, total);
    for (auto& e : lib.page("library", off, 5000))
      if (e.v.contains("analysis") && e.v["analysis"].is_object() && (!scoped || scope.count(e.k))) tracks.push_back(std::move(e.v));
  }
  if (tracks.empty()) return c.fail("Aucun morceau analysé à exporter.");

  // 2. chemins complets : Rekordbox retrouve les fichiers par leur chemin complet
  std::size_t relative = 0;
  for (auto& t : tracks) {
    const std::string p = t.value("filePath", std::string());
    if (isAbsolute(p)) continue;
    if (!root.empty() && isAbsolute(root)) t["filePath"] = joinRoot(root, p);
    else ++relative;
  }
  if (relative)
    return c.fail("Export bloqué : " + std::to_string(relative) + " morceau(x) sans chemin complet, Rekordbox les refuserait. Renseigne le chemin complet de ton dossier de musique.");

  // 3. chaque fichier existe-t-il ? (par blocs, avec progression)
  c.line("Vérification des fichiers");
  std::vector<std::string> missing;
  std::vector<std::string> missingNames;
  std::vector<json> kept;
  for (std::size_t i = 0; i < tracks.size(); ++i) {
    if (i % kBlock == 0) c.progress(i, tracks.size());
    std::error_code ec;
    if (std::filesystem::is_regular_file(pathFromUtf8(tracks[i]["filePath"].get<std::string>()), ec)) kept.push_back(std::move(tracks[i]));
    else {
      missing.push_back(tracks[i]["id"].get<std::string>());
      missingNames.push_back(tracks[i].value("fileName", std::string("?")));
    }
  }
  c.progress(tracks.size(), tracks.size());
  if (!missing.empty() && !skipMissing) {
    c.result({{"missing", missing}});
    c.line("Export bloqué : " + std::to_string(missing.size()) + " fichier(s) introuvable(s) au chemin écrit dans le XML (ex. " + missingNames[0] + ").");
    return c.fail("Rekordbox les refuserait. Utilise « Retrouver mes fichiers », ou ignore-les.");
  }
  if (kept.empty()) return c.fail("Aucun fichier à exporter : tous sont introuvables.");

  // 4. creation et ecriture
  c.line("Création du fichier XML");
  const json sets = b.contains("sets") && b["sets"].is_array() ? b["sets"] : json::array();
  json options = json::object();
  if (b.contains("commentTemplate")) options["commentTemplate"] = b["commentTemplate"];
  if (b.contains("playlists")) options["playlists"] = b["playlists"];
  const std::string xml = generateRekordboxXml(json(kept), sets, options);
  c.line("Écriture du fichier");
  const std::string outStr = b.value("outputPath", std::string());
  const std::filesystem::path out = outStr.empty() ? defaultDir / "rekordbox.xml" : pathFromUtf8(outStr);
  writeAtomically(out, xml);
  const auto u8 = out.u8string();
  c.result({{"path", std::string(u8.begin(), u8.end())}, {"tracks", kept.size()}, {"skipped", missing.size()}});
  c.line(std::to_string(kept.size()) + " morceaux exportés" + (missing.empty() ? ", tous les fichiers existent." : ", " + std::to_string(missing.size()) + " ignorés (fichier introuvable)."));
  c.line("Dans Rekordbox : Préférences > Avancé > Base de données > rekordbox xml, puis importer.");
}
}  // namespace

namespace {
bool lowerEndsWith(std::string s, const std::string& suffix) {
  std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
  return s.size() >= suffix.size() && s.compare(s.size() - suffix.size(), suffix.size(), suffix) == 0;
}
bool allowedExport(const std::string& name) { return lowerEndsWith(name, ".xml") || lowerEndsWith(name, ".m3u8"); }
}  // namespace

void registerExportRoutes(httplib::Server& http, Library& lib, Jobs& jobs, const std::filesystem::path& defaultExportDir) {
  // Ecrit un export texte (le M3U8 de secours, un XML deja calcule) : seulement .xml et .m3u8, jamais un autre type de fichier.
  http.Post("/api/export", [defaultExportDir](const httplib::Request& req, httplib::Response& res) {
    const json b = json::parse(req.body, nullptr, false);
    const bool valid = !b.is_discarded() && b.is_object() && b.value("name", std::string()).size() > 0 && b.contains("content") && b["content"].is_string();
    if (!valid) return reply(res, 400, {{"error", "requête invalide"}});
    const std::string outStr = b.value("outputPath", std::string());
    std::filesystem::path target;
    if (!outStr.empty()) {
      target = pathFromUtf8(outStr);
    } else {
      const std::filesystem::path name = pathFromUtf8(b["name"].get<std::string>()).filename();  // pas de dossier dans le nom
      if (name.empty()) return reply(res, 400, {{"error", "nom invalide"}});
      target = defaultExportDir / name;
    }
    const auto nameU8 = target.filename().u8string();
    const std::string targetName(nameU8.begin(), nameU8.end());
    if (!allowedExport(targetName)) return reply(res, 400, {{"error", "seuls les fichiers .xml et .m3u8 sont écrits"}});
    try {
      const std::string content = b["content"].get<std::string>();
      writeAtomically(target, content);
      const auto u8 = target.u8string();
      reply(res, 200, {{"path", std::string(u8.begin(), u8.end())}, {"bytes", content.size()}});
    } catch (const std::exception& e) {
      reply(res, 500, {{"error", e.what()}});
    }
  });

  http.Post("/api/export/rekordbox", [&lib, &jobs, defaultExportDir](const httplib::Request& req, httplib::Response& res) {
    const json b = json::parse(req.body, nullptr, false);
    if (b.is_discarded() || !b.is_object()) return reply(res, 400, {{"error", "requête invalide"}});
    const std::string id = jobs.start([&lib, b, defaultExportDir](JobCtx& c) {
      runExport(c, lib, b, defaultExportDir);
      c.progress(1, 1);  // la barre va au bout
    });
    reply(res, 200, {{"job", id}});
  });
}

}  // namespace ck
