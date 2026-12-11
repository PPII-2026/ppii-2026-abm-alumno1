from __future__ import annotations

from datetime import date

from sqlalchemy import Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class IngresosDescontinuados(Base):
    __tablename__ = "ingresosDescontinuados"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    ingresoRopaId: Mapped[int] = MappedColumn(Integer, ForeignKey("ingresosRopa.id"), nullable=False)
    fecha: Mapped[date] = MappedColumn(Date, nullable=False)

    ingreso: Mapped["IngresosRopa"] = relationship(foreign_keys="IngresosDescontinuados.ingresoRopaId")

    CAMPOS_JSON = ("id", "ingresoRopaId", "fecha")

    @classmethod
    def from_json(cls, data: dict) -> "IngresosDescontinuados":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "IngresosDescontinuados":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] is None:
                continue

            valor = data[campo]

            if campo == "fecha" and isinstance(valor, str):
                valor = date.fromisoformat(valor)

            setattr(self, campo, valor)

        return self

    def to_json(self) -> dict:
        ingreso = self.ingreso
        ropa = ingreso.ropa if ingreso is not None else None

        return {
            "id": self.id,
            "ingresoRopaId": self.ingresoRopaId,
            "fecha": self.fecha.isoformat() if self.fecha is not None else None,
            "ropa": ropa.nombre if ropa is not None else None,
            "categoria": ropa.categoria.nombre if ropa is not None and ropa.categoria is not None else None,
            "talle": ingreso.talle.talle if ingreso is not None and ingreso.talle is not None else None,
        }
