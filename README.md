# Base de datos SQLite

Esquema inicial para administrar personal, rangos, ropa, asignaciones,
comentarios y permisos. Se usa SQLite estándar desde Python, sin dependencia
de SQLAlchemy; el archivo `bomberos.db` puede conectarse posteriormente desde
SQLAlchemy.

## Inicializar

Requiere Python 3.9 o posterior. Desde esta carpeta, ejecuta:

```powershell
python init_db.py
```

Esto crea `bomberos.db` junto a los archivos del proyecto. Para usar otra
ruta:

```powershell
python init_db.py --db "C:\ruta\al\proyecto.db"
```

La inicialización es repetible y conserva los datos existentes. En una base
nueva carga rangos, permisos, estados y tipos de prenda predeterminados; las
iniciales de cada tipo se usan como prefijo de los códigos de stock. Las fechas
se guardan como texto ISO 8601 (`YYYY-MM-DD` o `YYYY-MM-DD HH:MM:SS`); los campos
booleanos usan `0` y `1`. Las claves foráneas se activan al inicializar la
base. Como SQLite activa las claves foráneas por conexión, para futuras
operaciones directas con `sqlite3` usa `connect_database()` de `init_db.py`.
Al configurar SQLAlchemy habrá que activar esa misma opción en cada conexión.

## Gestión de usuarios

Los rangos y tipos de prenda existentes se conservan y las inicializaciones
posteriores no duplican entradas. Los usuarios se guardan en `personal`; la baja
es lógica (`inactivo = 1`) para mantener el historial y sus relaciones.

Para iniciar la API desde la raíz del proyecto:

```powershell
python init_db.py
python -m backend.api
```

En otra terminal, inicia el frontend React:

```powershell
cd frontend
npm install
npm run dev
```

Abre la dirección local que muestra Vite (normalmente
`http://127.0.0.1:5173`). La API usa solo la biblioteca estándar de Python y
escucha en `127.0.0.1:8000`. Se puede seleccionar otra base con la variable
`BOMBEROS_DB` antes de iniciar la API. El formulario permite crear y modificar usuarios, buscar por
legajo/nombre/apellido/rango y dar de baja. Las contraseñas requeridas por el
esquema se guardan con PBKDF2. La pantalla de inicio de sesión consulta el
personal activo y sus permisos; la primera inicialización de la base por
defecto crea el usuario administrador `admin` con contraseña `admin123`.
Al iniciar sesión se crea una sesión de servidor de ocho horas y se entrega en
una cookie `HttpOnly` y `SameSite=Lax`; la cookie se conserva al recargar la
interfaz. El cierre de sesión invalida la sesión. En instalaciones detrás de
HTTPS, configura `BOMBEROS_COOKIE_SECURE=1` en el proceso de la API para marcar
la cookie como `Secure`.
La ruta `/` siempre muestra el inicio de sesión. Después de ingresar, las
secciones están disponibles en `/my-clothing`, `/users`, `/permissions`,
`/inventory`, `/assignments`, `/providers`, `/delivery-forms` y `/history`; el
menú lateral y el historial del navegador permiten navegar entre ellas mientras
la sesión siga activa. Todo usuario activo puede acceder a Mis prendas aunque
no tenga permisos administrativos.

La gestión de usuarios permite combinar búsqueda con filtros de estado, reserva
y rango. La sección **Historial** registra altas, modificaciones, bajas y
asignaciones de permisos, con el actor, la fecha y los datos anteriores/nuevos.
Los snapshots no incluyen contraseñas ni sus hashes. Pueden consultarlo quienes
tengan permiso para gestionar usuarios o permisos, o el permiso **Ver historial
de usuarios y permisos**.

La sección de permisos muestra los permisos predefinidos del sistema con su
nombre y descripción. Desde ella el administrador puede asignar o retirar
permisos a usuarios activos sin modificar ni crear permisos. Además de gestionar
usuarios, permisos y stock, se pueden asignar accesos independientes para
gestionar proveedores y catálogos, gestionar asignaciones y devoluciones,
revisar solicitudes de prendas, consultar el historial de usuarios y permisos, y
consultar el stock sin modificarlo. El acceso de solo lectura permite consultar
prendas, categorías y movimientos, pero no cargar, modificar, dar de baja ni
marcar etiquetas como impresas.

La sección **Proveedores** permite dar de alta, modificar y dar de baja
proveedores, así como guardar catálogos PDF o imágenes (PNG, JPEG, GIF o WebP)
de hasta 50 MB. Los archivos se guardan en la carpeta `provider_catalogs`,
junto a la base de datos. Cada carga con el mismo nombre de catálogo crea una
nueva versión y conserva las anteriores; pueden visualizarse desde el detalle
del proveedor junto con la fecha y el usuario que las cargó. Esta sección está
disponible con **Gestionar proveedores y catálogos**; **Gestionar stock**
conserva acceso a ella.

La sección **Gestión de stock** permite crear categorías con nombre e iniciales,
cargar prendas, modificar su estado, proveedor, talla y fechas de
garantía/vencimiento, darlas de baja y consultar el historial. La talla es texto
libre de hasta 30 caracteres (por ejemplo, `M` o `42`); se puede marcar
explícitamente **Sin talla**. Las opciones **Sin garantía** y **Sin
vencimiento** guardan que esas fechas no aplican, diferenciándolo de una fecha
que todavía no se conoce. El proveedor es opcional, puede asignarse a todo un
lote y queda registrado en los datos e historial de cada prenda. Un proveedor
dado de baja permanece asociado al stock histórico, pero no puede asignarse a
nuevas prendas. El serial se asigna secuencialmente por categoría (por ejemplo,
`CA-1`, `CA-2`) y no se reutiliza al dar de baja una prenda. Cada alta,
modificación o baja guarda el usuario de sesión que realizó el movimiento y los
datos anteriores/nuevos. Los estados iniciales son Disponible, En uso, En
garantía, En reparación y Dañado.
La carga de prendas permite crear lotes de hasta 500 unidades con la misma
categoría, talla, estado y fechas de garantía/vencimiento; cada unidad recibe
su serial consecutivo. El estado inicial es Disponible.
La tabla de stock muestra la fecha y hora de carga al inventario. La pestaña
Etiquetas permite seleccionar prendas activas, imprimir una planilla
en papel A4 o guardarla como PDF desde el diálogo del navegador, y confirmar
la impresión para actualizar su estado. Las etiquetas incluyen serial, fin de
garantía y vencimiento. El stock muestra si cada etiqueta ya fue impresa y
marca las prendas como nuevas durante los primeros 7 días desde la carga. Las
filas existentes antes de agregar `fecha_carga` no se marcan como nuevas
porque no hay una fecha de carga histórica disponible.
El sistema muestra avisos emergentes de prendas próximas a vencer (7 días) y
garantías próximas a finalizar (14 días) a quienes tienen acceso al stock.
Quienes pueden revisar solicitudes también reciben avisos de comentarios en
prendas. Los avisos se pueden cerrar durante la sesión.
La sección **Planillas de entrega** permite crear una planilla asociada a un
bombero, con casillero, año, fecha de control, observaciones y un renglón por
cada tipo de ropa registrado. Guarda el identificador, la fecha de creación y
una copia de los datos del bombero y de los tipos para conservar el formato
histórico. Se puede imprimir o guardar como PDF desde el navegador y archivar
una imagen de confirmación firmada en PNG, JPEG o WebP (hasta 15 MB), que queda
asociada a la planilla y puede consultarse posteriormente. Las imágenes se
guardan en `delivery_form_proofs`, junto a la base de datos. El acceso requiere
el permiso **Gestionar planillas de entrega**; los administradores también
pueden acceder.
Las listas de registros cuentan con paginación y permiten mostrar 10, 25 o 50
elementos por página.
El apartado independiente **Asignación de prendas** del menú lateral tiene las
pestañas **Asignar prendas** y **Devolver al stock**. Sus tablas permiten
ordenar por sus columnas, incluida la fecha de carga al stock. Permite asignar a un
usuario activo hasta 500 prendas disponibles en una operación, o devolver
prendas asignadas, cerrando la asignación y cambiando su estado a Disponible.
Ambos movimientos quedan en el historial del stock con el administrador que los
realizó; una prenda asignada debe devolverse antes de cambiar su estado o darla
de baja. Se habilita con **Gestionar asignaciones y devoluciones**; **Gestionar
stock** conserva acceso a esta sección.
La sección **Mis prendas** muestra a cada usuario únicamente la ropa que tiene
asignada. Puede agregar comentarios y solicitar un estado como En reparación o
Dañado; la solicitud queda pendiente hasta que un usuario con **Revisar
solicitudes de prendas** la confirme en la pestaña **Comentarios y solicitudes**
de esa sección. La confirmación cambia el estado de la prenda y registra el
movimiento en el historial del stock. **Gestionar stock** conserva acceso a la
revisión.

Para ejecutar las pruebas del backend:

```powershell
python -m unittest discover -s tests
```

## Tablas

- `personal` y `rango`: personal y sus rangos.
- `ropa_stock`, `ropa_estado`, `ropa_tipo` y `proveedor`: inventario de ropa y
  sus catálogos.
- `proveedor_catalogo`: metadatos y versiones de catálogos adjuntos; los
  archivos se almacenan en disco junto a la base de datos.
- `entrega_planilla`, `entrega_planilla_item` y
  `entrega_planilla_comprobante`: planillas de entrega, sus renglones y los
  metadatos de la imagen firmada archivada.
- `ropa_personal`: historial de asignaciones y devoluciones de ropa al personal.
- `ropa_historial`: auditoría de altas, modificaciones y bajas del stock.
- `ropa_comentario`: comentarios asociados a una persona y una prenda.
- `perms` y `personal_perms`: permisos disponibles y permisos por persona.
- `personal_historial`: auditoría de cambios en usuarios y asignaciones de permisos.

`legajo` se almacena como texto para conservar posibles ceros iniciales. Los
identificadores de las tablas principales usan `INTEGER PRIMARY KEY`; las
relaciones que indicaste con varios campos como clave primaria conservan una
clave compuesta.
