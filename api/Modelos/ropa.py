from __future__ import annotations

from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class Ropa(Base):
    __tablename__ = "ropa"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    nombre: Mapped[str] = MappedColumn(String(100), nullable=False)
    categoriaId: Mapped[int | None] = MappedColumn(
        Integer, ForeignKey("categorias.id"), nullable=True
    )

    ingresos: Mapped[list["IngresosRopa"]] = relationship(back_populates="ropa")
    categoria: Mapped["Categorias | None"] = relationship(back_populates="ropa")

    CAMPOS_JSON = ("id", "nombre", "categoriaId")

    @classmethod
    def from_json(cls, data: dict) -> "Ropa":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "Ropa":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] in (None, ""):
                continue

            setattr(self, campo, data[campo])

        return self

    def to_json(self) -> dict:
        return {
            "id": self.id,
            "nombre": self.nombre,
            "categoriaId": self.categoriaId,
            "categoria": self.categoria.nombre if self.categoria is not None else None,
        }
