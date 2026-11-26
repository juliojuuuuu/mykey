#include "rekordbox.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <map>
#include <optional>
#include <stdexcept>

#include <pugixml.hpp>

namespace ck {

namespace {
const char* kHex = "0123456789ABCDEF";

std::string join(const std::vector<std::string>& v, const std::string& sep) {
  std::string out;
  for (std::size_t i = 0; i < v.size(); ++i) out += (i ? sep : std::string()) + v[i];
  return out;
}

std::string esc(const std::string& s) {
  std::string o;
  for (char c : s) {
    switch (c) {
      case '&': o += "&amp;"; break;
      case '<': o += "&lt;"; break;
      case '>': o += "&gt;"; break;
      case '"': o += "&quot;"; break;
      case '\'': o += "&apos;"; break;
      default: o += c;
    }
  }
  return o;
}

/** encodeURIComponent : seuls A-Z a-z 0-9 - _ . ! ~ * ' ( ) restent tels quels. */
std::string encodeComponent(const std::string& s) {
  std::string o;
  for (unsigned char c : s) {
    if (std::isalnum(c) || std::string("-_.!~*'()").find(static_cast<char>(c)) != std::string::npos) o += static_cast<char>(c);
    else { o += '%'; o += kHex[c >> 4]; o += kHex[c & 15]; }
  }
  return o;
}

std::string f(double x, int d = 3) { return jsToFixed(x, d); }
long long jsRound(double x) { return static_cast<long long>(std::floor(x + 0.5)); }  // Math.round : demi vers le haut
std::string num(const json& v) { return v.dump(); }                                 // entier ou flottant comme JS

const json* analysisOf(const json& t) {
  return t.contains("analysis") && t["analysis"].is_object() ? &t["analysis"] : nullptr;
}

std::string energyColour(int e) { return e <= 3 ? "0x0000FF" : e <= 5 ? "0x25FDE9" : e <= 7 ? "0xFFA500" : "0xFF0000"; }
std::string energyBucket(int e) { return e <= 3 ? "Calme" : e <= 7 ? "Moyen" : "Chaud"; }

std::string kindOf(const std::string& fmt) {
  if (fmt == "mp3") return "MP3 File";
  if (fmt == "wav") return "WAV File";
  if (fmt == "flac") return "FLAC File";
  if (fmt == "aiff") return "AIFF File";
  if (fmt == "m4a" || fmt == "alac") return "M4A File";
  return "Unknown File";  // le site ecrirait « undefined » ; format jamais produit par l'analyse
}

/** String.replace(chaine, valeur) : seulement la premiere occurrence. */
std::string replaceFirst(std::string s, const std::string& what, const std::string& with) {
  const auto p = s.find(what);
  if (p != std::string::npos) s.replace(p, what.size(), with);
  return s;
}

std::string formatComment(const json& t, const std::string& tpl) {
  const json* a = analysisOf(t);
  std::string s = replaceFirst(tpl, "{camelot}", a ? (*a)["key"].get<std::string>() : "");
  s = replaceFirst(s, "{energy}", a ? num((*a)["energy"]) : "");
  return replaceFirst(s, "{bpm}", a ? std::to_string(jsRound((*a)["bpm"].get<double>())) : "");
}

/** Duree d'un temps (s) a une position, selon les segments de tempo (lib/cues beatDurationAt). */
double beatDurationAt(const json& a, double sec) {
  const auto& segs = a["beatgrid"]["segments"];
  const json* seg = &segs[0];
  for (const auto& s : segs)
    if (s["startSec"].get<double>() <= sec) seg = &s;
  return 60.0 / (*seg)["bpm"].get<double>();
}

std::string marksXml(const json& t) {
  std::vector<std::string> out;
  const json* a = analysisOf(t);
  for (const auto& c : t["cues"]) {
    const bool loop = c["kind"] == "loop";
    const std::string num_ = c["kind"] == "hot" ? num(c["slot"]) : "-1";
    std::string col;
    if (c["kind"] == "hot" && c.contains("color") && c["color"].is_object())
      col = " Red=\"" + num(c["color"]["r"]) + "\" Green=\"" + num(c["color"]["g"]) + "\" Blue=\"" + num(c["color"]["b"]) + "\"";
    std::string end;
    if (loop) {
      const double start = c["startSec"].get<double>();
      const double e = c.contains("endSec") && !c["endSec"].is_null() ? c["endSec"].get<double>() : start + (a ? 8 * beatDurationAt(*a, start) : 4);
      end = " End=\"" + f(e) + "\"";
    }
    out.push_back("      <POSITION_MARK Name=\"" + esc(c["name"].get<std::string>()) + "\" Type=\"" + (loop ? "4" : "0") + "\" Start=\"" +
                  f(c["startSec"].get<double>()) + "\"" + end + " Num=\"" + num_ + "\"" + col + "/>");
  }
  return join(out, "\n");
}

std::string tempoXml(const json& t) {
  const json* a = analysisOf(t);
  if (!a || !(*a).contains("beatgrid") || !(*a)["beatgrid"].is_object()) return "";
  std::vector<std::string> out;
  for (const auto& s : (*a)["beatgrid"]["segments"])
    out.push_back("      <TEMPO Inizio=\"" + f(s["startSec"].get<double>()) + "\" Bpm=\"" + f(s["bpm"].get<double>(), 2) + "\" Metro=\"4/4\" Battito=\"" + num(s["beatInBar"]) + "\"/>");
  return join(out, "\n");
}

std::string trackXml(const json& t, std::size_t id, const std::string& commentTpl) {
  const json* a = analysisOf(t);
  std::vector<std::string> attrs = {
      "TrackID=\"" + std::to_string(id) + "\"",
      "Name=\"" + esc(t["title"].get<std::string>()) + "\"",
      "Artist=\"" + esc(t["artist"].get<std::string>()) + "\"",
      "Genre=\"" + esc(t["genre"].get<std::string>()) + "\"",
      "Kind=\"" + kindOf(t["format"].get<std::string>()) + "\"",
      "Size=\"" + num(t["sizeBytes"]) + "\"",
      "TotalTime=\"" + std::to_string(jsRound(t["durationSec"].get<double>())) + "\"",
      "AverageBpm=\"" + f(a ? (*a)["bpm"].get<double>() : 0, 2) + "\"",
      "SampleRate=\"" + num(t["sampleRate"]) + "\"",
      "Comments=\"" + esc(formatComment(t, commentTpl)) + "\"",
      "Rating=\"" + std::to_string(t["rating"].get<int>() * 51) + "\"",
      "Location=\"" + pathToLocation(t["filePath"].get<std::string>()) + "\"",
      "Tonality=\"" + (a ? (*a)["key"].get<std::string>() : std::string()) + "\"",
  };
  if (a) attrs.push_back("Colour=\"" + energyColour((*a)["energy"].get<int>()) + "\"");
  std::vector<std::string> inner;
  for (const auto& part : {tempoXml(t), marksXml(t)})
    if (!part.empty()) inner.push_back(part);
  return "    <TRACK " + join(attrs, " ") + ">\n" + join(inner, "\n") + "\n    </TRACK>";
}

struct Node {
  std::string name;
  bool leaf = false;
  std::vector<Node> children;
  std::vector<std::string> trackIds;
};

std::string safeName(const std::string& s) {
  std::string o;
  for (char c : s) o += std::string("\\/:*?\"<>|").find(c) != std::string::npos ? '-' : c;
  const auto b = o.find_first_not_of(" \t\r\n");
  if (b == std::string::npos) return "Sans nom";
  const auto e = o.find_last_not_of(" \t\r\n");
  return o.substr(b, e - b + 1);
}

int parseIntPrefix(const std::string& s, bool& ok) {
  std::size_t i = 0;
  while (i < s.size() && std::isdigit(static_cast<unsigned char>(s[i]))) ++i;
  ok = i > 0;
  return ok ? std::stoi(s.substr(0, i)) : 0;
}

std::vector<Node> buildTree(const json& tracks, const json& sets, const json& o) {
  std::vector<Node> roots;
  std::vector<const json*> analysed;
  for (const auto& t : tracks)
    if (analysisOf(t)) analysed.push_back(&t);
  const bool wSet = o.value("set", true), wBpm = o.value("byBpm", true), wKey = o.value("byKey", true), wEnergy = o.value("byEnergy", true);
  const int w = o.value("bpmBucketWidth", 5);
  if (wSet && !sets.empty()) {
    Node n{"SETS", false, {}, {}};
    for (const auto& s : sets) {
      Node c{safeName(s["name"].get<std::string>()), true, {}, {}};
      for (const auto& id : s["trackIds"]) c.trackIds.push_back(id.get<std::string>());
      n.children.push_back(c);
    }
    roots.push_back(n);
  }
  if (wBpm) {
    std::map<long long, std::vector<std::string>> buckets;
    for (const auto* t : analysed) {
      const long long b = static_cast<long long>(std::floor((*analysisOf(*t))["bpm"].get<double>() / w)) * w;
      buckets[b].push_back((*t)["id"].get<std::string>());
    }
    Node n{"BPM", false, {}, {}};
    for (auto& [b, ids] : buckets) n.children.push_back({std::to_string(b) + "-" + std::to_string(b + w), true, {}, ids});
    roots.push_back(n);
  }
  if (wKey) {
    std::vector<std::pair<std::string, std::vector<std::string>>> groups;
    for (const auto* t : analysed) {
      const std::string k = (*analysisOf(*t))["key"].get<std::string>();
      auto it = std::find_if(groups.begin(), groups.end(), [&](const auto& g) { return g.first == k; });
      if (it == groups.end()) groups.push_back({k, {}}), it = groups.end() - 1;
      it->second.push_back((*t)["id"].get<std::string>());
    }
    std::sort(groups.begin(), groups.end(), [](const auto& a, const auto& b) {
      bool oa, ob;
      const int na = parseIntPrefix(a.first, oa), nb = parseIntPrefix(b.first, ob);
      if (oa && ob && na != nb) return na < nb;
      return a.first < b.first;
    });
    Node n{"KEY", false, {}, {}};
    for (auto& g : groups) n.children.push_back({g.first, true, {}, g.second});
    roots.push_back(n);
  }
  if (wEnergy) {
    std::map<std::string, std::vector<std::string>> m;
    for (const auto* t : analysed) m[energyBucket((*analysisOf(*t))["energy"].get<int>())].push_back((*t)["id"].get<std::string>());
    Node n{"ENERGIE", false, {}, {}};
    for (const char* k : {"Chaud", "Moyen", "Calme"})
      if (m.count(k)) n.children.push_back({k, true, {}, m[k]});
    roots.push_back(n);
  }
  return roots;
}

std::string nodeXml(const Node& n, const std::map<std::string, std::size_t>& idOf, const std::string& indent) {
  if (!n.leaf) {
    std::vector<std::string> kids;
    for (const auto& c : n.children) kids.push_back(nodeXml(c, idOf, indent + "  "));
    return indent + "<NODE Type=\"0\" Name=\"" + esc(n.name) + "\" Count=\"" + std::to_string(n.children.size()) + "\">\n" + join(kids, "\n") + "\n" + indent + "</NODE>";
  }
  std::vector<std::string> lines;
  for (const auto& id : n.trackIds) {
    const auto it = idOf.find(id);
    if (it != idOf.end()) lines.push_back(indent + "  <TRACK Key=\"" + std::to_string(it->second) + "\"/>");
  }
  return indent + "<NODE Type=\"1\" Name=\"" + esc(n.name) + "\" KeyType=\"0\" Entries=\"" + std::to_string(lines.size()) + "\">\n" + join(lines, "\n") + "\n" + indent + "</NODE>";
}
}  // namespace

std::string jsToFixed(double x, int digits) {
  const bool neg = x < 0;
  const double ax = neg ? -x : x;
  char buf[512];
  std::snprintf(buf, sizeof buf, "%.60f", ax);
  std::string s = buf;
  const auto dot = s.find('.');
  const std::string frac = s.substr(dot + 1);
  bool tie = frac[static_cast<std::size_t>(digits)] == '5';
  for (std::size_t i = static_cast<std::size_t>(digits) + 1; tie && i < frac.size(); ++i) tie = frac[i] == '0';
  std::string out;
  if (tie) {  // egalite exacte : JS prend le plus grand entier
    std::string digs = s.substr(0, dot) + frac.substr(0, static_cast<std::size_t>(digits));
    int i = static_cast<int>(digs.size()) - 1;
    for (; i >= 0; --i) {
      if (digs[static_cast<std::size_t>(i)] == '9') digs[static_cast<std::size_t>(i)] = '0';
      else { ++digs[static_cast<std::size_t>(i)]; break; }
    }
    if (i < 0) digs.insert(digs.begin(), '1');
    const std::size_t intLen = digs.size() - static_cast<std::size_t>(digits);
    out = digs.substr(0, intLen) + (digits ? "." + digs.substr(intLen) : "");
  } else {
    std::snprintf(buf, sizeof buf, "%.*f", digits, ax);
    out = buf;
  }
  return (neg ? "-" : "") + out;
}

std::string pathToLocation(const std::string& path) {
  std::string unix_ = path;
  std::replace(unix_.begin(), unix_.end(), '\\', '/');
  const std::string body = !unix_.empty() && unix_[0] == '/' ? unix_.substr(1) : unix_;
  std::string out = "file://localhost/";
  std::size_t start = 0;
  for (;;) {
    const auto slash = body.find('/', start);
    std::string seg = encodeComponent(body.substr(start, slash == std::string::npos ? std::string::npos : slash - start));
    if (seg.size() >= 3 && seg.compare(seg.size() - 3, 3, "%3A") == 0) seg.replace(seg.size() - 3, 3, ":");
    out += seg;
    if (slash == std::string::npos) break;
    out += '/';
    start = slash + 1;
  }
  return out;
}

std::string generateRekordboxXml(const json& tracks, const json& sets, const json& options) {
  std::map<std::string, std::size_t> idOf;
  std::size_t i = 0;
  for (const auto& t : tracks) idOf[t["id"].get<std::string>()] = ++i;
  const json playlists = options.contains("playlists") ? options["playlists"] : json::object();
  const std::string tpl = options.value("commentTemplate", std::string("{camelot} | E{energy} | {bpm}"));
  const auto tree = buildTree(tracks, sets, playlists);
  std::vector<std::string> tr, nodes;
  i = 0;
  for (const auto& t : tracks) tr.push_back(trackXml(t, ++i, tpl));
  for (const auto& n : tree) nodes.push_back(nodeXml(n, idOf, "      "));
  return join({"<?xml version=\"1.0\" encoding=\"UTF-8\" ?>", "<DJ_PLAYLISTS Version=\"1.0.0\">",
               "  <PRODUCT Name=\"CrateKey\" Version=\"0.1.0\" Company=\"CrateKey\"/>",
               "  <COLLECTION Entries=\"" + std::to_string(tracks.size()) + "\">", join(tr, "\n"), "  </COLLECTION>", "  <PLAYLISTS>",
               "    <NODE Type=\"0\" Name=\"ROOT\" Count=\"" + std::to_string(tree.size()) + "\">", join(nodes, "\n"), "    </NODE>",
               "  </PLAYLISTS>", "</DJ_PLAYLISTS>", ""}, "\n");
}

namespace {
/** Nombre lu dans un attribut (vide ou absent = defaut) ; entier quand il l'est, comme les nombres JavaScript. */
json numAttr(const pugi::xml_node& n, const char* name, double def) {
  const char* v = n.attribute(name).value();
  double d = def;
  if (*v) {
    try { d = std::stod(v); } catch (...) { d = def; }
  }
  if (std::floor(d) == d && std::fabs(d) < 9e15) return static_cast<long long>(d);
  return d;
}
std::string strAttr(const pugi::xml_node& n, const char* name, const char* def = "") {
  const auto a = n.attribute(name);
  return a ? a.value() : def;
}
json nodeJson(const pugi::xml_node& n) {
  json out = {{"name", strAttr(n, "Name")}, {"type", n.attribute("Type").as_int(0) == 1 ? 1 : 0}, {"children", json::array()}, {"keys", json::array()}};
  for (const auto& c : n.children("NODE")) out["children"].push_back(nodeJson(c));
  for (const auto& k : n.children("TRACK")) out["keys"].push_back(numAttr(k, "Key", 0));
  return out;
}
}  // namespace

std::string locationToPath(const std::string& location) {
  std::string body = location;
  auto stripPrefix = [&body](const std::string& prefix) {
    if (body.size() >= prefix.size()) {
      std::string head = body.substr(0, prefix.size());
      std::transform(head.begin(), head.end(), head.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
      if (head == prefix) body = body.substr(prefix.size());
    }
  };
  stripPrefix("file://localhost/");
  stripPrefix("file:///");
  std::string dec;
  for (std::size_t i = 0; i < body.size(); ++i) {  // decodeURIComponent, sans erreur sur un « % » mal forme
    if (body[i] == '%' && i + 2 < body.size() + 0 && std::isxdigit(static_cast<unsigned char>(body[i + 1])) && std::isxdigit(static_cast<unsigned char>(body[i + 2]))) {
      dec += static_cast<char>(std::stoi(body.substr(i + 1, 2), nullptr, 16));
      i += 2;
    } else dec += body[i];
  }
  const bool drive = dec.size() >= 2 && std::isalpha(static_cast<unsigned char>(dec[0])) && dec[1] == ':';
  return drive ? dec : "/" + dec;
}

json parseRekordboxXml(const std::string& xml) {
  pugi::xml_document doc;
  const auto res = doc.load_buffer(xml.data(), xml.size());
  if (!res) throw std::runtime_error(std::string("XML illisible : ") + res.description());
  const auto root = doc.child("DJ_PLAYLISTS");
  if (!root) throw std::runtime_error("Pas un fichier rekordbox XML (DJ_PLAYLISTS absent)");

  json tracks = json::array();
  for (const auto& t : root.child("COLLECTION").children("TRACK")) {
    json tr = {{"trackId", numAttr(t, "TrackID", 0)}, {"name", strAttr(t, "Name")}, {"artist", strAttr(t, "Artist")}, {"genre", strAttr(t, "Genre")},
               {"kind", strAttr(t, "Kind")}, {"size", numAttr(t, "Size", 0)}, {"totalTime", numAttr(t, "TotalTime", 0)}, {"averageBpm", numAttr(t, "AverageBpm", 0)},
               {"sampleRate", numAttr(t, "SampleRate", 0)}, {"comments", strAttr(t, "Comments")}, {"rating", numAttr(t, "Rating", 0)},
               {"location", strAttr(t, "Location")}, {"tonality", strAttr(t, "Tonality")}, {"colour", strAttr(t, "Colour")},
               {"tempos", json::array()}, {"marks", json::array()}};
    tr["path"] = t.attribute("Location") && *t.attribute("Location").value() ? locationToPath(strAttr(t, "Location")) : "";
    for (const auto& x : t.children("TEMPO"))
      tr["tempos"].push_back({{"inizio", numAttr(x, "Inizio", 0)}, {"bpm", numAttr(x, "Bpm", 0)}, {"metro", strAttr(x, "Metro", "4/4")}, {"battito", numAttr(x, "Battito", 1)}});
    for (const auto& m : t.children("POSITION_MARK")) {
      json mk = {{"name", strAttr(m, "Name")}, {"type", numAttr(m, "Type", 0)}, {"start", numAttr(m, "Start", 0)}, {"num", numAttr(m, "Num", -1)}};
      if (m.attribute("End")) mk["end"] = numAttr(m, "End", 0);
      if (m.attribute("Red")) mk["color"] = {{"r", numAttr(m, "Red", 0)}, {"g", numAttr(m, "Green", 0)}, {"b", numAttr(m, "Blue", 0)}};
      tr["marks"].push_back(mk);
    }
    tracks.push_back(tr);
  }
  const auto rootNode = root.child("PLAYLISTS").child("NODE");
  return {{"version", strAttr(root, "Version")}, {"tracks", tracks}, {"root", rootNode ? nodeJson(rootNode) : json(nullptr)}};
}

}  // namespace ck
