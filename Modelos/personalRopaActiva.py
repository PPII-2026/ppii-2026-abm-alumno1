from __future__ import annotations

from datetime import date

from sqlalchemy import Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class PersonalRopaActiva(Base):
    __tablename__ = "personalRopaActiva"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    numeroRopaId: Mapped[int] = MappedColumn(Integer, ForeignKey("numerosRopa.id"), nullable=False)
    personalId: Mapped[int] = MappedColumn(Integer, ForeignKey("personal.id"), nullable=False)
    fecha: Mapped[date] = MappedColumn(Date, nullable=False)

    numeroRopa: Mapped["NumerosRopa"] = relationship(back_populates="personalRopaActivas")
    personal: Mapped["Personal"] = relationship(back_populates="activos")

    CAMPOS_JSON = ("id", "numeroRopaId", "personalId", "fecha")

    @classmethod
    def from_json(cls, data: dict) -> "PersonalRopaActiva":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "PersonalRopaActiva":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] is None:
                continue

            valor = data[campo]

            if campo == "fecha" and isinstance(valor, str):
                valor = date.fromisoformat(valor)

            setattr(self, campo, valor)

        return self

    def to_json(self) -> dict:
        return {
            "id": self.id,
            "numeroRopaId": self.numeroRopaId,
            "personalId": self.personalId,
            "fecha": self.fecha.isoformat() if self.fecha is not None else None,
            "personal": self.personal.nombre,
            "ropa": self.numeroRopa.ingreso.ropa.nombre if self.numeroRopa is not None and self.numeroRopa.ingreso is not None else None,
        }
