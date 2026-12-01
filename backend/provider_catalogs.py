import sqlite3
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Generator

from backend.users import UserError
from init_db import connect_database


MAX_CATALOG_SIZE_BYTES = 50 * 1024 * 1024
CATALOG_TYPES = {
    "application/pdf": (".pdf", lambda data: data.startswith(b"%PDF-")),
    "image/gif": (".gif", lambda data: data.startswith((b"GIF87a", b"GIF89a"))),
    "image/jpeg": (".jpg", lambda data: data.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (
        ".webp",
        lambda data: data.startswith(b"RIFF") and data[8:12] == b"WEBP",
    ),
}


@contextmanager
def _connection(
    database_path: Path,
) -> Generator[sqlite3.Connection, None, None]:
    connection = connect_database(database_path)
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def _validate_catalog(
    catalog_name: str,
    original_filename: str,
    content_type: str,
    content: bytes,
) -> tuple[str, str, str, str]:
    name = catalog_name.strip()
    if not name or len(name) > 150:
        raise UserError("El nombre del catálogo es obligatorio y no debe superar 150 caracteres.")
    if not original_filename.strip():
        raise UserError("El archivo debe tener un nombre válido.")
    if len(content) < 1:
        raise UserError("El archivo está vacío.")
    if len(content) > MAX_CATALOG_SIZE_BYTES:
        raise UserError("El tamaño máximo por archivo es 50 MB.")

    normalized_type = content_type.split(";", 1)[0].strip().lower()
    type_details = CATALOG_TYPES.get(normalized_type)
    if type_details is None:
        raise UserError("Solo se permiten catálogos PDF o imágenes PNG, JPEG, GIF y WebP.")
    extension, signature_check = type_details
    if not signature_check(content):
        raise UserError("El contenido del archivo no coincide con su formato declarado.")

    safe_filename = original_filename.replace("\\", "/").rsplit("/", 1)[-1].strip()
    safe_filename = "".join(char for char in safe_filename if char.isprintable())[:255]
    if not safe_filename:
        raise UserError("El archivo debe tener un nombre válido.")
    return name, safe_filename, normalized_type, extension


def list_provider_catalogs(
    database_path: Path, provider_id: int
) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        provider = connection.execute(
            "SELECT 1 FROM proveedor WHERE proveedor_id = ?", (provider_id,)
        ).fetchone()
        if provider is None:
            raise UserError("No se encontró el proveedor solicitado.", 404)
        rows = connection.execute(
            """
            SELECT c.catalogo_id, c.proveedor_id, c.nombre, c.version,
                   c.nombre_archivo, c.content_type, c.tamano_bytes,
                   c.subido_por, c.subido_por_nombre AS actor_nombre,
                   c.fecha_carga,
                   CASE WHEN c.version = (
                       SELECT MAX(previous.version)
                       FROM proveedor_catalogo AS previous
                       WHERE previous.proveedor_id = c.proveedor_id
                         AND previous.nombre = c.nombre COLLATE NOCASE
                   ) THEN 1 ELSE 0 END AS vigente
            FROM proveedor_catalogo AS c
            WHERE c.proveedor_id = ?
            ORDER BY c.nombre COLLATE NOCASE, c.version DESC
            """,
            (provider_id,),
        ).fetchall()
    catalogs = []
    for row in rows:
        catalog = dict(row)
        catalog["vigente"] = bool(catalog["vigente"])
        catalogs.append(catalog)
    return catalogs


def save_provider_catalog(
    database_path: Path,
    provider_id: int,
    actor_legajo: str,
    catalog_name: str,
    original_filename: str,
    content_type: str,
    content: bytes,
) -> dict[str, Any]:
    name, safe_filename, normalized_type, stored_extension = _validate_catalog(
        catalog_name, original_filename, content_type, content
    )
    storage_dir = database_path.parent / "provider_catalogs" / str(provider_id)
    stored_filename = "{}{}".format(uuid.uuid4().hex, stored_extension)
    stored_path = storage_dir / stored_filename
    file_created = False
    committed = False

    try:
        with _connection(database_path) as connection:
            connection.execute("BEGIN IMMEDIATE")
            provider = connection.execute(
                "SELECT inactivo FROM proveedor WHERE proveedor_id = ?",
                (provider_id,),
            ).fetchone()
            if provider is None:
                raise UserError("No se encontró el proveedor solicitado.", 404)
            if provider["inactivo"]:
                raise UserError("No se pueden cargar catálogos a un proveedor dado de baja.", 409)
            actor = connection.execute(
                "SELECT nombres, apellidos FROM personal WHERE legajo = ?",
                (actor_legajo,),
            ).fetchone()
            if actor is None:
                raise UserError("No se encontró al usuario que realiza la carga.", 401)
            actor_name = "{} {}".format(actor["nombres"], actor["apellidos"]).strip()

            version = connection.execute(
                """
                SELECT COALESCE(MAX(version), 0) + 1
                FROM proveedor_catalogo
                WHERE proveedor_id = ? AND nombre = ? COLLATE NOCASE
                """,
                (provider_id, name),
            ).fetchone()[0]

            try:
                storage_dir.mkdir(parents=True, exist_ok=True)
                with stored_path.open("xb") as catalog_file:
                    catalog_file.write(content)
                file_created = True
            except OSError as error:
                if stored_path.exists():
                    stored_path.unlink()
                raise UserError("No se pudo guardar el archivo del catálogo.", 500) from error

            cursor = connection.execute(
                """
                INSERT INTO proveedor_catalogo
                    (proveedor_id, nombre, version, nombre_archivo, stored_filename,
                     content_type, tamano_bytes, subido_por, subido_por_nombre)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    provider_id,
                    name,
                    version,
                    safe_filename,
                    stored_filename,
                    normalized_type,
                    len(content),
                    actor_legajo,
                    actor_name,
                ),
            )
            row = connection.execute(
                """
                SELECT catalogo_id, proveedor_id, nombre, version,
                       nombre_archivo, content_type, tamano_bytes,
                       subido_por, subido_por_nombre AS actor_nombre, fecha_carga
                FROM proveedor_catalogo
                WHERE catalogo_id = ?
                """,
                (cursor.lastrowid,),
            ).fetchone()
            result = dict(row)

        committed = True
        result["vigente"] = True
        return result
    finally:
        if file_created and not committed and stored_path.exists():
            stored_path.unlink()


def read_provider_catalog(
    database_path: Path, provider_id: int, catalog_id: int
) -> tuple[dict[str, Any], bytes]:
    with _connection(database_path) as connection:
        row = connection.execute(
            """
            SELECT catalogo_id, proveedor_id, nombre, version, nombre_archivo,
                   stored_filename, content_type, tamano_bytes
            FROM proveedor_catalogo
            WHERE proveedor_id = ? AND catalogo_id = ?
            """,
            (provider_id, catalog_id),
        ).fetchone()
    if row is None:
        raise UserError("No se encontró el archivo del catálogo solicitado.", 404)

    stored_filename = row["stored_filename"]
    if Path(stored_filename).name != stored_filename:
        raise UserError("La ubicación del catálogo no es válida.", 500)
    type_details = CATALOG_TYPES.get(row["content_type"])
    if type_details is None or not stored_filename.endswith(type_details[0]):
        raise UserError("El formato del catálogo almacenado no es válido.", 500)
    stored_path = database_path.parent / "provider_catalogs" / str(provider_id) / stored_filename
    try:
        with stored_path.open("rb") as catalog_file:
            content = catalog_file.read(MAX_CATALOG_SIZE_BYTES + 1)
    except OSError as error:
        raise UserError("No se encontró el archivo del catálogo en el almacenamiento.", 404) from error

    if len(content) > MAX_CATALOG_SIZE_BYTES:
        raise UserError("El archivo almacenado supera el tamaño permitido.", 500)
    if (
        len(content) != row["tamano_bytes"]
        or not type_details[1](content)
    ):
        raise UserError("El archivo almacenado está incompleto.", 500)
    return dict(row), content
