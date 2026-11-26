#include <catch2/catch_test_macros.hpp>
#include <chrono>
#include <condition_variable>
#include <random>
#include <thread>

#include "folders.hpp"
#include "jobs.hpp"

namespace fs = std::filesystem;
using ck::json;

namespace {
fs::path tmp(const std::string& tag) {
  const fs::path p = fs::temp_directory_path() / ("ck-" + tag + "-" + std::to_string(std::random_device{}()));
  fs::create_directories(p);
  return p;
}
}  // namespace

TEST_CASE("folder_goes_offline_and_back_without_deleting_tracks") {
  const fs::path root = tmp("fold"), disk = root / "disque";
  fs::create_directories(disk / "set");
  ck::Library lib(root / "ck.db");
  lib.apply("library", {{"a", json{{"id", "a"}, {"filePath", (disk / "set" / "a.mp3").string()}}},
                        {"b", json{{"id", "b"}, {"filePath", (disk / "SET" / "b.mp3").string()}}},  // casse differente : meme dossier
                        {"c", json{{"id", "c"}, {"filePath", "E:\\ailleurs\\c.mp3"}}}}, {});
  ck::Folders folders(lib);
  folders.add(disk.string() + "\\");  // antislash final ignore
  folders.add(disk.string());         // doublon ignore
  auto l = folders.list();
  REQUIRE(l.size() == 1);
  CHECK(l[0].online);
  CHECK(l[0].tracks == 2);

  fs::rename(disk, root / "debranche");  // le disque est debranche
  l = folders.list();
  REQUIRE(l.size() == 1);
  CHECK_FALSE(l[0].online);
  CHECK(l[0].tracks == 2);            // grises, pas supprimes
  CHECK(lib.count("library") == 3);   // aucune suppression

  fs::rename(root / "debranche", disk);  // rebranche
  CHECK(folders.list()[0].online);

  CHECK_THROWS_AS(folders.add((root / "n-existe-pas").string()), std::invalid_argument);
  folders.remove(disk.string());
  CHECK(folders.list().empty());
  std::error_code ec;
  fs::remove_all(root, ec);
}

TEST_CASE("job_reports_progress_then_result") {
  ck::Jobs jobs;
  std::mutex m;
  std::condition_variable cv;
  bool release = false, started = false;
  const auto id = jobs.start([&](ck::JobCtx& c) {
    c.progress(3, 10);
    c.line("en cours");
    { std::lock_guard<std::mutex> g(m); started = true; }
    cv.notify_all();
    std::unique_lock<std::mutex> g(m);
    cv.wait(g, [&] { return release; });
    c.progress(10, 10);
    c.result(json{{"n", 10}});
  });
  { std::unique_lock<std::mutex> g(m); cv.wait(g, [&] { return started; }); }
  auto j = jobs.get(id);
  CHECK(j["state"] == "running");
  CHECK(j["done"] == 3);
  CHECK(j["total"] == 10);
  CHECK(j["lines"][0] == "en cours");
  { std::lock_guard<std::mutex> g(m); release = true; }
  cv.notify_all();
  for (int i = 0; i < 200 && jobs.get(id)["state"] == "running"; ++i) std::this_thread::sleep_for(std::chrono::milliseconds(10));
  j = jobs.get(id);
  CHECK(j["state"] == "ok");
  CHECK(j["done"] == 10);
  CHECK(j["result"]["n"] == 10);
  CHECK(jobs.get("inconnu").is_null());
}

TEST_CASE("job_failure_and_exceptions_are_reported_clearly") {
  ck::Jobs jobs;
  const auto a = jobs.start([](ck::JobCtx& c) { c.fail("disque absent"); });
  const auto b = jobs.start([](ck::JobCtx&) { throw std::runtime_error("boum"); });
  for (int i = 0; i < 200 && (jobs.get(a)["state"] == "running" || jobs.get(b)["state"] == "running"); ++i) std::this_thread::sleep_for(std::chrono::milliseconds(10));
  CHECK(jobs.get(a)["state"] == "failed");
  CHECK(jobs.get(a)["lines"].back() == "disque absent");
  CHECK(jobs.get(b)["state"] == "failed");
  CHECK(jobs.get(b)["lines"].back() == "boum");
}
