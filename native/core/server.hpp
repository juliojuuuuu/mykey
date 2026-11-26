#pragma once
#include <cstdint>
#include <filesystem>
#include <functional>
#include <memory>
#include <string>

namespace httplib { class Server; }

namespace ck {

/** Serveur HTTP local : 127.0.0.1 seulement, jeton obligatoire (en-tete X-CK-Token ou ?t=). */
class Server {
 public:
  explicit Server(std::string token);
  ~Server();
  Server(const Server&) = delete;
  Server& operator=(const Server&) = delete;

  /** Ajoute des routes ; a appeler AVANT start(). */
  void addRoutes(std::function<void(httplib::Server&)> fn);

  /** Sert les fichiers de ce dossier (interface web construite) ; a appeler AVANT start(). Les fichiers passent avant la page d'essai. */
  void serveStatic(const std::filesystem::path& dir);

  /** Demarre sur un port libre ; renvoie le port, ou 0 en cas d'echec. */
  std::uint16_t start();
  void stop();

 private:
  struct Impl;
  std::unique_ptr<Impl> impl_;
};

}  // namespace ck
