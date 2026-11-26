#include "audio_routes.hpp"

#include <algorithm>
#include <cctype>

#include "relink.hpp"

namespace ck {

namespace {
std::string u8(const std::filesystem::path& p) {
  const auto s = p.u8string();
  return std::string(s.begin(), s.end());
}

/** Type MIME d'apres l'extension ; vide si ce n'est pas un format audio accepte. */
std::string mimeOf(const std::filesystem::path& p) {
  std::string e = u8(p.extension());
  std::transform(e.begin(), e.end(), e.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
  if (e == ".mp3") return "audio/mpeg";
  if (e == ".wav") return "audio/wav";
  if (e == ".flac") return "audio/flac";
  if (e == ".aif" || e == ".aiff") return "audio/aiff";
  if (e == ".m4a") return "audio/mp4";
  return {};
}

bool isUnder(const std::string& path, const std::string& root) {
  if (root.empty()) return false;
  const std::string r = pathKey(root) + "\\";
  return pathKey(path).compare(0, r.size(), r) == 0;
}
}  // namespace

void registerAudioRoutes(httplib::Server& http, Library& lib, Folders& folders) {
  http.Get("/api/audio", [&lib, &folders](const httplib::Request& req, httplib::Response& res) {
    const auto refuse = [&res](int status, const char* why) {
      res.status = status;
      res.set_content(why, "text/plain; charset=utf-8");
    };
    const std::string given = req.get_param_value("path");
    if (given.empty()) return refuse(403, "refusé");
    const std::filesystem::path wanted = pathFromUtf8(given);
    const std::string mime = mimeOf(wanted);
    if (mime.empty()) return refuse(403, "refusé");

    std::error_code ec;
    std::filesystem::path abs = std::filesystem::weakly_canonical(wanted, ec);  // « .. » est resolu avant de comparer
    if (ec) abs = wanted.lexically_normal();
    const std::string absStr = u8(abs);

    bool allowed = false;
    for (const auto& r : folders.roots()) allowed = allowed || isUnder(absStr, r);
    if (!allowed) {
      const json settings = lib.doc("settings");
      allowed = settings.contains("musicRoot") && settings["musicRoot"].is_string() && isUnder(absStr, settings["musicRoot"].get<std::string>());
    }
    if (!allowed) allowed = lib.hasFilePath(given) || lib.hasFilePath(absStr);
    if (!allowed) return refuse(403, "hors des dossiers autorisés");

    if (!std::filesystem::is_regular_file(abs, ec)) return refuse(404, "introuvable");
    res.set_file_content(absStr, mime);  // gere Range : 206 + Content-Range
    res.set_header("Accept-Ranges", "bytes");
  });
}

}  // namespace ck
