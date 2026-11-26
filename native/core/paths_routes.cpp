#include "paths_routes.hpp"

#include <stdexcept>

#include "relink.hpp"

namespace ck {

namespace {
void reply(httplib::Response& res, int status, const json& body) {
  res.status = status;
  res.set_content(body.dump(), "application/json");
}
void fail(httplib::Response& res, const std::string& msg) { reply(res, 400, {{"error", msg}}); }

json parseBody(const httplib::Request& req) {
  const json b = json::parse(req.body, nullptr, false);
  if (b.is_discarded() || !b.is_object()) throw std::invalid_argument("requête invalide");
  return b;
}

json filesJson(const std::vector<DiskFile>& files) {
  json a = json::array();
  for (const auto& f : files) a.push_back({{"path", f.path}, {"name", f.name}, {"size", f.size}});
  return a;
}

std::string dirOf(const json& b) {
  const std::string dir = b.value("dir", std::string());
  std::error_code ec;
  if (dir.empty() || !std::filesystem::is_directory(pathFromUtf8(dir), ec)) throw std::invalid_argument("Dossier introuvable : " + dir);
  return dir;
}

/** Lance `work` tout de suite, ou en tache de fond si le corps demande "async". */
template <class F>
void runMaybeAsync(const json& b, httplib::Response& res, Jobs& jobs, F work) {
  if (b.value("async", false)) {
    const std::string id = jobs.start([work](JobCtx& c) {
      c.result(work(&c));
    });
    return reply(res, 200, {{"job", id}});
  }
  reply(res, 200, work(nullptr));
}
}  // namespace

void registerPathRoutes(httplib::Server& http, Folders& folders, Jobs& jobs) {
  http.Post("/api/paths", [&jobs](const httplib::Request& req, httplib::Response& res) {
    try {
      const json b = parseBody(req);
      const std::string action = b.value("action", std::string());
      if (action == "check") {
        json missing = json::array();
        std::size_t i = 0;
        for (const auto& p : b.at("paths")) {
          std::error_code ec;
          if (!p.is_string() || !std::filesystem::is_regular_file(pathFromUtf8(p.get<std::string>()), ec)) missing.push_back(i);
          ++i;
        }
        return reply(res, 200, {{"missing", missing}});
      }
      if (action == "find") {
        const std::string dir = dirOf(b);
        std::vector<RelinkTrack> tracks;
        for (const auto& t : b.at("tracks")) tracks.push_back({t.at("id").get<std::string>(), t.at("fileName").get<std::string>(), t.value("sizeBytes", 0LL)});
        return runMaybeAsync(b, res, jobs, [dir, tracks](JobCtx* c) {
          if (c) c->line("Recherche dans " + dir);
          const auto r = relinkPlan(tracks, scanDir(pathFromUtf8(dir)));
          return json{{"found", r.found}, {"notFound", r.notFound}, {"ambiguous", r.ambiguous}};
        });
      }
      fail(res, "action inconnue");
    } catch (const std::invalid_argument& e) {
      fail(res, e.what());
    } catch (const std::exception&) {
      fail(res, "requête invalide");
    }
  });

  http.Post("/api/scan", [&jobs](const httplib::Request& req, httplib::Response& res) {
    try {
      const json b = parseBody(req);
      const std::string dir = dirOf(b);
      runMaybeAsync(b, res, jobs, [dir](JobCtx* c) {
        if (c) c->line("Parcours de " + dir);
        return json{{"dir", dir}, {"files", filesJson(scanDir(pathFromUtf8(dir)))}};
      });
    } catch (const std::exception& e) {
      fail(res, e.what());
    }
  });

  http.Get(R"(/api/jobs/([A-Za-z0-9]+))", [&jobs](const httplib::Request& req, httplib::Response& res) {
    const json j = jobs.get(req.matches[1]);
    if (j.is_null()) return reply(res, 404, {{"error", "tâche inconnue"}});
    reply(res, 200, j);
  });

  http.Get("/api/folders", [&folders](const httplib::Request&, httplib::Response& res) {
    json a = json::array();
    for (const auto& f : folders.list()) a.push_back({{"path", f.path}, {"online", f.online}, {"tracks", f.tracks}});
    reply(res, 200, a);
  });
  http.Post("/api/folders", [&folders](const httplib::Request& req, httplib::Response& res) {
    try {
      folders.add(parseBody(req).value("path", std::string()));
      reply(res, 200, {{"ok", true}});
    } catch (const std::exception& e) {
      fail(res, e.what());
    }
  });
  http.Post("/api/folders/remove", [&folders](const httplib::Request& req, httplib::Response& res) {
    try {
      folders.remove(parseBody(req).value("path", std::string()));
      reply(res, 200, {{"ok", true}});
    } catch (const std::exception& e) {
      fail(res, e.what());
    }
  });
}

}  // namespace ck
