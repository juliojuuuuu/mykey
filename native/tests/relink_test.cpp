#include <catch2/catch_test_macros.hpp>
#include <fstream>
#include <random>

#include "relink.hpp"

namespace fs = std::filesystem;

// Port de tests/relink.test.ts : memes fichiers, memes attentes.
TEST_CASE("relink_plan_picks_by_size_ignores_case_flags_missing_and_ambiguous") {
  const std::vector<ck::DiskFile> files = {
      {"F:\\music\\A\\Kbyl.mp3", "Kbyl.mp3", 10}, {"F:\\music\\B\\kbyl.MP3", "kbyl.MP3", 99}, {"F:\\music\\C\\Solo.mp3", "Solo.mp3", 5},
      {"F:\\music\\D\\Twin.mp3", "Twin.mp3", 7},   {"F:\\music\\E\\Twin.mp3", "Twin.mp3", 7},
  };
  const auto r = ck::relinkPlan({{"k", "Kbyl.mp3", 99}, {"s", "solo.mp3", 123}, {"t", "Twin.mp3", 7}, {"x", "Absent.mp3", 1}}, files);
  REQUIRE(r.found.size() == 2);
  CHECK(r.found.at("k") == "F:\\music\\B\\kbyl.MP3");
  CHECK(r.found.at("s") == "F:\\music\\C\\Solo.mp3");  // taille differente mais un seul candidat
  CHECK(r.ambiguous == 1);
  CHECK(r.notFound == 1);
}

TEST_CASE("relink_matches_composed_and_decomposed_accents") {
  // « allo\u0308.mp3 » (o + trema separe) doit retrouver « all\u00f6.mp3 » (o trema compose)
  const std::vector<ck::DiskFile> files = {{"F:\\m\\all\xC3\xB6.mp3", "all\xC3\xB6.mp3", 3}};
  const auto r = ck::relinkPlan({{"a", "allo\xCC\x88.mp3", 3}}, files);
  CHECK(r.found.size() == 1);
  CHECK(ck::foldName("ALLO\xCC\x88") == ck::foldName("all\xC3\xB6"));
  CHECK(ck::foldName("\xC3\x89t\xC3\xA9") == "\xC3\xA9t\xC3\xA9");  // majuscule accentuee -> minuscule
}

TEST_CASE("scan_dir_lists_audio_only_sorted_and_survives_emoji_folders") {
  const fs::path d = fs::temp_directory_path() / ("ck-scan-" + std::to_string(std::random_device{}()));
  fs::create_directories(d / u8"a l\u2019ancienne !!\U0001F3AC");
  fs::create_directories(d / "b");
  std::ofstream(d / "b" / "z.MP3") << "12345";
  std::ofstream(d / u8"a l\u2019ancienne !!\U0001F3AC" / "a.flac") << "12";
  std::ofstream(d / "b" / "note.txt") << "x";
  std::ofstream(d / "b" / "y.aiff") << "1";
  const auto files = ck::scanDir(d);
  REQUIRE(files.size() == 3);
  CHECK(files[0].name == "a.flac");  // tri par chemin
  CHECK(files[0].size == 2);
  CHECK(files[2].name == "z.MP3");
  CHECK(files[0].path.find("\xF0\x9F\x8E\xAC") != std::string::npos);  // emoji conserve en UTF-8
  std::error_code ec;
  fs::remove_all(d, ec);
}
