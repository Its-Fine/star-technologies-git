import { env } from "cloudflare:workers";
import { PrivacyPage } from "@/components/star/pages";
import type { StarEnv } from "@/lib/server";

export const metadata = { title: "Данные заявки", alternates: { canonical: "/privacy" } };

export default function Privacy() {
  return <PrivacyPage usesCrm={Boolean((env as StarEnv).CRM_WEBHOOK_URL)} />;
}
