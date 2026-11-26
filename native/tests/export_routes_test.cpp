#include <catch2/catch_test_macros.hpp>
#include <chrono>
#include <fstream>
#include <httplib.h>
#include <random>
#include <sstream>
#include <thread>

#include "export_routes.hpp"
#include "server.hpp"

namespace fs = std::filesystem;
using ck::json;

namespace {
json analysis() {
  return json{{"bpm", 128}, {"key", "8A"}, {"energy", 6}, {"beatgrid", {{"segments", json::array({json{{"startSec", 0}, {"bpm", 128}, {"beatInBar", 1}}})}}}};
}
json track(const std::string& id, const std::string& path, bool analysed = true) {
  json t = {{"id", id}, {"filePath", path}, {"fileName", "n.mp3"}, {"format", "mp3"}, {"sampleRate", 44100}, {"durationSec", 200}, {"sizeBytes", 5},
            {"title", "T" + id}, {"artist", "A"}, {"genre", "G"}, {"rating", 0}, {"cues", json::array()}};
  if (analysed) t["analysis"] = analysis();
  return t;
}

struct Fixture {
  fs::path dir;
  std::unique_ptr<ck::Library> lib;
  ck::Jobs jobs;
  ck::Server server{"tok"};
  std::uint16_t port = 0;
  Fixture() {
    dir = fs::temp_directory_path() / ("ck-exp-" + std::to_string(std::random_device{}()));
    fs::create_directories(dir / "musique");
    for (const char* n : {"a.mp3", "b.mp3"}) std::ofstream(dir / "musique" / n) << "x";
    lib = std::make_unique<ck::Library>(dir / "ck.db");
    server.addRoutes([this](httplib::Server& h) { ck::registerExportRoutes(h, *lib, jobs, dir / "exports"); });
    port = server.start();
  }
  ~Fixture() {
    server.stop();
    std::error_code ec;
    fs::remove_all(dir, ec);
  }
  std::string file(const char* n) const { return (dir / "musique" / n).string(); }
  void put(const json& t) { lib->apply("library", {{t["id"].get<std::string>(), t}}, {}); }
  /** Lance l'export et attend la fin ; renvoie l'etat final de la tache. */
  json run(const json& body) {
    httplib::Client c("127.0.0.1", port);
    auto r = c.Post("/api/export/rekordbox", httplib::Headers{{"X-CK-Token", "tok"}}, body.dump(), "application/json");
    REQUIRE(r);
    REQUIRE(r->status == 200);
    const std::string id = json::parse(r->body)["job"];
    json j;
    for (int i = 0; i < 600; ++i) {
      j = jobs.get(id);
      if (j["state"] != "running") break;
      std::this_thread::sleep_for(std::chrono::milliseconds(20));
    }
    return j;
  }
  std::string read(const fs::path& p) {
    std::ifstream in(p, std::ios::binary);
    std::stringstream ss;
    ss << in.rdbuf();
    return ss.str();
  }
};
}  // namespace

TEST_CASE("export_writes_xml_for_analysed_tracks_and_reports_a_clear_result") {
  Fixture f;
  f.put(track("a", f.file("a.mp3")));
  f.put(track("b", f.file("b.mp3")));
  f.put(track("c", f.file("a.mp3"), false));  // non analyse : pas exporte
  const auto out = (f.dir / "sortie" / "rekordbox.xml").string();
  const json j = f.run({{"outputPath", out}});
  REQUIRE(j["state"] == "ok");
  CHECK(j["result"]["tracks"] == 2);
  CHECK(j["result"]["skipped"] == 0);
  CHECK(j["result"]["path"] == out);
  const auto xml = f.read(out);
  CHECK(xml.find("<COLLECTION Entries=\"2\">") != std::string::npos);
  CHECK(xml.find("Name=\"Tc\"") == std::string::npos);
  CHECK(j["done"] == j["total"]);  // la barre va au bout
}

TEST_CASE("export_is_blocked_by_missing_files_and_nothing_is_written") {
  Fixture f;
  f.put(track("a", f.file("a.mp3")));
  f.put(track("x", f.file("disparu.mp3")));
  const auto out = (f.dir / "rekordbox.xml").string();
  const json j = f.run({{"outputPath", out}});
  CHECK(j["state"] == "failed");
  CHECK(j["result"]["missing"] == json::array({"x"}));
  CHECK(j["lines"].back().get<std::string>().find("Rekordbox les refuserait") != std::string::npos);
  CHECK(j["lines"].dump().find("introuvable") != std::string::npos);
  CHECK_FALSE(fs::exists(out));
}

TEST_CASE("export_skip_missing_ignores_them_and_counts_them") {
  Fixture f;
  f.put(track("a", f.file("a.mp3")));
  f.put(track("x", f.file("disparu.mp3")));
  const auto out = (f.dir / "rekordbox.xml").string();
  const json j = f.run({{"outputPath", out}, {"skipMissing", true}});
  REQUIRE(j["state"] == "ok");
  CHECK(j["result"]["tracks"] == 1);
  CHECK(j["result"]["skipped"] == 1);
  CHECK(f.read(out).find("Name=\"Tx\"") == std::string::npos);
}

TEST_CASE("export_completes_relative_paths_with_music_root_or_blocks") {
  Fixture f;
  f.put(track("a", "a.mp3"));  // relatif
  const auto out = (f.dir / "rekordbox.xml").string();
  const json blocked = f.run({{"outputPath", out}});
  CHECK(blocked["state"] == "failed");
  CHECK(blocked["lines"].dump().find("sans chemin complet") != std::string::npos);
  CHECK_FALSE(fs::exists(out));

  const json ok = f.run({{"outputPath", out}, {"musicRoot", (f.dir / "musique").string() + "\\"}});  // antislash final ignore
  REQUIRE(ok["state"] == "ok");
  CHECK(f.read(out).find("/musique/a.mp3") != std::string::npos);
}

TEST_CASE("export_scope_and_default_output_path") {
  Fixture f;
  f.put(track("a", f.file("a.mp3")));
  f.put(track("b", f.file("b.mp3")));
  const json j = f.run({{"trackIds", json::array({"b"})}, {"sets", json::array({json{{"name", "S"}, {"trackIds", json::array({"b"})}}})}});
  REQUIRE(j["state"] == "ok");
  CHECK(j["result"]["tracks"] == 1);
  CHECK(fs::path(j["result"]["path"].get<std::string>()) == f.dir / "exports" / "rekordbox.xml");
  const auto xml = f.read(f.dir / "exports" / "rekordbox.xml");
  CHECK(xml.find("Name=\"S\"") != std::string::npos);
}

TEST_CASE("export_text_writes_only_xml_and_m3u8_under_a_safe_name") {
  Fixture f;
  httplib::Client c("127.0.0.1", f.port);
  const httplib::Headers h{{"X-CK-Token", "tok"}};
  auto post = [&](const json& b) { return c.Post("/api/export", h, b.dump(), "application/json"); };

  auto ok = post({{"name", "liste.m3u8"}, {"content", "#EXTM3U\n"}});
  REQUIRE(ok);
  CHECK(ok->status == 200);
  const auto path = fs::path(json::parse(ok->body)["path"].get<std::string>());
  CHECK(path == f.dir / "exports" / "liste.m3u8");
  CHECK(f.read(path) == "#EXTM3U\n");

  const auto out = (f.dir / "choisi" / "x.xml").string();
  CHECK(post({{"name", "x.xml"}, {"content", "<a/>"}, {"outputPath", out}})->status == 200);
  CHECK(f.read(out) == "<a/>");

  CHECK(post({{"name", "malin.exe"}, {"content", "MZ"}})->status == 400);                                   // extension refusee
  CHECK(post({{"name", "x.xml"}, {"content", "x"}, {"outputPath", (f.dir / "evil.bat").string()}})->status == 400);
  CHECK(post({{"name", "x.xml"}})->status == 400);                                                           // pas de contenu
  const auto sneaky = post({{"name", "..\\..\\evade.xml"}, {"content", "x"}});                                // le nom est reduit au nom de fichier
  REQUIRE(sneaky);
  CHECK(fs::path(json::parse(sneaky->body)["path"].get<std::string>()).parent_path() == f.dir / "exports");
}
