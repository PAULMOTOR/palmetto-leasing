import { createFileRoute } from "@tanstack/react-router";
import { SITE_ORIGIN } from "@/lib/leasing/contact";
import { loadShopperVehicleSlugs } from "@/lib/leasing/queries";

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function urlEntry(path: string, changefreq: string, priority: string): string {
  const loc = `${SITE_ORIGIN}${path}`;
  return `  <url>
    <loc>${xmlEscape(loc)}</loc>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;
}

async function sitemapXml(): Promise<string> {
  const slugs = await loadShopperVehicleSlugs();
  const urls = [
    urlEntry("/", "daily", "1.0"),
    urlEntry("/how-it-works", "monthly", "0.6"),
    urlEntry("/privacy", "monthly", "0.3"),
    urlEntry("/terms", "monthly", "0.3"),
    urlEntry("/contact", "monthly", "0.3"),
    ...slugs.map((slug) => urlEntry(`/vehicle/${encodeURIComponent(slug)}`, "daily", "0.8")),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const body = await sitemapXml();
        return new Response(body, {
          status: 200,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
