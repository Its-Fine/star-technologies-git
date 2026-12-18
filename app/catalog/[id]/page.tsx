import { env } from "cloudflare:workers";
import type { StarEnv } from "@/lib/server";
import { cache } from "react";
import { notFound } from "next/navigation";
import { listEquipment } from "@/lib/equipment-server";
import { ProductPage } from "@/components/star/pages";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
const getModel = cache(async (id: string) => (await listEquipment((env as StarEnv).DB, false, id))[0]);

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const p = await getModel(id);
  return {
    title: p?.name || "Товар не найден",
    description: p?.description,
    alternates: { canonical: "/catalog/" + id },
  };
}
export default async function Page({ params }: Props) {
  const p = await getModel((await params).id);
  if (!p) notFound();
  return <ProductPage product={p} />;
}
