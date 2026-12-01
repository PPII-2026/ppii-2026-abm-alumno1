import json
import re
import sqlite3
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Any, Iterator, Optional

from init_db import connect_database
from backend.users import UserError


@contextmanager
def _connection(database_path: Path) -> Iterator[sqlite3.Connection]:
    connection = connect_database(database_path)
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def _required_id(data: dict[str, Any], field: str, label: str) -> int:
    value = data.get(field)
    if isinstance(value, bool):
        raise UserError(f"El {label} seleccionado no es válido.")
    if isinstance(value, int):
        identifier = value
    elif isinstance(value, str) and value.isdecimal():
        identifier = int(value)
    else:
        raise UserError(f"El {label} seleccionado no es válido.")
    if identifier < 1:
        raise UserError(f"El {label} seleccionado no es válido.")
    return identifier


def _optional_date(data: dict[str, Any], field: str, label: str) -> Optional[str]:
    value = data.get(field, "")
    if value in ("", None):
        return None
    if not isinstance(value, str):
        raise UserError(f"La fecha de {label} no es válida.")
    try:
        parsed_date = date.fromisoformat(value)
    except ValueError:
        raise UserError(f"La fecha de {label} no es válida.") from None
    if parsed_date.isoformat() != value:
        raise UserError(f"La fecha de {label} debe tener formato AAAA-MM-DD.")
    return value


def _item_row(connection: sqlite3.Connection, ropa_id: int) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT s.ropa_id, s.serial, s.ropatipo_id, t.nombre AS categoria,
               t.iniciales, s.estado_id, e.nombre AS estado, s.inactivo,
               s.fecha_garantia, s.fecha_vencimiento, s.fecha_inactivo,
               s.fecha_carga, s.impreso, s.fecha_impresion, s.proveedor_id,
               p.nombre AS proveedor, p.telefono AS proveedor_telefono,
               p.inactivo AS proveedor_inactivo
        FROM ropa_stock AS s
        JOIN ropa_tipo AS t ON t.ropatipo_id = s.ropatipo_id
        JOIN ropa_estado AS e ON e.estado_id = s.estado_id
        LEFT JOIN proveedor AS p ON p.proveedor_id = s.proveedor_id
        WHERE s.ropa_id = ?
        """,
        (ropa_id,),
    ).fetchone()
    if row is None:
        raise UserError("No se encontró la prenda solicitada.", 404)
    return row


def _snapshot(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "serial": row["serial"],
        "categoria": row["categoria"],
        "iniciales": row["iniciales"],
        "estado": row["estado"],
        "fecha_garantia": row["fecha_garantia"],
        "fecha_vencimiento": row["fecha_vencimiento"],
        "inactivo": bool(row["inactivo"]),
        "fecha_inactivo": row["fecha_inactivo"],
        "fecha_carga": row["fecha_carga"],
        "impreso": bool(row["impreso"]),
        "fecha_impresion": row["fecha_impresion"],
        "proveedor_id": row["proveedor_id"],
        "proveedor": row["proveedor"],
    }


def _record_movement(
    connection: sqlite3.Connection,
    item: sqlite3.Row,
    actor_legajo: str,
    action: str,
    before: Optional[dict[str, Any]],
    after: Optional[dict[str, Any]],
) -> None:
    actor = connection.execute(
        "SELECT nombres, apellidos FROM personal WHERE legajo = ?",
        (actor_legajo,),
    ).fetchone()
    if actor is None:
        raise UserError("No se encontró al usuario que realiza la operación.", 401)
    connection.execute(
        """
        INSERT INTO ropa_historial
            (ropa_id, serial, actor_legajo, actor_nombre, accion,
             datos_anteriores, datos_nuevos)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            item["ropa_id"],
            item["serial"],
            actor_legajo,
            "{} {}".format(actor["nombres"], actor["apellidos"]).strip(),
            action,
            json.dumps(before, ensure_ascii=False, sort_keys=True) if before else None,
            json.dumps(after, ensure_ascii=False, sort_keys=True) if after else None,
        ),
    )


def list_clothing_categories(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT ropatipo_id, nombre, iniciales
            FROM ropa_tipo
            ORDER BY nombre COLLATE NOCASE
            """
        ).fetchall()
    return [dict(row) for row in rows]


def create_clothing_category(
    database_path: Path, data: dict[str, Any]
) -> dict[str, Any]:
    name = data.get("nombre")
    initials = data.get("iniciales")
    if not isinstance(name, str) or not name.strip():
        raise UserError("El nombre de la categoría es obligatorio.")
    if not isinstance(initials, str) or not initials.strip():
        raise UserError("Las iniciales de la categoría son obligatorias.")
    normalized_name = name.strip()
    normalized_initials = initials.strip().upper()
    if (
        not normalized_initials.isascii()
        or not normalized_initials.isalpha()
        or len(normalized_initials) > 5
    ):
        raise UserError("Las iniciales deben tener entre 1 y 5 letras (A-Z).")
    try:
        with _connection(database_path) as connection:
            cursor = connection.execute(
                "INSERT INTO ropa_tipo (nombre, iniciales) VALUES (?, ?)",
                (normalized_name, normalized_initials),
            )
            category_id = cursor.lastrowid
    except sqlite3.IntegrityError as error:
        if "ropa_tipo.nombre" in str(error):
            raise UserError("Ya existe una categoría con ese nombre.", 409) from error
        if "ropa_tipo.iniciales" in str(error):
            raise UserError("Ya existe una categoría con esas iniciales.", 409) from error
        raise
    return next(
        category
        for category in list_clothing_categories(database_path)
        if category["ropatipo_id"] == category_id
    )


def _provider_fields(data: dict[str, Any]) -> tuple[str, Optional[str]]:
    name = data.get("nombre")
    if not isinstance(name, str) or not name.strip():
        raise UserError("El nombre del proveedor es obligatorio.")
    phone = data.get("telefono", "")
    if phone is None:
        phone = ""
    if not isinstance(phone, str):
        raise UserError("El teléfono del proveedor no es válido.")
    return name.strip(), phone.strip() or None


def _provider_row(
    connection: sqlite3.Connection, provider_id: int
) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT proveedor_id, nombre, telefono, inactivo
        FROM proveedor
        WHERE proveedor_id = ?
        """,
        (provider_id,),
    ).fetchone()
    if row is None:
        raise UserError("No se encontró el proveedor solicitado.", 404)
    return row


def _provider_dict(row: sqlite3.Row) -> dict[str, Any]:
    provider = dict(row)
    provider["inactivo"] = bool(provider["inactivo"])
    return provider


def list_providers(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT proveedor_id, nombre, telefono, inactivo
            FROM proveedor
            ORDER BY nombre COLLATE NOCASE, proveedor_id
            """
        ).fetchall()
    return [_provider_dict(row) for row in rows]


def create_provider(database_path: Path, data: dict[str, Any]) -> dict[str, Any]:
    name, phone = _provider_fields(data)
    with _connection(database_path) as connection:
        cursor = connection.execute(
            "INSERT INTO proveedor (nombre, telefono) VALUES (?, ?)",
            (name, phone),
        )
        return _provider_dict(_provider_row(connection, cursor.lastrowid))


def update_provider(
    database_path: Path, provider_id: int, data: dict[str, Any]
) -> dict[str, Any]:
    name, phone = _provider_fields(data)
    with _connection(database_path) as connection:
        provider = _provider_row(connection, provider_id)
        if provider["inactivo"]:
            raise UserError("No se puede modificar un proveedor dado de baja.", 409)
        connection.execute(
            """
            UPDATE proveedor
            SET nombre = ?, telefono = ?
            WHERE proveedor_id = ?
            """,
            (name, phone, provider_id),
        )
        return _provider_dict(_provider_row(connection, provider_id))


def deactivate_provider(database_path: Path, provider_id: int) -> dict[str, Any]:
    with _connection(database_path) as connection:
        provider = _provider_row(connection, provider_id)
        if provider["inactivo"]:
            raise UserError("El proveedor ya está dado de baja.", 409)
        connection.execute(
            "UPDATE proveedor SET inactivo = 1 WHERE proveedor_id = ?",
            (provider_id,),
        )
        return _provider_dict(_provider_row(connection, provider_id))


def list_clothing_states(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT estado_id, nombre
            FROM ropa_estado
            ORDER BY CASE nombre
                WHEN 'Disponible' THEN 0
                WHEN 'En uso' THEN 1
                WHEN 'En reparación' THEN 2
                WHEN 'Dañado' THEN 3
                ELSE 4
            END, nombre COLLATE NOCASE
            """
        ).fetchall()
    return [dict(row) for row in rows]


def list_clothing_items(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT s.ropa_id, s.serial, s.ropatipo_id, t.nombre AS categoria,
                   s.estado_id, e.nombre AS estado, s.inactivo,
                   s.fecha_garantia, s.fecha_vencimiento, s.fecha_inactivo,
                   s.fecha_carga, s.impreso, s.fecha_impresion, s.proveedor_id,
                   p.nombre AS proveedor, p.telefono AS proveedor_telefono,
                   p.inactivo AS proveedor_inactivo
            FROM ropa_stock AS s
            JOIN ropa_tipo AS t ON t.ropatipo_id = s.ropatipo_id
            JOIN ropa_estado AS e ON e.estado_id = s.estado_id
            LEFT JOIN proveedor AS p ON p.proveedor_id = s.proveedor_id
            ORDER BY t.nombre COLLATE NOCASE, s.serial
            """
        ).fetchall()
    items = []
    for row in rows:
        item = dict(row)
        item["inactivo"] = bool(item["inactivo"])
        item["impreso"] = bool(item["impreso"])
        if item["proveedor_inactivo"] is not None:
            item["proveedor_inactivo"] = bool(item["proveedor_inactivo"])
        items.append(item)
    return items


def _item_fields(data: dict[str, Any]) -> tuple[int, Optional[str], Optional[str]]:
    state_id = _required_id(data, "estado_id", "estado")
    warranty_date = _optional_date(data, "fecha_garantia", "garantía")
    expiry_date = _optional_date(data, "fecha_vencimiento", "vencimiento")
    return state_id, warranty_date, expiry_date


def _provider_id(data: dict[str, Any]) -> Optional[int]:
    if data.get("proveedor_id") in (None, ""):
        return None
    return _required_id(data, "proveedor_id", "proveedor")


def create_clothing_item(
    database_path: Path, actor_legajo: str, data: dict[str, Any]
) -> dict[str, Any]:
    single_item = dict(data)
    single_item["cantidad"] = 1
    return create_clothing_items(database_path, actor_legajo, single_item)[0]


def create_clothing_items(
    database_path: Path, actor_legajo: str, data: dict[str, Any]
) -> list[dict[str, Any]]:
    category_id = _required_id(data, "ropatipo_id", "categoría")
    state_id, warranty_date, expiry_date = _item_fields(data)
    provider_id = _provider_id(data)
    quantity = data.get("cantidad", 1)
    if isinstance(quantity, bool):
        raise UserError("La cantidad debe ser un número entero entre 1 y 500.")
    if isinstance(quantity, str) and quantity.isdecimal():
        quantity = int(quantity)
    if not isinstance(quantity, int) or quantity < 1 or quantity > 500:
        raise UserError("La cantidad debe ser un número entero entre 1 y 500.")

    with _connection(database_path) as connection:
        connection.execute("BEGIN IMMEDIATE")
        category = connection.execute(
            "SELECT nombre, iniciales FROM ropa_tipo WHERE ropatipo_id = ?",
            (category_id,),
        ).fetchone()
        if category is None:
            raise UserError("La categoría seleccionada no existe.")
        state_exists = connection.execute(
            "SELECT 1 FROM ropa_estado WHERE estado_id = ?", (state_id,)
        ).fetchone()
        if state_exists is None:
            raise UserError("El estado seleccionado no existe.")
        if provider_id is not None:
            provider_exists = connection.execute(
                """
                SELECT 1 FROM proveedor
                WHERE proveedor_id = ? AND inactivo = 0
                """,
                (provider_id,),
            ).fetchone()
            if provider_exists is None:
                raise UserError("El proveedor seleccionado no existe o está dado de baja.")

        serial_pattern = re.compile(
            r"^{}-([0-9]+)$".format(re.escape(category["iniciales"]))
        )
        serials = connection.execute(
            "SELECT serial FROM ropa_stock WHERE ropatipo_id = ?", (category_id,)
        ).fetchall()
        last_sequence = max(
            (
                int(match.group(1))
                for row in serials
                if (match := serial_pattern.fullmatch(row["serial"])) is not None
            ),
            default=0,
        )
        created_items = []
        for sequence in range(last_sequence + 1, last_sequence + quantity + 1):
            serial = "{}-{}".format(category["iniciales"], sequence)
            cursor = connection.execute(
                """
                INSERT INTO ropa_stock
                    (serial, estado_id, ropatipo_id, fecha_garantia,
                     fecha_vencimiento, fecha_carga, proveedor_id)
                VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?)
                """,
                (
                    serial,
                    state_id,
                    category_id,
                    warranty_date,
                    expiry_date,
                    provider_id,
                ),
            )
            item = _item_row(connection, cursor.lastrowid)
            _record_movement(
                connection, item, actor_legajo, "alta", None, _snapshot(item)
            )
            created_items.append(dict(item))
        return created_items


def update_clothing_item(
    database_path: Path, ropa_id: int, actor_legajo: str, data: dict[str, Any]
) -> dict[str, Any]:
    state_id, warranty_date, expiry_date = _item_fields(data)
    with _connection(database_path) as connection:
        before_row = _item_row(connection, ropa_id)
        if before_row["inactivo"]:
            raise UserError("No se puede modificar una prenda dada de baja.", 409)
        before = _snapshot(before_row)
        provider_id = (
            before_row["proveedor_id"]
            if "proveedor_id" not in data
            else _provider_id(data)
        )
        state_exists = connection.execute(
            "SELECT 1 FROM ropa_estado WHERE estado_id = ?", (state_id,)
        ).fetchone()
        if state_exists is None:
            raise UserError("El estado seleccionado no existe.")
        if provider_id is not None:
            provider = connection.execute(
                """
                SELECT inactivo FROM proveedor
                WHERE proveedor_id = ?
                """,
                (provider_id,),
            ).fetchone()
            if provider is None:
                raise UserError("El proveedor seleccionado no existe.")
            if provider["inactivo"] and provider_id != before_row["proveedor_id"]:
                raise UserError("No se puede asignar un proveedor dado de baja.")
        connection.execute(
            """
            UPDATE ropa_stock
            SET estado_id = ?, fecha_garantia = ?, fecha_vencimiento = ?,
                proveedor_id = ?
            WHERE ropa_id = ?
            """,
            (state_id, warranty_date, expiry_date, provider_id, ropa_id),
        )
        after_row = _item_row(connection, ropa_id)
        after = _snapshot(after_row)
        _record_movement(
            connection, after_row, actor_legajo, "modificacion", before, after
        )
        return dict(after_row)


def deactivate_clothing_item(
    database_path: Path, ropa_id: int, actor_legajo: str
) -> dict[str, Any]:
    with _connection(database_path) as connection:
        before_row = _item_row(connection, ropa_id)
        if before_row["inactivo"]:
            raise UserError("La prenda ya está dada de baja.", 409)
        before = _snapshot(before_row)
        connection.execute(
            """
            UPDATE ropa_stock
            SET inactivo = 1, fecha_inactivo = CURRENT_TIMESTAMP
            WHERE ropa_id = ?
            """,
            (ropa_id,),
        )
        after_row = _item_row(connection, ropa_id)
        _record_movement(
            connection,
            after_row,
            actor_legajo,
            "baja",
            before,
            _snapshot(after_row),
        )
        return dict(after_row)


def mark_clothing_items_printed(
    database_path: Path, actor_legajo: str, ropa_ids: Any
) -> list[dict[str, Any]]:
    if not isinstance(ropa_ids, list) or not ropa_ids:
        raise UserError("Seleccione al menos una etiqueta para marcar como impresa.")
    normalized_ids: list[int] = []
    for ropa_id in ropa_ids:
        if isinstance(ropa_id, bool) or not isinstance(ropa_id, int) or ropa_id < 1:
            raise UserError("La selección de prendas no es válida.")
        if ropa_id not in normalized_ids:
            normalized_ids.append(ropa_id)

    placeholders = ",".join("?" for _ in normalized_ids)
    with _connection(database_path) as connection:
        connection.execute("BEGIN IMMEDIATE")
        rows = connection.execute(
            """
            SELECT ropa_id FROM ropa_stock
            WHERE ropa_id IN ({}) AND inactivo = 0
            """.format(placeholders),
            normalized_ids,
        ).fetchall()
        if len(rows) != len(normalized_ids):
            raise UserError(
                "Una o más prendas seleccionadas no existen o están dadas de baja.",
                404,
            )
        for ropa_id in normalized_ids:
            before_row = _item_row(connection, ropa_id)
            before = _snapshot(before_row)
            connection.execute(
                """
                UPDATE ropa_stock
                SET impreso = 1, fecha_impresion = CURRENT_TIMESTAMP
                WHERE ropa_id = ?
                """,
                (ropa_id,),
            )
            after_row = _item_row(connection, ropa_id)
            _record_movement(
                connection, after_row, actor_legajo, "modificacion", before,
                _snapshot(after_row),
            )
        return [dict(_item_row(connection, ropa_id)) for ropa_id in normalized_ids]


def list_clothing_history(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT historial_id, ropa_id, serial, actor_legajo, actor_nombre,
                   accion, fecha, datos_anteriores, datos_nuevos
            FROM ropa_historial
            ORDER BY historial_id DESC
            LIMIT 500
            """
        ).fetchall()
    return [dict(row) for row in rows]
