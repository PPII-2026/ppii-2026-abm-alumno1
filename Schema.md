# Esquema de la Base de Datos

## categorias
| Campo    | Tipo       | Descripción        |
|----------|------------|--------------------|
| id       | INT        | Clave primaria     |
| nombre   | VARCHAR(50)| Categorias de ropa |

## talles
| Campo    | Tipo       | Descripción        |
|----------|------------|--------------------|
| id | INT | PK | 
| talle | VARCHAR(50) | talle | 


## ropa
| Campo   | Tipo       | Descripción        |
|---------|------------|--------------------|
| id      | INT        | Clave primaria     |
| nombre  | VARCHAR(100)| Nombre de la prenda |
| categoriaId | INT | Categoria de la prenda| 

## proveedores
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
| id    | INT        | Clave primaria     |
| nombre| VARCHAR(100)| Nombre del proveedor |
| email | varchar(100) | email | 
| telefono | varchar(50) | telefono | 
| descripcion | varchar(300) | descripcion | 

## lotes
| Campo       | Tipo      | Descripción        |
|-------------|-----------|--------------------|
|id|int|pk|
|fecha|date|fecha ingreso|
| proveedorId | INT       | Clave foránea -> proveedores(id) |


## ingresosRopa
| Campo       | Tipo      | Descripción        |
|-------------|-----------|--------------------|
| id          | INT       | Clave primaria     |
| loteId      | INT       | Fk lote -> lotes(id)|
| ropaId      | INT       | Clave foránea -> ropa(id) |
| cantidad    | INT       | Número de ingreso  |
| talleId | INT | fk -> talles(id)
| vencimiento | DATE | vencimiento de prenda | 
| garantia | DATE | Garantia Hasta| 

## personal
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
| id    | INT        | Clave primaria     |
| nombre | VARCHAR(100) | Nombre del personal |
| legajo | INT | numero de legajo |

## numerosRopa
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
|id|int|pk|
|ingresoRopaId|int|fk -> ingresoRopa(id)|

## personalRopaActiva
| Campo             | Tipo      | Descripción        |
|-------------------|-----------|--------------------|
| id                | INT       | Clave primaria     |
| numeroRopaId      | INT       | Clave foránea -> numerosRopa(id) |
| personalId        | INT       | Clave foránea -> personal(id) |
| fecha             | DATE      | Fecha de asignación |

## personalRopaDesasignada
| Campo               | Tipo      | Descripción        |
|---------------------|-----------|--------------------|
| id                  | INT       | Clave primaria     |
| personalRopaActivaId | INT      | Clave foránea -> personalRopaActiva(id) |
| fecha               | DATE      | Fecha de desactivación |

## ropaDescontinuada
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
|id|INT|PK|
|numeroRopaId|INT|FK -> numerosRopa(id)|

## ingresosDescontinuados
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
|id|INT|PK|
|ingresoRopaId| INT| FK -> ingresosRopa(id)|
|fecha|DATE|Fecha de desactivacion|

## personalRopaPropia
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
| id | INT | PK |
| personalId | INT | FK -> personal(id) |
| ropaId | INT | FK -> ropa(id) | 
| fecha | DATE | fecha de asignacion | 

## personalRopaPropiaDesasignada
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
| id | INT | PK |
| personalRopaPropiaId | INT | FK -> personalRopaPropia(id) | 
| fecha | DATE | fecha de desasignado |  

## tallesPersonal
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
| id | INT | PK |
| personalId | INT | FK -> personal(id) | 
| talleToraxId | INT | FK -> talles(id) | 
| tallePiernasId | INT | FK -> talles(id) | 
| talleCalzadoId | INT | FK -> talles(id) |

## comentarioPrenda
| Campo | Tipo       | Descripción        |
|-------|------------|--------------------|
| id | INT | PK | 
| numeroRopaId | INT | FK -> numerosRopa(id) | 
| comentario | varchar(300) | comentario/descripcion de prenda | 

