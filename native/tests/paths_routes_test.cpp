#include <catch2/catch_test_macros.hpp>
#include <chrono>
#include <fstream>
#include <httplib.h>
#include <random>
#include <thread>

#include "data_routes.hpp"
#include "paths_routes.hpp"
#include "server.hpp"

namespace fs = std::filesystem;
using ck::json;

namespace {
struct Fixture {
  fs::path dir;
  std::unique_ptr<ck::Library> lib;
  std::unique_ptr<ck::Folders> folders;
  ck::Jobs jobs;
  ck::Server server{"tok"};
  std::uint16_t port = 0;
  Fixture() {
    dir = fs::temp_directory_path() / ("ck-paths-" + std::to_string(std::random_device{}()));
    fs::create_directories(dir / "musique" / "sous");
    std::ofstream(dir / "musique" / "sous" / "Kbyl.mp3") << "0123456789";  // 10 octets
    std::ofstream(dir / "musique" / "Vrai.mp3") << "abc";
    lib = std::make_unique<ck::Library>(dir / "ck.db");
    folders = std::make_unique<ck::Folders>(*lib);
    server.addRoutes([this](httplib::Server& h) { ck::registerPathRoutes(h, *folders, jobs); });
    port = server.start();
  }
  ~Fixture() {
    server.stop();
    std::error_code ec;
    fs::remove_all(dir, ec);
  }
  httplib::Result post(const std::string& path, const json& body) {
    httplib::Client c("127.0.0.1", port);
    return c.Post(path, httplib::Headers{{"X-CK-Token", "tok"}}, body.dump(), "application/json");
  }
  httplib::Result get(const std::string& path) {
    httplib::Client c("127.0.0.1", port);
    return c.Get(path, httplib::Headers{{"X-CK-Token", "tok"}});
  }
};
}  // namespace

TEST_CASE("paths_check_lists_missing_indices") {
  Fixture f;
  const std::string ok = (f.dir / "musique" / "Vrai.mp3").string();
  auto r = f.post("/api/paths", {{"action", "check"}, {"paths", json::array({ok, "F:\\nulle-part\\x.mp3", ok})}});
  REQUIRE(r);
  CHECK(r->status == 200);
  CHECK(json::parse(r->body)["missing"] == json::array({1}));
  CHECK(f.post("/api/paths", {{"action", "check"}, {"paths", json::array({(f.dir / "musique").string()})}})->body.find("[0]") != std::string::npos);  // un dossier n'est pas un fichier
}

TEST_CASE("paths_find_relinks_and_reports_unknown_dir") {
  Fixture f;
  auto r = f.post("/api/paths", {{"action", "find"}, {"dir", (f.dir / "musique").string()},
                                 {"tracks", json::array({json{{"id", "k"}, {"fileName", "kbyl.MP3"}, {"sizeBytes", 10}}, json{{"id", "x"}, {"fileName", "Absent.mp3"}, {"sizeBytes", 1}}})}});
  REQUIRE(r);
  const auto j = json::parse(r->body);
  CHECK(j["found"]["k"] == (f.dir / "musique" / "sous" / "Kbyl.mp3").string());
  CHECK(j["notFound"] == 1);
  CHECK(j["ambiguous"] == 0);
  auto bad = f.post("/api/paths", {{"action", "find"}, {"dir", (f.dir / "nope").string()}, {"tracks", json::array()}});
  CHECK(bad->status == 400);
  CHECK(json::parse(bad->body)["error"].get<std::string>().find("introuvable") != std::string::npos);
  CHECK(f.post("/api/paths", {{"action", "danse"}})->status == 400);
}

TEST_CASE("scan_is_synchronous_like_the_site_and_async_gives_a_job") {
  Fixture f;
  auto r = f.post("/api/scan", {{"dir", (f.dir / "musique").string()}});
  REQUIRE(r);
  CHECK(json::parse(r->body)["files"].size() == 2);

  auto a = f.post("/api/scan", {{"dir", (f.dir / "musique").string()}, {"async", true}});
  const std::string id = json::parse(a->body)["job"];
  json j;
  for (int i = 0; i < 300; ++i) {
    j = json::parse(f.get("/api/jobs/" + id)->body);
    if (j["state"] != "running") break;
    std::this_thread::sleep_for(std::chrono::milliseconds(10));
  }
  CHECK(j["state"] == "ok");
  CHECK(j["result"]["files"].size() == 2);
  CHECK(f.get("/api/jobs/inconnu")->status == 404);
}

TEST_CASE("folders_routes_add_list_remove") {
  Fixture f;
  const std::string musique = (f.dir / "musique").string();
  CHECK(f.post("/api/folders", {{"path", musique}})->status == 200);
  auto l = json::parse(f.get("/api/folders")->body);
  REQUIRE(l.size() == 1);
  CHECK(l[0]["online"] == true);
  CHECK(f.post("/api/folders", {{"path", (f.dir / "nope").string()}})->status == 400);
  CHECK(f.post("/api/folders/remove", {{"path", musique}})->status == 200);
  CHECK(json::parse(f.get("/api/folders")->body).empty());
}
