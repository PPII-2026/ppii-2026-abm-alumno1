PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS rango (
    rango_id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL UNIQUE,
    descripcion TEXT
);

CREATE TABLE IF NOT EXISTS personal (
    legajo TEXT PRIMARY KEY NOT NULL,
    nombres TEXT NOT NULL,
    apellidos TEXT NOT NULL,
    rango_id INTEGER NOT NULL,
    pass_hashed TEXT NOT NULL,
    inactivo INTEGER NOT NULL DEFAULT 0 CHECK (inactivo IN (0, 1)),
    reserva INTEGER NOT NULL DEFAULT 0 CHECK (reserva IN (0, 1)),
    FOREIGN KEY (rango_id) REFERENCES rango (rango_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS ropa_estado (
    estado_id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL UNIQUE,
    descripcion TEXT
);

CREATE TABLE IF NOT EXISTS ropa_tipo (
    ropatipo_id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL UNIQUE,
    iniciales TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS proveedor (
    proveedor_id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    telefono TEXT,
    inactivo INTEGER NOT NULL DEFAULT 0 CHECK (inactivo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS proveedor_catalogo (
    catalogo_id INTEGER PRIMARY KEY,
    proveedor_id INTEGER NOT NULL,
    nombre TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version > 0),
    nombre_archivo TEXT NOT NULL,
    stored_filename TEXT NOT NULL UNIQUE,
    content_type TEXT NOT NULL,
    tamano_bytes INTEGER NOT NULL CHECK (tamano_bytes > 0),
    subido_por TEXT NOT NULL,
    subido_por_nombre TEXT NOT NULL,
    fecha_carga TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (proveedor_id, nombre COLLATE NOCASE, version),
    FOREIGN KEY (proveedor_id) REFERENCES proveedor (proveedor_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (subido_por) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS entrega_planilla (
    planilla_id INTEGER PRIMARY KEY,
    legajo TEXT NOT NULL,
    bombero_nombre TEXT NOT NULL,
    bombero_rango TEXT NOT NULL,
    casillero TEXT NOT NULL DEFAULT '',
    anio INTEGER NOT NULL CHECK (anio BETWEEN 1900 AND 9999),
    fecha_control TEXT NOT NULL,
    observaciones TEXT NOT NULL DEFAULT '',
    creado_por TEXT NOT NULL,
    creado_por_nombre TEXT NOT NULL,
    fecha_creacion TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (legajo) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (creado_por) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS entrega_planilla_item (
    planilla_id INTEGER NOT NULL,
    ropatipo_id INTEGER NOT NULL,
    tipo_nombre TEXT NOT NULL,
    numero_control TEXT NOT NULL DEFAULT '',
    talla TEXT NOT NULL DEFAULT '',
    observaciones TEXT NOT NULL DEFAULT '',
    propio INTEGER NOT NULL DEFAULT 0 CHECK (propio IN (0, 1)),
    del_cuartel INTEGER NOT NULL DEFAULT 0 CHECK (del_cuartel IN (0, 1)),
    PRIMARY KEY (planilla_id, ropatipo_id),
    FOREIGN KEY (planilla_id) REFERENCES entrega_planilla (planilla_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (ropatipo_id) REFERENCES ropa_tipo (ropatipo_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS entrega_planilla_comprobante (
    planilla_id INTEGER PRIMARY KEY,
    nombre_archivo TEXT NOT NULL,
    stored_filename TEXT NOT NULL UNIQUE,
    content_type TEXT NOT NULL,
    tamano_bytes INTEGER NOT NULL CHECK (tamano_bytes > 0),
    subido_por TEXT NOT NULL,
    subido_por_nombre TEXT NOT NULL,
    fecha_carga TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (planilla_id) REFERENCES entrega_planilla (planilla_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (subido_por) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS ropa_stock (
    ropa_id INTEGER PRIMARY KEY,
    serial TEXT NOT NULL UNIQUE,
    estado_id INTEGER NOT NULL,
    ropatipo_id INTEGER NOT NULL,
    inactivo INTEGER NOT NULL DEFAULT 0 CHECK (inactivo IN (0, 1)),
    fecha_garantia TEXT,
    fecha_vencimiento TEXT,
    sin_garantia INTEGER NOT NULL DEFAULT 0 CHECK (sin_garantia IN (0, 1)),
    sin_vencimiento INTEGER NOT NULL DEFAULT 0 CHECK (sin_vencimiento IN (0, 1)),
    talla TEXT,
    sin_talla INTEGER NOT NULL DEFAULT 0 CHECK (sin_talla IN (0, 1)),
    fecha_inactivo TEXT,
    fecha_carga TEXT,
    impreso INTEGER NOT NULL DEFAULT 0 CHECK (impreso IN (0, 1)),
    fecha_impresion TEXT,
    proveedor_id INTEGER,
    FOREIGN KEY (estado_id) REFERENCES ropa_estado (estado_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (ropatipo_id) REFERENCES ropa_tipo (ropatipo_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (proveedor_id) REFERENCES proveedor (proveedor_id)
        ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ropa_historial (
    historial_id INTEGER PRIMARY KEY,
    ropa_id INTEGER NOT NULL,
    serial TEXT NOT NULL,
    actor_legajo TEXT NOT NULL,
    actor_nombre TEXT NOT NULL,
    accion TEXT NOT NULL CHECK (accion IN ('alta', 'modificacion', 'baja')),
    fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    datos_anteriores TEXT,
    datos_nuevos TEXT,
    FOREIGN KEY (ropa_id) REFERENCES ropa_stock (ropa_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (actor_legajo) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS ropa_personal (
    asignacion_id INTEGER NOT NULL,
    ropa_id INTEGER NOT NULL,
    legajo TEXT NOT NULL,
    inactivo INTEGER NOT NULL DEFAULT 0 CHECK (inactivo IN (0, 1)),
    fecha_asignacion TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_fin TEXT,
    PRIMARY KEY (asignacion_id, ropa_id, legajo),
    FOREIGN KEY (ropa_id) REFERENCES ropa_stock (ropa_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (legajo) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS ropa_comentario (
    legajo TEXT NOT NULL,
    com_id INTEGER NOT NULL,
    comentario TEXT NOT NULL,
    fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    estado TEXT,
    ropa_id INTEGER NOT NULL,
    confirmado INTEGER NOT NULL DEFAULT 0 CHECK (confirmado IN (0, 1)),
    confirmado_por TEXT,
    fecha_confirmacion TEXT,
    PRIMARY KEY (legajo, com_id),
    FOREIGN KEY (legajo) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (ropa_id) REFERENCES ropa_stock (ropa_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (confirmado_por) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS perms (
    perm_id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL UNIQUE,
    descripcion TEXT
);

CREATE TABLE IF NOT EXISTS personal_perms (
    perm_id INTEGER NOT NULL,
    legajo TEXT NOT NULL,
    activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
    PRIMARY KEY (perm_id, legajo),
    FOREIGN KEY (perm_id) REFERENCES perms (perm_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    FOREIGN KEY (legajo) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY NOT NULL,
    legajo TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (legajo) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS personal_historial (
    historial_id INTEGER PRIMARY KEY,
    legajo TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('usuario', 'permisos')),
    accion TEXT NOT NULL,
    fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor_legajo TEXT NOT NULL,
    actor_nombre TEXT NOT NULL,
    usuario_nombre TEXT NOT NULL,
    datos_anteriores TEXT,
    datos_nuevos TEXT,
    FOREIGN KEY (legajo) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (actor_legajo) REFERENCES personal (legajo)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_personal_rango_id
    ON personal (rango_id);
CREATE INDEX IF NOT EXISTS idx_personal_historial_legajo
    ON personal_historial (legajo);
CREATE INDEX IF NOT EXISTS idx_personal_historial_actor_legajo
    ON personal_historial (actor_legajo);
CREATE INDEX IF NOT EXISTS idx_personal_historial_fecha
    ON personal_historial (fecha);
CREATE INDEX IF NOT EXISTS idx_ropa_stock_estado_id
    ON ropa_stock (estado_id);
CREATE INDEX IF NOT EXISTS idx_ropa_stock_ropatipo_id
    ON ropa_stock (ropatipo_id);
CREATE INDEX IF NOT EXISTS idx_ropa_stock_proveedor_id
    ON ropa_stock (proveedor_id);
CREATE INDEX IF NOT EXISTS idx_proveedor_catalogo_proveedor_id
    ON proveedor_catalogo (proveedor_id, nombre, version);
CREATE INDEX IF NOT EXISTS idx_entrega_planilla_legajo
    ON entrega_planilla (legajo);
CREATE INDEX IF NOT EXISTS idx_entrega_planilla_fecha_creacion
    ON entrega_planilla (fecha_creacion);
CREATE INDEX IF NOT EXISTS idx_ropa_historial_ropa_id
    ON ropa_historial (ropa_id);
CREATE INDEX IF NOT EXISTS idx_ropa_historial_actor_legajo
    ON ropa_historial (actor_legajo);
CREATE INDEX IF NOT EXISTS idx_ropa_historial_fecha
    ON ropa_historial (fecha);
CREATE INDEX IF NOT EXISTS idx_ropa_personal_ropa_id
    ON ropa_personal (ropa_id);
CREATE INDEX IF NOT EXISTS idx_ropa_personal_legajo
    ON ropa_personal (legajo);
CREATE INDEX IF NOT EXISTS idx_ropa_comentario_ropa_id
    ON ropa_comentario (ropa_id);
CREATE INDEX IF NOT EXISTS idx_ropa_comentario_confirmado_por
    ON ropa_comentario (confirmado_por);
CREATE INDEX IF NOT EXISTS idx_personal_perms_legajo
    ON personal_perms (legajo);
