#pragma once
#include <httplib.h>

#include "library.hpp"

namespace ck {

/** /api/sets au contrat du site : GET (tous les sets), PUT (un set avec `id`), DELETE ?id=. Les sets vivent dans la collection « sets ». */
void registerSetsRoutes(httplib::Server& http, Library& lib);

}  // namespace ck
