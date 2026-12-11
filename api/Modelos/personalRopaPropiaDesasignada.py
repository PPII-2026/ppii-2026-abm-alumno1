from __future__ import annotations

from datetime import date

from sqlalchemy import Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class PersonalRopaPropiaDesasignada(Base):
    __tablename__ = "personalRopaPropiaDesasignada"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    personalRopaPropiaId: Mapped[int] = MappedColumn(
        Integer, ForeignKey("personalRopaPropia.id"), nullable=False
    )
    fecha: Mapped[date] = MappedColumn(Date, nullable=False)

    personalRopaPropia: Mapped["PersonalRopaPropia"] = relationship()

    CAMPOS_JSON = ("id", "personalRopaPropiaId", "fecha")

    @classmethod
    def from_json(cls, data: dict) -> "PersonalRopaPropiaDesasignada":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "PersonalRopaPropiaDesasignada":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] is None:
                continue

            valor = data[campo]

            if campo == "fecha" and isinstance(valor, str):
                valor = date.fromisoformat(valor)

            setattr(self, campo, valor)

        return self

    def to_json(self) -> dict:
        propia = self.personalRopaPropia

        return {
            "id": self.id,
            "personalRopaPropiaId": self.personalRopaPropiaId,
            "fecha": self.fecha.isoformat() if self.fecha is not None else None,
            "personalId": propia.personalId if propia is not None else None,
            "ropaId": propia.ropaId if propia is not None else None,
            "personal": propia.personal.nombre if propia is not None and propia.personal is not None else None,
            "ropa": propia.ropa.nombre if propia is not None and propia.ropa is not None else None,
            "categoria": (
                propia.ropa.categoria.nombre
                if propia is not None
                and propia.ropa is not None
                and propia.ropa.categoria is not None
                else None
            ),
        }
