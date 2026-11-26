#include "relink.hpp"

#include <algorithm>
#include <cctype>

#include <windows.h>

namespace ck {

namespace {
std::wstring widen(const std::string& s) {
  if (s.empty()) return {};
  const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
  std::wstring w(static_cast<std::size_t>(n), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), w.data(), n);
  return w;
}
std::string narrow(const std::wstring& w) {
  if (w.empty()) return {};
  const int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
  std::string s(static_cast<std::size_t>(n), '\0');
  WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), s.data(), n, nullptr, nullptr);
  return s;
}

bool isAudio(const std::filesystem::path& p) {
  std::string e = p.extension().string();
  std::transform(e.begin(), e.end(), e.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
  return e == ".mp3" || e == ".wav" || e == ".flac" || e == ".aif" || e == ".aiff" || e == ".m4a";
}
}  // namespace

std::filesystem::path pathFromUtf8(const std::string& utf8) { return std::filesystem::path(widen(utf8)); }

std::string foldName(const std::string& utf8) {
  std::wstring w = widen(utf8);
  if (w.empty()) return {};
  // NFC : « o + trema separe » et « o trema » deviennent identiques
  int n = NormalizeString(NormalizationC, w.c_str(), static_cast<int>(w.size()), nullptr, 0);
  if (n > 0) {
    std::wstring nfc(static_cast<std::size_t>(n), L'\0');
    n = NormalizeString(NormalizationC, w.c_str(), static_cast<int>(w.size()), nfc.data(), n);
    if (n > 0) {
      nfc.resize(static_cast<std::size_t>(n));
      w = std::move(nfc);
    }
  }
  const int m = LCMapStringEx(LOCALE_NAME_INVARIANT, LCMAP_LOWERCASE, w.c_str(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr, 0);
  if (m <= 0) return narrow(w);
  std::wstring low(static_cast<std::size_t>(m), L'\0');
  LCMapStringEx(LOCALE_NAME_INVARIANT, LCMAP_LOWERCASE, w.c_str(), static_cast<int>(w.size()), low.data(), m, nullptr, nullptr, 0);
  return narrow(low);
}

std::string pathKey(std::string p) {
  std::replace(p.begin(), p.end(), '/', '\\');
  while (!p.empty() && p.back() == '\\') p.pop_back();
  return foldName(p);
}

RelinkResult relinkPlan(const std::vector<RelinkTrack>& missing, const std::vector<DiskFile>& files) {
  std::map<std::string, std::vector<const DiskFile*>> byName;
  for (const auto& f : files) byName[foldName(f.name)].push_back(&f);
  RelinkResult out;
  for (const auto& t : missing) {
    const auto it = byName.find(foldName(t.fileName));
    if (it == byName.end()) { ++out.notFound; continue; }
    std::vector<const DiskFile*> pick;
    for (const auto* f : it->second) if (f->size == t.sizeBytes) pick.push_back(f);
    if (pick.empty()) pick = it->second;
    if (pick.size() == 1) out.found[t.id] = pick[0]->path;
    else ++out.ambiguous;
  }
  return out;
}

std::vector<DiskFile> scanDir(const std::filesystem::path& dir) {
  namespace fs = std::filesystem;
  std::vector<DiskFile> out;
  std::error_code ec;
  fs::recursive_directory_iterator it(dir, fs::directory_options::skip_permission_denied, ec), end;
  for (; !ec && it != end; it.increment(ec)) {
    std::error_code e2;
    if (!it->is_regular_file(e2) || !isAudio(it->path())) continue;
    const auto size = it->file_size(e2);
    if (e2) continue;
    const auto u8 = it->path().u8string();
    const auto name = it->path().filename().u8string();
    out.push_back({std::string(u8.begin(), u8.end()), std::string(name.begin(), name.end()), static_cast<long long>(size)});
  }
  std::sort(out.begin(), out.end(), [](const DiskFile& a, const DiskFile& b) { return a.path < b.path; });
  return out;
}

}  // namespace ck
