"""Apply PostgreSQL immutability triggers & trigram indexes without needing psql."""
from pathlib import Path
from sqlalchemy import text

from app.core.database import engine


def main() -> None:
    sql_path = Path(__file__).resolve().parents[1] / "app" / "sql" / "postgres_triggers.sql"
    sql = sql_path.read_text(encoding="utf-8")
    with engine.begin() as conn:
        if conn.dialect.name != "postgresql":
            raise SystemExit(f"Refusing to apply PostgreSQL triggers on dialect: {conn.dialect.name}")
        conn.execute(text(sql))
    print("Applied PostgreSQL triggers and trigram indexes successfully.")


if __name__ == "__main__":
    main()
