#include <catch2/catch_test_macros.hpp>
#include <fstream>
#include <httplib.h>
#include <random>

#include "server.hpp"
#include "sets_routes.hpp"

namespace fs = std::filesystem;
using ck::json;

namespace {
struct Fixture {
  fs::path dir;
  std::unique_ptr<ck::Library> lib;
  ck::Server server{"tok"};
  std::uint16_t port = 0;
  Fixture() {
    dir = fs::temp_directory_path() / ("ck-sets-" + std::to_string(std::random_device{}()));
    fs::create_directories(dir);
    lib = std::make_unique<ck::Library>(dir / "ck.db");
    server.addRoutes([this](httplib::Server& h) { ck::registerSetsRoutes(h, *lib); });
    port = server.start();
  }
  ~Fixture() {
    server.stop();
    lib.reset();
    std::error_code ec;
    fs::remove_all(dir, ec);
  }
  httplib::Headers auth() const { return {{"X-CK-Token", "tok"}}; }
};
}  // namespace

TEST_CASE("sets_put_get_delete_follow_the_site_contract") {
  Fixture f;
  httplib::Client c("127.0.0.1", f.port);
  CHECK(json::parse(c.Get("/api/sets", f.auth())->body) == json::array());

  const json s1 = {{"id", "s1"}, {"name", "Soirée"}, {"trackIds", json::array({"a", "b"})}, {"transitions", json::array()}};
  const json s2 = {{"id", "s2"}, {"name", "Autre"}, {"trackIds", json::array()}};
  CHECK(c.Put("/api/sets", f.auth(), s1.dump(), "application/json")->status == 200);
  CHECK(c.Put("/api/sets", f.auth(), s2.dump(), "application/json")->status == 200);
  CHECK(json::parse(c.Get("/api/sets", f.auth())->body) == json::array({s1, s2}));   // aucun champ perdu, ordre d'ajout

  json s1b = s1;
  s1b["name"] = "Renommé";
  c.Put("/api/sets", f.auth(), s1b.dump(), "application/json");
  const auto all = json::parse(c.Get("/api/sets", f.auth())->body);
  REQUIRE(all.size() == 2);                                                           // remplace, pas de doublon
  CHECK(all[0]["name"] == "Renommé");

  CHECK(c.Delete("/api/sets?id=s2", f.auth())->status == 200);
  CHECK(json::parse(c.Get("/api/sets", f.auth())->body).size() == 1);
  CHECK(c.Delete("/api/sets?id=inconnu", f.auth())->status == 200);                  // idempotent, comme le site
}

TEST_CASE("sets_reject_bad_requests") {
  Fixture f;
  httplib::Client c("127.0.0.1", f.port);
  CHECK(c.Put("/api/sets", f.auth(), "{\"name\":\"sans id\"}", "application/json")->status == 400);
  CHECK(c.Put("/api/sets", f.auth(), "[1,2]", "application/json")->status == 400);
  CHECK(c.Put("/api/sets", f.auth(), "pas du json", "application/json")->status == 400);
  CHECK(c.Delete("/api/sets", f.auth())->status == 400);                              // id obligatoire
  CHECK(c.Get("/api/sets")->status == 401);                                           // jeton obligatoire
}

TEST_CASE("import_lots_also_brings_the_sets_of_the_site") {
  const fs::path d = fs::temp_directory_path() / ("ck-setimp-" + std::to_string(std::random_device{}()));
  fs::create_directories(d / "sets");
  std::ofstream(d / "sets" / "rb-set-1.json") << json{{"id", "rb-set-1"}, {"name", "Un"}, {"trackIds", json::array({"x"})}}.dump();
  std::ofstream(d / "sets" / "autre.json") << json{{"id", "s-2"}, {"name", "Deux"}}.dump();
  std::ofstream(d / "sets" / "note.txt") << "pas un set";
  ck::Library lib(d / "ck.db");
  lib.importLots(d);
  lib.importLots(d);  // rejouable
  CHECK(lib.count("sets") == 2);
  const auto page = lib.page("sets", 0, 10);
  CHECK(page[0].v["name"] == "Deux");  // ordre des noms de fichier (autre.json avant rb-set-1.json), comme le site
  std::error_code ec;
  fs::remove_all(d, ec);
}
