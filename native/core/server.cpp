#include "server.hpp"

#include <httplib.h>

#include <nlohmann/json.hpp>
#include <thread>
#include <vector>

namespace ck {

namespace {
// Comparaison sans arret au premier octet different (le jeton ne fuit pas par le temps de reponse).
bool sameToken(const std::string& a, const std::string& b) {
  if (a.size() != b.size()) return false;
  unsigned char diff = 0;
  for (std::size_t i = 0; i < a.size(); ++i) diff |= static_cast<unsigned char>(a[i] ^ b[i]);
  return diff == 0;
}

/** Valeur du cookie `ck_t` dans l'en-tete Cookie (« a=1; ck_t=xxx »), ou vide. */
std::string cookieToken(const std::string& header) {
  std::size_t pos = 0;
  while (pos < header.size()) {
    const auto end = header.find(';', pos);
    std::string part = header.substr(pos, end == std::string::npos ? std::string::npos : end - pos);
    const auto b = part.find_first_not_of(' ');
    if (b != std::string::npos) part = part.substr(b);
    if (part.rfind("ck_t=", 0) == 0) return part.substr(5);
    if (end == std::string::npos) break;
    pos = end + 1;
  }
  return {};
}
}  // namespace

struct Server::Impl {
  std::string token;
  httplib::Server http;
  std::thread worker;
  std::vector<std::function<void(httplib::Server&)>> routes;
  std::filesystem::path web;
};

Server::Server(std::string token) : impl_(std::make_unique<Impl>()) { impl_->token = std::move(token); }

Server::~Server() { stop(); }

void Server::serveStatic(const std::filesystem::path& dir) { impl_->web = dir; }

void Server::addRoutes(std::function<void(httplib::Server&)> fn) { impl_->routes.push_back(std::move(fn)); }

std::uint16_t Server::start() {
  auto& s = *impl_;
  s.http.set_pre_routing_handler([&s](const httplib::Request& req, httplib::Response& res) {
    // Jeton : en-tete (API), ?t= (premiere ouverture de la fenetre) ou cookie pose ensuite (fichiers de l'interface, appels fetch).
    const std::string fromQuery = req.get_param_value("t");
    const std::string given = req.has_header("X-CK-Token") ? req.get_header_value("X-CK-Token")
                              : !fromQuery.empty()          ? fromQuery
                                                            : cookieToken(req.get_header_value("Cookie"));
    if (sameToken(given, s.token)) {
      if (!fromQuery.empty()) res.set_header("Set-Cookie", "ck_t=" + s.token + "; Path=/; HttpOnly; SameSite=Strict");
      return httplib::Server::HandlerResponse::Unhandled;
    }
    res.status = 401;
    res.set_content(nlohmann::json{{"error", "jeton manquant ou faux"}}.dump(), "application/json");
    return httplib::Server::HandlerResponse::Handled;
  });
  s.http.Get("/api/health", [](const httplib::Request&, httplib::Response& res) {
    res.set_content(nlohmann::json{{"ok", true}}.dump(), "application/json");
  });
  // Le site demande s'il est en mode « hebergé » (comptes) : le natif est toujours local, sans compte.
  s.http.Get("/api/auth/me", [](const httplib::Request&, httplib::Response& res) {
    res.set_content(nlohmann::json{{"hosted", false}}.dump(), "application/json");
  });
  s.http.Get("/", [](const httplib::Request&, httplib::Response& res) {
    // Page d'essai du natif : montre l'etat reel du coeur (morceaux, dossiers) en attendant l'interface (tache 5).
    res.set_content(R"HTML(<!doctype html><meta charset=utf-8><title>MyKey</title>
<style>body{background:#111;color:#eee;font:16px Segoe UI,sans-serif;padding:2rem;max-width:900px}
h1{font-size:22px;margin:0 0 4px}.ok{color:#3ddc97}.bad{color:#ff5d6c}.m{color:#9a94b3}
.f{border:1px solid #2b2740;border-radius:8px;padding:10px 14px;margin:8px 0;display:flex;justify-content:space-between;gap:12px}
b{font-size:30px;color:#ff7a1a}</style>
<h1>MyKey : le cœur répond (ok)</h1><div class=m>Page d'essai du natif, l'interface réelle arrive à l'étape 5.</div>
<p><b id=n>…</b> morceaux dans la bibliothèque</p><h2 style="font-size:16px">Dossiers de musique</h2><div id=d class=m>…</div>
<p><button id=x>Exporter rekordbox.xml</button></p>
<div id=modal hidden><div class=box><h2 id=mt></h2><progress id=pg style="width:100%"></progress><p id=pp class=m></p><div id=ml></div><p id=mb></p></div></div>
<style>button{background:#ff7a1a;color:#000;border:0;border-radius:8px;padding:10px 16px;font:600 15px Segoe UI;cursor:pointer}
#modal{position:fixed;inset:0;background:#000a;display:flex;align-items:center;justify-content:center}#modal[hidden]{display:none}
.box{background:#181523;border:1px solid #2b2740;border-radius:10px;padding:20px;width:min(520px,90vw)}.box h2{margin:0 0 10px;font-size:18px}.box p{margin:6px 0}</style>
<script>
const q=new URLSearchParams(location.search),t=q.get('t'),h={'X-CK-Token':t},$=i=>document.getElementById(i);
fetch('/api/data/library?limit=1',{headers:h}).then(r=>$('n').textContent=Number(r.headers.get('X-Total')).toLocaleString('fr-FR'));
fetch('/api/folders',{headers:h}).then(r=>r.json()).then(l=>{$('d').innerHTML=l.length?l.map(f=>'<div class=f><span>'+f.path+'</span><span class='+(f.online?'ok':'bad')+'>'+(f.online?'en ligne':'hors ligne')+' · '+f.tracks.toLocaleString('fr-FR')+' morceaux</span></div>').join(''):'aucun dossier déclaré'});
async function exporter(skip){
  $('modal').hidden=false;$('mt').textContent='Export rekordbox.xml…';$('mb').innerHTML='';$('pg').hidden=false;$('pg').removeAttribute('value');
  const settings=await (await fetch('/api/data/settings',{headers:h})).json();
  const r=await fetch('/api/export/rekordbox',{method:'POST',headers:{...h,'Content-Type':'application/json'},body:JSON.stringify({musicRoot:settings.musicRoot,skipMissing:skip})});
  const id=(await r.json()).job;
  for(;;){
    const j=await (await fetch('/api/jobs/'+id,{headers:h})).json();
    $('ml').innerHTML=j.lines.map(l=>'<div class=m>'+l+'</div>').join('');
    if(j.state==='running'){ if(j.total>1){$('pg').max=j.total;$('pg').value=j.done;} $('pp').textContent=j.total>1?j.done.toLocaleString('fr-FR')+' / '+j.total.toLocaleString('fr-FR'):''; await new Promise(r=>setTimeout(r,300)); continue; }
    $('pg').hidden=true;$('pp').textContent='';
    const ok=j.state==='ok';
    $('mt').innerHTML=ok?'<span class=ok>✓ Réussi</span>':'<span class=bad>✗ Échec</span>';
    let b='';
    if(ok) b='<div>'+j.result.tracks.toLocaleString('fr-FR')+' morceaux exportés'+(j.result.skipped?', '+j.result.skipped.toLocaleString('fr-FR')+' ignorés':'')+'</div><div class=m>'+j.result.path+'</div>';
    else if(j.result&&j.result.missing) b='<button onclick="exporter(true)">Ignorer ces '+j.result.missing.length.toLocaleString('fr-FR')+' morceaux et exporter le reste</button> ';
    $('mb').innerHTML=b+'<button style="background:#2b2740;color:#eee" onclick="$(\'modal\').hidden=true">OK</button>';
    return;
  }
}
$('x').onclick=()=>exporter(false);
if(q.get('demo')==='skip')exporter(true);
</script>)HTML",
                    "text/html; charset=utf-8");
  });
  if (!s.web.empty()) {
    const auto u8 = s.web.u8string();
    s.http.set_mount_point("/", std::string(u8.begin(), u8.end()));
  }
  for (auto& r : s.routes) r(s.http);
  // Sans TCP_NODELAY, un navigateur recoit 10 Mo en ~20 s sur Windows (Nagle + ACK retardes) alors que curl les recoit en 0,4 s.
  s.http.set_tcp_nodelay(true);
  s.http.set_payload_max_length(512u * 1024 * 1024);  // PUT d'une bibliotheque entiere
  const int port = s.http.bind_to_any_port("127.0.0.1");
  if (port <= 0) return 0;
  s.worker = std::thread([&s] { s.http.listen_after_bind(); });
  s.http.wait_until_ready();
  return static_cast<std::uint16_t>(port);
}

void Server::stop() {
  if (!impl_) return;
  impl_->http.stop();
  if (impl_->worker.joinable()) impl_->worker.join();
}

}  // namespace ck
