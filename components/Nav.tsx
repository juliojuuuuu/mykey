"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/client/store";
import { useAuth } from "@/components/AuthContext";
import { Icon, type IconName } from "@/components/Icon";

/** Un seul chemin, dans l'ordre où on s'en sert : déclarer et analyser sa musique, la parcourir, composer, exporter. */
const NATIVE = process.env.NEXT_PUBLIC_CRATEKEY_NATIVE === "1";
const STEPS: { href: string; label: string; icon: IconName }[] = NATIVE
  ? [
      { href: "/import", label: "Ma musique", icon: "import" },
      { href: "/library", label: "Bibliothèque", icon: "library" },
      { href: "/listes", label: "Listes", icon: "lists" },
      { href: "/set", label: "Set", icon: "set" },
      { href: "/export", label: "Export", icon: "export" },
      { href: "/guide", label: "Aide", icon: "guide" },
      { href: "/parametres", label: "Réglages", icon: "settings" },
    ]
  : [
      { href: "/import", label: "Import", icon: "import" },
      { href: "/library", label: "Bibliothèque", icon: "library" },
      { href: "/listes", label: "Listes auto", icon: "lists" },
      { href: "/set", label: "Set", icon: "set" },
      { href: "/export", label: "Export", icon: "export" },
      { href: "/guide", label: "Guide", icon: "guide" },
    ];
const ALL_STEPS = STEPS;

/** Logo : anneau orange. `size` = diamètre en pixels. */
export function Logo({ size = 26 }: { size?: number }) {
  return <i className="logo-ring" aria-hidden style={{ width: size, height: size }} />;
}

export function Nav() {
  const path = usePathname();
  const { tracks, sets, jobs } = useStore();
  const { email, isAdmin, logout } = useAuth();
  const busy = jobs.filter((j) => !j.done && !j.error).length;
  const review = tracks.filter((t) => t.analysis?.needsReview).length;
  const badge: Record<string, string | null> = {
    "/import": busy ? `${busy} en cours` : null,
    "/library": tracks.length ? String(tracks.length) : null,
    "/set": sets.length ? String(sets.length) : null,
  };
  const cur = (href: string) => (path.startsWith(href) ? "page" : undefined);
  return (
    <header className="bar">
      <Link href="/" className="logo" aria-label="MyKey, accueil">
        <Logo />
        <span className="logo-name">MyKey</span>
      </Link>
      <nav className="bar-tabs" aria-label="Étapes">
        {ALL_STEPS.map((s) => (
          <Link key={s.href} href={s.href} className="nav-link" aria-current={cur(s.href)} aria-label={s.label} title={s.label}>
            <Icon name={s.icon} />
            <span className="nav-label">{s.label}</span>
            {badge[s.href] && <span className={`chip ${s.href === "/import" ? "chip-ok" : ""}`}>{badge[s.href]}</span>}
          </Link>
        ))}
      </nav>
      <div className="bar-sp" />
      {review > 0 && (
        <Link href="/library" className="chip chip-warn bar-extra mr-2 !py-1">{review} morceau{review > 1 ? "x" : ""} à vérifier</Link>
      )}
      <div className="bar-right">
        {email && <span className="bar-mail" title={email}>{email}</span>}
        {email && (
          <Link href="/compte" className="nav-link" aria-current={cur("/compte")} aria-label="Mon compte" title="Mon compte">
            <Icon name="user" /><span className="nav-label">Compte</span>
          </Link>
        )}
        {isAdmin && (
          <Link href="/admin" className="nav-link" aria-current={cur("/admin")} aria-label="Administration" title="Administration">
            <Icon name="admin" /><span className="nav-label">Admin</span>
          </Link>
        )}
        {/* Visible aussi sur mobile (icône seule) : sans lui, impossible de se déconnecter. */}
        {email && (
          <button type="button" className="nav-link" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter">
            <Icon name="logout" /><span className="nav-label">Déconnexion</span>
          </button>
        )}
      </div>
    </header>
  );
}
