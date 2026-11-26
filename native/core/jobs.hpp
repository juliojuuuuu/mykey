#pragma once
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "library.hpp"

namespace ck {

/** Ce qu'une tache longue publie : progression, lignes de texte, resultat. */
class JobCtx {
 public:
  void progress(std::size_t done, std::size_t total);
  void line(const std::string& text);
  void result(const json& value);
  void fail(const std::string& message);  // etat « failed » avec un texte clair

 private:
  friend class Jobs;
  mutable std::mutex m;
  std::string state = "running";
  std::size_t done = 0, total = 0;
  std::vector<std::string> lines;
  json res = nullptr;
};

class Jobs {
 public:
  ~Jobs();
  /** Lance `fn` dans un fil ; renvoie l'identifiant. Une exception devient « failed ». */
  std::string start(std::function<void(JobCtx&)> fn);
  /** {state: running|ok|failed, done, total, lines, result?} ; null si l'identifiant est inconnu. */
  json get(const std::string& id);

 private:
  std::mutex m_;
  std::map<std::string, std::shared_ptr<JobCtx>> jobs_;
  std::vector<std::thread> threads_;
  int next_ = 1;
};

}  // namespace ck
