from ..database import Base
from .categorias import Categorias
from .ingresosDescontinuados import IngresosDescontinuados
from .ingresosRopa import IngresosRopa
from .lotes import Lotes
from .numerosRopa import NumerosRopa
from .personal import Personal
from .personalRopaActiva import PersonalRopaActiva
from .personalRopaDesasignada import PersonalRopaDesasignada
from .personalRopaPropia import PersonalRopaPropia
from .personalRopaPropiaDesasignada import PersonalRopaPropiaDesasignada
from .proveedores import Proveedores
from .ropa import Ropa
from .ropaDescontinuada import RopaDescontinuada
from .talles import Talles

__all__ = [
    "Base",
    "Categorias",
    "Lotes",
    "NumerosRopa",
    "Ropa",
    "Proveedores",
    "IngresosDescontinuados",
    "IngresosRopa",
    "Personal",
    "PersonalRopaActiva",
    "PersonalRopaDesasignada",
    "PersonalRopaPropia",
    "PersonalRopaPropiaDesasignada",
    "RopaDescontinuada",
    "Talles",
]
