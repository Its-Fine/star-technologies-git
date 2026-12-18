import { env } from "cloudflare:workers";
import type { StarEnv } from "@/lib/server";
import { listEquipment } from "@/lib/equipment-server";
import { siteConfig } from "@/config/site";

export const dynamic = "force-dynamic";
export async function GET() {
  const products = await listEquipment((env as StarEnv).DB);
  const paths = [
    "/",
    "/catalog",
    "/solutions",
    "/supply",
    "/about",
    "/contacts",
    ...products.map((p) => "/catalog/" + p.id),
    ...["server-room", "data-center", "compute-storage", "modernization"].map((s) => "/solutions/" + s),
  ];
  const entries = paths.map((path) => "<url><loc>" + siteConfig.origin + path + "</loc></url>").join("");
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      entries +
      "</urlset>",
    { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" } },
  );
}
