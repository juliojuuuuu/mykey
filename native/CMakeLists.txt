cmake_minimum_required(VERSION 3.25)
project(cratekey_native CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(MSVC)
  add_compile_options(/utf-8 /W4 /permissive-)
endif()

find_package(httplib CONFIG REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)
find_package(Catch2 3 CONFIG REQUIRED)

# Le coeur ne connait ni la fenetre ni WebView2 : il se compile et se teste seul.
add_library(ck_core STATIC core/server.cpp core/library.cpp core/data_routes.cpp core/relink.cpp core/folders.cpp core/jobs.cpp core/paths_routes.cpp core/rekordbox.cpp core/export_routes.cpp core/audio_routes.cpp core/sets_routes.cpp)
target_include_directories(ck_core PUBLIC core)
find_package(unofficial-sqlite3 CONFIG REQUIRED)
find_package(pugixml CONFIG REQUIRED)
target_link_libraries(ck_core PUBLIC httplib::httplib nlohmann_json::nlohmann_json unofficial::sqlite3::sqlite3 pugixml::pugixml Normaliz)
target_compile_definitions(ck_core PUBLIC WIN32_LEAN_AND_MEAN NOMINMAX)

enable_testing()
add_executable(ck_tests tests/health_test.cpp tests/library_test.cpp tests/data_routes_test.cpp tests/relink_test.cpp tests/folders_jobs_test.cpp tests/paths_routes_test.cpp tests/rekordbox_test.cpp tests/export_routes_test.cpp tests/audio_routes_test.cpp tests/sets_routes_test.cpp)
target_link_libraries(ck_tests PRIVATE ck_core Catch2::Catch2WithMain)
target_compile_definitions(ck_tests PRIVATE CK_GOLDEN_DIR="${CMAKE_CURRENT_SOURCE_DIR}/tests/golden")
add_test(NAME ck_tests COMMAND ck_tests)

# Fenetre : exe Windows sans console, WebView2 charge l'interface servie par le coeur.
find_package(unofficial-webview2 CONFIG REQUIRED)
find_package(wil CONFIG REQUIRED)
add_executable(MyKey WIN32 app/main.cpp)
target_compile_definitions(MyKey PRIVATE UNICODE _UNICODE WIN32_LEAN_AND_MEAN NOMINMAX)
target_link_libraries(MyKey PRIVATE ck_core unofficial::webview2::webview2 WIL::WIL)
add_custom_command(TARGET MyKey POST_BUILD
  COMMAND ${CMAKE_COMMAND} -E copy_if_different $<TARGET_RUNTIME_DLLS:MyKey> $<TARGET_FILE_DIR:MyKey>
  COMMAND_EXPAND_LISTS)

# Outil de reprise des donnees du site (ligne de commande).
add_executable(ck_import app/import_tool.cpp)
target_link_libraries(ck_import PRIVATE ck_core)

# Outil : ce que « Retrouver mes fichiers » retrouverait (lecture seule).
add_executable(ck_relink app/relink_tool.cpp)
target_link_libraries(ck_relink PRIVATE ck_core)
