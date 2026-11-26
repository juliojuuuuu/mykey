import { cookies } from "next/headers";
import { Dashboard } from "@/components/Dashboard";
import { Landing } from "@/components/Landing";
import { HOSTED } from "@/lib/mode";
import { SESSION_COOKIE } from "@/lib/session-cookie";

/** En ligne sans session : la présentation (HTML complet, lisible par les moteurs de recherche). Sinon : le tableau de bord. */
export default async function Home() {
  if (HOSTED && !(await cookies()).has(SESSION_COOKIE)) return <Landing />;
  return <Dashboard />;
}
