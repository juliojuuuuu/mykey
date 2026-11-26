#include <catch2/catch_test_macros.hpp>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <sstream>

#include "rekordbox.hpp"

#ifndef CK_GOLDEN_DIR
#error "CK_GOLDEN_DIR doit etre defini par CMake"
#endif

namespace {
std::string slurp(const std::string& file) {
  std::ifstream in(std::string(CK_GOLDEN_DIR) + "/" + file, std::ios::binary);
  REQUIRE(in.good());
  std::stringstream ss;
  ss << in.rdbuf();
  return ss.str();
}
}  // namespace

// Les fichiers attendus sont produits par le code du SITE (scripts/make-golden-export.mts) : le natif doit les reproduire octet pour octet.
TEST_CASE("xml_is_byte_for_byte_the_one_of_the_site") {
  const auto input = ck::json::parse(slurp("export-input.json"));
  for (const auto& c : input["cases"]) {
    INFO("cas : " << c["name"].get<std::string>());
    CHECK(ck::generateRekordboxXml(input["tracks"], input["sets"], c["options"]) == slurp(c["expected"].get<std::string>()));
  }
}

TEST_CASE("js_to_fixed_rounds_exact_ties_up_like_javascript") {
  CHECK(ck::jsToFixed(128.125, 2) == "128.13");  // printf donnerait 128.12
  CHECK(ck::jsToFixed(0.0625, 3) == "0.063");
  CHECK(ck::jsToFixed(2.5, 0) == "3");
  CHECK(ck::jsToFixed(1.005, 2) == "1.00");      // pas une egalite exacte : 1.005 vaut en fait 1.00499999...
  CHECK(ck::jsToFixed(0, 3) == "0.000");
  CHECK(ck::jsToFixed(9.9996, 3) == "10.000");
  CHECK(ck::jsToFixed(-0.0625, 3) == "-0.063");
}

TEST_CASE("path_to_location_encodes_like_encode_uri_component") {
  CHECK(ck::pathToLocation("F:\\music\\a b\\\xC3\xA9t\xC3\xA9.mp3") == "file://localhost/F:/music/a%20b/%C3%A9t%C3%A9.mp3");
  CHECK(ck::pathToLocation("/Users/dj/x&y.mp3") == "file://localhost/Users/dj/x%26y.mp3");
  CHECK(ck::pathToLocation("D:/L'a (1)!.mp3") == "file://localhost/D:/L'a%20(1)!.mp3");
}

// ───── Lecture d'un rekordbox.xml ─────
TEST_CASE("parse_reads_what_generate_wrote") {
  const auto lib = ck::parseRekordboxXml(slurp("export-expected-default.xml"));
  CHECK(lib["version"] == "1.0.0");
  REQUIRE(lib["tracks"].size() == 6);

  const auto& t1 = lib["tracks"][0];
  CHECK(t1["trackId"] == 1);
  CHECK(t1["name"] == "\xC3\x87" "a m'a \xC2\xAB" "tu\xC3\xA9\xC2\xBB & plus");   // &apos; et &amp; decodes
  CHECK(t1["artist"] == "Dj Zo\xC3\xA9, No\xC3\xABl");
  CHECK(t1["kind"] == "FLAC File");
  CHECK(t1["size"] == 31457280);
  CHECK(t1["totalTime"] == 405);
  CHECK(t1["averageBpm"] == 174.5);
  CHECK(t1["rating"] == 204);
  CHECK(t1["tonality"] == "8A");
  CHECK(t1["colour"] == "0xFF0000");
  CHECK(t1["path"] == "F:/music/Tribe & Co/L'\xC3\xA9t\xC3\xA9 \xE2\x9D\xA4 \"live\" <v2>.flac");  // location decodee

  REQUIRE(t1["tempos"].size() == 2);
  CHECK(t1["tempos"][1] == ck::json{{"inizio", 120.5}, {"bpm", 170.0}, {"metro", "4/4"}, {"battito", 1}});
  REQUIRE(t1["marks"].size() == 5);
  CHECK(t1["marks"][0]["color"] == ck::json{{"r", 40}, {"g", 120}, {"b", 255}});
  CHECK(t1["marks"][0]["num"] == 0);
  CHECK_FALSE(t1["marks"][1].contains("color"));        // hot cue sans couleur
  CHECK(t1["marks"][2]["num"] == -1);                   // memory cue
  CHECK(t1["marks"][3]["type"] == 4);
  CHECK(t1["marks"][3]["end"] == 45.5);

  CHECK(lib["tracks"][1]["path"] == "/Users/dj/Musique/a b.mp3");  // chemin Unix : le « / » initial est remis
  CHECK(lib["tracks"][1]["tempos"].empty());

  const auto& root = lib["root"];
  CHECK(root["name"] == "ROOT");
  REQUIRE(root["children"].size() == 4);                 // SETS, BPM, KEY, ENERGIE
  CHECK(root["children"][0]["name"] == "SETS");
  const auto& set1 = root["children"][0]["children"][0];
  CHECK(set1["type"] == 1);
  CHECK(set1["keys"] == ck::json::array({3, 1, 5}));     // « absent » n'a pas de cle
  CHECK(root["children"][1]["name"] == "BPM");
}

TEST_CASE("parse_reads_the_real_sample_file_of_the_site") {
  const auto lib = ck::parseRekordboxXml(slurp("../../../sample/rekordbox.xml"));
  CHECK(lib["tracks"].size() == 10);
  CHECK(lib["tracks"][0]["path"] == "D:/Dev/CrateKey/music test/- FonD-[aNt AuX EpiN]-aRDs.mp3");
  CHECK_FALSE(lib["root"].is_null());
}

TEST_CASE("parse_rejects_non_rekordbox_and_broken_xml") {
  try {
    ck::parseRekordboxXml("<a><b/></a>");
    FAIL("une erreur etait attendue");
  } catch (const std::runtime_error& e) {
    CHECK(std::string(e.what()) == "Pas un fichier rekordbox XML (DJ_PLAYLISTS absent)");
  }
  CHECK_THROWS_AS(ck::parseRekordboxXml("<DJ_PLAYLISTS><COLLECTION>"), std::runtime_error);
  CHECK_THROWS_AS(ck::parseRekordboxXml(""), std::runtime_error);
  const auto empty = ck::parseRekordboxXml("<DJ_PLAYLISTS Version=\"1\"/>");
  CHECK(empty["tracks"].empty());
  CHECK(empty["root"].is_null());
}

TEST_CASE("location_to_path_decodes_both_prefixes") {
  CHECK(ck::locationToPath("file://localhost/C:/a%20b/%C3%A9.mp3") == "C:/a b/\xC3\xA9.mp3");
  CHECK(ck::locationToPath("file:///D:/x.mp3") == "D:/x.mp3");
  CHECK(ck::locationToPath("file://localhost/Users/dj/x.mp3") == "/Users/dj/x.mp3");
}

// Facultatif : CK_REAL_XML=<fichier> pour relire un vrai export (1 000+ morceaux). Sans la variable, le test ne fait rien.
TEST_CASE("parse_a_real_export_when_provided") {
  const char* file = std::getenv("CK_REAL_XML");
  if (!file) { SUCCEED("CK_REAL_XML absent : ignore"); return; }
  std::ifstream in(file, std::ios::binary);
  REQUIRE(in.good());
  std::stringstream ss;
  ss << in.rdbuf();
  const auto lib = ck::parseRekordboxXml(ss.str());
  const auto n = lib["tracks"].size();
  INFO("morceaux lus : " << n);
  CHECK(n > 0);
  std::size_t withPath = 0, withGrid = 0, marks = 0;
  for (const auto& t : lib["tracks"]) {
    const auto p = t["path"].get<std::string>();
    if (p.size() > 3 && p[1] == ':') ++withPath;
    if (!t["tempos"].empty()) ++withGrid;
    marks += t["marks"].size();
  }
  std::cout << "[reel] morceaux " << n << ", chemins complets " << withPath << ", avec grille " << withGrid << ", reperes " << marks << "\n";
  CHECK(withPath == n);
  CHECK_FALSE(lib["root"].is_null());
}
