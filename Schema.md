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
| nombre| VARCHAR(100)| Nombre del personal |
| apellido | varchar(100) | apellido | 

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
