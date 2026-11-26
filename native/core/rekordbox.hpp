#pragma once
#include <string>

#include "library.hpp"

namespace ck {

/** Nombre a la JavaScript : x.toFixed(d) (a egalite exacte, JS prend l'entier le plus grand ; printf prend le pair). */
std::string jsToFixed(double x, int digits);

/** Chemin local -> `file://localhost/...` encode comme pathToLocation du site (encodeURIComponent, « : » final de segment conserve). */
std::string pathToLocation(const std::string& path);

/**
 * rekordbox.xml, octet pour octet comme `generateRekordboxXml` de lib/rekordbox/index.ts.
 * tracks : tableau de morceaux (JSON de la bibliotheque) ; sets : tableau de {name, trackIds} ;
 * options : {commentTemplate?, playlists?: {set, byBpm, byKey, byEnergy, bpmBucketWidth}} (defauts du site).
 */
std::string generateRekordboxXml(const json& tracks, const json& sets, const json& options);

/** `file://localhost/C:/a%20b.mp3` -> `C:/a b.mp3` ; sans lettre de lecteur, un `/` est remis devant (lib/rekordbox locationToPath). */
std::string locationToPath(const std::string& location);

/**
 * Lit un rekordbox.xml (comme parseRekordboxXml du site). Renvoie
 * {version, tracks:[{trackId,name,artist,genre,kind,size,totalTime,averageBpm,sampleRate,comments,rating,location,path,tonality,colour,
 *   tempos:[{inizio,bpm,metro,battito}], marks:[{name,type,start,end?,num,color?{r,g,b}}]}], root: {name,type,children,keys} | null}.
 * Leve std::runtime_error si ce n'est pas du XML ou s'il manque DJ_PLAYLISTS.
 */
json parseRekordboxXml(const std::string& xml);

}  // namespace ck
