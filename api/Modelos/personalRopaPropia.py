from __future__ import annotations

from datetime import date

from sqlalchemy import Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class PersonalRopaPropia(Base):
    __tablename__ = "personalRopaPropia"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    personalId: Mapped[int] = MappedColumn(Integer, ForeignKey("personal.id"), nullable=False)
    ropaId: Mapped[int] = MappedColumn(Integer, ForeignKey("ropa.id"), nullable=False)
    fecha: Mapped[date] = MappedColumn(Date, nullable=False)

    personal: Mapped["Personal"] = relationship()
    ropa: Mapped["Ropa"] = relationship()

    CAMPOS_JSON = ("id", "personalId", "ropaId", "fecha")

    @classmethod
    def from_json(cls, data: dict) -> "PersonalRopaPropia":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "PersonalRopaPropia":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] is None:
                continue

            valor = data[campo]

            if campo == "fecha" and isinstance(valor, str):
                valor = date.fromisoformat(valor)

            setattr(self, campo, valor)

        return self

    def to_json(self) -> dict:
        personal = self.personal
        ropa = self.ropa

        nombre_personal = None
        if personal is not None:
            nombre_personal = personal.nombre
            if personal.apellido:
                nombre_personal = f"{personal.nombre} {personal.apellido}"

        return {
            "id": self.id,
            "personalId": self.personalId,
            "ropaId": self.ropaId,
            "fecha": self.fecha.isoformat() if self.fecha is not None else None,
            "personal": nombre_personal,
            "ropa": ropa.nombre if ropa is not None else None,
            "categoria": (
                ropa.categoria.nombre
                if ropa is not None and ropa.categoria is not None
                else None
            ),
        }
