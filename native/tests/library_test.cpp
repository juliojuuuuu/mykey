#include <catch2/catch_test_macros.hpp>
#include <fstream>
#include <random>

#include "library.hpp"

namespace fs = std::filesystem;
using ck::Entry;
using ck::json;

namespace {
struct TempDir {
  fs::path path;
  TempDir() {
    path = fs::temp_directory_path() / ("ck-test-" + std::to_string(std::random_device{}()));
    fs::create_directories(path);
  }
  ~TempDir() { std::error_code ec; fs::remove_all(path, ec); }
};

json track(const std::string& id, const std::string& title) {
  return json{{"id", id}, {"title", title}, {"filePath", "F:\\music\\" + title + ".mp3"}, {"extra", {{"a", 1}, {"b", json::array({1, 2})}}}};
}
}  // namespace

TEST_CASE("upsert_then_page_returns_same_json") {
  TempDir d;
  ck::Library lib(d.path / "ck.db");
  const json t1 = track("a-1", "Premier"), t2 = track("b-2", "Deuxi\u00e8me \xF0\x9F\x8E\xAC");
  lib.apply("library", {{"a-1", t1}, {"b-2", t2}}, {});
  REQUIRE(lib.count("library") == 2);
  auto p = lib.page("library", 0, 10);
  REQUIRE(p.size() == 2);
  CHECK(p[0].v == t1);  // aucun champ perdu, ordre d'insertion
  CHECK(p[1].v == t2);
  // remplacer garde la place
  json t1b = t1;
  t1b["title"] = "Modifie";
  lib.apply("library", {{"a-1", t1b}}, {});
  CHECK(lib.count("library") == 2);
  CHECK(lib.page("library", 0, 1)[0].v["title"] == "Modifie");
  CHECK(lib.page("library", 1, 5).size() == 1);  // offset
}

TEST_CASE("remove_deletes") {
  TempDir d;
  ck::Library lib(d.path / "ck.db");
  lib.apply("library", {{"a", track("a", "A")}, {"b", track("b", "B")}}, {});
  lib.apply("library", {}, {"a", "inconnu"});
  REQUIRE(lib.count("library") == 1);
  CHECK(lib.page("library", 0, 10)[0].k == "b");
}

TEST_CASE("reject_track_without_id") {
  CHECK_THROWS_AS(ck::Library::entriesFromBody("library", json::array({json{{"title", "sans id"}}})), std::invalid_argument);
  CHECK_THROWS_AS(ck::Library::entriesFromBody("library", json::object()), std::invalid_argument);
  CHECK_THROWS_AS(ck::Library::entriesFromBody("analysis-cache", json::array()), std::invalid_argument);
  auto ok = ck::Library::entriesFromBody("library", json::array({json{{"id", 7}, {"title", "numerique"}}}));
  REQUIRE(ok.size() == 1);
  CHECK(ok[0].k == "7");  // un id numerique devient une cle texte
  auto cache = ck::Library::entriesFromBody("analysis-cache", json{{"fp1", json{{"bpm", 128}}}});
  CHECK(cache[0].k == "fp1");
}

TEST_CASE("documents_have_defaults_and_persist") {
  TempDir d;
  {
    ck::Library lib(d.path / "ck.db");
    CHECK(lib.doc("history") == json::array());
    CHECK(lib.doc("settings") == json::object());
    lib.setDoc("settings", json{{"musicRoot", "F:\\music"}});
  }
  ck::Library again(d.path / "ck.db");
  CHECK(again.doc("settings")["musicRoot"] == "F:\\music");
}

TEST_CASE("import_lots_keeps_every_track") {
  TempDir d;
  fs::create_directories(d.path / "library");
  int n = 0;
  for (int lot = 1; lot <= 3; ++lot) {
    json entries = json::array();
    for (int i = 0; i < 5; ++i, ++n) entries.push_back({{"k", "id" + std::to_string(n)}, {"v", track("id" + std::to_string(n), "T" + std::to_string(n))}});
    std::ofstream(d.path / "library" / ("lot-0000000000000" + std::to_string(lot) + "-000001.json")) << json{{"entries", entries}}.dump();
  }
  std::ofstream(d.path / "library" / "index.json") << "{}";  // pas un lot : ignore
  ck::Library lib(d.path / "ck.db");
  CHECK(lib.importLots(d.path) == 15);
  CHECK(lib.count("library") == 15);
  CHECK(lib.importLots(d.path) == 15);  // rejouable
  CHECK(lib.count("library") == 15);
  CHECK(lib.page("library", 0, 1)[0].k == "id0");
}

TEST_CASE("file_paths_are_read_without_parsing_each_track") {
  TempDir d;
  ck::Library lib(d.path / "ck.db");
  lib.apply("library", {{"a", track("a", "A")}, {"b", json{{"id", "b"}}}}, {});  // b n'a pas de filePath
  const auto paths = lib.filePaths();
  REQUIRE(paths.size() == 1);
  CHECK(paths[0] == "F:\\music\\A.mp3");
}

TEST_CASE("clear_all_gives_the_disk_space_back") {
  TempDir d;
  const auto file = d.path / "ck.db";
  {
    ck::Library lib(file);
    std::vector<Entry> big;
    for (int i = 0; i < 1500; ++i) big.push_back({"id" + std::to_string(i), json{{"id", "id" + std::to_string(i)}, {"blob", std::string(4000, 'x')}}});
    lib.apply("library", big, {});
    lib.setDoc("settings", json{{"a", 1}});
    REQUIRE(fs::file_size(file) > 3'000'000);  // la base est bien grosse avant
    lib.clearAll();
    CHECK(lib.count("library") == 0);
    CHECK(lib.doc("settings") == json::object());
  }
  CHECK(fs::file_size(file) < 200'000);        // et la place est rendue (pas seulement les lignes effacees)
}
