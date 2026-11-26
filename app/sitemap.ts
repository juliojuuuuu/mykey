import type { MetadataRoute } from "next";

const base = process.env.CRATEKEY_PUBLIC_URL ?? "https://cratekey.julioju.com";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/guide", "/cgu", "/confidentialite", "/mentions-legales"].map((p) => ({ url: `${base}${p}` }));
}
