import { env } from "cloudflare:workers";
import type { StarEnv } from "@/lib/server";
import { equipmentPhoto } from "@/lib/equipment-server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return equipmentPhoto(request, env as StarEnv, (await params).id);
}
