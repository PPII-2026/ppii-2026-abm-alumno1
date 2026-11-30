import hashlib
import hmac
import secrets
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from init_db import connect_database


PBKDF2_ITERATIONS = 600_000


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


def create_user(database_path: Path, data: dict[str, Any]) -> dict[str, Any]:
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
    except sqlite3.IntegrityError as error:
        if "UNIQUE constraint failed: personal.legajo" in str(error):
            raise UserError("Ya existe un usuario con ese legajo.", 409) from error
        if "FOREIGN KEY constraint failed" in str(error):
            raise UserError("El rango seleccionado no existe.", 400) from error
        raise

    return next(user for user in list_users(database_path) if user["legajo"] == legajo)


def update_user(
    database_path: Path, legajo: str, data: dict[str, Any]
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

    return next(user for user in list_users(database_path) if user["legajo"] == legajo)


def deactivate_user(database_path: Path, legajo: str) -> dict[str, Any]:
    with _connection(database_path) as connection:
        cursor = connection.execute(
            "UPDATE personal SET inactivo = 1 WHERE legajo = ?", (legajo,)
        )
        if cursor.rowcount == 0:
            raise UserError("No se encontró el usuario solicitado.", 404)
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
