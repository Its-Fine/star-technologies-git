import { z } from "zod";
import { categories, products, type Product } from "./catalog";
import type { Equipment } from "./equipment";
import { authorize, sameOrigin, json, type StarEnv } from "./server";
import { boundedFormData, InputError, validateAttachment } from "./lead-validation";

// Only overrides are stored in D1. A null record is a tombstone for a removed model.
// A single row update commits the photo and all the fields together.
const schema = `CREATE TABLE IF NOT EXISTS equipment (
  id TEXT PRIMARY KEY NOT NULL, data TEXT, visible INTEGER NOT NULL,
  revision INTEGER NOT NULL, photo BLOB
)`;
type Row = { id: string; data: string | null; visible: number; revision: number; has_photo: number };
const select = "SELECT id,data,visible,revision,photo IS NOT NULL AS has_photo FROM equipment";
const initial = (p: Product): Equipment => ({ ...p, visible: true, revision: 0 });

function unpack(r: Row): Equipment {
  return {
    ...JSON.parse(r.data!),
    id: r.id,
    visible: !!r.visible,
    revision: r.revision,
    ...(r.has_photo ? { image: `/api/equipment-photo/${r.id}?v=${r.revision}` } : {}),
  };
}

export async function listEquipment(db?: D1Database, admin = false, id?: string) {
  const items = new Map(products.filter((p) => !id || p.id === id).map((p) => [p.id, initial(p)]));
  if (db) {
    try {
      const q = id ? db.prepare(select + " WHERE id=?").bind(id) : db.prepare(select + " ORDER BY rowid");
      const { results } = await q.all<Row>();
      for (const row of results) {
        if (!row.data || (!admin && !row.visible)) items.delete(row.id);
        else items.set(row.id, unpack(row));
      }
    } catch (error) {
      // The public catalogue still works before the first authenticated visit.
      if (admin || !/no such table: (?:main\.)?equipment\b/i.test(String(error))) throw error;
    }
  }
  return [...items.values()];
}

const required = (max: number) => z.string().trim().min(1).max(max);
const fields = z
  .object({
    name: required(180),
    brand: required(90),
    category: z.string().refine((c) => categories.some((x) => x.id === c)),
    description: required(3000),
    note: z.string().trim().max(1500).optional(),
    priceUsd: z.number().finite().min(0).max(999999999).nullable(),
    source: z.union([
      z.literal(""),
      z
        .string()
        .max(1400)
        .url()
        .regex(/^https:\/\//i),
    ]),
    specs: z.array(z.object({ label: required(90), value: required(350) })).max(40),
  })
  .refine((p) => new Set(p.specs.map((s) => s.label.toLowerCase())).size === p.specs.length);
const change = z.object({
  action: z.enum(["create", "update", "delete"]),
  id: z
    .string()
    .regex(/^[a-z0-9-]{1,90}$/)
    .optional(),
  revision: z.number().int().nonnegative(),
  visible: z.boolean(),
  removePhoto: z.boolean().optional(),
  product: fields.optional(),
});

export async function inventory(request: Request, env: StarEnv) {
  if (!sameOrigin(request)) return json({ error: "Недопустимый источник." }, 403);
  const role = (await authorize(request, env))
    ? "owner"
    : (await authorize(request, env, "editor"))
      ? "editor"
      : null;
  if (!role) return json({ error: "Неверный ключ доступа. Проверьте его и повторите вход." }, 401);
  const db = env.DB;
  if (!db) return json({ error: "База каталога не подключена." }, 503);
  try {
    if (request.method === "GET") {
      await db.prepare(schema).run();
      return json({ role, items: await listEquipment(db, true) });
    }
    const form = await boundedFormData(request);
    let raw: unknown;
    try {
      raw = JSON.parse(String(form.get("change")));
    } catch {
      throw new InputError("Не удалось прочитать карточку.");
    }
    const result = change.safeParse(raw);
    if (!result.success) throw new InputError("Проверьте поля карточки, ссылку и названия характеристик.");
    const { action, id, revision, visible, product, removePhoto } = result.data;
    const creating = action === "create",
      deleting = action === "delete";
    if ((!creating && !id) || (creating && (id || revision)) || (!deleting && !product))
      throw new InputError("Проверьте данные модели.");
    const key = id || crypto.randomUUID();
    if (!creating && !revision && !products.some((p) => p.id === key))
      throw new InputError("Модель не найдена.", 404);
    const file = form.get("photo");
    let photo: ArrayBuffer | null = null;
    if (file !== null) {
      if (
        typeof file === "string" ||
        file.type !== "image/jpeg" ||
        file.size > 900000 ||
        file.name !== "photo.jpg"
      )
        throw new InputError("Не удалось обработать фото. Выберите другое изображение.");
      await validateAttachment(file);
      photo = await file.arrayBuffer();
    }
    const data = deleting ? null : JSON.stringify(product);
    const published = visible && !deleting ? 1 : 0;
    const query =
      revision === 0
        ? db
            .prepare("INSERT OR IGNORE INTO equipment(id,data,visible,revision,photo) VALUES(?,?,?,1,?)")
            .bind(key, data, published, photo)
        : db
            .prepare(
              `UPDATE equipment SET data=?, visible=?, revision=revision+1,
        photo=CASE WHEN ?=1 THEN ? ELSE photo END WHERE id=? AND revision=? AND data IS NOT NULL`,
            )
            .bind(data, published, photo || removePhoto || deleting ? 1 : 0, photo, key, revision);
    const saved = await query.run();
    if (!saved.meta.changes)
      return json({ error: "Карточку уже изменили. Обновите список и откройте её заново." }, 409);
    return json({ id: key });
  } catch (error) {
    if (error instanceof InputError) return json({ error: error.message }, error.status);
    return json({ error: "Не удалось выполнить операцию. Проверьте каталог и повторите попытку." }, 503);
  }
}

export async function equipmentPhoto(request: Request, env: StarEnv, id: string) {
  const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!env.DB || !/^[a-z0-9-]{1,90}$/.test(id)) return missing();
  const admin = (await authorize(request, env)) || (await authorize(request, env, "editor"));
  const row = await env.DB.prepare("SELECT photo FROM equipment WHERE id=? AND (visible=1 OR ?=1)")
    .bind(id, admin ? 1 : 0)
    .first<{ photo: number[] | ArrayBuffer | null }>();
  if (!row?.photo) return missing();
  return new Response(new Uint8Array(row.photo), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
