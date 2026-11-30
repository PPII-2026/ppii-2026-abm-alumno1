import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Union
from urllib.parse import parse_qs, unquote, urlparse

from backend.users import (
    UserError,
    create_user,
    deactivate_user,
    list_ranks,
    list_users,
    update_user,
)
from init_db import DEFAULT_DATABASE, initialize_database


def make_handler(database_path: Path):
    class UserApiHandler(BaseHTTPRequestHandler):
        def _add_cors_headers(self) -> None:
            origin = self.headers.get("Origin")
            if origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")

        def _send_json(self, status_code: int, payload: Union[dict, list]) -> None:
            encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(encoded)))
            self._add_cors_headers()
            self.end_headers()
            self.wfile.write(encoded)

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

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._add_cors_headers()
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_GET(self) -> None:
            parsed = urlparse(self.path)
            try:
                if parsed.path == "/api/ranks":
                    self._send_json(200, list_ranks(database_path))
                    return
                if parsed.path == "/api/users":
                    query = parse_qs(parsed.query).get("q", [""])[0]
                    self._send_json(200, list_users(database_path, query))
                    return
                self._send_json(404, {"error": "Ruta no encontrada."})
            except UserError as error:
                self._send_json(error.status_code, {"error": str(error)})

        def do_POST(self) -> None:
            if urlparse(self.path).path != "/api/users":
                self._send_json(404, {"error": "Ruta no encontrada."})
                return
            try:
                self._send_json(201, create_user(database_path, self._body()))
            except UserError as error:
                self._send_json(error.status_code, {"error": str(error)})

        def do_PUT(self) -> None:
            parts = [unquote(part) for part in urlparse(self.path).path.split("/") if part]
            if len(parts) != 3 or parts[:2] != ["api", "users"]:
                self._send_json(404, {"error": "Ruta no encontrada."})
                return
            try:
                self._send_json(
                    200, update_user(database_path, parts[2], self._body())
                )
            except UserError as error:
                self._send_json(error.status_code, {"error": str(error)})

        def do_PATCH(self) -> None:
            parts = [unquote(part) for part in urlparse(self.path).path.split("/") if part]
            if (
                len(parts) != 4
                or parts[:2] != ["api", "users"]
                or parts[3] != "deactivate"
            ):
                self._send_json(404, {"error": "Ruta no encontrada."})
                return
            try:
                self._send_json(200, deactivate_user(database_path, parts[2]))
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
