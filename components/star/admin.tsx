"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { AdminApi, Inventory } from "@/lib/equipment";
import { EquipmentManager } from "./equipment-manager";
import "./equipment.css";

export default function Admin() {
  return <AdminPanel spaceweb={false} />;
}

export function AdminPanel({ spaceweb }: { spaceweb: boolean }) {
  const [session, setSession] = useState<{ key: string; inventory: Inventory } | null>(null);
  const [panel, setPanel] = useState<"catalog" | "owner">("catalog");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function client(key: string): AdminApi {
    return async (path, options = {}) => {
      const response = await fetch(path, {
        ...options,
        cache: "no-store",
        redirect: "error",
        method: spaceweb && options.method === "PUT" ? "POST" : options.method,
        headers: {
          ...options.headers,
          ...(spaceweb ? { "X-Star-Key": key } : { Authorization: "Bearer " + key }),
        },
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Сервис недоступен. Попробуйте ещё раз.");
      }
      return response;
    };
  }
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (spaceweb && !window.isSecureContext) {
      setError("Откройте панель по защищённому адресу https://");
      return;
    }
    const key = String(new FormData(event.currentTarget).get("access")).trim();
    setBusy(true);
    setError("");
    try {
      const inventory: Inventory = await (await client(key)("/api/admin/equipment")).json();
      setSession({ key, inventory });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main id="main" className="container admin-panel">
      {!session ? (
        <form onSubmit={login} className="eq-login">
          <span className="eyebrow">STAR / УПРАВЛЕНИЕ</span>
          <h1>Вход в панель</h1>
          <label>
            Ключ доступа
            <input name="access" type="password" autoComplete="off" placeholder="Вставьте ключ" required />
          </label>
          {error && (
            <p role="alert" className="eq-error">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? "Открываем…" : "Войти"}
          </button>
          <p className="muted small">Ключ действует в этой вкладке до выхода или обновления страницы.</p>
        </form>
      ) : (
        <>
          <div className="eq-top">
            <span className="eyebrow">
              STAR / {session.inventory.role === "owner" ? "ВЛАДЕЛЕЦ" : "РЕДАКТОР"}
            </span>
            <a href="/catalog" target="_blank" rel="noopener noreferrer">
              Открыть каталог ↗
            </a>
            <button
              className="text-button"
              onClick={() => {
                setSession(null);
                setPanel("catalog");
              }}
            >
              Выйти
            </button>
          </div>
          {session.inventory.role === "owner" && (
            <nav className="eq-tabs" aria-label="Управление">
              <button aria-pressed={panel === "catalog"} onClick={() => setPanel("catalog")}>
                Оборудование
              </button>
              <button aria-pressed={panel === "owner"} onClick={() => setPanel("owner")}>
                Заявки и валюта
              </button>
            </nav>
          )}
          <div hidden={panel !== "catalog"}>
            <EquipmentManager api={client(session.key)} initial={session.inventory.items} />
          </div>
          {panel === "owner" && session.inventory.role === "owner" && (
            <OwnerTools api={client(session.key)} />
          )}
        </>
      )}
    </main>
  );
}

type Row = {
  id: string;
  created_at: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  location: string;
  message: string;
  product: string;
  currency: string;
  hasAttachment: boolean;
  attachment_name: string;
  crm_status: string;
};
function OwnerTools({ api }: { api: AdminApi }) {
  const [rows, setRows] = useState<Row[]>([]),
    [rate, setRate] = useState(""),
    [message, setMessage] = useState(""),
    [ready, setReady] = useState(false),
    [next, setNext] = useState<number | null>(null),
    [busy, setBusy] = useState(false);
  async function load(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const [leads, settings] = await Promise.all([
        (await api("/api/admin/leads")).json() as Promise<{ leads: Row[]; nextBefore: number | null }>,
        (await api("/api/admin/settings")).json() as Promise<{ usdRub: number | null }>,
      ]);
      setRows(leads.leads);
      setNext(leads.nextBefore);
      setRate(settings.usdRub ? String(settings.usdRub) : "");
      setReady(true);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function saveRate(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usdRub: rate }),
      });
      setMessage("Курс сохранён. На новых страницах применяется обновлённое значение.");
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  async function file(row: Row) {
    try {
      const res = await api(`/api/admin/leads/${row.id}/attachment`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = row.attachment_name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  async function more() {
    if (!next) return;
    try {
      const data = (await (await api(`/api/admin/leads?before=${next}`)).json()) as {
        leads: Row[];
        nextBefore: number | null;
      };
      setRows((r) => [...r, ...data.leads]);
      setNext(data.nextBefore);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  async function retry(row: Row) {
    try {
      const data = (await (await api(`/api/admin/leads/${row.id}/retry`, { method: "POST" })).json()) as {
        sent: boolean;
      };
      setMessage(data.sent ? "Заявка передана в CRM." : "CRM не приняла заявку. Данные сохранены на сайте.");
      setRows((r) =>
        r.map((l) => (l.id === row.id ? { ...l, crm_status: data.sent ? "sent" : "error" } : l)),
      );
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <section>
      <button className="text-button" disabled={busy} onClick={() => load()}>
        {busy ? "Загрузка…" : "Обновить заявки и курс"}
      </button>
      {message && <p role="status">{message}</p>}
      {ready && (
        <>
          <form className="admin-rate" onSubmit={saveRate}>
            <label>
              Курс: 1 USD ={" "}
              <input
                aria-label="Рублей за доллар"
                type="number"
                min="0.0001"
                max="100000"
                step="any"
                required
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />{" "}
              ₽
            </label>
            <button className="button secondary">Сохранить курс</button>
            <small>Это курс компании, не автоматическая котировка.</small>
          </form>
          <h2 style={{ fontSize: 26, marginBottom: 20 }}>Заявки · {rows.length}</h2>
          {!rows.length ? (
            <p>Заявок пока нет.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Номер / дата</th>
                    <th>Контакт</th>
                    <th>Запрос</th>
                    <th>Вложение / CRM</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.id}
                        <br />
                        {new Date(r.created_at).toLocaleString("ru-RU")}
                        <br />
                        {r.currency}
                      </td>
                      <td>
                        {r.name}
                        <br />
                        {r.company}
                        <br />
                        <a href={`mailto:${r.email}`}>{r.email}</a>
                        <br />
                        {r.phone}
                        <br />
                        {r.location}
                      </td>
                      <td>
                        <p>{r.message}</p>
                      </td>
                      <td>
                        {r.hasAttachment && (
                          <button className="text-button" onClick={() => file(r)}>
                            Скачать ТЗ
                          </button>
                        )}
                        <p>CRM: {r.crm_status}</p>
                        {r.crm_status !== "sent" && (
                          <button className="text-button" onClick={() => retry(r)}>
                            Передать в CRM
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {next && (
            <button className="button secondary" onClick={more}>
              Загрузить ещё
            </button>
          )}
        </>
      )}
    </section>
  );
}
