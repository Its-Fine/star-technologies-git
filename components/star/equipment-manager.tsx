"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { categories, categoryName } from "@/lib/catalog";
import type { Equipment, Inventory, AdminApi } from "@/lib/equipment";
import { formatPrice } from "@/lib/money";

const endpoint = "/api/admin/equipment";
const blank: Equipment = {
  id: "",
  name: "",
  category: "racks",
  brand: "",
  description: "",
  source: "",
  priceUsd: null,
  specs: [{ label: "", value: "" }],
  visible: true,
  revision: 0,
};

async function compress(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw Error("Выберите JPG, PNG или WebP до 10 МБ.");
  const image = await createImageBitmap(file).catch(() => {
    throw Error("Не удалось открыть фото. Выберите другой файл.");
  });
  try {
    const canvas = document.createElement("canvas");
    for (const width of [1440, 1080, 800]) {
      const ratio = Math.min(1, width / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
      if (photo && photo.size <= 900000) return photo;
    }
    throw Error("Фото слишком большое. Попробуйте другое.");
  } finally {
    image.close();
  }
}

function Thumbnail({ item, api }: { item: Equipment; api: AdminApi }) {
  const [privateUrl, setUrl] = useState("");
  useEffect(() => {
    if (!item.image || item.visible) return;
    let active = true,
      url = "";
    api(item.image)
      .then((r) => r.blob())
      .then((blob) => {
        if (active) {
          url = URL.createObjectURL(blob);
          setUrl(url);
        }
      })
      .catch(() => {
        /* The category illustration remains available. */
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, item.image, item.visible]);
  return (
    <img
      alt=""
      loading="lazy"
      src={(item.visible ? item.image : privateUrl) || "/images/" + item.category + ".svg"}
    />
  );
}

export function EquipmentManager({ api, initial }: { api: AdminApi; initial: Equipment[] }) {
  const [items, setItems] = useState(initial);
  const [query, setQuery] = useState("");
  const [editing, edit] = useState<Equipment | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function reload() {
    setLoading(true);
    setError("");
    try {
      const data: Inventory = await (await api(endpoint)).json();
      setItems(data.items);
    } catch {
      setError("Не удалось обновить список. Нажмите «Обновить список» ещё раз.");
    } finally {
      setLoading(false);
    }
  }
  const found = items.filter((p) =>
    (p.name + " " + p.brand + " " + categoryName(p.category))
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function open(p: Equipment) {
    edit(p);
    setMessage("");
    setError("");
  }
  return (
    <section className="eq-list">
      <div className="eq-heading">
        <h1>Оборудование</h1>
        <button className="button primary" disabled={loading} onClick={() => open(blank)}>
          + Добавить оборудование
        </button>
      </div>
      <div className="eq-tools">
        <input
          type="search"
          aria-label="Поиск оборудования"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Модель, марка или категория"
        />
        <span>
          На сайте {items.filter((p) => p.visible).length} из {items.length}
        </span>
        <button
          className="text-button"
          disabled={loading}
          onClick={() => {
            setMessage("");
            void reload();
          }}
        >
          Обновить список
        </button>
      </div>
      {message && (
        <p role="status" className="eq-ok">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="eq-error">
          {error}
        </p>
      )}
      <div className="eq-rows">
        {found.map((p) => (
          <article key={p.id} className="eq-row">
            <Thumbnail item={p} api={api} />
            <div>
              <h3>{p.name}</h3>
              <small>
                {categoryName(p.category)} · {p.brand}
              </small>
            </div>
            <span className="eq-price">{formatPrice(p.priceUsd, "USD", null)}</span>
            {p.visible ? (
              <a className="eq-live" target="_blank" rel="noopener noreferrer" href={"/catalog/" + p.id}>
                На сайте ↗
              </a>
            ) : (
              <span className="eq-hidden">Скрыто</span>
            )}
            <button className="button secondary" disabled={loading} onClick={() => open(p)}>
              Изменить
            </button>
          </article>
        ))}
        {!found.length && <p>{query ? "Ничего не найдено. Измените запрос." : "Добавьте первую модель."}</p>}
      </div>
      {editing && (
        <EquipmentForm
          item={editing}
          api={api}
          cancel={() => edit(null)}
          done={(text) => {
            edit(null);
            setMessage(text);
            setQuery("");
            void reload();
          }}
        />
      )}
    </section>
  );
}

type FormProps = { item: Equipment; api: AdminApi; cancel: () => void; done: (text: string) => void };
function EquipmentForm({ item, api, cancel, done }: FormProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [specs, setSpecs] = useState(item.specs);
  const [visible, setVisible] = useState(item.visible);
  const [byRequest, setByRequest] = useState(item.priceUsd === null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const changed = useRef(false);
  function close() {
    if (!busy && (!changed.current || window.confirm("Закрыть без сохранения изменений?"))) cancel();
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function choose(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      setPhoto(await compress(file));
      setRemove(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(deleting: boolean) {
    if (busy) return;
    setError("");
    const fields = new FormData(form.current!);
    const field = (key: string) => String(fields.get(key) ?? "").trim();
    const pairs = specs
      .map((s) => ({ label: s.label.trim(), value: s.value.trim() }))
      .filter((s) => s.label || s.value);
    const product = {
      name: field("name"),
      brand: field("brand"),
      category: field("category"),
      description: field("description"),
      note: field("note"),
      source: field("source"),
      specs: pairs,
      priceUsd: byRequest ? null : Number(field("price").replace(",", ".")),
    };
    if (!deleting) {
      if (!product.name || !product.brand || !product.description)
        return setError("Заполните название, производителя и описание.");
      if (pairs.some((s) => !s.label || !s.value))
        return setError("Укажите название и значение каждой характеристики.");
      if (new Set(pairs.map((s) => s.label.toLowerCase())).size !== pairs.length)
        return setError("Названия характеристик должны отличаться.");
      if (product.source && !/^https:\/\//i.test(product.source))
        return setError("Ссылка должна начинаться с https://");
      if (!byRequest && !/^\d{1,9}([.,]\d{1,2})?$/.test(field("price")))
        return setError("Введите цену в долларах, например 1250,50.");
    }
    const body = new FormData();
    body.set(
      "change",
      JSON.stringify({
        action: deleting ? "delete" : item.id ? "update" : "create",
        revision: item.revision,
        id: item.id || undefined,
        visible,
        product: deleting ? undefined : product,
        removePhoto: remove,
      }),
    );
    if (photo && !deleting) body.set("photo", photo, "photo.jpg");
    setBusy(true);
    try {
      await api(endpoint, { method: "POST", body });
      done(
        deleting
          ? "Модель удалена."
          : visible
            ? "Сохранено. Модель опубликована на сайте."
            : "Сохранено. Модель скрыта от посетителей.",
      );
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      setConfirming(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!confirming) void save(false);
  }
  return (
    <dialog
      ref={dialog}
      className="eq-dialog"
      aria-labelledby="model-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <form
        onSubmit={submit}
        ref={form}
        onChange={() => {
          changed.current = true;
        }}
      >
        <div className="eq-bar">
          <h2 id="model-title">{item.id ? "Изменить оборудование" : "Добавить оборудование"}</h2>
          <button type="button" aria-label="Закрыть" onClick={close}>
            ×
          </button>
        </div>
        <fieldset className="eq-fields" disabled={busy || confirming}>
          <label className="wide">
            Название и артикул *
            <input
              name="name"
              required
              maxLength={180}
              defaultValue={item.name}
              placeholder="Например, Dell PowerEdge R650"
            />
          </label>
          <label>
            Производитель *<input name="brand" required maxLength={90} defaultValue={item.brand} />
          </label>
          <label>
            Категория *
            <select name="category" defaultValue={item.category}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="wide">
            Описание *
            <textarea rows={3} name="description" maxLength={3000} defaultValue={item.description} required />
          </label>
          <label>
            Цена в долларах США
            <input
              name="price"
              inputMode="decimal"
              placeholder="Например, 1250"
              required={!byRequest}
              defaultValue={item.priceUsd ?? ""}
              disabled={byRequest}
            />
          </label>
          <label className="eq-check">
            <input type="checkbox" checked={byRequest} onChange={(e) => setByRequest(e.target.checked)} />
            Цена по запросу
          </label>
          <div className="wide eq-photo">
            {preview ? (
              <img src={preview} alt="Новое фото" />
            ) : item.image && !remove ? (
              <Thumbnail item={item} api={api} />
            ) : null}
            <div>
              <label>
                Фотография
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    void choose(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <small>JPG, PNG или WebP до 10 МБ. Без фото останется иллюстрация категории.</small>
              {(photo || (item.image && !remove)) && (
                <button
                  className="text-button"
                  type="button"
                  onClick={() => {
                    changed.current = true;
                    setPhoto(null);
                    setRemove(true);
                  }}
                >
                  Убрать фото
                </button>
              )}
            </div>
          </div>
          <div className="wide eq-specs">
            <h3>Характеристики</h3>
            <small>Первые три видны в списке, остальные — внутри карточки.</small>
            {specs.map((pair, i) => (
              <div className="eq-pair" key={i}>
                <input
                  aria-label={"Характеристика " + (i + 1)}
                  value={pair.label}
                  placeholder="Мощность"
                  maxLength={90}
                  onChange={(e) =>
                    setSpecs(specs.map((s, j) => (j === i ? { ...s, label: e.target.value } : s)))
                  }
                />
                <input
                  aria-label={"Значение " + (i + 1)}
                  value={pair.value}
                  placeholder="1000 Вт"
                  maxLength={350}
                  onChange={(e) =>
                    setSpecs(specs.map((s, j) => (j === i ? { ...s, value: e.target.value } : s)))
                  }
                />
                <button
                  type="button"
                  aria-label={"Убрать характеристику " + (i + 1)}
                  onClick={() => {
                    changed.current = true;
                    setSpecs(specs.filter((_, j) => j !== i));
                  }}
                >
                  ×
                </button>
              </div>
            ))}
            {specs.length < 40 && (
              <button
                type="button"
                className="text-button"
                onClick={() => setSpecs([...specs, { label: "", value: "" }])}
              >
                + Добавить характеристику
              </button>
            )}
          </div>
          <label className="wide">
            Ссылка на спецификацию
            <input
              type="url"
              name="source"
              placeholder="https://"
              defaultValue={item.source}
              maxLength={1400}
            />
          </label>
          <label className="wide">
            Примечание
            <textarea name="note" rows={2} defaultValue={item.note ?? ""} maxLength={1500} />
          </label>
          <label className="wide eq-check">
            <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
            Показывать на сайте
          </label>
        </fieldset>
        <div className="eq-bottom">
          {error && (
            <p role="alert" className="eq-error">
              {error}
            </p>
          )}
          {confirming ? (
            <>
              <p role="alert">
                Удалить «{item.name}» без возможности восстановления? Чтобы временно убрать модель, снимите
                галочку «Показывать на сайте».
              </p>
              <div className="eq-actions">
                <button
                  type="button"
                  disabled={busy}
                  className="button secondary"
                  onClick={() => setConfirming(false)}
                >
                  Вернуться
                </button>
                <button
                  type="button"
                  className="button eq-danger"
                  disabled={busy}
                  onClick={() => void save(true)}
                >
                  Удалить навсегда
                </button>
              </div>
            </>
          ) : (
            <div className="eq-actions">
              {item.id && (
                <button
                  type="button"
                  disabled={busy}
                  className="eq-remove"
                  onClick={() => setConfirming(true)}
                >
                  Удалить
                </button>
              )}
              <button className="button secondary" type="button" disabled={busy} onClick={close}>
                Отмена
              </button>
              <button className="button primary" disabled={busy} type="submit">
                {busy ? "Подождите…" : "Сохранить"}
              </button>
            </div>
          )}
        </div>
      </form>
    </dialog>
  );
}
