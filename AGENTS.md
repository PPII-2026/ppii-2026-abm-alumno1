# AGENTS.md

## Project layout

- Monorepo con dos sub-apps: `api/` (Flask + SQLAlchemy + SQLite) y `frontend/` (Vite + React 19 + JSX).
- No hay tooling monorepo ni workspaces; cada sub-app tiene su propio `package.json`.
- Directorio real del proyecto: `/home/fran/Escritorio/PracticasProfesionalizantes/CuartelApp`.
  - Limitacion: trabajar SOLO dentro de este directorio. Existen carpetas duplicadas previas (ej: `CuartalApp`)
    que ya fueron eliminadas; no crear ni consultar copias paralelas. Si una ruta falla, verificar que se este usando
    la ruta correcta antes de reescribir archivos.

## Commands

- Frontend (desde `frontend/`): `npm run dev`, `npm run build`, `npm run preview`, `npm run lint` (oxlint).
- Validar sintaxis de archivos JS/JSX nuevos en frontend: `npx esbuild <archivos> --outdir=/tmp/opencode/esb --format=esm`.
- Backend: el python3 del sistema no tiene flask/sqlalchemy instalados (no se puede ejecutar aquí).
  - Validación de sintaxis: `python3 -m py_compile api/*.py api/Cruds/*.py api/Modelos/*.py`.

## API (`api/`)

- `create_app()` en `api/__init__.py`; registra CRUDs y aplica CORS con `@app.after_request`
  (Allow-Origin `*`, Allow-Headers `Content-Type, Authorization`, Allow-Methods `GET, POST, PATCH, DELETE, OPTIONS`).
- `database.py` → solo `init_db` esencial: engine/session/Base, SQLite en `api/instance/database.db`,
  ejecuta `Base.metadata.create_all`.
- `Modelos/` → un archivo por modelo; cada modelo expone `from_json`, `update_from_json`, `to_json` y `CAMPOS_JSON`.
- `Cruds/`:
  - Genérico (`crudGenerico.py` + `register_api`): `Personal`, `Proveedores`, `TiposRopa`.
  - Personalizados (modelos con relaciones): `ingresos`, `personalRopaActiva`, `personalRopaDesasignada`, `ropaDescontinuada`.

## Gotchas / arquitectura no obvia

- Los modelos usan el `Base` de `api/database.py` (`from ..database import Base`), no uno propio.
- Con `select()` + eager load contra **colección** → usar `selectinload` (no `Select.unique()`; no existe en la versión instalada).
- Frontend: capa `services/api.js` → `hooks/use*.js` → `components/` → `pages/`. Los hooks ya exponen `listar`, `crear`, `obtener`, `actualizar`, `eliminar`.
- `App.jsx` del frontend todavía no está conectado a las pages (no hay router instalado).
- La URL base de la API en frontend: `VITE_API_URL` o `http://localhost:5000` (en `services/api.js`).

## Schema

- Fuente de verdad del esquema: `Schema.md`. `Schema.md.new` es una variante anterior/stale (contiene `tiposRopaAsignados`) — no confundir.
