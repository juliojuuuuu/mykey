#include <catch2/catch_test_macros.hpp>
#include <fstream>
#include <httplib.h>
#include <random>

#include "audio_routes.hpp"
#include "server.hpp"

namespace fs = std::filesystem;
using ck::json;

namespace {
std::string pathUtf8(const fs::path& p) {
  const auto u = p.u8string();
  return std::string(u.begin(), u.end());
}

struct Fixture {
  fs::path dir;
  std::unique_ptr<ck::Library> lib;
  std::unique_ptr<ck::Folders> folders;
  ck::Server server{"tok"};
  std::uint16_t port = 0;
  Fixture() {
    dir = fs::temp_directory_path() / ("ck-audio-" + std::to_string(std::random_device{}()));
    fs::create_directories(dir / "dossier" / "sous");
    fs::create_directories(dir / "ailleurs");
    std::ofstream(dir / "dossier" / "a.mp3", std::ios::binary) << "0123456789";  // 10 octets
    std::ofstream(dir / "dossier" / "sous" / u8"été ❤.flac", std::ios::binary) << "abcdef";
    std::ofstream(dir / "dossier" / "note.txt") << "secret";
    std::ofstream(dir / "ailleurs" / "b.wav", std::ios::binary) << "XYZ";
    std::ofstream(dir / "secret.mp3", std::ios::binary) << "SECRET";
    lib = std::make_unique<ck::Library>(dir / "ck.db");
    folders = std::make_unique<ck::Folders>(*lib);
    folders->add(pathUtf8(dir / "dossier"));
    server.addRoutes([this](httplib::Server& h) { ck::registerAudioRoutes(h, *lib, *folders); });
    port = server.start();
  }
  ~Fixture() {
    server.stop();
    std::error_code ec;
    fs::remove_all(dir, ec);
  }
  httplib::Result get(const fs::path& p, httplib::Headers h = {}) {
    httplib::Client c("127.0.0.1", port);
    h.emplace("X-CK-Token", "tok");
    return c.Get("/api/audio?path=" + httplib::encode_query_component(pathUtf8(p)), h);
  }
};
}  // namespace

TEST_CASE("audio_serves_whole_file_and_ranges_for_seeking") {
  Fixture f;
  auto all = f.get(f.dir / "dossier" / "a.mp3");
  REQUIRE(all);
  CHECK(all->status == 200);
  CHECK(all->body == "0123456789");
  CHECK(all->get_header_value("Content-Type") == "audio/mpeg");
  CHECK(all->get_header_value("Accept-Ranges") == "bytes");

  auto mid = f.get(f.dir / "dossier" / "a.mp3", {{"Range", "bytes=2-5"}});
  REQUIRE(mid);
  CHECK(mid->status == 206);
  CHECK(mid->body == "2345");
  CHECK(mid->get_header_value("Content-Range") == "bytes 2-5/10");

  auto tail = f.get(f.dir / "dossier" / "a.mp3", {{"Range", "bytes=7-"}});
  CHECK(tail->status == 206);
  CHECK(tail->body == "789");
  CHECK(tail->get_header_value("Content-Range") == "bytes 7-9/10");
}

TEST_CASE("audio_handles_accents_and_emoji_in_file_names") {
  Fixture f;
  auto r = f.get(f.dir / "dossier" / "sous" / u8"été ❤.flac");
  REQUIRE(r);
  CHECK(r->status == 200);
  CHECK(r->body == "abcdef");
  CHECK(r->get_header_value("Content-Type") == "audio/flac");
}

TEST_CASE("audio_refuses_files_outside_declared_folders_and_non_audio") {
  Fixture f;
  CHECK(f.get(f.dir / "ailleurs" / "b.wav")->status == 403);                        // ni dossier declare, ni dans la bibliotheque
  CHECK(f.get(f.dir / "dossier" / "note.txt")->status == 403);                      // pas un fichier audio
  CHECK(f.get(f.dir / "dossier" / ".." / "secret.mp3")->status == 403);             // « .. » ne sort pas du dossier
  httplib::Client c("127.0.0.1", f.port);
  CHECK(c.Get("/api/audio", httplib::Headers{{"X-CK-Token", "tok"}})->status == 403);  // pas de chemin
  CHECK(f.get(f.dir / "dossier" / "absent.mp3")->status == 404);                    // autorise mais absent
}

TEST_CASE("audio_allows_a_file_that_is_in_the_library_even_outside_the_folders") {
  Fixture f;
  f.lib->apply("library", {{"b", json{{"id", "b"}, {"filePath", pathUtf8(f.dir / "ailleurs" / "b.wav")}}}}, {});
  auto r = f.get(f.dir / "ailleurs" / "b.wav");
  REQUIRE(r);
  CHECK(r->status == 200);
  CHECK(r->body == "XYZ");
  CHECK(r->get_header_value("Content-Type") == "audio/wav");
}
