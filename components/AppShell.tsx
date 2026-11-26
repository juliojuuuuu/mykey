"use client";
import { StoreProvider } from "@/lib/client/store";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { PlayerProvider } from "@/lib/client/player";
import { PlayerBar } from "@/components/PlayerBar";

/** Cadre de l'application (utilisateur connecté, ou mode local) : barre du haut, page pleine largeur, pied de page, lecteur en bas. */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      <PlayerProvider>
        <Nav />
        <main className="page">
          {children}
          <Footer compact />
        </main>
        <PlayerBar />
      </PlayerProvider>
    </StoreProvider>
  );
}
