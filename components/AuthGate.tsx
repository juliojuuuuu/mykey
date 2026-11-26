"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/Nav";
import { AuthCtx } from "@/components/AuthContext";
import { AppShell } from "@/components/AppShell";
import { PublicFrame } from "@/components/PublicFrame";
import { Footer } from "@/components/Footer";

export { useAuth } from "@/components/AuthContext";

/** Pages visibles sans compte (présentation, guide, pages légales). */
export const PUBLIC_PATHS = ["/", "/guide", "/cgu", "/confidentialite", "/mentions-legales"];

type Phase = "loading" | "local" | "out" | "in";

/**
 * En mode local : laisse passer.
 * En ligne : `publicMode` (calculé par le serveur : pas de cookie de session) montre tout de suite la présentation
 * (HTML complet pour les moteurs de recherche) ou l'écran de connexion ; sinon on vérifie la session.
 */
export function AuthGate({ children, publicMode }: { children: ReactNode; publicMode: boolean }) {
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("loading");
  const [email, setEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const refresh = () => {
    fetch("/api/auth/me").then((r) => r.json()).then((j: { hosted: boolean; user?: { email: string; isAdmin?: boolean } | null }) => {
      if (!j.hosted) return setPhase("local");
      if (j.user) { setEmail(j.user.email); setIsAdmin(!!j.user.isAdmin); setPhase("in"); } else setPhase("out");
    }).catch(() => setPhase("out"));
  };
  useEffect(() => { if (!publicMode) refresh(); }, [publicMode]);

  // Visiteur sans cookie : pas d'appel serveur, le serveur a déjà décidé.
  if (publicMode) {
    if (pathname === "/connexion") return <LoginScreen onDone={() => window.location.assign("/")} />;
    if (PUBLIC_PATHS.includes(pathname)) return <PublicFrame>{children}</PublicFrame>;
    return <LoginScreen onDone={() => window.location.assign(pathname)} />;
  }

  const logout = () => { void fetch("/api/auth/logout", { method: "POST" }).finally(() => { window.location.assign("/"); }); };

  if (phase === "loading") return <div className="grid min-h-screen place-items-center"><span className="muted">Chargement…</span></div>;
  if (phase === "out") return <LoginScreen onDone={refresh} />;
  return <AuthCtx.Provider value={{ email, isAdmin, logout }}><AppShell>{children}</AppShell></AuthCtx.Provider>;
}

function LoginScreen({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  // Lien reçu par e-mail : /connexion?reinitialiser=JETON
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("reinitialiser");
    if (t) { setToken(t); setMode("reset"); }
  }, []);

  const go = (m: typeof mode) => { setMode(m); setError(""); setInfo(""); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(""); setInfo("");
    const body = mode === "login" ? { email, password } : mode === "register" ? { email, password, invite } : mode === "forgot" ? { email } : { token, password };
    const url = mode === "forgot" ? "/api/auth/forgot" : mode === "reset" ? "/api/auth/reset" : `/api/auth/${mode}`;
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "Erreur");
      else if (mode === "forgot") setInfo("Si un compte existe avec cette adresse, un e-mail vient d'être envoyé (pense à regarder les indésirables). Le lien est valable 1 heure.");
      else if (mode === "reset") { setPassword(""); window.history.replaceState(null, "", "/connexion"); go("login"); setInfo("Mot de passe changé. Connecte-toi avec le nouveau."); }
      else onDone();
    } catch { setError("Le serveur ne répond pas"); }
    setBusy(false);
  };

  const title = { login: "Connexion", register: "Créer un compte", forgot: "Mot de passe oublié", reset: "Nouveau mot de passe" }[mode];
  const pwLabel = mode === "reset" ? "Nouveau mot de passe" : "Mot de passe";
  const newPw = mode === "register" || mode === "reset";

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-4">
      <form onSubmit={submit} className="panel w-full space-y-3 p-6 text-sm">
        <div className="flex items-center gap-3"><Logo /><span className="text-[17px] font-bold">MyKey</span><span className="chip">bêta</span></div>
        <h1 className="text-base font-semibold">{title}</h1>
        {mode === "forgot" && <p className="muted">Indique l&apos;e-mail de ton compte : on t&apos;envoie un lien pour choisir un nouveau mot de passe.</p>}
        {mode !== "reset" && <label className="block">E-mail <input className="input w-full" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>}
        {mode !== "forgot" && <label className="block">{pwLabel} {newPw && <span className="faint">(10 caractères minimum)</span>}
          <input className="input w-full" type="password" autoComplete={newPw ? "new-password" : "current-password"} required minLength={newPw ? 10 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
        {mode === "register" && <label className="block">Code d&apos;invitation <input className="input w-full" required value={invite} onChange={(e) => setInvite(e.target.value)} /></label>}
        {error && <p role="alert" className="text-[var(--bad)]">{error}</p>}
        {info && <p role="status" className="text-[var(--ok)]">{info}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "…" : { login: "Se connecter", register: "Créer mon compte", forgot: "Envoyer le lien", reset: "Changer le mot de passe" }[mode]}</button>
        {mode === "login" && <button type="button" className="muted w-full underline" onClick={() => go("forgot")}>Mot de passe oublié ?</button>}
        {(mode === "login" || mode === "register") && (
          <button type="button" className="muted w-full underline" onClick={() => go(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "Pas de compte ? J'ai un code d'invitation" : "J'ai déjà un compte"}
          </button>
        )}
        {(mode === "forgot" || mode === "reset") && <button type="button" className="muted w-full underline" onClick={() => go("login")}>Retour à la connexion</button>}
        <p className="faint text-[11.5px] leading-snug">Ta musique reste sur ton ordinateur : seuls les résultats d&apos;analyse sont enregistrés sur ton compte.</p>
        {mode === "register" && <p className="faint text-[11.5px] leading-snug">En créant un compte, tu acceptes les <a href="/cgu" className="underline">conditions d&apos;utilisation</a> et la <a href="/confidentialite" className="underline">politique de confidentialité</a>.</p>}
      </form>
      <Footer compact />
    </div>
  );
}
