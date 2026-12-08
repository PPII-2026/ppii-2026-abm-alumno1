import argparse
import hashlib
import secrets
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

DEFAULT_PERMISSIONS = (
    ("Administrador", "Acceso completo a la administración del sistema."),
    ("Gestionar usuarios", "Crear, modificar, consultar y dar de baja usuarios."),
    ("Gestionar permisos", "Asignar o quitar permisos a los usuarios."),
    ("Gestionar stock", "Administrar categorías, prendas y el historial del stock."),
    ("Gestionar proveedores y catálogos", "Administrar proveedores y sus catálogos."),
    ("Gestionar asignaciones y devoluciones", "Asignar prendas al personal y devolverlas al stock."),
    ("Revisar solicitudes de prendas", "Consultar y confirmar solicitudes de cambio de estado."),
    ("Gestionar planillas de entrega", "Crear, consultar, imprimir y archivar planillas de entrega de equipamiento."),
    ("Ver historial de usuarios y permisos", "Consultar el historial de cambios de usuarios y permisos."),
    ("Consultar stock sin modificarlo", "Consultar prendas, categorías y movimientos de stock sin realizar cambios."),
)

DEFAULT_CLOTHING_STATES = (
    "Disponible",
    "En uso",
    "En garantía",
    "En reparación",
    "Dañado",
)

DEFAULT_CLOTHING_TYPES = (
    ("TRAJE DE GALA", "TG"),
    ("GORRA DE GALA", "GG"),
    ("CORBATA", "CO"),
    ("PANTALON 1/2 GALA", "PTG"),
    ("CAMISA 1/2 GALA", "CSG"),
    ("PAR DE BORCEGUIES", "PDB"),
    ("ZAPATOS", "ZAP"),
    ("CAMPERA 1/2 GALA", "CPG"),
    ("OBEROL DE FAJINA", "ODF"),
    ("CASCO DE INCENDIO", "CDI"),
    ("CASCO DE RESCATE", "CDR"),
    ("CAMPERA AZUL", "CAZ"),
    ("CINTO DE COMBATE", "CDC"),
    ("CINTO 1/2 GALA", "CTG"),
    ("BOTAS DE INCENDIO", "BDI"),
    ("BOLSA DE LONA", "BDL"),
    ("MOCHILA", "MOC"),
    ("ANTIPARRAS", "ANT"),
    ("GUANTES COMUNES", "GCO"),
    ("GUANTES DE INCENDIO", "GDI"),
    ("MONJA", "MON"),
    ("HANDY", "HAN"),
    ("CHAQUETON ESTRUCTURAL", "CHE"),
    ("PANTALON ESTRUCTURAL", "PAE"),
    ("CARAMAGNOLA", "CRM"),
    ("CARNET DE BOMBERO", "CDB"),
    ("CARNET DE IOMA", "CMI"),
    ("GORRA", "GOR"),
    ("INSIGNIA DE CHOFER", "IDC"),
    ("JERARQUIA DE PECHO", "JDP"),
    ("JERARQUIA DE HOMBROS", "JDH"),
    ("INSIGNIAS ESPECIALES", "IES"),
    ("CHOMBA", "CHO"),
    ("PANTALON DE RIPSTOP", "PDR"),
    ("TRICOTA", "TRI"),
    ("REMERA DE GIMNASIA", "RDG"),
)


def connect_database(database_path: Path = DEFAULT_DATABASE) -> sqlite3.Connection:
    connection = sqlite3.connect(database_path)
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def _ensure_inventory_columns(connection: sqlite3.Connection) -> None:
    columns = {
        row[1] for row in connection.execute("PRAGMA table_info(ropa_stock)")
    }
    if "fecha_carga" not in columns:
        connection.execute("ALTER TABLE ropa_stock ADD COLUMN fecha_carga TEXT")
    if "impreso" not in columns:
        connection.execute(
            "ALTER TABLE ropa_stock ADD COLUMN impreso INTEGER NOT NULL DEFAULT 0 "
            "CHECK (impreso IN (0, 1))"
        )
    if "fecha_impresion" not in columns:
        connection.execute("ALTER TABLE ropa_stock ADD COLUMN fecha_impresion TEXT")
    if "sin_garantia" not in columns:
        connection.execute(
            "ALTER TABLE ropa_stock ADD COLUMN sin_garantia INTEGER NOT NULL "
            "DEFAULT 0 CHECK (sin_garantia IN (0, 1))"
        )
    if "sin_vencimiento" not in columns:
        connection.execute(
            "ALTER TABLE ropa_stock ADD COLUMN sin_vencimiento INTEGER NOT NULL "
            "DEFAULT 0 CHECK (sin_vencimiento IN (0, 1))"
        )
    if "talla" not in columns:
        connection.execute("ALTER TABLE ropa_stock ADD COLUMN talla TEXT")
    if "sin_talla" not in columns:
        connection.execute(
            "ALTER TABLE ropa_stock ADD COLUMN sin_talla INTEGER NOT NULL "
            "DEFAULT 0 CHECK (sin_talla IN (0, 1))"
        )


def _ensure_provider_columns(connection: sqlite3.Connection) -> None:
    columns = {
        row[1] for row in connection.execute("PRAGMA table_info(proveedor)")
    }
    if "inactivo" not in columns:
        connection.execute(
            "ALTER TABLE proveedor ADD COLUMN inactivo INTEGER NOT NULL DEFAULT 0 "
            "CHECK (inactivo IN (0, 1))"
        )


def initialize_database(database_path: Path) -> None:
    schema = SCHEMA_FILE.read_text(encoding="utf-8")
    database_path.parent.mkdir(parents=True, exist_ok=True)

    connection = connect_database(database_path)
    try:
        connection.execute("PRAGMA foreign_keys = ON")
        connection.executescript(schema)
        _ensure_inventory_columns(connection)
        _ensure_provider_columns(connection)
        connection.executemany(
            "INSERT OR IGNORE INTO rango (nombre) VALUES (?)",
            ((rank,) for rank in DEFAULT_RANKS),
        )
        connection.executemany(
            "INSERT OR IGNORE INTO perms (nombre, descripcion) VALUES (?, ?)",
            DEFAULT_PERMISSIONS,
        )
        connection.executemany(
            "INSERT OR IGNORE INTO ropa_estado (nombre) VALUES (?)",
            ((state,) for state in DEFAULT_CLOTHING_STATES),
        )
        connection.executemany(
            "INSERT OR IGNORE INTO ropa_tipo (nombre, iniciales) VALUES (?, ?)",
            DEFAULT_CLOTHING_TYPES,
        )
        if (
            database_path == DEFAULT_DATABASE
            and connection.execute(
                "SELECT 1 FROM personal WHERE legajo = 'admin'"
            ).fetchone() is None
        ):
            salt = secrets.token_bytes(16)
            digest = hashlib.pbkdf2_hmac("sha256", b"admin123", salt, 600_000)
            password_hash = "pbkdf2_sha256$600000${}${}".format(
                salt.hex(), digest.hex()
            )
            connection.execute(
                """
                INSERT INTO personal
                    (legajo, nombres, apellidos, rango_id, pass_hashed, reserva)
                VALUES ('admin', 'Administrador', 'Sistema', 1, ?, 0)
                """,
                (password_hash,),
            )
            connection.execute(
                """
                INSERT INTO personal_perms (perm_id, legajo, activo)
                SELECT perm_id, 'admin', 1
                FROM perms
                WHERE nombre IN ('Administrador', 'Gestionar usuarios', 'Gestionar permisos')
                """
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
