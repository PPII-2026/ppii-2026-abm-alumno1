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
    telefono TEXT
);

CREATE TABLE IF NOT EXISTS ropa_stock (
    ropa_id INTEGER PRIMARY KEY,
    serial TEXT NOT NULL UNIQUE,
    estado_id INTEGER NOT NULL,
    ropatipo_id INTEGER NOT NULL,
    inactivo INTEGER NOT NULL DEFAULT 0 CHECK (inactivo IN (0, 1)),
    fecha_garantia TEXT,
    fecha_vencimiento TEXT,
    fecha_inactivo TEXT,
    proveedor_id INTEGER,
    FOREIGN KEY (estado_id) REFERENCES ropa_estado (estado_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (ropatipo_id) REFERENCES ropa_tipo (ropatipo_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    FOREIGN KEY (proveedor_id) REFERENCES proveedor (proveedor_id)
        ON UPDATE CASCADE ON DELETE SET NULL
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

CREATE INDEX IF NOT EXISTS idx_personal_rango_id
    ON personal (rango_id);
CREATE INDEX IF NOT EXISTS idx_ropa_stock_estado_id
    ON ropa_stock (estado_id);
CREATE INDEX IF NOT EXISTS idx_ropa_stock_ropatipo_id
    ON ropa_stock (ropatipo_id);
CREATE INDEX IF NOT EXISTS idx_ropa_stock_proveedor_id
    ON ropa_stock (proveedor_id);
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
