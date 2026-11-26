#include <catch2/catch_test_macros.hpp>
#include <httplib.h>
#include <random>

#include "data_routes.hpp"
#include "library.hpp"
#include "server.hpp"

namespace fs = std::filesystem;
using ck::json;

namespace {
struct Fixture {
  fs::path dir;
  std::unique_ptr<ck::Library> lib;
  ck::Server server{"tok"};
  std::uint16_t port = 0;
  Fixture() {
    dir = fs::temp_directory_path() / ("ck-routes-" + std::to_string(std::random_device{}()));
    fs::create_directories(dir);
    lib = std::make_unique<ck::Library>(dir / "ck.db");
    server.addRoutes([this](httplib::Server& h) { ck::registerDataRoutes(h, *lib); });
    port = server.start();
  }
  ~Fixture() {
    server.stop();
    lib.reset();
    std::error_code ec;
    fs::remove_all(dir, ec);
  }
  httplib::Headers auth() const { return {{"X-CK-Token", "tok"}}; }
  httplib::Result get(const std::string& p) { httplib::Client c("127.0.0.1", port); return c.Get(p, auth()); }
  httplib::Result send(const char* verb, const std::string& p, const json& body) {
    httplib::Client c("127.0.0.1", port);
    const auto b = body.dump();
    const std::string v = verb;
    if (v == "PUT") return c.Put(p, auth(), b, "application/json");
    return c.Patch(p, auth(), b, "application/json");
  }
};
json tr(const std::string& id) { return json{{"id", id}, {"title", "T" + id}}; }
}  // namespace

TEST_CASE("data_routes_follow_the_site_contract") {
  Fixture f;
  REQUIRE(f.port != 0);

  // valeurs par defaut
  CHECK(json::parse(f.get("/api/data/history")->body) == json::array());
  CHECK(json::parse(f.get("/api/data/settings")->body) == json::object());
  CHECK(f.get("/api/data/inconnu")->status == 404);

  // PATCH par lots puis lecture paginee avec X-Total
  auto r = f.send("PATCH", "/api/data/library", {{"upsert", json::array({tr("a"), tr("b"), tr("c")})}, {"remove", json::array()}});
  REQUIRE(r);
  CHECK(r->status == 200);
  auto page = f.get("/api/data/library?offset=1&limit=1");
  REQUIRE(page);
  CHECK(page->get_header_value("X-Total") == "3");
  CHECK(json::parse(page->body) == json::array({tr("b")}));
  CHECK(json::parse(f.get("/api/data/library")->body).size() == 3);  // sans parametres : tout

  // retirer, id numerique accepte dans remove
  f.send("PATCH", "/api/data/library", {{"remove", json::array({"a"})}});
  CHECK(f.get("/api/data/library")->get_header_value("X-Total") == "2");

  // le cache d'analyse est un objet cle -> analyse
  f.send("PATCH", "/api/data/analysis-cache", {{"upsert", {{"fp1", {{"bpm", 128}}}}}});
  CHECK(json::parse(f.get("/api/data/analysis-cache")->body) == json{{"fp1", {{"bpm", 128}}}});

  // PUT remplace
  CHECK(f.send("PUT", "/api/data/library", json::array({tr("z")}))->status == 200);
  CHECK(json::parse(f.get("/api/data/library")->body) == json::array({tr("z")}));
  CHECK(f.send("PUT", "/api/data/settings", {{"musicRoot", "F:\\music"}})->status == 200);
  CHECK(json::parse(f.get("/api/data/settings")->body)["musicRoot"] == "F:\\music");
}

TEST_CASE("data_routes_reject_bad_requests_and_limits") {
  Fixture f;
  CHECK(f.send("PUT", "/api/data/library", json::object())->status == 400);                         // library = tableau
  CHECK(f.send("PATCH", "/api/data/library", json::array())->status == 400);                         // corps = objet
  CHECK(f.send("PATCH", "/api/data/library", {{"upsert", json::array({json{{"title", "sans id"}}})}})->status == 400);
  CHECK(f.send("PATCH", "/api/data/settings", json::object())->status == 404);                       // PATCH : collections seulement
  json many = json::array();
  for (int i = 0; i < 1001; ++i) many.push_back(tr(std::to_string(i)));
  CHECK(f.send("PATCH", "/api/data/library", {{"upsert", many}})->status == 400);                    // max 1000 ajouts
  CHECK(json::parse(f.get("/api/data/library?limit=999999")->body).size() == 0);                     // limite bornee, pas d'erreur
  httplib::Client c("127.0.0.1", f.port);
  CHECK(c.Get("/api/data/library")->status == 401);                                                  // jeton obligatoire
}

TEST_CASE("reset_deletes_all_data_only_when_the_exact_confirmation_is_sent") {
  Fixture f;
  f.send("PATCH", "/api/data/library", {{"upsert", json::array({tr("a"), tr("b")})}});
  f.send("PATCH", "/api/data/analysis-cache", {{"upsert", {{"fp1", {{"bpm", 128}}}}}});
  f.send("PUT", "/api/data/settings", {{"musicRoot", "F:/music"}});
  f.send("PUT", "/api/data/history", json::array({json{{"setId", "s"}}}));
  f.lib->apply("sets", {{"s1", json{{"id", "s1"}}}}, {});
  f.lib->setDoc("folders", json::array({"F:/music"}));

  httplib::Client c("127.0.0.1", f.port);
  auto post = [&](const std::string& body) { return c.Post("/api/reset", f.auth(), body, "application/json"); };

  CHECK(post("{}")->status == 400);                          // pas de confirmation
  CHECK(post("{\"confirm\":\"oui\"}")->status == 400);       // mauvaise confirmation
  CHECK(post("pas du json")->status == 400);
  CHECK(f.lib->count("library") == 2);                       // rien n'a bougé

  auto ok = post("{\"confirm\":\"SUPPRIMER\"}");
  REQUIRE(ok);
  CHECK(ok->status == 200);
  CHECK(f.lib->count("library") == 0);
  CHECK(f.lib->count("analysis-cache") == 0);
  CHECK(f.lib->count("sets") == 0);
  CHECK(f.lib->doc("settings") == json::object());
  CHECK(f.lib->doc("history") == json::array());
  CHECK(f.lib->doc("folders") == json::array());
  httplib::Client anon("127.0.0.1", f.port);
  CHECK(anon.Post("/api/reset", "{\"confirm\":\"SUPPRIMER\"}", "application/json")->status == 401);  // jeton obligatoire
}
