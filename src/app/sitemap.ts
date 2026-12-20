import type { MetadataRoute } from "next";

/** The public marketing pages, for search engines. Served at /sitemap.xml. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.APP_URL ?? "https://useharborline.app").replace(/\/$/, "");
  const pages: { path: string; priority: number }[] = [
    { path: "", priority: 1 },
    { path: "/solutions", priority: 0.8 },
    { path: "/how-it-works", priority: 0.8 },
    { path: "/pricing", priority: 0.9 },
    { path: "/tools/freight-calculator", priority: 0.7 },
    { path: "/terms", priority: 0.2 },
    { path: "/privacy", priority: 0.2 },
  ];
  return pages.map((p) => ({ url: `${base}${p.path}`, changeFrequency: "monthly", priority: p.priority }));
}
