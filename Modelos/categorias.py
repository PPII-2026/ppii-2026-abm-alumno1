from __future__ import annotations

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class Categorias(Base):
    __tablename__ = "categorias"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    nombre: Mapped[str] = MappedColumn(String(50), nullable=False)

    ropa: Mapped[list["Ropa"]] = relationship(back_populates="categoria")

    CAMPOS_JSON = ("id", "nombre")

    @classmethod
    def from_json(cls, data: dict) -> "Categorias":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "Categorias":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] is None:
                continue

            setattr(self, campo, data[campo])

        return self

    def to_json(self) -> dict:
        return {
            "id": self.id,
            "nombre": self.nombre,
        }
