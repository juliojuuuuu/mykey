import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/session-cookie";

export const metadata = { title: "Connexion" };

/** L'écran de connexion est affiché par AuthGate (visiteur sans cookie). Déjà connecté : retour à l'accueil. */
export default async function ConnexionPage() {
  if ((await cookies()).has(SESSION_COOKIE)) redirect("/");
  return null;
}
