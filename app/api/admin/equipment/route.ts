import { env } from "cloudflare:workers";
import type { StarEnv } from "@/lib/server";
import { inventory } from "@/lib/equipment-server";

export function GET(request: Request) {
  return inventory(request, env as StarEnv);
}
export function POST(request: Request) {
  return inventory(request, env as StarEnv);
}
