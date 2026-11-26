#include "data_routes.hpp"

#include <algorithm>
#include <stdexcept>

namespace ck {

namespace {
constexpr std::size_t kMaxUpsert = 1000;
constexpr std::size_t kMaxRemove = 5000;
constexpr std::size_t kMaxPage = 5000;

void reply(httplib::Response& res, int status, const json& body) {
  res.status = status;
  res.set_content(body.dump(), "application/json");
}
void bad(httplib::Response& res, int status = 400) { reply(res, status, {{"error", "requête invalide"}}); }

/** Lit le corps JSON ; leve std::invalid_argument s'il est illisible. */
json parseBody(const httplib::Request& req) {
  const json b = json::parse(req.body, nullptr, false);
  if (b.is_discarded()) throw std::invalid_argument("JSON illisible");
  return b;
}

std::size_t numParam(const httplib::Request& req, const char* key, std::size_t def) {
  if (!req.has_param(key)) return def;
  try {
    const long long v = std::stoll(req.get_param_value(key));
    return v < 0 ? 0 : static_cast<std::size_t>(v);
  } catch (...) {
    return def;
  }
}

/** `upsert` de PATCH : tableau (library) ou objet (analysis-cache), absent = rien. */
json upsertBody(const std::string& name, const json& b) {
  if (!b.contains("upsert") || b["upsert"].is_null()) return name == "library" ? json::array() : json::object();
  return b["upsert"];
}
}  // namespace

void registerDataRoutes(httplib::Server& http, Library& lib) {
  // Tout effacer : exige la confirmation exacte « SUPPRIMER » dans le corps (une erreur de clic ne suffit pas).
  http.Post("/api/reset", [&lib](const httplib::Request& req, httplib::Response& res) {
    const json b = json::parse(req.body, nullptr, false);
    if (b.is_discarded() || !b.is_object() || b.value("confirm", std::string()) != "SUPPRIMER") return reply(res, 400, {{"error", "confirmation manquante"}});
    try {
      lib.clearAll();
      reply(res, 200, {{"ok", true}});
    } catch (const std::exception&) {
      reply(res, 500, {{"error", "suppression impossible"}});
    }
  });

  const char* pattern = R"(/api/data/([a-z-]+))";

  http.Get(pattern, [&lib](const httplib::Request& req, httplib::Response& res) {
    const std::string name = req.matches[1];
    try {
      if (Library::isDocument(name)) return reply(res, 200, lib.doc(name));
      if (!Library::isCollection(name)) return reply(res, 404, {{"error", "inconnu"}});
      const std::size_t total = lib.count(name);
      const std::size_t offset = numParam(req, "offset", 0);
      const std::size_t limit = req.has_param("limit") ? std::clamp<std::size_t>(numParam(req, "limit", 1), 1, kMaxPage) : total;
      json out = name == "library" ? json::array() : json::object();
      for (auto& e : lib.page(name, offset, limit)) {
        if (name == "library") out.push_back(std::move(e.v));
        else out[e.k] = std::move(e.v);
      }
      res.set_header("X-Total", std::to_string(total));
      reply(res, 200, out);
    } catch (const std::exception&) {
      reply(res, 500, {{"error", "lecture impossible"}});  // jamais « vide » sur une erreur : le client n'ecrase rien
    }
  });

  http.Put(pattern, [&lib](const httplib::Request& req, httplib::Response& res) {
    const std::string name = req.matches[1];
    if (!Library::isCollection(name) && !Library::isDocument(name)) return reply(res, 404, {{"error", "inconnu"}});
    try {
      const json body = parseBody(req);
      if (Library::isCollection(name)) lib.replace(name, Library::entriesFromBody(name, body));
      else lib.setDoc(name, body);
      reply(res, 200, {{"ok", true}});
    } catch (const std::invalid_argument&) {
      bad(res);
    } catch (const std::exception&) {
      reply(res, 500, {{"error", "écriture impossible"}});
    }
  });

  http.Patch(pattern, [&lib](const httplib::Request& req, httplib::Response& res) {
    const std::string name = req.matches[1];
    if (!Library::isCollection(name)) return reply(res, 404, {{"error", "inconnu"}});
    try {
      const json b = parseBody(req);
      if (!b.is_object()) throw std::invalid_argument("corps");
      const json up = upsertBody(name, b);
      if ((up.is_array() ? up.size() : up.is_object() ? up.size() : kMaxUpsert + 1) > kMaxUpsert) throw std::invalid_argument("trop d'ajouts");
      std::vector<std::string> removes;
      if (b.contains("remove") && !b["remove"].is_null()) {
        if (!b["remove"].is_array() || b["remove"].size() > kMaxRemove) throw std::invalid_argument("remove");
        for (const auto& k : b["remove"]) {
          if (!k.is_string() && !k.is_number()) throw std::invalid_argument("remove");
          removes.push_back(k.is_string() ? k.get<std::string>() : k.dump());
        }
      }
      lib.apply(name, Library::entriesFromBody(name, up), removes);
      reply(res, 200, {{"ok", true}});
    } catch (const std::invalid_argument&) {
      bad(res);
    } catch (const std::exception&) {
      reply(res, 500, {{"error", "écriture impossible"}});
    }
  });
}

}  // namespace ck
