#pragma once
#include <httplib.h>

#include "library.hpp"

namespace ck {

/** Routes /api/data/[name] au meme contrat que le site (app/api/data/[name]/route.ts). */
void registerDataRoutes(httplib::Server& http, Library& lib);

}  // namespace ck
