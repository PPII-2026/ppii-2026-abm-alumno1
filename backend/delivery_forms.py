import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Any, Generator

from backend.users import UserError
from init_db import connect_database


MAX_PROOF_SIZE_BYTES = 15 * 1024 * 1024
PROOF_TYPES = {
    "image/jpeg": (".jpg", lambda content: content.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda content: content.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (
        ".webp",
        lambda content: content.startswith(b"RIFF") and content[8:12] == b"WEBP",
    ),
}


@contextmanager
def _connection(database_path: Path) -> Generator[sqlite3.Connection, None, None]:
    connection = connect_database(database_path)
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def _text(data: dict[str, Any], field: str, label: str, limit: int) -> str:
    value = data.get(field, "")
    if not isinstance(value, str):
        raise UserError(f"El campo {label} no es válido.")
    value = value.strip()
    if len(value) > limit:
        raise UserError(f"El campo {label} no debe superar {limit} caracteres.")
    return value


def _required_legajo(data: dict[str, Any]) -> str:
    legajo = data.get("legajo")
    if not isinstance(legajo, str) or not legajo.strip():
        raise UserError("Seleccione un bombero.")
    return legajo.strip()


def _year(data: dict[str, Any]) -> int:
    value = data.get("anio")
    if isinstance(value, bool):
        raise UserError("El año de la planilla no es válido.")
    if isinstance(value, int):
        year = value
    elif isinstance(value, str) and re.fullmatch(r"\d{4}", value):
        year = int(value)
    else:
        raise UserError("El año de la planilla debe tener cuatro dígitos.")
    if year < 1900 or year > 9999:
        raise UserError("El año de la planilla debe ser válido.")
    return year


def _boolean(value: Any, label: str) -> int:
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, int) and value in (0, 1):
        return value
    raise UserError(f"El campo {label} no es válido.")


def _form_items(
    connection: sqlite3.Connection, submitted_items: Any
) -> list[dict[str, Any]]:
    types = connection.execute(
        "SELECT ropatipo_id, nombre FROM ropa_tipo ORDER BY nombre COLLATE NOCASE"
    ).fetchall()
    if not isinstance(submitted_items, list):
        raise UserError("La lista de prendas de la planilla no es válida.")
    by_id = {}
    for item in submitted_items:
        if not isinstance(item, dict):
            raise UserError("Una prenda de la planilla no es válida.")
        type_id = item.get("ropatipo_id")
        if isinstance(type_id, bool):
            raise UserError("El tipo de ropa seleccionado no es válido.")
        if isinstance(type_id, str) and type_id.isdecimal():
            type_id = int(type_id)
        if not isinstance(type_id, int) or type_id < 1 or type_id in by_id:
            raise UserError("El tipo de ropa seleccionado no es válido.")
        by_id[type_id] = item

    type_ids = {row["ropatipo_id"] for row in types}
    if set(by_id) != type_ids:
        raise UserError(
            "La planilla debe incluir todos los tipos de ropa vigentes. Actualice la página e intente nuevamente."
        )

    result = []
    for clothing_type in types:
        item = by_id[clothing_type["ropatipo_id"]]
        result.append(
            {
                "ropatipo_id": clothing_type["ropatipo_id"],
                "tipo_nombre": clothing_type["nombre"],
                "numero_control": _text(item, "numero_control", "número de control", 80),
                "talla": _text(item, "talla", "talle", 30),
                "observaciones": _text(item, "observaciones", "observaciones", 500),
                "propio": _boolean(item.get("propio", False), "propio"),
                "del_cuartel": _boolean(item.get("del_cuartel", False), "del cuartel"),
            }
        )
    return result


def list_delivery_form_options(database_path: Path) -> dict[str, list[dict[str, Any]]]:
    with _connection(database_path) as connection:
        people = connection.execute(
            """
            SELECT p.legajo, p.nombres, p.apellidos, r.nombre AS rango
            FROM personal AS p
            JOIN rango AS r ON r.rango_id = p.rango_id
            WHERE p.inactivo = 0
            ORDER BY p.apellidos COLLATE NOCASE, p.nombres COLLATE NOCASE, p.legajo
            """
        ).fetchall()
        clothing_types = connection.execute(
            """
            SELECT ropatipo_id, nombre, iniciales
            FROM ropa_tipo
            ORDER BY nombre COLLATE NOCASE
            """
        ).fetchall()
    return {
        "bomberos": [dict(person) for person in people],
        "tipos_ropa": [dict(clothing_type) for clothing_type in clothing_types],
    }


def list_delivery_forms(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        forms = connection.execute(
            """
            SELECT f.planilla_id, f.legajo, f.bombero_nombre, f.bombero_rango,
                   f.casillero, f.anio, f.fecha_control, f.observaciones,
                   f.creado_por, f.creado_por_nombre, f.fecha_creacion,
                   proof.nombre_archivo AS comprobante_nombre,
                   proof.content_type AS comprobante_tipo,
                   proof.tamano_bytes AS comprobante_tamano,
                   proof.subido_por_nombre AS comprobante_subido_por,
                   proof.fecha_carga AS comprobante_fecha_carga
            FROM entrega_planilla AS f
            LEFT JOIN entrega_planilla_comprobante AS proof
                ON proof.planilla_id = f.planilla_id
            ORDER BY f.planilla_id DESC
            """
        ).fetchall()
        items = connection.execute(
            """
            SELECT i.planilla_id, i.ropatipo_id, i.tipo_nombre, i.numero_control,
                   i.talla, i.observaciones, i.propio, i.del_cuartel
            FROM entrega_planilla_item AS i
            JOIN entrega_planilla AS f ON f.planilla_id = i.planilla_id
            ORDER BY f.planilla_id DESC, i.tipo_nombre COLLATE NOCASE
            """
        ).fetchall()

    forms_by_id = {form["planilla_id"]: dict(form) for form in forms}
    for form in forms_by_id.values():
        form["items"] = []
        form["tiene_comprobante"] = form["comprobante_nombre"] is not None
    for item in items:
        form = forms_by_id[item["planilla_id"]]
        form["items"].append(
            {
                "ropatipo_id": item["ropatipo_id"],
                "tipo_nombre": item["tipo_nombre"],
                "numero_control": item["numero_control"],
                "talla": item["talla"],
                "observaciones": item["observaciones"],
                "propio": bool(item["propio"]),
                "del_cuartel": bool(item["del_cuartel"]),
            }
        )
    return list(forms_by_id.values())


def create_delivery_form(
    database_path: Path, actor_legajo: str, data: dict[str, Any]
) -> dict[str, Any]:
    legajo = _required_legajo(data)
    casillero = _text(data, "casillero", "casillero", 40)
    year = _year(data)
    fecha_control = data.get("fecha_control")
    if not isinstance(fecha_control, str) or not re.fullmatch(
        r"\d{4}-\d{2}-\d{2}", fecha_control
    ):
        raise UserError("La fecha de control no es válida.")
    try:
        if date.fromisoformat(fecha_control).isoformat() != fecha_control:
            raise ValueError
    except ValueError:
        raise UserError("La fecha de control no es válida.") from None
    observations = _text(data, "observaciones", "observaciones generales", 2000)

    with _connection(database_path) as connection:
        person = connection.execute(
            """
            SELECT p.legajo, p.nombres, p.apellidos, r.nombre AS rango
            FROM personal AS p
            JOIN rango AS r ON r.rango_id = p.rango_id
            WHERE p.legajo = ? AND p.inactivo = 0
            """,
            (legajo,),
        ).fetchone()
        if person is None:
            raise UserError("El bombero seleccionado no existe o está dado de baja.", 404)
        actor = connection.execute(
            """
            SELECT nombres, apellidos
            FROM personal
            WHERE legajo = ? AND inactivo = 0
            """,
            (actor_legajo,),
        ).fetchone()
        if actor is None:
            raise UserError("No se encontró al usuario que realiza la operación.", 401)
        items = _form_items(connection, data.get("items"))
        cursor = connection.execute(
            """
            INSERT INTO entrega_planilla
                (legajo, bombero_nombre, bombero_rango, casillero, anio,
                 fecha_control, observaciones, creado_por, creado_por_nombre)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                person["legajo"],
                "{} {}".format(person["nombres"], person["apellidos"]).strip(),
                person["rango"],
                casillero,
                year,
                fecha_control,
                observations,
                actor_legajo,
                "{} {}".format(actor["nombres"], actor["apellidos"]).strip(),
            ),
        )
        form_id = cursor.lastrowid
        connection.executemany(
            """
            INSERT INTO entrega_planilla_item
                (planilla_id, ropatipo_id, tipo_nombre, numero_control, talla,
                 observaciones, propio, del_cuartel)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    form_id,
                    item["ropatipo_id"],
                    item["tipo_nombre"],
                    item["numero_control"],
                    item["talla"],
                    item["observaciones"],
                    item["propio"],
                    item["del_cuartel"],
                )
                for item in items
            ],
        )

    return next(
        form
        for form in list_delivery_forms(database_path)
        if form["planilla_id"] == form_id
    )


def save_delivery_form_proof(
    database_path: Path,
    form_id: int,
    actor_legajo: str,
    original_filename: str,
    content_type: str,
    content: bytes,
) -> dict[str, Any]:
    normalized_type = content_type.split(";", 1)[0].strip().lower()
    type_details = PROOF_TYPES.get(normalized_type)
    if type_details is None:
        raise UserError("La comprobación debe ser una imagen PNG, JPEG o WebP.")
    if not content:
        raise UserError("El archivo de comprobación está vacío.")
    if len(content) > MAX_PROOF_SIZE_BYTES:
        raise UserError("El tamaño máximo de la imagen es 15 MB.", 413)
    extension, signature_check = type_details
    if not signature_check(content):
        raise UserError("El contenido del archivo no coincide con su formato declarado.")
    safe_filename = original_filename.replace("\\", "/").rsplit("/", 1)[-1].strip()
    safe_filename = "".join(char for char in safe_filename if char.isprintable())[:255]
    if not safe_filename:
        raise UserError("La imagen debe tener un nombre válido.")

    storage_dir = database_path.parent / "delivery_form_proofs" / str(form_id)
    stored_filename = "{}{}".format(uuid.uuid4().hex, extension)
    stored_path = storage_dir / stored_filename
    file_created = False
    committed = False
    try:
        with _connection(database_path) as connection:
            connection.execute("BEGIN IMMEDIATE")
            form = connection.execute(
                "SELECT 1 FROM entrega_planilla WHERE planilla_id = ?", (form_id,)
            ).fetchone()
            if form is None:
                raise UserError("No se encontró la planilla solicitada.", 404)
            if connection.execute(
                "SELECT 1 FROM entrega_planilla_comprobante WHERE planilla_id = ?",
                (form_id,),
            ).fetchone():
                raise UserError(
                    "Esta planilla ya tiene una imagen de comprobación archivada.", 409
                )
            actor = connection.execute(
                """
                SELECT nombres, apellidos
                FROM personal
                WHERE legajo = ? AND inactivo = 0
                """,
                (actor_legajo,),
            ).fetchone()
            if actor is None:
                raise UserError("No se encontró al usuario que realiza la operación.", 401)
            actor_name = "{} {}".format(actor["nombres"], actor["apellidos"]).strip()
            try:
                storage_dir.mkdir(parents=True, exist_ok=True)
                with stored_path.open("xb") as proof_file:
                    proof_file.write(content)
                file_created = True
            except OSError as error:
                if stored_path.exists():
                    stored_path.unlink()
                raise UserError("No se pudo guardar la imagen de comprobación.", 500) from error
            connection.execute(
                """
                INSERT INTO entrega_planilla_comprobante
                    (planilla_id, nombre_archivo, stored_filename, content_type,
                     tamano_bytes, subido_por, subido_por_nombre)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    form_id,
                    safe_filename,
                    stored_filename,
                    normalized_type,
                    len(content),
                    actor_legajo,
                    actor_name,
                ),
            )
        committed = True
    finally:
        if file_created and not committed and stored_path.exists():
            stored_path.unlink()

    return next(
        form
        for form in list_delivery_forms(database_path)
        if form["planilla_id"] == form_id
    )


def read_delivery_form_proof(
    database_path: Path, form_id: int
) -> tuple[dict[str, Any], bytes]:
    with _connection(database_path) as connection:
        row = connection.execute(
            """
            SELECT planilla_id, nombre_archivo, stored_filename, content_type,
                   tamano_bytes, subido_por, subido_por_nombre, fecha_carga
            FROM entrega_planilla_comprobante
            WHERE planilla_id = ?
            """,
            (form_id,),
        ).fetchone()
    if row is None:
        raise UserError("La planilla no tiene una imagen de comprobación.", 404)
    stored_filename = row["stored_filename"]
    type_details = PROOF_TYPES.get(row["content_type"])
    if (
        Path(stored_filename).name != stored_filename
        or type_details is None
        or not stored_filename.endswith(type_details[0])
    ):
        raise UserError("La ubicación de la imagen almacenada no es válida.", 500)
    stored_path = (
        database_path.parent / "delivery_form_proofs" / str(form_id) / stored_filename
    )
    try:
        with stored_path.open("rb") as proof_file:
            content = proof_file.read(MAX_PROOF_SIZE_BYTES + 1)
    except OSError as error:
        raise UserError("No se encontró la imagen de comprobación almacenada.", 404) from error
    if (
        len(content) > MAX_PROOF_SIZE_BYTES
        or len(content) != row["tamano_bytes"]
        or not type_details[1](content)
    ):
        raise UserError("La imagen de comprobación almacenada está incompleta.", 500)
    return dict(row), content
