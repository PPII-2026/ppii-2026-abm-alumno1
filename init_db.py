import argparse
import sqlite3
from pathlib import Path


DEFAULT_DATABASE = Path(__file__).with_name("bomberos.db")
SCHEMA_FILE = Path(__file__).with_name("schema.sql")
DEFAULT_RANKS = (
    "Bombero",
    "Cabo",
    "Cabo primero",
    "Sargento",
    "Sargento primero",
    "sub oficial principal",
    "sub oficial mayor",
    "oficial ayudante",
    "oficial inspector",
    "oficial principal",
    "subcomandante",
    "comandante",
    "comandante mayor",
    "comandante general",
)


def connect_database(database_path: Path = DEFAULT_DATABASE) -> sqlite3.Connection:
    connection = sqlite3.connect(database_path)
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialize_database(database_path: Path) -> None:
    schema = SCHEMA_FILE.read_text(encoding="utf-8")
    database_path.parent.mkdir(parents=True, exist_ok=True)

    connection = connect_database(database_path)
    try:
        connection.execute("PRAGMA foreign_keys = ON")
        connection.executescript(schema)
        connection.executemany(
            "INSERT OR IGNORE INTO rango (nombre) VALUES (?)",
            ((rank,) for rank in DEFAULT_RANKS),
        )
        connection.commit()
        violations = connection.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise sqlite3.IntegrityError(
                f"Se encontraron referencias foráneas inválidas: {violations}"
            )
    finally:
        connection.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Crea el esquema SQLite inicial del sistema de ropa de bomberos."
    )
    parser.add_argument(
        "--db",
        type=Path,
        default=DEFAULT_DATABASE,
        help=f"ruta del archivo SQLite (por defecto: {DEFAULT_DATABASE})",
    )
    args = parser.parse_args()

    initialize_database(args.db)
    print(f"Base de datos lista: {args.db}")


if __name__ == "__main__":
    main()
