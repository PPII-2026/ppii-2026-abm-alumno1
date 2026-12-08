import json
import os
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Optional, Union
from urllib.parse import parse_qs, unquote, urlparse

from backend.delivery_forms import (
    MAX_PROOF_SIZE_BYTES,
    create_delivery_form,
    list_delivery_form_options,
    list_delivery_forms,
    read_delivery_form_proof,
    save_delivery_form_proof,
)
from backend.inventory import (
    assign_clothing_items,
    confirm_clothing_comment,
    create_clothing_comment,
    create_clothing_category,
    create_clothing_item,
    create_clothing_items,
    create_provider,
    deactivate_clothing_item,
    deactivate_provider,
    list_clothing_assignees,
    list_clothing_comments,
    list_clothing_categories,
    list_clothing_history,
    list_clothing_items,
    list_clothing_request_states,
    list_clothing_states,
    list_personal_clothing,
    list_providers,
    mark_clothing_items_printed,
    return_clothing_items,
    update_provider,
    update_clothing_item,
)
from backend.provider_catalogs import (
    MAX_CATALOG_SIZE_BYTES,
    list_provider_catalogs,
    read_provider_catalog,
    save_provider_catalog,
)
from backend.users import (
    UserError,
    authenticate_user,
    create_user,
    create_session,
    deactivate_user,
    delete_session,
    get_session_user,
    list_permissions,
    list_ranks,
    list_user_history,
    list_user_permissions,
    list_users,
    SESSION_TTL_SECONDS,
    update_user,
    update_user_permissions,
)
from init_db import DEFAULT_DATABASE, initialize_database


def make_handler(database_path: Path):
    class UserApiHandler(BaseHTTPRequestHandler):
        def _add_cors_headers(self) -> None:
            origin = self.headers.get("Origin")
            if origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")

        def _send_json(
            self,
            status_code: int,
            payload: Union[dict, list],
            set_cookie: Optional[str] = None,
        ) -> None:
            encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(encoded)))
            if set_cookie is not None:
                self.send_header("Set-Cookie", set_cookie)
            self._add_cors_headers()
            self.end_headers()
            self.wfile.write(encoded)

        def _send_catalog_file(
            self, content_type: str, content: bytes
        ) -> None:
            extension = {
                "application/pdf": ".pdf",
                "image/gif": ".gif",
                "image/jpeg": ".jpg",
                "image/png": ".png",
                "image/webp": ".webp",
            }[content_type]
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Content-Disposition", f'inline; filename="catalogo{extension}"')
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "private, no-store")
            self._add_cors_headers()
            self.end_headers()
            self.wfile.write(content)

        def _body(self) -> dict[str, Any]:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                raise UserError("El cuerpo de la solicitud no es válido.") from None
            if length < 1 or length > 1_000_000:
                raise UserError("El cuerpo de la solicitud está vacío o es demasiado grande.")
            try:
                payload = json.loads(self.rfile.read(length))
            except (json.JSONDecodeError, UnicodeDecodeError):
                raise UserError("El cuerpo debe contener JSON válido.") from None
            if not isinstance(payload, dict):
                raise UserError("El cuerpo debe ser un objeto JSON.")
            return payload

        def _binary_body(self, max_bytes: int) -> bytes:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                raise UserError("El tamaño del archivo no es válido.") from None
            if length < 1:
                raise UserError("Seleccione un archivo para cargar.")
            if length > max_bytes:
                max_megabytes = max_bytes // (1024 * 1024)
                raise UserError(
                    f"El tamaño máximo por archivo es {max_megabytes} MB.", 413
                )
            content = self.rfile.read(length)
            if len(content) != length:
                raise UserError("La carga del archivo quedó incompleta.")
            return content

        def _session_token(self) -> str:
            cookie = SimpleCookie()
            try:
                cookie.load(self.headers.get("Cookie", ""))
            except CookieError:
                return ""
            morsel = cookie.get("bomberos_session")
            return morsel.value if morsel else ""

        def _require_session(self) -> dict[str, Any]:
            token = self._session_token()
            user = get_session_user(database_path, token) if token else None
            if user is None:
                raise UserError("Debe iniciar sesión para continuar.", 401)
            return user

        def _require_permission(self, permission: str) -> dict[str, Any]:
            user = self._require_session()
            if not user["is_admin"] and permission not in user["permissions"]:
                raise UserError("No tiene permisos para realizar esta acción.", 403)
            return user

        def _require_any_permission(
            self, permissions: tuple[str, ...]
        ) -> dict[str, Any]:
            user = self._require_session()
            if not user["is_admin"] and not any(
                permission in user["permissions"] for permission in permissions
            ):
                raise UserError("No tiene permisos para realizar esta acción.", 403)
            return user

        @staticmethod
        def _clothing_id(value: str) -> int:
            if not value.isdecimal() or int(value) < 1:
                raise UserError("El identificador de la prenda no es válido.")
            return int(value)

        @staticmethod
        def _comment_id(value: str) -> int:
            if not value.isdecimal() or int(value) < 1:
                raise UserError("El identificador del comentario no es válido.")
            return int(value)

        @staticmethod
        def _provider_id(value: str) -> int:
            if not value.isdecimal() or int(value) < 1:
                raise UserError("El identificador del proveedor no es válido.")
            return int(value)

        @staticmethod
        def _delivery_form_id(value: str) -> int:
            if not value.isdecimal() or int(value) < 1:
                raise UserError("El identificador de la planilla no es válido.")
            return int(value)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._add_cors_headers()
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Credentials", "true")
            self.end_headers()

        def do_GET(self) -> None:
            parsed = urlparse(self.path)
            try:
                parts = [unquote(part) for part in parsed.path.split("/") if part]
                if (
                    len(parts) == 4
                    and parts[:2] == ["api", "delivery-forms"]
                    and parts[3] == "proof"
                ):
                    self._require_permission("Gestionar planillas de entrega")
                    metadata, content = read_delivery_form_proof(
                        database_path, self._delivery_form_id(parts[2])
                    )
                    extension = {
                        "image/jpeg": ".jpg",
                        "image/png": ".png",
                        "image/webp": ".webp",
                    }[metadata["content_type"]]
                    self.send_response(200)
                    self.send_header("Content-Type", metadata["content_type"])
                    self.send_header("Content-Length", str(len(content)))
                    self.send_header(
                        "Content-Disposition",
                        f'inline; filename="comprobante{extension}"',
                    )
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.send_header("Cache-Control", "private, no-store")
                    self._add_cors_headers()
                    self.end_headers()
                    self.wfile.write(content)
                    return
                if parsed.path == "/api/delivery-forms/options":
                    self._require_permission("Gestionar planillas de entrega")
                    self._send_json(200, list_delivery_form_options(database_path))
                    return
                if parsed.path == "/api/delivery-forms":
                    self._require_permission("Gestionar planillas de entrega")
                    self._send_json(200, list_delivery_forms(database_path))
                    return
                if (
                    len(parts) == 6
                    and parts[:2] == ["api", "providers"]
                    and parts[3] == "catalogs"
                    and parts[5] == "file"
                ):
                    self._require_any_permission(
                        ("Gestionar stock", "Gestionar proveedores y catálogos")
                    )
                    metadata, content = read_provider_catalog(
                        database_path,
                        self._provider_id(parts[2]),
                        self._provider_id(parts[4]),
                    )
                    self._send_catalog_file(metadata["content_type"], content)
                    return
                if (
                    len(parts) == 4
                    and parts[:2] == ["api", "providers"]
                    and parts[3] == "catalogs"
                ):
                    self._require_any_permission(
                        ("Gestionar stock", "Gestionar proveedores y catálogos")
                    )
                    self._send_json(
                        200,
                        list_provider_catalogs(
                            database_path, self._provider_id(parts[2])
                        ),
                    )
                    return
                if parsed.path == "/api/session":
                    token = self._session_token()
                    user = get_session_user(database_path, token) if token else None
                    if user is None:
                        raise UserError("Debe iniciar sesión para continuar.", 401)
                    self._send_json(200, user)
                    return
                if parsed.path == "/api/my/clothing/items":
                    user = self._require_session()
                    self._send_json(
                        200, list_personal_clothing(database_path, user["legajo"])
                    )
                    return
                if parsed.path == "/api/my/clothing/comments":
                    user = self._require_session()
                    self._send_json(
                        200,
                        list_clothing_comments(database_path, user["legajo"]),
                    )
                    return
                if parsed.path == "/api/my/clothing/request-states":
                    self._require_session()
                    self._send_json(200, list_clothing_request_states(database_path))
                    return
                if parsed.path == "/api/clothing/comments":
                    self._require_any_permission(
                        ("Gestionar stock", "Revisar solicitudes de prendas")
                    )
                    self._send_json(200, list_clothing_comments(database_path))
                    return
                if parsed.path == "/api/ranks":
                    self._require_permission("Gestionar usuarios")
                    self._send_json(200, list_ranks(database_path))
                    return
                if parsed.path == "/api/permissions":
                    self._require_permission("Gestionar permisos")
                    self._send_json(200, list_permissions(database_path))
                    return
                if parsed.path == "/api/user-permissions":
                    self._require_permission("Gestionar permisos")
                    self._send_json(200, list_user_permissions(database_path))
                    return
                if parsed.path == "/api/users":
                    self._require_permission("Gestionar usuarios")
                    query = parse_qs(parsed.query).get("q", [""])[0]
                    self._send_json(200, list_users(database_path, query))
                    return
                if parsed.path == "/api/user-history":
                    self._require_any_permission(
                        (
                            "Gestionar usuarios",
                            "Gestionar permisos",
                            "Ver historial de usuarios y permisos",
                        )
                    )
                    self._send_json(200, list_user_history(database_path))
                    return
                if parsed.path == "/api/clothing/categories":
                    self._require_any_permission(
                        ("Gestionar stock", "Consultar stock sin modificarlo")
                    )
                    self._send_json(200, list_clothing_categories(database_path))
                    return
                if parsed.path == "/api/providers":
                    self._require_any_permission(
                        ("Gestionar stock", "Gestionar proveedores y catálogos")
                    )
                    self._send_json(200, list_providers(database_path))
                    return
                if parsed.path == "/api/clothing/states":
                    self._require_any_permission(
                        ("Gestionar stock", "Consultar stock sin modificarlo")
                    )
                    self._send_json(200, list_clothing_states(database_path))
                    return
                if parsed.path == "/api/clothing/assignees":
                    self._require_any_permission(
                        (
                            "Gestionar stock",
                            "Gestionar asignaciones y devoluciones",
                        )
                    )
                    self._send_json(200, list_clothing_assignees(database_path))
                    return
                if parsed.path == "/api/clothing/items":
                    self._require_any_permission(
                        (
                            "Gestionar stock",
                            "Consultar stock sin modificarlo",
                            "Gestionar asignaciones y devoluciones",
                        )
                    )
                    self._send_json(200, list_clothing_items(database_path))
                    return
                if parsed.path == "/api/clothing/history":
                    self._require_any_permission(
                        ("Gestionar stock", "Consultar stock sin modificarlo")
                    )
                    self._send_json(200, list_clothing_history(database_path))
                    return
                self._send_json(404, {"error": "Ruta no encontrada."})
            except UserError as error:
                self._send_json(error.status_code, {"error": str(error)})

        def do_POST(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            parts = [unquote(part) for part in path.split("/") if part]
            if (
                len(parts) == 4
                and parts[:2] == ["api", "delivery-forms"]
                and parts[3] == "proof"
            ):
                try:
                    actor = self._require_permission("Gestionar planillas de entrega")
                    original_filename = parse_qs(parsed.query).get("filename", [""])[0]
                    content = self._binary_body(MAX_PROOF_SIZE_BYTES)
                    self._send_json(
                        201,
                        save_delivery_form_proof(
                            database_path,
                            self._delivery_form_id(parts[2]),
                            actor["legajo"],
                            original_filename,
                            self.headers.get("Content-Type", ""),
                            content,
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/delivery-forms":
                try:
                    actor = self._require_permission("Gestionar planillas de entrega")
                    self._send_json(
                        201,
                        create_delivery_form(database_path, actor["legajo"], self._body()),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if (
                len(parts) == 4
                and parts[:2] == ["api", "providers"]
                and parts[3] == "catalogs"
            ):
                try:
                    actor = self._require_any_permission(
                        ("Gestionar stock", "Gestionar proveedores y catálogos")
                    )
                    query = parse_qs(parsed.query)
                    catalog_name = query.get("nombre", [""])[0]
                    original_filename = query.get("filename", [""])[0]
                    content_type = self.headers.get("Content-Type", "")
                    content = self._binary_body(MAX_CATALOG_SIZE_BYTES)
                    result = save_provider_catalog(
                        database_path,
                        self._provider_id(parts[2]),
                        actor["legajo"],
                        catalog_name,
                        original_filename,
                        content_type,
                        content,
                    )
                    self._send_json(201, result)
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/login":
                try:
                    body = self._body()
                    legajo = body.get("legajo")
                    password = body.get("password")
                    if not isinstance(legajo, str) or not isinstance(password, str):
                        raise UserError("Ingrese el legajo y la contraseña.")
                    user = authenticate_user(database_path, legajo, password)
                    token = create_session(database_path, user["legajo"])
                    secure_cookie = (
                        "; Secure"
                        if os.environ.get("BOMBEROS_COOKIE_SECURE") == "1"
                        else ""
                    )
                    self._send_json(
                        200,
                        user,
                        "bomberos_session={}; Path=/; Max-Age={}{}; HttpOnly; SameSite=Lax".format(
                            token, SESSION_TTL_SECONDS, secure_cookie
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/logout":
                token = self._session_token()
                if token:
                    delete_session(database_path, token)
                self._send_json(
                    200,
                    {"ok": True},
                    "bomberos_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
                )
                return
            if (
                len(parts) == 6
                and parts[:4] == ["api", "my", "clothing", "items"]
                and parts[5] == "comments"
            ):
                try:
                    user = self._require_session()
                    self._send_json(
                        201,
                        create_clothing_comment(
                            database_path,
                            user["legajo"],
                            self._clothing_id(parts[4]),
                            self._body(),
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/clothing/categories":
                try:
                    self._require_permission("Gestionar stock")
                    self._send_json(
                        201,
                        create_clothing_category(database_path, self._body()),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/providers":
                try:
                    self._require_any_permission(
                        ("Gestionar stock", "Gestionar proveedores y catálogos")
                    )
                    self._send_json(201, create_provider(database_path, self._body()))
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/clothing/items":
                try:
                    actor = self._require_permission("Gestionar stock")
                    self._send_json(
                        201,
                        create_clothing_item(
                            database_path, actor["legajo"], self._body()
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/clothing/items/bulk":
                try:
                    actor = self._require_permission("Gestionar stock")
                    self._send_json(
                        201,
                        create_clothing_items(
                            database_path, actor["legajo"], self._body()
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/clothing/printed":
                try:
                    actor = self._require_permission("Gestionar stock")
                    body = self._body()
                    self._send_json(
                        200,
                        mark_clothing_items_printed(
                            database_path, actor["legajo"], body.get("ropa_ids")
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/clothing/assignments":
                try:
                    actor = self._require_any_permission(
                        (
                            "Gestionar stock",
                            "Gestionar asignaciones y devoluciones",
                        )
                    )
                    body = self._body()
                    self._send_json(
                        201,
                        assign_clothing_items(
                            database_path,
                            actor["legajo"],
                            body.get("ropa_ids"),
                            body.get("legajo"),
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path == "/api/clothing/returns":
                try:
                    actor = self._require_any_permission(
                        (
                            "Gestionar stock",
                            "Gestionar asignaciones y devoluciones",
                        )
                    )
                    body = self._body()
                    self._send_json(
                        200,
                        return_clothing_items(
                            database_path, actor["legajo"], body.get("ropa_ids")
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if path != "/api/users":
                self._send_json(404, {"error": "Ruta no encontrada."})
                return
            try:
                actor = self._require_permission("Gestionar usuarios")
                self._send_json(
                    201,
                    create_user(database_path, self._body(), actor["legajo"]),
                )
            except UserError as error:
                self._send_json(error.status_code, {"error": str(error)})

        def do_PUT(self) -> None:
            parts = [unquote(part) for part in urlparse(self.path).path.split("/") if part]
            if len(parts) == 3 and parts[:2] == ["api", "providers"]:
                try:
                    self._require_any_permission(
                        ("Gestionar stock", "Gestionar proveedores y catálogos")
                    )
                    provider_id = self._provider_id(parts[2])
                    self._send_json(
                        200,
                        update_provider(database_path, provider_id, self._body()),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if (
                len(parts) == 4
                and parts[:3] == ["api", "clothing", "items"]
            ):
                try:
                    actor = self._require_permission("Gestionar stock")
                    self._send_json(
                        200,
                        update_clothing_item(
                            database_path,
                            self._clothing_id(parts[3]),
                            actor["legajo"],
                            self._body(),
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if (
                len(parts) == 4
                and parts[:2] == ["api", "users"]
                and parts[3] == "permissions"
            ):
                try:
                    actor = self._require_permission("Gestionar permisos")
                    body = self._body()
                    perm_ids = body.get("perm_ids")
                    if not isinstance(perm_ids, list):
                        raise UserError("La lista de permisos no es válida.")
                    self._send_json(
                        200,
                        update_user_permissions(
                            database_path, parts[2], perm_ids, actor["legajo"]
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if len(parts) != 3 or parts[:2] != ["api", "users"]:
                self._send_json(404, {"error": "Ruta no encontrada."})
                return
            try:
                actor = self._require_permission("Gestionar usuarios")
                self._send_json(
                    200,
                    update_user(
                        database_path, parts[2], self._body(), actor["legajo"]
                    ),
                )
            except UserError as error:
                self._send_json(error.status_code, {"error": str(error)})

        def do_PATCH(self) -> None:
            parts = [unquote(part) for part in urlparse(self.path).path.split("/") if part]
            if (
                len(parts) == 6
                and parts[:3] == ["api", "clothing", "comments"]
                and parts[5] == "confirm"
            ):
                try:
                    actor = self._require_any_permission(
                        ("Gestionar stock", "Revisar solicitudes de prendas")
                    )
                    self._send_json(
                        200,
                        confirm_clothing_comment(
                            database_path,
                            actor["legajo"],
                            parts[3],
                            self._comment_id(parts[4]),
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if (
                len(parts) == 4
                and parts[:2] == ["api", "providers"]
                and parts[3] == "deactivate"
            ):
                try:
                    self._require_any_permission(
                        ("Gestionar stock", "Gestionar proveedores y catálogos")
                    )
                    provider_id = self._provider_id(parts[2])
                    self._send_json(
                        200, deactivate_provider(database_path, provider_id)
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if (
                len(parts) == 5
                and parts[:3] == ["api", "clothing", "items"]
                and parts[4] == "deactivate"
            ):
                try:
                    actor = self._require_permission("Gestionar stock")
                    self._send_json(
                        200,
                        deactivate_clothing_item(
                            database_path,
                            self._clothing_id(parts[3]),
                            actor["legajo"],
                        ),
                    )
                except UserError as error:
                    self._send_json(error.status_code, {"error": str(error)})
                return
            if (
                len(parts) != 4
                or parts[:2] != ["api", "users"]
                or parts[3] != "deactivate"
            ):
                self._send_json(404, {"error": "Ruta no encontrada."})
                return
            try:
                actor = self._require_permission("Gestionar usuarios")
                self._send_json(
                    200,
                    deactivate_user(database_path, parts[2], actor["legajo"]),
                )
            except UserError as error:
                self._send_json(error.status_code, {"error": str(error)})

        def log_message(self, format: str, *args) -> None:
            print(f"{self.address_string()} - {format % args}")

    return UserApiHandler


def create_server(database_path: Path, port: int = 8000) -> ThreadingHTTPServer:
    return ThreadingHTTPServer(
        ("127.0.0.1", port), make_handler(database_path)
    )


def main() -> None:
    configured_path = os.environ.get("BOMBEROS_DB")
    database_path = Path(configured_path) if configured_path else DEFAULT_DATABASE
    initialize_database(database_path)
    server = create_server(database_path)
    print(f"API de gestión de usuarios disponible en http://127.0.0.1:{server.server_port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nCerrando API.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
