from __future__ import annotations

from sqlalchemy import ForeignKey, Integer
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class NumerosRopa(Base):
    __tablename__ = "numerosRopa"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    ingresoRopaId: Mapped[int] = MappedColumn(Integer, ForeignKey("ingresosRopa.id"), nullable=False)

    ingreso: Mapped["IngresosRopa"] = relationship(back_populates="numeros")
    personalRopaActivas: Mapped[list["PersonalRopaActiva"]] = relationship(back_populates="numeroRopa")

    CAMPOS_JSON = ("id", "ingresoRopaId")

    @classmethod
    def from_json(cls, data: dict) -> "NumerosRopa":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "NumerosRopa":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] is None:
                continue

            setattr(self, campo, data[campo])

        return self

    def to_json(self) -> dict:
        return {
            "id": self.id,
            "ingresoRopaId": self.ingresoRopaId,
        }
