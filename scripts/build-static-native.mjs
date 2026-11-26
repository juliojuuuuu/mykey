// Construit l'interface web en fichiers statiques pour l'application native : native/web/.
// Le site n'est pas modifié : on travaille sur une copie jetable où l'on retire ce qui a besoin d'un serveur Node
// (routes /api, administration, connexion) et où l'on passe en `output: "export"`. Turbopack ne suit pas le lien
// vers node_modules : on construit avec --webpack.
// Usage (racine du projet) : node scripts/build-static-native.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const tmp = path.join(os.tmpdir(), "ck-static-build");
const SKIP = new Set(["node_modules", ".next", "data", "graphify-out", "native", ".superpowers", "music test", "versions", "docs", "deploy", "sample", ".git", "scripts", "tests", "out"]);

fs.rmSync(tmp, { recursive: true, force: true });
fs.cpSync(root, tmp, { recursive: true, filter: (src) => !SKIP.has(path.relative(root, src).split(path.sep)[0] ?? "") || src === root });
fs.symlinkSync(path.join(root, "node_modules"), path.join(tmp, "node_modules"), "junction");

const edit = (file, fn) => fs.writeFileSync(path.join(tmp, file), fn(fs.readFileSync(path.join(tmp, file), "utf-8")));
edit("next.config.mjs", (s) =>
  s.replace('output: "standalone"', 'output: "export", images: { unoptimized: true }, trailingSlash: true').replace(/async headers\(\) \{[\s\S]*?\n  \},\n/, ""));
for (const d of ["app/api", "app/admin", "app/connexion"]) fs.rmSync(path.join(tmp, d), { recursive: true, force: true });
for (const f of ["app/robots.ts", "app/sitemap.ts"]) fs.rmSync(path.join(tmp, f), { force: true });
edit("app/layout.tsx", (s) =>
  s.replace('import { cookies } from "next/headers";\n', "").replace('import { HOSTED } from "@/lib/mode";\n', "").replace('import { SESSION_COOKIE } from "@/lib/session-cookie";\n', "")
    .replace("const publicMode = HOSTED && !(await cookies()).has(SESSION_COOKIE);", "const publicMode = false;"));
fs.writeFileSync(path.join(tmp, "app/page.tsx"), 'import { Dashboard } from "@/components/Dashboard";\nexport default function Home() { return <Dashboard />; }\n');

const r = spawnSync("npx", ["next", "build", "--webpack"], { cwd: tmp, stdio: "inherit", shell: true, env: { ...process.env, NEXT_PUBLIC_CRATEKEY_MODE: "", NEXT_PUBLIC_CRATEKEY_NATIVE: "1" } });
if (r.status !== 0) { console.error("ECHEC de la construction statique"); process.exit(1); }

const out = path.join(root, "native", "web");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(tmp, "out"), out, { recursive: true });
console.log("OK : interface statique dans native/web");
