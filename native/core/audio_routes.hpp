#pragma once
#include <httplib.h>

#include "folders.hpp"
#include "library.hpp"

namespace ck {

/**
 * GET /api/audio?path= : sert un fichier audio local avec Range (lecture, deplacement dans le morceau).
 * Refuse (403) tout ce qui n'est pas audio, ou qui n'est ni sous un dossier declare / musicRoot, ni un morceau de la bibliotheque.
 */
void registerAudioRoutes(httplib::Server& http, Library& lib, Folders& folders);

}  // namespace ck
