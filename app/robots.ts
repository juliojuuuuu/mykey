import type { MetadataRoute } from "next";

const base = process.env.CRATEKEY_PUBLIC_URL ?? "https://cratekey.julioju.com";

/** Les moteurs de recherche voient la présentation, le guide et les pages légales ; jamais l'application ni l'API. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/$", "/guide", "/cgu", "/confidentialite", "/mentions-legales"], disallow: ["/api/", "/admin", "/import", "/library", "/set", "/export", "/connexion"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
