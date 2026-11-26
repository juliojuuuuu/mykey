#include <catch2/catch_test_macros.hpp>
#include <filesystem>
#include <fstream>
#include <random>
#include <httplib.h>
#include <nlohmann/json.hpp>
#include "server.hpp"

TEST_CASE("health_route_requires_token") {
  ck::Server server("secret-token");
  const auto port = server.start();
  REQUIRE(port != 0);

  httplib::Client client("127.0.0.1", port);

  auto denied = client.Get("/api/health");
  REQUIRE(denied);
  CHECK(denied->status == 401);

  auto wrong = client.Get("/api/health", httplib::Headers{{"X-CK-Token", "autre"}});
  REQUIRE(wrong);
  CHECK(wrong->status == 401);

  auto ok = client.Get("/api/health", httplib::Headers{{"X-CK-Token", "secret-token"}});
  REQUIRE(ok);
  CHECK(ok->status == 200);
  CHECK(nlohmann::json::parse(ok->body)["ok"] == true);

  server.stop();
}

TEST_CASE("root_page_is_served_with_token_in_query") {
  ck::Server server("secret-token");
  const auto port = server.start();
  REQUIRE(port != 0);
  httplib::Client client("127.0.0.1", port);

  CHECK(client.Get("/")->status == 401);
  auto page = client.Get("/?t=secret-token");
  REQUIRE(page);
  CHECK(page->status == 200);
  CHECK(page->get_header_value("Content-Type").find("text/html") != std::string::npos);
  CHECK(page->body.find("MyKey") != std::string::npos);
  CHECK(page->body.find("répond") != std::string::npos);  // accent bien en UTF-8, pas double-encode
  server.stop();
}

TEST_CASE("token_in_query_sets_a_cookie_that_then_grants_access") {
  ck::Server server("secret-token");
  const auto port = server.start();
  REQUIRE(port != 0);
  httplib::Client client("127.0.0.1", port);

  auto first = client.Get("/api/health?t=secret-token");
  REQUIRE(first);
  CHECK(first->status == 200);
  const auto cookie = first->get_header_value("Set-Cookie");
  CHECK(cookie.find("ck_t=secret-token") != std::string::npos);
  CHECK(cookie.find("HttpOnly") != std::string::npos);
  CHECK(cookie.find("SameSite=Strict") != std::string::npos);

  CHECK(client.Get("/api/health", httplib::Headers{{"Cookie", "ck_t=secret-token"}})->status == 200);
  CHECK(client.Get("/api/health", httplib::Headers{{"Cookie", "autre=1; ck_t=secret-token"}})->status == 200);
  CHECK(client.Get("/api/health", httplib::Headers{{"Cookie", "ck_t=mauvais"}})->status == 401);
  server.stop();
}

TEST_CASE("static_dir_is_served_behind_the_token_with_index_and_accents") {
  namespace fs = std::filesystem;
  const fs::path dir = fs::temp_directory_path() / ("ck-web-" + std::to_string(std::random_device{}()));
  fs::create_directories(dir / "library");
  std::ofstream(dir / "index.html") << "<h1>accueil</h1>";
  std::ofstream(dir / "library" / "index.html") << "<h1>biblio</h1>";
  std::ofstream(dir / "app.js") << "console.log(1)";

  ck::Server server("tok");
  server.serveStatic(dir);
  const auto port = server.start();
  REQUIRE(port != 0);
  httplib::Client client("127.0.0.1", port);
  const httplib::Headers ok{{"Cookie", "ck_t=tok"}};

  CHECK(client.Get("/")->status == 401);                       // le jeton protege aussi les fichiers
  auto home = client.Get("/", ok);
  REQUIRE(home);
  CHECK(home->body == "<h1>accueil</h1>");                    // le fichier du dossier passe avant la page d'essai
  CHECK(client.Get("/library/", ok)->body == "<h1>biblio</h1>");
  CHECK(client.Get("/app.js", ok)->get_header_value("Content-Type").find("javascript") != std::string::npos);
  CHECK(client.Get("/absent.js", ok)->status == 404);
  CHECK(client.Get("/../health_test.cpp", ok)->status != 200);  // pas de sortie du dossier
  server.stop();
  std::error_code ec;
  fs::remove_all(dir, ec);
}

TEST_CASE("auth_me_says_local_mode_so_the_site_skips_the_login_screen") {
  ck::Server server("tok");
  const auto port = server.start();
  REQUIRE(port != 0);
  httplib::Client client("127.0.0.1", port);
  auto r = client.Get("/api/auth/me", httplib::Headers{{"X-CK-Token", "tok"}});
  REQUIRE(r);
  CHECK(r->status == 200);
  CHECK(nlohmann::json::parse(r->body) == nlohmann::json{{"hosted", false}});  // meme reponse que le site en mode local
  server.stop();
}

TEST_CASE("responses_are_never_compressed_even_when_the_browser_asks") {
  // Un navigateur annonce « br, gzip » : compresser 10 Mo de JSON en Brotli prenait ~20 s. En local, aucune compression.
  ck::Server server("tok");
  const auto port = server.start();
  REQUIRE(port != 0);
  httplib::Client client("127.0.0.1", port);
  client.set_decompress(false);
  auto r = client.Get("/api/health", httplib::Headers{{"X-CK-Token", "tok"}, {"Accept-Encoding", "gzip, deflate, br, zstd"}});
  REQUIRE(r);
  CHECK(r->status == 200);
  CHECK_FALSE(r->has_header("Content-Encoding"));
  server.stop();
}
