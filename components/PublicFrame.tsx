import Link from "next/link";
import { Logo } from "@/components/Nav";
import { Footer } from "@/components/Footer";

/** Cadre des pages publiques (présentation, pages légales) : en-tête simple, contenu, pied de page. */
export function PublicFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-screen max-w-5xl px-4 py-5 lg:px-6">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-3">
          <Logo />
          <span className="text-[17px] font-bold tracking-tight">MyKey</span>
          <span className="chip">bêta</span>
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/guide" className="btn btn-ghost">Guide Rekordbox</Link>
          <Link href="/connexion" className="btn">Se connecter</Link>
        </nav>
      </header>
      <main className="mt-8">{children}</main>
      <Footer />
    </div>
  );
}
