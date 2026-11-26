// Prépare le dossier de la bêta de l'application native : native/dist/MyKey-beta (+ .zip).
// Prérequis : build Release de native/ et interface construite (node scripts/build-static-native.mjs).
// Usage (racine du projet) : node scripts/package-native.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const rel = path.join(root, "native", "build", "Release");
const web = path.join(root, "native", "web");
const label = process.argv[2] ? `MyKey-beta-${process.argv[2]}` : "MyKey-beta"; // ex. : node scripts/package-native.mjs V2
const dist = path.join(root, "native", "dist", label);
const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8")).version;

const need = (p) => { if (!fs.existsSync(p)) { console.error("MANQUE :", p); process.exit(1); } return p; };
fs.rmSync(path.join(root, "native", "dist"), { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

// exe + bibliothèques utiles (pas les DLL de compression qui ne servent plus)
for (const f of ["MyKey.exe", "ck_import.exe", "WebView2Loader.dll", "pugixml.dll", "sqlite3.dll"]) fs.copyFileSync(need(path.join(rel, f)), path.join(dist, f));
// runtime Visual C++ (déploiement local : marche même si le PC ne l'a pas installé)
for (const f of ["vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll"]) fs.copyFileSync(need(path.join("C:\\Windows\\System32", f)), path.join(dist, f));
fs.cpSync(need(path.join(web, "index.html")).replace("index.html", ""), path.join(dist, "web"), { recursive: true });
for (const f of ["LISEZMOI.txt", "ImporterMesDonnees.bat"]) fs.copyFileSync(need(path.join(root, "native", "package", f)), path.join(dist, f));
fs.writeFileSync(path.join(dist, "VERSION.txt"), `MyKey natif, ${label} (interface ${version}, ${new Date().toISOString().slice(0, 10)})\n`);

const zip = path.join(root, "native", "dist", `${label}.zip`);
const r = spawnSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${dist}\\*' -DestinationPath '${zip}' -Force`], { stdio: "inherit" });
if (r.status !== 0) process.exit(1);
console.log("OK :", dist, "\n    ", zip, (fs.statSync(zip).size / 1048576).toFixed(1) + " Mo");
