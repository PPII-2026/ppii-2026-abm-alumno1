import hashlib
import hmac
import json
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator, Optional

from init_db import connect_database


PBKDF2_ITERATIONS = 600_000
SESSION_TTL_SECONDS = 8 * 60 * 60


class UserError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


@contextmanager
def _connection(database_path: Path) -> Iterator[sqlite3.Connection]:
    connection = connect_database(database_path)
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def _required_text(data: dict[str, Any], field: str, label: str) -> str:
    value = data.get(field)
    if not isinstance(value, str) or not value.strip():
        raise UserError(f"El campo {label} es obligatorio.")
    return value.strip()


def _rank_id(data: dict[str, Any]) -> int:
    value = data.get("rango_id")
    if isinstance(value, bool):
        raise UserError("El rango seleccionado no es válido.")
    if isinstance(value, int):
        rank_id = value
    elif isinstance(value, str) and value.isdecimal():
        rank_id = int(value)
    else:
        raise UserError("El rango seleccionado no es válido.") from None
    if rank_id < 1:
        raise UserError("El rango seleccionado no es válido.")
    return rank_id


def _boolean(data: dict[str, Any], field: str) -> int:
    value = data.get(field, False)
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, int) and value in (0, 1):
        return value
    raise UserError("El valor de reserva no es válido.")


def _hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS
    )
    return "pbkdf2_sha256${}${}${}".format(
        PBKDF2_ITERATIONS, salt.hex(), digest.hex()
    )


def list_ranks(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            "SELECT rango_id, nombre FROM rango ORDER BY rango_id"
        ).fetchall()
    return [dict(row) for row in rows]


def list_users(database_path: Path, query: str = "") -> list[dict[str, Any]]:
    search = query.strip()
    pattern = "%" + search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT p.legajo, p.nombres, p.apellidos, p.rango_id, r.nombre AS rango,
                   p.inactivo, p.reserva
            FROM personal AS p
            JOIN rango AS r ON r.rango_id = p.rango_id
            WHERE ? = ''
               OR p.legajo LIKE ? ESCAPE '\\'
               OR p.nombres LIKE ? ESCAPE '\\'
               OR p.apellidos LIKE ? ESCAPE '\\'
               OR r.nombre LIKE ? ESCAPE '\\'
            ORDER BY p.apellidos COLLATE NOCASE, p.nombres COLLATE NOCASE, p.legajo
            """,
            (search, pattern, pattern, pattern, pattern),
        ).fetchall()
    users = []
    for row in rows:
        user = dict(row)
        user["inactivo"] = bool(user["inactivo"])
        user["reserva"] = bool(user["reserva"])
        users.append(user)
    return users


def _user_snapshot(
    connection: sqlite3.Connection, legajo: str
) -> Optional[dict[str, Any]]:
    row = connection.execute(
        """
        SELECT p.legajo, p.nombres, p.apellidos, p.rango_id, r.nombre AS rango,
               p.inactivo, p.reserva
        FROM personal AS p
        JOIN rango AS r ON r.rango_id = p.rango_id
        WHERE p.legajo = ?
        """,
        (legajo,),
    ).fetchone()
    if row is None:
        return None
    snapshot = dict(row)
    snapshot["inactivo"] = bool(snapshot["inactivo"])
    snapshot["reserva"] = bool(snapshot["reserva"])
    return snapshot


def _permission_snapshot(
    connection: sqlite3.Connection, legajo: str
) -> list[dict[str, Any]]:
    rows = connection.execute(
        """
        SELECT perm.perm_id, perm.nombre, perm.descripcion
        FROM personal_perms AS pp
        JOIN perms AS perm ON perm.perm_id = pp.perm_id
        WHERE pp.legajo = ? AND pp.activo = 1
        ORDER BY perm.nombre
        """,
        (legajo,),
    ).fetchall()
    return [dict(row) for row in rows]


def _record_user_history(
    connection: sqlite3.Connection,
    legajo: str,
    actor_legajo: str,
    tipo: str,
    accion: str,
    datos_anteriores: Optional[Any],
    datos_nuevos: Optional[Any],
) -> None:
    user = _user_snapshot(connection, legajo)
    actor = _user_snapshot(connection, actor_legajo)
    if user is None or actor is None:
        raise UserError("No se pudo identificar al usuario o al actor del cambio.", 404)
    connection.execute(
        """
        INSERT INTO personal_historial
            (legajo, tipo, accion, actor_legajo, actor_nombre, usuario_nombre,
             datos_anteriores, datos_nuevos)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            legajo,
            tipo,
            accion,
            actor_legajo,
            "{} {}".format(actor["nombres"], actor["apellidos"]),
            "{} {}".format(user["nombres"], user["apellidos"]),
            json.dumps(datos_anteriores, ensure_ascii=False) if datos_anteriores is not None else None,
            json.dumps(datos_nuevos, ensure_ascii=False) if datos_nuevos is not None else None,
        ),
    )


def create_user(
    database_path: Path, data: dict[str, Any], actor_legajo: Optional[str] = None
) -> dict[str, Any]:
    legajo = _required_text(data, "legajo", "legajo")
    nombres = _required_text(data, "nombres", "nombres")
    apellidos = _required_text(data, "apellidos", "apellidos")
    rango_id = _rank_id(data)
    password = data.get("password")
    if not isinstance(password, str) or not password:
        raise UserError("La contraseña es obligatoria al crear un usuario.")
    reserva = _boolean(data, "reserva")

    try:
        with _connection(database_path) as connection:
            connection.execute(
                """
                INSERT INTO personal
                    (legajo, nombres, apellidos, rango_id, pass_hashed, reserva)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (legajo, nombres, apellidos, rango_id, _hash_password(password), reserva),
            )
            if actor_legajo is not None:
                _record_user_history(
                    connection,
                    legajo,
                    actor_legajo,
                    "usuario",
                    "alta",
                    None,
                    _user_snapshot(connection, legajo),
                )
    except sqlite3.IntegrityError as error:
        if "UNIQUE constraint failed: personal.legajo" in str(error):
            raise UserError("Ya existe un usuario con ese legajo.", 409) from error
        if "FOREIGN KEY constraint failed" in str(error):
            raise UserError("El rango seleccionado no existe.", 400) from error
        raise

    return next(user for user in list_users(database_path) if user["legajo"] == legajo)


def update_user(
    database_path: Path,
    legajo: str,
    data: dict[str, Any],
    actor_legajo: Optional[str] = None,
) -> dict[str, Any]:
    nombres = _required_text(data, "nombres", "nombres")
    apellidos = _required_text(data, "apellidos", "apellidos")
    rango_id = _rank_id(data)
    reserva = _boolean(data, "reserva")
    password = data.get("password", "")
    if password is not None and not isinstance(password, str):
        raise UserError("La contraseña no es válida.")
    if password:
        password_hashed = _hash_password(password)
    else:
        password_hashed = None

    with _connection(database_path) as connection:
        before = _user_snapshot(connection, legajo)
        try:
            cursor = connection.execute(
                """
                UPDATE personal
                SET nombres = ?, apellidos = ?, rango_id = ?, reserva = ?,
                    pass_hashed = COALESCE(?, pass_hashed)
                WHERE legajo = ?
                """,
                (nombres, apellidos, rango_id, reserva, password_hashed, legajo),
            )
        except sqlite3.IntegrityError as error:
            if "FOREIGN KEY constraint failed" in str(error):
                raise UserError("El rango seleccionado no existe.", 400) from error
            raise
        if cursor.rowcount == 0:
            raise UserError("No se encontró el usuario solicitado.", 404)
        if actor_legajo is not None:
            after = _user_snapshot(connection, legajo)
            _record_user_history(
                connection,
                legajo,
                actor_legajo,
                "usuario",
                "modificacion",
                before,
                after,
            )

    return next(user for user in list_users(database_path) if user["legajo"] == legajo)


def deactivate_user(
    database_path: Path, legajo: str, actor_legajo: Optional[str] = None
) -> dict[str, Any]:
    with _connection(database_path) as connection:
        before = _user_snapshot(connection, legajo)
        cursor = connection.execute(
            "UPDATE personal SET inactivo = 1 WHERE legajo = ?", (legajo,)
        )
        if cursor.rowcount == 0:
            raise UserError("No se encontró el usuario solicitado.", 404)
        if actor_legajo is not None and before is not None and not before["inactivo"]:
            _record_user_history(
                connection,
                legajo,
                actor_legajo,
                "usuario",
                "baja",
                before,
                _user_snapshot(connection, legajo),
            )
    return next(user for user in list_users(database_path) if user["legajo"] == legajo)


def verify_password(password: str, encoded_hash: str) -> bool:
    """Validate stored hashes for focused tests and future credential workflows."""
    try:
        algorithm, iterations, salt_hex, digest_hex = encoded_hash.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iterations)
        )
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def authenticate_user(database_path: Path, legajo: str, password: str) -> dict[str, Any]:
    if not legajo.strip() or not password:
        raise UserError("Ingrese el legajo y la contraseña.")
    with _connection(database_path) as connection:
        row = connection.execute(
            """
            SELECT p.legajo, p.nombres, p.apellidos, p.rango_id, r.nombre AS rango,
                   p.inactivo, p.reserva, p.pass_hashed
            FROM personal AS p
            JOIN rango AS r ON r.rango_id = p.rango_id
            WHERE p.legajo = ?
            """,
            (legajo.strip(),),
        ).fetchone()
        if row is None or row["inactivo"] or not verify_password(password, row["pass_hashed"]):
            raise UserError("Legajo o contraseña incorrectos.", 401)
        permission_rows = connection.execute(
            """
            SELECT p.nombre
            FROM personal_perms AS pp
            JOIN perms AS p ON p.perm_id = pp.perm_id
            WHERE pp.legajo = ? AND pp.activo = 1
            ORDER BY p.nombre
            """,
            (legajo.strip(),),
        ).fetchall()
    user = {
        "legajo": row["legajo"],
        "nombres": row["nombres"],
        "apellidos": row["apellidos"],
        "rango_id": row["rango_id"],
        "rango": row["rango"],
        "reserva": bool(row["reserva"]),
    }
    user["permissions"] = [permission["nombre"] for permission in permission_rows]
    user["is_admin"] = "Administrador" in user["permissions"]
    return user


def create_session(database_path: Path, legajo: str) -> str:
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    expires_at = int(time.time()) + SESSION_TTL_SECONDS
    with _connection(database_path) as connection:
        connection.execute("DELETE FROM auth_sessions WHERE expires_at <= ?", (int(time.time()),))
        connection.execute(
            "INSERT INTO auth_sessions (token_hash, legajo, expires_at) VALUES (?, ?, ?)",
            (token_hash, legajo, expires_at),
        )
    return token


def get_session_user(database_path: Path, token: str) -> Optional[dict[str, Any]]:
    if not token.isascii():
        return None
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    with _connection(database_path) as connection:
        row = connection.execute(
            """
            SELECT s.legajo
            FROM auth_sessions AS s
            JOIN personal AS p ON p.legajo = s.legajo
            WHERE s.token_hash = ? AND s.expires_at > ? AND p.inactivo = 0
            """,
            (token_hash, int(time.time())),
        ).fetchone()
    if row is None:
        return None
    return _session_user(database_path, row["legajo"])


def _session_user(database_path: Path, legajo: str) -> dict[str, Any]:
    with _connection(database_path) as connection:
        row = connection.execute(
            """
            SELECT p.legajo, p.nombres, p.apellidos, p.rango_id, r.nombre AS rango,
                   p.reserva
            FROM personal AS p
            JOIN rango AS r ON r.rango_id = p.rango_id
            WHERE p.legajo = ? AND p.inactivo = 0
            """,
            (legajo,),
        ).fetchone()
        if row is None:
            raise UserError("La sesión no es válida.", 401)
        permissions = connection.execute(
            """
            SELECT perm.nombre
            FROM personal_perms AS pp
            JOIN perms AS perm ON perm.perm_id = pp.perm_id
            WHERE pp.legajo = ? AND pp.activo = 1
            ORDER BY perm.nombre
            """,
            (legajo,),
        ).fetchall()
    permission_names = [permission["nombre"] for permission in permissions]
    return {
        "legajo": row["legajo"],
        "nombres": row["nombres"],
        "apellidos": row["apellidos"],
        "rango_id": row["rango_id"],
        "rango": row["rango"],
        "reserva": bool(row["reserva"]),
        "permissions": permission_names,
        "is_admin": "Administrador" in permission_names,
    }


def delete_session(database_path: Path, token: str) -> None:
    if not token.isascii():
        return
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    with _connection(database_path) as connection:
        connection.execute(
            "DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash,)
        )


def list_permissions(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT perm_id, nombre, descripcion
            FROM perms
            ORDER BY nombre
            """
        ).fetchall()
    return [dict(row) for row in rows]


def list_user_permissions(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT p.legajo, p.nombres, p.apellidos, r.nombre AS rango,
                   pp.perm_id, perm.nombre AS permiso, perm.descripcion,
                   CASE WHEN pp.activo = 1 THEN 1 ELSE 0 END AS assigned
            FROM personal AS p
            JOIN rango AS r ON r.rango_id = p.rango_id
            CROSS JOIN perms AS perm
            LEFT JOIN personal_perms AS pp
              ON pp.legajo = p.legajo
             AND pp.perm_id = perm.perm_id
             AND pp.activo = 1
            WHERE p.inactivo = 0
            ORDER BY p.apellidos, p.nombres, perm.nombre
            """
        ).fetchall()

    users: dict[str, dict[str, Any]] = {}
    for row in rows:
        legajo = row["legajo"]
        if legajo not in users:
            users[legajo] = {
                "legajo": legajo,
                "nombres": row["nombres"],
                "apellidos": row["apellidos"],
                "rango": row["rango"],
                "permissions": [],
            }
        if row["assigned"]:
            users[legajo]["permissions"].append({
                "perm_id": row["perm_id"],
                "nombre": row["permiso"],
                "descripcion": row["descripcion"],
            })
    return list(users.values())


def update_user_permissions(
    database_path: Path,
    legajo: str,
    perm_ids: list[Any],
    actor_legajo: Optional[str] = None,
) -> dict[str, Any]:
    if not isinstance(perm_ids, list):
        raise UserError("La lista de permisos no es válida.")
    normalized_ids: list[int] = []
    for perm_id in perm_ids:
        if isinstance(perm_id, bool) or not isinstance(perm_id, int) or perm_id < 1:
            raise UserError("Existe un permiso seleccionado que no es válido.")
        if perm_id not in normalized_ids:
            normalized_ids.append(perm_id)

    with _connection(database_path) as connection:
        user_exists = connection.execute(
            "SELECT 1 FROM personal WHERE legajo = ?", (legajo,)
        ).fetchone()
        if user_exists is None:
            raise UserError("No se encontró el usuario solicitado.", 404)
        before = _permission_snapshot(connection, legajo)
        placeholders = ",".join("?" for _ in normalized_ids)
        if normalized_ids:
            valid_count = connection.execute(
                f"SELECT COUNT(*) FROM perms WHERE perm_id IN ({placeholders})",
                normalized_ids,
            ).fetchone()[0]
            if valid_count != len(normalized_ids):
                raise UserError("Existe un permiso seleccionado que no existe.")

        connection.execute(
            "UPDATE personal_perms SET activo = 0 WHERE legajo = ?", (legajo,)
        )
        connection.executemany(
            """
            INSERT INTO personal_perms (perm_id, legajo, activo)
            VALUES (?, ?, 1)
            ON CONFLICT (perm_id, legajo)
            DO UPDATE SET activo = 1
            """,
            ((perm_id, legajo) for perm_id in normalized_ids),
        )
        if actor_legajo is not None:
            _record_user_history(
                connection,
                legajo,
                actor_legajo,
                "permisos",
                "asignacion",
                before,
                _permission_snapshot(connection, legajo),
            )

    return next(
        user
        for user in list_user_permissions(database_path)
        if user["legajo"] == legajo
    )


def list_user_history(database_path: Path) -> list[dict[str, Any]]:
    with _connection(database_path) as connection:
        rows = connection.execute(
            """
            SELECT historial_id, legajo, tipo, accion, fecha, actor_legajo,
                   actor_nombre, usuario_nombre, datos_anteriores, datos_nuevos
            FROM personal_historial
            ORDER BY historial_id DESC
            """
        ).fetchall()
    return [dict(row) for row in rows]
