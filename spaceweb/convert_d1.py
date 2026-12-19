"""Convert a trusted STAR D1 export offline. No network, no site keys."""
import argparse
import base64
import os
from pathlib import Path
import sqlite3
import tempfile

LEAD = ("id,request_key,name,company,email,phone,location,message,product,currency,"
        "created_at,consent_version,attachment_name,attachment_type,attachment_size,crm_status")


def value(x):
    if x is None:
        return "NULL"
    if isinstance(x, int):
        return str(x)
    if isinstance(x, str):
        x = x.encode("utf-8")
    if not isinstance(x, bytes):
        raise ValueError("Unexpected column type")
    return "X'" + x.hex() + "'"


def convert(db, output):
    def insert(table, fields, row):
        output.write(f"INSERT INTO star_{table} ({fields}) VALUES (")
        output.write(",".join(map(value, row)) + ");\n")

    tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if not {"settings", "leads"} <= tables:
        raise ValueError("Expected complete STAR export")
    output.write("SET NAMES utf8mb4;\nSTART TRANSACTION;\n")
    for row in db.execute("SELECT key,value FROM settings WHERE key='usd_rub'"):
        insert("settings", "name,value", row)
    products = leads = files = 0
    if "equipment" in tables:
        for row in db.execute("SELECT id,data,visible,revision,photo,rowid FROM equipment ORDER BY rowid"):
            insert("equipment", "id,data,visible,revision,photo,created", row)
            products += 1
    for row in db.execute(f"SELECT {LEAD},attachment_data,attachment_key FROM leads"):
        lead, payload, external = row[:-2], row[-2], row[-1]
        data = base64.b64decode(payload or "", validate=True)
        if len(data) != (lead[-2] or 0) or (external and not data):
            raise ValueError("Attachment missing")
        insert("leads", LEAD, lead)
        leads += 1
        if data:
            files += 1
            size = 262144
            for offset in range(0, len(data), size):
                insert("files", "lead_id,part,content", (lead[0], offset // size, data[offset:offset+size]))
    output.write("COMMIT;\n")
    return products, leads, files


def main():
    parser = argparse.ArgumentParser(description="Перенос из D1 в пустые таблицы STAR на MySQL")
    parser.add_argument("source", type=Path, help="Собственная полная выгрузка D1 в SQL")
    source = parser.parse_args().source
    target = source.with_name("star-mysql.private.sql")
    if target.exists():
        raise SystemExit("Файл star-mysql.private.sql уже существует. Выберите другую папку.")
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA trusted_schema=OFF")
    db.setlimit(sqlite3.SQLITE_LIMIT_ATTACHED, 0)
    try:
        db.executescript(source.read_text(encoding="utf-8-sig"))
        with tempfile.TemporaryFile(mode="w+t", encoding="ascii", dir=target.parent) as tmp:
            products, leads, files = convert(db, tmp)
            tmp.seek(0)
            with open(target, "x", encoding="ascii", newline="\n",
                      opener=lambda p, flags: os.open(p, flags, 0o600)) as out:
                for line in tmp:
                    out.write(line)
    except (OSError, sqlite3.Error, ValueError):
        raise SystemExit("Ошибка. Проверьте полноту SQL, вложения и место на диске. Не импортируйте неполный файл.") from None
    finally:
        db.close()
    print(f"Готово. Записей об изменениях каталога — {products}, заявок — {leads}, файлов — {files}.")
    print("star-mysql.private.sql содержит закрытые данные. Не публикуйте его.")


if __name__ == "__main__":
    main()
