import { DatabaseSync } from "node:sqlite";
import { strict as assert } from "node:assert";
import { createHash, randomBytes } from "node:crypto";
import { products } from "../lib/catalog";
import { inventory, equipmentPhoto, listEquipment } from "../lib/equipment-server";
import { adminLeads, adminSettings, type StarEnv } from "../lib/server";
import type { Inventory } from "../lib/equipment";

const sql = new DatabaseSync(":memory:");
const makeKey = () => randomBytes(32).toString("base64url");
const hash = (k: string) => createHash("sha256").update(k).digest("hex");
const owner = makeKey(),
  editor = makeKey();
const env: StarEnv = {
  ADMIN_KEY_SHA256: hash(owner),
  CATALOG_KEY_SHA256: hash(editor),
  DB: {
    prepare(query: string) {
      const stmt = sql.prepare(query);
      let params: (number | string | null | Uint8Array)[] = [];
      return {
        bind(...args: (number | string | null | ArrayBuffer)[]) {
          params = args.map((p) => (p instanceof ArrayBuffer ? new Uint8Array(p) : p));
          return this;
        },
        async run() {
          return { meta: stmt.run(...params) };
        },
        async all() {
          return { results: stmt.all(...params) };
        },
        async first() {
          return stmt.get(...params);
        },
      };
    },
  } as unknown as D1Database,
};
const request = (key: string, body?: FormData) =>
  new Request("https://example.test/api/admin/equipment", {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + key, Origin: "https://example.test" },
    body,
  });
async function change(data: object, file?: Uint8Array<ArrayBuffer>) {
  const form = new FormData();
  form.set("change", JSON.stringify(data));
  if (file) form.set("photo", new File([file], "photo.jpg", { type: "image/jpeg" }));
  return inventory(request(editor, form), env);
}
assert.equal((await listEquipment(env.DB)).length, products.length);
for (const [token, role] of [
  [owner, "owner"],
  [editor, "editor"],
]) {
  const list = (await (await inventory(request(token), env)).json()) as Inventory;
  assert.equal(list.role, role);
  assert.equal(list.items.length, 8);
}
assert.equal((await adminSettings(request(editor), env)).status, 401);
assert.equal((await adminLeads(request(editor), env)).status, 401);
const original = products[0];
const update = {
  id: original.id,
  action: "update",
  visible: false,
  revision: 0,
  product: { ...original, priceUsd: 325.5 },
};
assert.equal((await change(update)).status, 200);
assert.equal((await change(update)).status, 409);
assert.equal((await listEquipment(env.DB, false, original.id)).length, 0);
const hidden = (await listEquipment(env.DB, true, original.id))[0];
assert.equal(hidden.priceUsd, 325.5);
assert.equal(hidden.visible, false);
assert.equal((await change({ ...update, visible: true, revision: 1 })).status, 200);
assert.equal((await listEquipment(env.DB, false, original.id))[0].priceUsd, 325.5);
const draft = { action: "create", visible: false, revision: 0, product: { ...original, name: "New model" } };
assert.equal((await change({ ...draft, product: { ...original, category: "unknown" } })).status, 400);
const bytes = new Uint8Array([255, 216, 255, 1, 2, 255, 217]);
const { id } = (await (await change(draft, bytes)).json()) as { id: string };
assert.ok(id && id !== original.id);
const anon = new Request("https://example.test/");
assert.equal((await equipmentPhoto(anon, env, id)).status, 404);
assert.equal((await equipmentPhoto(request(editor), env, id)).status, 200);
assert.equal((await change({ ...update, id, revision: 1, visible: true })).status, 200);
assert.deepEqual(new Uint8Array(await (await equipmentPhoto(anon, env, id)).arrayBuffer()), bytes);
assert.equal((await change({ action: "delete", id, revision: 2, visible: false })).status, 200);
assert.equal((await equipmentPhoto(anon, env, id)).status, 404);
assert.equal((await listEquipment(env.DB, true)).length, products.length);
assert.equal((await change({ action: "delete", id: original.id, revision: 2, visible: false })).status, 200);
assert.equal((await listEquipment(env.DB, true, original.id)).length, 0);
sql.close();
console.log("PASS equipment roles, seed models, create, update, conflict, visibility, photo, deletion");
