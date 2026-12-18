import { env } from "cloudflare:workers";
import type { StarEnv } from "@/lib/server";
import { listEquipment } from "@/lib/equipment-server";
import { CatalogPage } from "@/components/star/pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Каталог оборудования для ЦОД", alternates: { canonical: "/catalog" } };
export default async function Catalog() {
  return <CatalogPage items={await listEquipment((env as StarEnv).DB)} />;
}
