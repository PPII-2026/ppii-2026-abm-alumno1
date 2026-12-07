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
               s.talla, s.sin_talla, s.fecha_garantia, s.fecha_vencimiento,
               s.sin_garantia, s.sin_vencimiento, s.fecha_inactivo,
               s.fecha_carga, s.impreso, s.fecha_impresion, s.proveedor_id,
               p.nombre AS proveedor, p.telefono AS proveedor_telefono,
               p.inactivo AS proveedor_inactivo,
               (SELECT rp.legajo
                FROM ropa_personal AS rp
                WHERE rp.ropa_id = s.ropa_id AND rp.inactivo = 0
                ORDER BY rp.fecha_asignacion DESC, rp.asignacion_id DESC
                LIMIT 1) AS asignado_legajo,
               (SELECT TRIM(personal.nombres || ' ' || personal.apellidos)
                FROM ropa_personal AS rp
                JOIN personal ON personal.legajo = rp.legajo
                WHERE rp.ropa_id = s.ropa_id AND rp.inactivo = 0
                ORDER BY rp.fecha_asignacion DESC, rp.asignacion_id DESC
                LIMIT 1) AS asignado_a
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
        "talla": row["talla"],
        "sin_talla": bool(row["sin_talla"]),
        "fecha_garantia": row["fecha_garantia"],
        "fecha_vencimiento": row["fecha_vencimiento"],
        "sin_garantia": bool(row["sin_garantia"]),
        "sin_vencimiento": bool(row["sin_vencimiento"]),
        "inactivo": bool(row["inactivo"]),
        "fecha_inactivo": row["fecha_inactivo"],
        "fecha_carga": row["fecha_carga"],
        "impreso": bool(row["impreso"]),
        "fecha_impresion": row["fecha_impresion"],
        "proveedor_id": row["proveedor_id"],
        "proveedor": row["proveedor"],
        "asignado_legajo": row["asignado_legajo"],
        "asignado_a": row["asignado_a"],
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
                WHEN 'En garantía' THEN 2
                WHEN 'En reparación' THEN 3
                WHEN 'Dañado' THEN 4
                ELSE 5
            END, nombre COLLATE NOCASE
            """
        ).fetchall()
    return [dict(row) for row in rows]


def list_clothing_assignees(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT legajo, nombres, apellidos
            FROM personal
            WHERE inactivo = 0
            ORDER BY apellidos COLLATE NOCASE, nombres COLLATE NOCASE, legajo
            """
        ).fetchall()
    return [dict(row) for row in rows]


def list_clothing_items(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT s.ropa_id, s.serial, s.ropatipo_id, t.nombre AS categoria,
                   s.estado_id, e.nombre AS estado, s.inactivo,
                   s.talla, s.sin_talla, s.fecha_garantia, s.fecha_vencimiento,
                   s.sin_garantia, s.sin_vencimiento, s.fecha_inactivo,
                   s.fecha_carga, s.impreso, s.fecha_impresion, s.proveedor_id,
                   p.nombre AS proveedor, p.telefono AS proveedor_telefono,
                   p.inactivo AS proveedor_inactivo,
                   (SELECT rp.legajo
                    FROM ropa_personal AS rp
                    WHERE rp.ropa_id = s.ropa_id AND rp.inactivo = 0
                    ORDER BY rp.fecha_asignacion DESC, rp.asignacion_id DESC
                    LIMIT 1) AS asignado_legajo,
                   (SELECT TRIM(personal.nombres || ' ' || personal.apellidos)
                    FROM ropa_personal AS rp
                    JOIN personal ON personal.legajo = rp.legajo
                    WHERE rp.ropa_id = s.ropa_id AND rp.inactivo = 0
                    ORDER BY rp.fecha_asignacion DESC, rp.asignacion_id DESC
                    LIMIT 1) AS asignado_a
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
        item["sin_talla"] = bool(item["sin_talla"])
        item["sin_garantia"] = bool(item["sin_garantia"])
        item["sin_vencimiento"] = bool(item["sin_vencimiento"])
        if item["proveedor_inactivo"] is not None:
            item["proveedor_inactivo"] = bool(item["proveedor_inactivo"])
        items.append(item)
    return items


def list_personal_clothing(
    database_path: Path, legajo: str
) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT s.ropa_id, s.serial, s.ropatipo_id, t.nombre AS categoria,
                   s.estado_id, e.nombre AS estado, s.talla, s.sin_talla,
                   s.fecha_garantia, s.fecha_vencimiento, s.sin_garantia,
                   s.sin_vencimiento, rp.fecha_asignacion
            FROM ropa_stock AS s
            JOIN ropa_tipo AS t ON t.ropatipo_id = s.ropatipo_id
            JOIN ropa_estado AS e ON e.estado_id = s.estado_id
            JOIN ropa_personal AS rp ON rp.ropa_id = s.ropa_id
            WHERE rp.legajo = ? AND rp.inactivo = 0 AND s.inactivo = 0
            ORDER BY t.nombre COLLATE NOCASE, s.serial
            """,
            (legajo,),
        ).fetchall()
    items = []
    for row in rows:
        item = dict(row)
        item["sin_talla"] = bool(item["sin_talla"])
        item["sin_garantia"] = bool(item["sin_garantia"])
        item["sin_vencimiento"] = bool(item["sin_vencimiento"])
        items.append(item)
    return items


def list_clothing_request_states(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT estado_id, nombre
            FROM ropa_estado
            WHERE nombre NOT IN ('Disponible', 'En uso')
            ORDER BY nombre COLLATE NOCASE
            """
        ).fetchall()
    return [dict(row) for row in rows]


def list_clothing_comments(
    database_path: Path, legajo: Optional[str] = None
) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT c.legajo, c.com_id, c.comentario, c.fecha,
                   c.estado AS estado_solicitado, c.ropa_id, c.confirmado,
                   c.confirmado_por, c.fecha_confirmacion,
                   TRIM(personal.nombres || ' ' || personal.apellidos) AS autor,
                   s.serial, t.nombre AS categoria, e.nombre AS estado_actual,
                   TRIM(confirmer.nombres || ' ' || confirmer.apellidos)
                       AS confirmado_por_nombre
            FROM ropa_comentario AS c
            JOIN personal ON personal.legajo = c.legajo
            JOIN ropa_stock AS s ON s.ropa_id = c.ropa_id
            JOIN ropa_tipo AS t ON t.ropatipo_id = s.ropatipo_id
            JOIN ropa_estado AS e ON e.estado_id = s.estado_id
            LEFT JOIN personal AS confirmer ON confirmer.legajo = c.confirmado_por
            WHERE (? IS NULL OR c.legajo = ?)
            ORDER BY CASE
                WHEN c.estado IS NOT NULL AND c.confirmado = 0 THEN 0
                ELSE 1
            END, c.fecha DESC, c.legajo, c.com_id DESC
            """,
            (legajo, legajo),
        ).fetchall()
    comments = []
    for row in rows:
        comment = dict(row)
        comment["confirmado"] = bool(comment["confirmado"])
        comments.append(comment)
    return comments


def create_clothing_comment(
    database_path: Path, legajo: str, ropa_id: int, data: dict[str, Any]
) -> dict[str, Any]:
    text = data.get("comentario")
    if not isinstance(text, str) or not text.strip():
        raise UserError("El comentario no puede estar vacío.")
    normalized_text = text.strip()
    if len(normalized_text) > 2000:
        raise UserError("El comentario no puede superar los 2000 caracteres.")
    requested_state_id = data.get("estado_id")
    if requested_state_id in ("", None):
        requested_state_id = None
    else:
        requested_state_id = _required_id(
            data, "estado_id", "estado solicitado"
        )

    with _connection(database_path) as connection:
        connection.execute("BEGIN IMMEDIATE")
        item = _item_row(connection, ropa_id)
        if item["inactivo"]:
            raise UserError("No se pueden comentar prendas dadas de baja.", 409)
        assignment = connection.execute(
            """
            SELECT 1 FROM ropa_personal
            WHERE ropa_id = ? AND legajo = ? AND inactivo = 0
            """,
            (ropa_id, legajo),
        ).fetchone()
        if assignment is None:
            raise UserError(
                "Solo puede comentar prendas asignadas a su cuenta.", 403
            )

        requested_state = None
        if requested_state_id is not None:
            requested_state = connection.execute(
                """
                SELECT nombre FROM ropa_estado
                WHERE estado_id = ?
                """,
                (requested_state_id,),
            ).fetchone()
            if requested_state is None:
                raise UserError("El estado solicitado no existe.")
            if requested_state["nombre"] in ("Disponible", "En uso"):
                raise UserError(
                    "Solicite un estado de condición, no Disponible o En uso."
                )

        comment_id = connection.execute(
            """
            SELECT COALESCE(MAX(com_id), 0) + 1
            FROM ropa_comentario
            WHERE legajo = ?
            """,
            (legajo,),
        ).fetchone()[0]
        connection.execute(
            """
            INSERT INTO ropa_comentario
                (legajo, com_id, comentario, estado, ropa_id)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                legajo,
                comment_id,
                normalized_text,
                requested_state["nombre"] if requested_state else None,
                ropa_id,
            ),
        )
    return next(
        comment
        for comment in list_clothing_comments(database_path, legajo)
        if comment["com_id"] == comment_id
    )


def confirm_clothing_comment(
    database_path: Path, actor_legajo: str, legajo: str, comment_id: int
) -> dict[str, Any]:
    with _connection(database_path) as connection:
        connection.execute("BEGIN IMMEDIATE")
        comment = connection.execute(
            """
            SELECT ropa_id, estado, confirmado
            FROM ropa_comentario
            WHERE legajo = ? AND com_id = ?
            """,
            (legajo, comment_id),
        ).fetchone()
        if comment is None:
            raise UserError("No se encontró el comentario solicitado.", 404)
        if not comment["estado"]:
            raise UserError("El comentario no incluye una solicitud de cambio.", 409)
        if comment["confirmado"]:
            raise UserError("La solicitud ya fue confirmada.", 409)

        item = _item_row(connection, comment["ropa_id"])
        if item["inactivo"]:
            raise UserError("No se puede cambiar el estado de una prenda dada de baja.", 409)
        requested_state = connection.execute(
            """
            SELECT estado_id FROM ropa_estado
            WHERE nombre = ? AND nombre NOT IN ('Disponible', 'En uso')
            """,
            (comment["estado"],),
        ).fetchone()
        if requested_state is None:
            raise UserError("El estado solicitado ya no está disponible.", 409)

        before = _snapshot(item)
        connection.execute(
            "UPDATE ropa_stock SET estado_id = ? WHERE ropa_id = ?",
            (requested_state["estado_id"], item["ropa_id"]),
        )
        connection.execute(
            """
            UPDATE ropa_comentario
            SET confirmado = 1, confirmado_por = ?, fecha_confirmacion = CURRENT_TIMESTAMP
            WHERE legajo = ? AND com_id = ? AND confirmado = 0
            """,
            (actor_legajo, legajo, comment_id),
        )
        after = _item_row(connection, item["ropa_id"])
        _record_movement(
            connection,
            after,
            actor_legajo,
            "modificacion",
            before,
            _snapshot(after),
        )

    return next(
        comment
        for comment in list_clothing_comments(database_path)
        if comment["legajo"] == legajo and comment["com_id"] == comment_id
    )


def _normalize_clothing_ids(
    ropa_ids: Any, empty_message: str, max_count: Optional[int] = None
) -> list[int]:
    if not isinstance(ropa_ids, list) or not ropa_ids:
        raise UserError(empty_message)
    if max_count is not None and len(ropa_ids) > max_count:
        raise UserError(
            "No se pueden procesar más de {} prendas por operación.".format(max_count)
        )
    normalized_ids: list[int] = []
    for ropa_id in ropa_ids:
        if isinstance(ropa_id, bool) or not isinstance(ropa_id, int) or ropa_id < 1:
            raise UserError("La selección de prendas no es válida.")
        if ropa_id not in normalized_ids:
            normalized_ids.append(ropa_id)
    return normalized_ids


def assign_clothing_items(
    database_path: Path, actor_legajo: str, ropa_ids: Any, legajo: Any
) -> list[dict[str, Any]]:
    normalized_ids = _normalize_clothing_ids(
        ropa_ids, "Seleccione al menos una prenda para asignar.", 500
    )
    if not isinstance(legajo, str) or not legajo.strip():
        raise UserError("Seleccione un usuario para asignar las prendas.")
    legajo = legajo.strip()
    placeholders = ",".join("?" for _ in normalized_ids)

    with _connection(database_path) as connection:
        connection.execute("BEGIN IMMEDIATE")
        user = connection.execute(
            """
            SELECT legajo FROM personal
            WHERE legajo = ? AND inactivo = 0
            """,
            (legajo,),
        ).fetchone()
        if user is None:
            raise UserError("El usuario seleccionado no existe o está dado de baja.")

        states = {
            row["nombre"]: row["estado_id"]
            for row in connection.execute(
                "SELECT estado_id, nombre FROM ropa_estado"
            ).fetchall()
        }
        available_state_id = states.get("Disponible")
        in_use_state_id = states.get("En uso")
        if available_state_id is None or in_use_state_id is None:
            raise UserError("No están configurados los estados necesarios del stock.", 409)

        items = connection.execute(
            """
            SELECT ropa_id, estado_id, inactivo
            FROM ropa_stock
            WHERE ropa_id IN ({})
            """.format(placeholders),
            normalized_ids,
        ).fetchall()
        if len(items) != len(normalized_ids):
            raise UserError("Una o más prendas seleccionadas no existen.", 404)
        if any(item["inactivo"] for item in items):
            raise UserError("No se pueden asignar prendas dadas de baja.", 409)
        assigned_rows = connection.execute(
            """
            SELECT ropa_id FROM ropa_personal
            WHERE ropa_id IN ({}) AND inactivo = 0
            """.format(placeholders),
            normalized_ids,
        ).fetchall()
        if assigned_rows:
            raise UserError("Una o más prendas ya están asignadas a un usuario.", 409)
        if any(item["estado_id"] != available_state_id for item in items):
            raise UserError(
                "Solo se pueden asignar prendas con estado Disponible.", 409
            )

        assignment_id = connection.execute(
            "SELECT COALESCE(MAX(asignacion_id), 0) + 1 FROM ropa_personal"
        ).fetchone()[0]
        updated_items = []
        for ropa_id in normalized_ids:
            before_row = _item_row(connection, ropa_id)
            connection.execute(
                """
                INSERT INTO ropa_personal
                    (asignacion_id, ropa_id, legajo)
                VALUES (?, ?, ?)
                """,
                (assignment_id, ropa_id, legajo),
            )
            connection.execute(
                "UPDATE ropa_stock SET estado_id = ? WHERE ropa_id = ?",
                (in_use_state_id, ropa_id),
            )
            after_row = _item_row(connection, ropa_id)
            _record_movement(
                connection,
                after_row,
                actor_legajo,
                "modificacion",
                _snapshot(before_row),
                _snapshot(after_row),
            )
            updated_items.append(dict(after_row))
        return updated_items


def return_clothing_items(
    database_path: Path, actor_legajo: str, ropa_ids: Any
) -> list[dict[str, Any]]:
    normalized_ids = _normalize_clothing_ids(
        ropa_ids, "Seleccione al menos una prenda para devolver.", 500
    )
    placeholders = ",".join("?" for _ in normalized_ids)

    with _connection(database_path) as connection:
        connection.execute("BEGIN IMMEDIATE")
        available_state = connection.execute(
            "SELECT estado_id FROM ropa_estado WHERE nombre = 'Disponible'"
        ).fetchone()
        if available_state is None:
            raise UserError("No está configurado el estado Disponible del stock.", 409)

        items = connection.execute(
            """
            SELECT ropa_id, inactivo FROM ropa_stock
            WHERE ropa_id IN ({})
            """.format(placeholders),
            normalized_ids,
        ).fetchall()
        if len(items) != len(normalized_ids):
            raise UserError("Una o más prendas seleccionadas no existen.", 404)
        if any(item["inactivo"] for item in items):
            raise UserError("No se pueden devolver prendas dadas de baja.", 409)

        active_assignments = connection.execute(
            """
            SELECT ropa_id, COUNT(*) AS cantidad
            FROM ropa_personal
            WHERE ropa_id IN ({}) AND inactivo = 0
            GROUP BY ropa_id
            """.format(placeholders),
            normalized_ids,
        ).fetchall()
        active_by_item = {
            assignment["ropa_id"]: assignment["cantidad"]
            for assignment in active_assignments
        }
        if any(ropa_id not in active_by_item for ropa_id in normalized_ids):
            raise UserError("Una o más prendas no tienen una asignación activa.", 409)
        if any(active_by_item[ropa_id] != 1 for ropa_id in normalized_ids):
            raise UserError("Se encontró una asignación activa inconsistente.", 409)

        updated_items = []
        for ropa_id in normalized_ids:
            before_row = _item_row(connection, ropa_id)
            cursor = connection.execute(
                """
                UPDATE ropa_personal
                SET inactivo = 1, fecha_fin = CURRENT_TIMESTAMP
                WHERE ropa_id = ? AND inactivo = 0
                """,
                (ropa_id,),
            )
            if cursor.rowcount != 1:
                raise UserError("La asignación cambió; actualice el stock e intente otra vez.", 409)
            connection.execute(
                "UPDATE ropa_stock SET estado_id = ? WHERE ropa_id = ?",
                (available_state["estado_id"], ropa_id),
            )
            after_row = _item_row(connection, ropa_id)
            _record_movement(
                connection,
                after_row,
                actor_legajo,
                "modificacion",
                _snapshot(before_row),
                _snapshot(after_row),
            )
            updated_items.append(dict(after_row))
        return updated_items


def _optional_flag(data: dict[str, Any], field: str, label: str) -> bool:
    value = data.get(field, False)
    if not isinstance(value, bool):
        raise UserError(f"La opción {label} no es válida.")
    return value


def _item_fields(
    data: dict[str, Any],
) -> tuple[int, Optional[str], Optional[str], Optional[str], bool, bool, bool]:
    state_id = _required_id(data, "estado_id", "estado")
    warranty_date = _optional_date(data, "fecha_garantia", "garantía")
    expiry_date = _optional_date(data, "fecha_vencimiento", "vencimiento")
    talla = data.get("talla", "")
    if talla in ("", None):
        talla = None
    elif not isinstance(talla, str):
        raise UserError("La talla no es válida.")
    else:
        talla = talla.strip() or None
        if talla and len(talla) > 30:
            raise UserError("La talla no puede superar los 30 caracteres.")

    no_warranty = _optional_flag(data, "sin_garantia", "sin garantía")
    no_expiry = _optional_flag(data, "sin_vencimiento", "sin vencimiento")
    no_size = _optional_flag(data, "sin_talla", "sin talla")
    if no_warranty and warranty_date is not None:
        raise UserError("Una prenda sin garantía no puede tener fecha de garantía.")
    if no_expiry and expiry_date is not None:
        raise UserError("Una prenda sin vencimiento no puede tener fecha de vencimiento.")
    if no_size and talla is not None:
        raise UserError("Una prenda sin talla no puede tener una talla indicada.")
    return (
        state_id,
        warranty_date,
        expiry_date,
        talla,
        no_warranty,
        no_expiry,
        no_size,
    )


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
    (
        state_id,
        warranty_date,
        expiry_date,
        talla,
        no_warranty,
        no_expiry,
        no_size,
    ) = _item_fields(data)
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
                    (serial, estado_id, ropatipo_id, talla, sin_talla,
                     fecha_garantia, fecha_vencimiento, sin_garantia,
                     sin_vencimiento, fecha_carga, proveedor_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?)
                """,
                (
                    serial,
                    state_id,
                    category_id,
                    talla,
                    int(no_size),
                    warranty_date,
                    expiry_date,
                    int(no_warranty),
                    int(no_expiry),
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
    (
        state_id,
        warranty_date,
        expiry_date,
        talla,
        no_warranty,
        no_expiry,
        no_size,
    ) = _item_fields(data)
    with _connection(database_path) as connection:
        before_row = _item_row(connection, ropa_id)
        if before_row["inactivo"]:
            raise UserError("No se puede modificar una prenda dada de baja.", 409)
        if before_row["asignado_legajo"] and state_id != before_row["estado_id"]:
            raise UserError(
                "Devuelva la prenda al stock antes de cambiar su estado.", 409
            )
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
            SET estado_id = ?, talla = ?, sin_talla = ?, fecha_garantia = ?,
                fecha_vencimiento = ?, sin_garantia = ?, sin_vencimiento = ?,
                proveedor_id = ?
            WHERE ropa_id = ?
            """,
            (
                state_id,
                talla,
                int(no_size),
                warranty_date,
                expiry_date,
                int(no_warranty),
                int(no_expiry),
                provider_id,
                ropa_id,
            ),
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
        if before_row["asignado_legajo"]:
            raise UserError(
                "Devuelva la prenda al stock antes de darla de baja.", 409
            )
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
    normalized_ids = _normalize_clothing_ids(
        ropa_ids, "Seleccione al menos una etiqueta para marcar como impresa."
    )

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
