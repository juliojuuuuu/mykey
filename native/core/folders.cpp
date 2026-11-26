#include "folders.hpp"

#include <algorithm>
#include <stdexcept>

#include "relink.hpp"

namespace ck {

namespace {
std::string key(const std::string& p) { return pathKey(p); }
std::string trimmed(std::string p) {
  while (!p.empty() && (p.back() == '\\' || p.back() == '/')) p.pop_back();
  return p;
}
}  // namespace

std::vector<std::string> Folders::roots() {
  std::vector<std::string> out;
  for (const auto& p : lib_.doc("folders")) out.push_back(p.get<std::string>());
  return out;
}

std::vector<FolderInfo> Folders::list() {
  const json stored = lib_.doc("folders");
  std::vector<FolderInfo> out;
  std::vector<std::string> keys;
  for (const auto& p : stored) {
    out.push_back({p.get<std::string>(), false, 0});
    keys.push_back(key(out.back().path) + "\\");
  }
  std::error_code ec;
  for (auto& f : out) f.online = std::filesystem::is_directory(pathFromUtf8(f.path), ec);
  if (out.empty()) return out;
  for (const auto& path : lib_.filePaths()) {
    const std::string k = key(path);
    for (std::size_t i = 0; i < keys.size(); ++i)
      if (k.compare(0, keys[i].size(), keys[i]) == 0) ++out[i].tracks;
  }
  return out;
}

void Folders::add(const std::string& path) {
  std::error_code ec;
  if (!std::filesystem::is_directory(pathFromUtf8(path), ec)) throw std::invalid_argument("Dossier introuvable : " + path);
  json stored = lib_.doc("folders");
  const std::string k = key(path);
  for (const auto& p : stored)
    if (key(p.get<std::string>()) == k) return;  // doublon
  stored.push_back(trimmed(path));
  lib_.setDoc("folders", stored);
}

void Folders::remove(const std::string& path) {
  json stored = lib_.doc("folders"), kept = json::array();
  const std::string k = key(path);
  for (const auto& p : stored)
    if (key(p.get<std::string>()) != k) kept.push_back(p);
  lib_.setDoc("folders", kept);
}

}  // namespace ck
