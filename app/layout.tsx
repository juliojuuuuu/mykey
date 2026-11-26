import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { AuthGate } from "@/components/AuthGate";
import { HOSTED } from "@/lib/mode";
import { SESSION_COOKIE } from "@/lib/session-cookie";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.CRATEKEY_PUBLIC_URL ?? "https://cratekey.julioju.com"),
  title: { default: "MyKey : ta musique, tes sets, ta clé USB", template: "%s · MyKey" },
  description: "MyKey est une application libre pour gérer sa musique, préparer des sets de DJ et les envoyer à Rekordbox. Tout reste sur ton ordinateur.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // En ligne, le serveur sait tout de suite si le visiteur a un cookie de session : sans cookie, on sert la présentation.
  const publicMode = HOSTED && !(await cookies()).has(SESSION_COOKIE);
  return (
    <html lang="fr">
      <body>
        <AuthGate publicMode={publicMode}>{children}</AuthGate>
      </body>
    </html>
  );
}
