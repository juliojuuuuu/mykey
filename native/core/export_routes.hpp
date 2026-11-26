#pragma once
#include <filesystem>

#include <httplib.h>

#include "jobs.hpp"
#include "library.hpp"

namespace ck {

/**
 * POST /api/export/rekordbox -> {job}. Corps : {trackIds?, sets?, musicRoot?, commentTemplate?, playlists?, outputPath?, skipMissing?}.
 * La tache : lit la bibliotheque (morceaux analyses), complete les chemins relatifs avec musicRoot, verifie que chaque fichier
 * existe (par blocs de 1000, avec progression), puis ecrit rekordbox.xml. Un fichier introuvable bloque l'export (etat « failed »,
 * result.missing = ids) sauf si skipMissing : ces morceaux sont alors ignores et comptes.
 */
void registerExportRoutes(httplib::Server& http, Library& lib, Jobs& jobs, const std::filesystem::path& defaultExportDir);

}  // namespace ck
