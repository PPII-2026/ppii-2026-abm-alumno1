from __future__ import annotations

from datetime import date

from sqlalchemy import Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class PersonalRopaDesasignada(Base):
    __tablename__ = "personalRopaDesasignada"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    personalRopaActivaId: Mapped[int] = MappedColumn(Integer, ForeignKey("personalRopaActiva.id"), nullable=False)
    fecha: Mapped[date] = MappedColumn(Date, nullable=False)

    personalRopaActiva: Mapped["PersonalRopaActiva"] = relationship(foreign_keys="PersonalRopaDesasignada.personalRopaActivaId")

    CAMPOS_JSON = ("id", "personalRopaActivaId", "fecha")

    @classmethod
    def from_json(cls, data: dict) -> "PersonalRopaDesasignada":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "PersonalRopaDesasignada":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] is None:
                continue

            valor = data[campo]

            if campo == "fecha" and isinstance(valor, str):
                valor = date.fromisoformat(valor)

            setattr(self, campo, valor)

        return self

    def to_json(self) -> dict:
        personalRopaActiva = self.personalRopaActiva

        numeroRopa = personalRopaActiva.numeroRopa if personalRopaActiva is not None else None
        ingreso = numeroRopa.ingreso if numeroRopa is not None else None
        ropa = ingreso.ropa.nombre if ingreso is not None and ingreso.ropa is not None else None

        return {
            "id": self.id,
            "personalRopaActivaId": self.personalRopaActivaId,
            "fecha": self.fecha.isoformat() if self.fecha is not None else None,
            "numeroRopaId": numeroRopa.id if numeroRopa is not None else None,
            "ingresoRopaId": ingreso.id if ingreso is not None else None,
            "ropa": ropa,
        }
