// Fenetre native MyKey : un coeur (ck::Server) + WebView2 qui l'affiche.
#include <windows.h>
#include <wrl.h>
#include <wil/com.h>
#include <WebView2.h>

#include <random>
#include <string>

#include <filesystem>

#include "audio_routes.hpp"
#include "data_routes.hpp"
#include "export_routes.hpp"
#include "folders.hpp"
#include "jobs.hpp"
#include "library.hpp"
#include "paths_routes.hpp"
#include "sets_routes.hpp"
#include "server.hpp"

using Microsoft::WRL::Callback;

namespace {
wil::com_ptr<ICoreWebView2Controller> g_controller;

/** Dossier de l'interface construite : CRATEKEY_WEB, sinon `web` a cote de l'exe, sinon native/web (essais depuis le dossier de build). */
std::filesystem::path findWebDir() {
  wchar_t env[MAX_PATH];
  if (GetEnvironmentVariableW(L"CRATEKEY_WEB", env, MAX_PATH) > 0) return env;
  wchar_t exe[MAX_PATH];
  GetModuleFileNameW(nullptr, exe, MAX_PATH);
  const std::filesystem::path here = std::filesystem::path(exe).parent_path();
  std::error_code ec;
  for (const auto& c : {here / L"web", here / L".." / L".." / L"web"})
    if (std::filesystem::exists(c / L"index.html", ec)) return std::filesystem::weakly_canonical(c, ec);
  return {};
}

std::string randomToken() {
  std::random_device rd;
  static const char hex[] = "0123456789abcdef";
  std::string t;
  for (int i = 0; i < 32; ++i) t += hex[rd() % 16];
  return t;
}

LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
  switch (msg) {
    case WM_SIZE:
      if (g_controller) {
        RECT r;
        GetClientRect(hwnd, &r);
        g_controller->put_Bounds(r);
      }
      return 0;
    case WM_DESTROY:
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(hwnd, msg, wp, lp);
}
}  // namespace

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, PWSTR, int show) {
  // Une seule instance : une seconde ecrirait en meme temps dans la base.
  HANDLE once = CreateMutexW(nullptr, TRUE, L"Local\\MyKeyNative");
  if (GetLastError() == ERROR_ALREADY_EXISTS) {
    MessageBoxW(nullptr, L"MyKey est déjà ouvert.", L"MyKey", MB_OK | MB_ICONINFORMATION);
    return 0;
  }
  if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED))) return 1;

  // Base : %LOCALAPPDATA%\MyKey\mykey.db (creee au premier lancement).
  wchar_t localDir[MAX_PATH];
  GetEnvironmentVariableW(L"LOCALAPPDATA", localDir, MAX_PATH);
  const std::filesystem::path appDir = std::filesystem::path(localDir) / L"MyKey";
  std::filesystem::create_directories(appDir);
  std::unique_ptr<ck::Library> library;
  try {
    // CRATEKEY_DB : autre fichier de base (essais sur une copie de tes donnees)
    wchar_t other[MAX_PATH];
    const bool hasOther = GetEnvironmentVariableW(L"CRATEKEY_DB", other, MAX_PATH) > 0;
    library = std::make_unique<ck::Library>(hasOther ? std::filesystem::path(other) : appDir / L"mykey.db");
  } catch (const std::exception&) {
    MessageBoxW(nullptr, L"La base de MyKey est illisible.", L"MyKey", MB_OK | MB_ICONERROR);
    return 1;
  }

  // CRATEKEY_TOKEN : jeton fixe pour les essais (curl) ; sinon un jeton aleatoire a chaque lancement
  char fixedToken[64];
  const std::string token = GetEnvironmentVariableA("CRATEKEY_TOKEN", fixedToken, 64) > 0 ? std::string(fixedToken) : randomToken();
  ck::Folders folders(*library);
  ck::Jobs jobs;
  ck::Server server(token);
  server.addRoutes([&](httplib::Server& h) {
    ck::registerDataRoutes(h, *library);
    ck::registerPathRoutes(h, folders, jobs);
    ck::registerAudioRoutes(h, *library, folders);
    ck::registerSetsRoutes(h, *library);
    ck::registerExportRoutes(h, *library, jobs, appDir / L"exports");
  });
  if (const auto web = findWebDir(); !web.empty()) server.serveStatic(web);
  const auto port = server.start();
  if (!port) {
    MessageBoxW(nullptr, L"Le coeur de MyKey n'a pas pu démarrer.", L"MyKey", MB_OK | MB_ICONERROR);
    return 1;
  }

  WNDCLASSW wc{};
  wc.lpfnWndProc = WndProc;
  wc.hInstance = inst;
  wc.lpszClassName = L"MyKeyWindow";
  wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  RegisterClassW(&wc);
  HWND hwnd = CreateWindowW(wc.lpszClassName, L"MyKey", WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT, 1280, 800,
                            nullptr, nullptr, inst, nullptr);
  ShowWindow(hwnd, show);

  // CRATEKEY_DEMO : lance un essai automatique de la page d'essai (captures, jamais en usage normal)
  wchar_t demo[32];
  const bool hasDemo = GetEnvironmentVariableW(L"CRATEKEY_DEMO", demo, 32) > 0;
  // CRATEKEY_START : page d'ouverture (ex. library/), pour les essais
  wchar_t start[64];
  const std::wstring startPage = GetEnvironmentVariableW(L"CRATEKEY_START", start, 64) > 0 ? start : L"";
  const std::wstring url = L"http://127.0.0.1:" + std::to_wstring(port) + L"/" + startPage + L"?t=" + std::wstring(token.begin(), token.end()) + (hasDemo ? L"&demo=" + std::wstring(demo) : L"");
  // Le profil WebView2 va dans %LOCALAPPDATA%\MyKey (pas a cote de l'exe).
  wchar_t local[MAX_PATH];
  GetEnvironmentVariableW(L"LOCALAPPDATA", local, MAX_PATH);
  const std::wstring profile = std::wstring(local) + L"\\MyKey\\webview";

  CreateCoreWebView2EnvironmentWithOptions(
      nullptr, profile.c_str(), nullptr,
      Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
          [hwnd, url](HRESULT, ICoreWebView2Environment* env) -> HRESULT {
            env->CreateCoreWebView2Controller(
                hwnd, Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                          [hwnd, url](HRESULT, ICoreWebView2Controller* c) -> HRESULT {
                            if (!c) return S_OK;
                            g_controller = c;
                            RECT r;
                            GetClientRect(hwnd, &r);
                            g_controller->put_Bounds(r);
                            wil::com_ptr<ICoreWebView2> view;
                            g_controller->get_CoreWebView2(&view);
                            // CRATEKEY_CLICK : selecteur CSS a cliquer des que la page l'affiche (essais et captures, jamais en usage normal)
                            wchar_t sel[128];
                            if (GetEnvironmentVariableW(L"CRATEKEY_CLICK", sel, 128) > 0) {
                              // « text=Exporter » : clique le premier bouton dont le texte contient ce mot ; sinon, un selecteur CSS
                              const std::wstring s2(sel);
                              const std::wstring finder = s2.rfind(L"text=", 0) == 0
                                  ? L"Array.from(document.querySelectorAll('button')).find(function(b){return b.textContent.indexOf('" + s2.substr(5) + L"')>=0})"
                                  : L"document.querySelector('" + s2 + L"')";
                              // CRATEKEY_CLICK_AFTER : secondes d'attente avant de chercher le bouton (le temps que la bibliotheque se charge)
                              wchar_t after[16];
                              const std::wstring wait = GetEnvironmentVariableW(L"CRATEKEY_CLICK_AFTER", after, 16) > 0 ? std::wstring(after) : L"0";
                              const std::wstring js = L"window.addEventListener('load',function(){setTimeout(function(){var n=0,i=setInterval(function(){var e=" + finder +
                                                      L";if(e){e.click();clearInterval(i)}else if(++n>240)clearInterval(i)},500)}," + wait + L"*1000)})";
                              view->AddScriptToExecuteOnDocumentCreated(js.c_str(), nullptr);
                            }
                            view->Navigate(url.c_str());
                            return S_OK;
                          })
                          .Get());
            return S_OK;
          })
          .Get());

  MSG m;
  while (GetMessageW(&m, nullptr, 0, 0) > 0) {
    TranslateMessage(&m);
    DispatchMessageW(&m);
  }
  g_controller = nullptr;
  server.stop();
  CloseHandle(once);
  return 0;
}
