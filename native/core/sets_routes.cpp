#include "sets_routes.hpp"

#include <stdexcept>

namespace ck {

namespace {
void reply(httplib::Response& res, int status, const json& body) {
  res.status = status;
  res.set_content(body.dump(), "application/json");
}
}  // namespace

void registerSetsRoutes(httplib::Server& http, Library& lib) {
  http.Get("/api/sets", [&lib](const httplib::Request&, httplib::Response& res) {
    try {
      json out = json::array();
      for (auto& e : lib.page("sets", 0, lib.count("sets"))) out.push_back(std::move(e.v));
      reply(res, 200, out);
    } catch (const std::exception&) {
      reply(res, 500, {{"error", "lecture impossible"}});  // jamais « vide » sur une erreur
    }
  });

  http.Put("/api/sets", [&lib](const httplib::Request& req, httplib::Response& res) {
    try {
      const json set = json::parse(req.body, nullptr, false);
      if (set.is_discarded() || !set.is_object()) throw std::invalid_argument("corps");
      lib.apply("sets", Library::entriesFromBody("sets", json::array({set})), {});  // refuse un set sans id
      reply(res, 200, {{"ok", true}});
    } catch (const std::invalid_argument&) {
      reply(res, 400, {{"error", "requête invalide"}});
    } catch (const std::exception&) {
      reply(res, 500, {{"error", "écriture impossible"}});
    }
  });

  http.Delete("/api/sets", [&lib](const httplib::Request& req, httplib::Response& res) {
    const std::string id = req.get_param_value("id");
    if (id.empty()) return reply(res, 400, {{"error", "id invalide"}});
    try {
      lib.apply("sets", {}, {id});
      reply(res, 200, {{"ok", true}});
    } catch (const std::exception&) {
      reply(res, 500, {{"error", "suppression impossible"}});
    }
  });
}

}  // namespace ck
