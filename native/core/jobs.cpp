#include "jobs.hpp"

namespace ck {

void JobCtx::progress(std::size_t d, std::size_t t) {
  std::lock_guard<std::mutex> g(m);
  done = d;
  total = t;
}
void JobCtx::line(const std::string& text) {
  std::lock_guard<std::mutex> g(m);
  lines.push_back(text);
}
void JobCtx::result(const json& value) {
  std::lock_guard<std::mutex> g(m);
  res = value;
}
void JobCtx::fail(const std::string& message) {
  std::lock_guard<std::mutex> g(m);
  state = "failed";
  lines.push_back(message);
}

Jobs::~Jobs() {
  for (auto& t : threads_)
    if (t.joinable()) t.join();
}

std::string Jobs::start(std::function<void(JobCtx&)> fn) {
  auto ctx = std::make_shared<JobCtx>();
  std::string id;
  {
    std::lock_guard<std::mutex> g(m_);
    id = "j" + std::to_string(next_++);
    jobs_[id] = ctx;
  }
  std::thread worker([ctx, fn = std::move(fn)] {
    try {
      fn(*ctx);
      std::lock_guard<std::mutex> g(ctx->m);
      if (ctx->state == "running") ctx->state = "ok";
    } catch (const std::exception& e) {
      ctx->fail(e.what());
    } catch (...) {
      ctx->fail("erreur inconnue");
    }
  });
  std::lock_guard<std::mutex> g(m_);
  threads_.push_back(std::move(worker));
  return id;
}

json Jobs::get(const std::string& id) {
  std::shared_ptr<JobCtx> ctx;
  {
    std::lock_guard<std::mutex> g(m_);
    const auto it = jobs_.find(id);
    if (it == jobs_.end()) return nullptr;
    ctx = it->second;
  }
  std::lock_guard<std::mutex> g(ctx->m);
  json j = {{"state", ctx->state}, {"done", ctx->done}, {"total", ctx->total}, {"lines", ctx->lines}};
  if (!ctx->res.is_null()) j["result"] = ctx->res;
  return j;
}

}  // namespace ck
