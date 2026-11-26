#include "library.hpp"

#include <sqlite3.h>

#include <algorithm>
#include <fstream>
#include <stdexcept>

namespace ck {

namespace {
struct Stmt {
  sqlite3_stmt* s = nullptr;
  Stmt(sqlite3* db, const char* sql) {
    if (sqlite3_prepare_v2(db, sql, -1, &s, nullptr) != SQLITE_OK) throw std::runtime_error(std::string("sqlite : ") + sqlite3_errmsg(db));
  }
  ~Stmt() { sqlite3_finalize(s); }
  Stmt(const Stmt&) = delete;
  Stmt& operator=(const Stmt&) = delete;
  void text(int i, const std::string& v) { sqlite3_bind_text(s, i, v.data(), static_cast<int>(v.size()), SQLITE_TRANSIENT); }
  void integer(int i, long long v) { sqlite3_bind_int64(s, i, v); }
  bool step(sqlite3* db) {
    const int r = sqlite3_step(s);
    if (r == SQLITE_ROW) return true;
    if (r == SQLITE_DONE) return false;
    throw std::runtime_error(std::string("sqlite : ") + sqlite3_errmsg(db));
  }
  std::string col(int i) const { return std::string(reinterpret_cast<const char*>(sqlite3_column_text(s, i)), sqlite3_column_bytes(s, i)); }
};

void checkCollection(const std::string& c) {
  if (!Library::isCollection(c)) throw std::invalid_argument("collection inconnue : " + c);
}
}  // namespace

struct Library::Impl {
  sqlite3* db = nullptr;
  std::mutex m;
  std::unique_ptr<Stmt> upsertStmt;

  void exec(const char* sql) {
    char* err = nullptr;
    if (sqlite3_exec(db, sql, nullptr, nullptr, &err) != SQLITE_OK) {
      std::string msg = err ? err : "erreur";
      sqlite3_free(err);
      throw std::runtime_error("sqlite : " + msg);
    }
  }
  /** Transaction : tout ou rien (jamais une collection a moitie ecrite). */
  template <class F>
  void tx(F&& f) {
    exec("BEGIN IMMEDIATE");
    try {
      f();
      exec("COMMIT");
    } catch (...) {
      sqlite3_exec(db, "ROLLBACK", nullptr, nullptr, nullptr);
      throw;
    }
  }
  /** Requete preparee une seule fois : reprise de 27 000 morceaux en quelques secondes, pas en minutes. */
  void upsert(const std::string& coll, const Entry& e) {
    if (!upsertStmt) upsertStmt = std::make_unique<Stmt>(db, "INSERT INTO entries(coll,k,v) VALUES(?,?,?) ON CONFLICT(coll,k) DO UPDATE SET v=excluded.v");
    Stmt& st = *upsertStmt;
    sqlite3_reset(st.s);
    st.text(1, coll);
    st.text(2, e.k);
    st.text(3, e.v.dump());
    st.step(db);
  }
  std::size_t count(const std::string& coll) {
    Stmt st(db, "SELECT COUNT(*) FROM entries WHERE coll=?");
    st.text(1, coll);
    st.step(db);
    return static_cast<std::size_t>(sqlite3_column_int64(st.s, 0));
  }
};

Library::Library(const std::filesystem::path& dbFile) : impl_(std::make_unique<Impl>()) {
  const auto u8 = dbFile.u8string();
  if (sqlite3_open_v2(reinterpret_cast<const char*>(u8.c_str()), &impl_->db, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nullptr) != SQLITE_OK) {
    const std::string msg = impl_->db ? sqlite3_errmsg(impl_->db) : "ouverture impossible";
    sqlite3_close(impl_->db);
    throw std::runtime_error("base illisible : " + msg);
  }
  sqlite3_busy_timeout(impl_->db, 5000);
  impl_->exec("PRAGMA journal_mode=WAL");
  impl_->exec("PRAGMA synchronous=NORMAL");
  impl_->exec("CREATE TABLE IF NOT EXISTS entries(coll TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY(coll,k))");
  impl_->exec("CREATE INDEX IF NOT EXISTS idx_entries_coll ON entries(coll)");
  impl_->exec("CREATE TABLE IF NOT EXISTS docs(name TEXT PRIMARY KEY, v TEXT NOT NULL)");
}

Library::~Library() {
  if (impl_ && impl_->db) {
    impl_->upsertStmt.reset();  // avant la fermeture de la base
    sqlite3_close(impl_->db);
  }
}

bool Library::isCollection(const std::string& n) { return n == "library" || n == "analysis-cache" || n == "sets"; }
bool Library::isDocument(const std::string& n) { return n == "history" || n == "settings" || n == "folders"; }

std::size_t Library::count(const std::string& collection) {
  checkCollection(collection);
  std::lock_guard<std::mutex> g(impl_->m);
  return impl_->count(collection);
}

std::vector<Entry> Library::page(const std::string& collection, std::size_t offset, std::size_t limit) {
  checkCollection(collection);
  std::lock_guard<std::mutex> g(impl_->m);
  Stmt st(impl_->db, "SELECT k,v FROM entries WHERE coll=? ORDER BY rowid LIMIT ? OFFSET ?");
  st.text(1, collection);
  st.integer(2, static_cast<long long>(limit));
  st.integer(3, static_cast<long long>(offset));
  std::vector<Entry> out;
  while (st.step(impl_->db)) out.push_back({st.col(0), json::parse(st.col(1))});
  return out;
}

void Library::apply(const std::string& collection, const std::vector<Entry>& upserts, const std::vector<std::string>& removes) {
  checkCollection(collection);
  std::lock_guard<std::mutex> g(impl_->m);
  impl_->tx([&] {
    for (const auto& e : upserts) impl_->upsert(collection, e);
    for (const auto& k : removes) {
      Stmt st(impl_->db, "DELETE FROM entries WHERE coll=? AND k=?");
      st.text(1, collection);
      st.text(2, k);
      st.step(impl_->db);
    }
  });
}

void Library::replace(const std::string& collection, const std::vector<Entry>& entries) {
  checkCollection(collection);
  std::lock_guard<std::mutex> g(impl_->m);
  impl_->tx([&] {
    Stmt st(impl_->db, "DELETE FROM entries WHERE coll=?");
    st.text(1, collection);
    st.step(impl_->db);
    for (const auto& e : entries) impl_->upsert(collection, e);
  });
}

std::vector<std::string> Library::filePaths() {
  std::lock_guard<std::mutex> g(impl_->m);
  Stmt st(impl_->db, "SELECT json_extract(v,'$.filePath') FROM entries WHERE coll='library' AND json_extract(v,'$.filePath') IS NOT NULL");
  std::vector<std::string> out;
  while (st.step(impl_->db)) out.push_back(st.col(0));
  return out;
}

void Library::clearAll() {
  std::lock_guard<std::mutex> g(impl_->m);
  impl_->tx([&] {
    impl_->exec("DELETE FROM entries");
    impl_->exec("DELETE FROM docs");
  });
  // SQLite garde la place des lignes effacees : on compacte le fichier et on vide le journal pour la rendre au disque.
  impl_->exec("VACUUM");
  impl_->exec("PRAGMA wal_checkpoint(TRUNCATE)");
}

bool Library::hasFilePath(const std::string& path) {
  std::lock_guard<std::mutex> g(impl_->m);
  Stmt st(impl_->db, "SELECT 1 FROM entries WHERE coll='library' AND json_extract(v,'$.filePath')=? LIMIT 1");
  st.text(1, path);
  return st.step(impl_->db);
}

json Library::doc(const std::string& name) {
  if (!isDocument(name)) throw std::invalid_argument("document inconnu : " + name);
  std::lock_guard<std::mutex> g(impl_->m);
  Stmt st(impl_->db, "SELECT v FROM docs WHERE name=?");
  st.text(1, name);
  if (st.step(impl_->db)) return json::parse(st.col(0));
  return name == "settings" ? json::object() : json::array();
}

void Library::setDoc(const std::string& name, const json& value) {
  if (!isDocument(name)) throw std::invalid_argument("document inconnu : " + name);
  std::lock_guard<std::mutex> g(impl_->m);
  Stmt st(impl_->db, "INSERT INTO docs(name,v) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET v=excluded.v");
  st.text(1, name);
  st.text(2, value.dump());
  st.step(impl_->db);
}

std::size_t Library::importLots(const std::filesystem::path& dataDir) {
  namespace fs = std::filesystem;
  std::lock_guard<std::mutex> g(impl_->m);
  impl_->tx([&] {
    for (const char* coll : {"library", "analysis-cache"}) {
      const fs::path dir = dataDir / coll;
      if (!fs::is_directory(dir)) continue;
      std::vector<fs::path> lots;
      for (const auto& f : fs::directory_iterator(dir)) {
        const auto name = f.path().filename().string();
        if (name.rfind("lot-", 0) == 0 && f.path().extension() == ".json") lots.push_back(f.path());
      }
      std::sort(lots.begin(), lots.end());  // le nom du lot porte l'ordre d'origine
      for (const auto& lot : lots) {
        std::ifstream in(lot, std::ios::binary);
        // un lot illisible arrete tout (la transaction est annulee) : jamais une reprise partielle sans le dire
        const json j = json::parse(in);
        for (const auto& e : j.at("entries")) impl_->upsert(coll, {e.at("k").get<std::string>(), e.at("v")});
      }
    }
    // les sets : un fichier JSON par set (`sets/<id>.json`), lus par ordre de nom comme le site
    const fs::path setsDir = dataDir / "sets";
    if (fs::is_directory(setsDir)) {
      std::vector<fs::path> files;
      for (const auto& f : fs::directory_iterator(setsDir))
        if (f.path().extension() == ".json") files.push_back(f.path());
      std::sort(files.begin(), files.end());
      for (const auto& file : files) {
        std::ifstream in(file, std::ios::binary);
        const json set = json::parse(in);
        const auto entries = entriesFromBody("sets", json::array({set}));  // controle l'id, comme PUT
        impl_->upsert("sets", entries[0]);
      }
    }
  });
  return impl_->count("library");
}

std::vector<Entry> Library::entriesFromBody(const std::string& collection, const json& body) {
  checkCollection(collection);
  std::vector<Entry> out;
  if (collection == "library" || collection == "sets") {  // tableau d'objets avec `id`
    if (!body.is_array()) throw std::invalid_argument("requete invalide");
    for (const auto& t : body) {
      if (!t.is_object() || !t.contains("id") || !(t["id"].is_string() || t["id"].is_number())) throw std::invalid_argument("morceau sans identifiant");
      out.push_back({t["id"].is_string() ? t["id"].get<std::string>() : t["id"].dump(), t});
    }
    return out;
  }
  if (!body.is_object()) throw std::invalid_argument("requete invalide");
  for (const auto& [k, v] : body.items()) out.push_back({k, v});
  return out;
}

}  // namespace ck
