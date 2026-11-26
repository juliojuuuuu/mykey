#pragma once
#include <httplib.h>

#include "folders.hpp"
#include "jobs.hpp"
#include "library.hpp"

namespace ck {

/** /api/paths (check, find), /api/scan, /api/folders, /api/jobs/{id} : meme contrat que le site pour paths et scan. */
void registerPathRoutes(httplib::Server& http, Folders& folders, Jobs& jobs);

}  // namespace ck
