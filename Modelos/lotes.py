from __future__ import annotations

from datetime import date

from sqlalchemy import Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class Lotes(Base):
    __tablename__ = "lotes"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    fecha: Mapped[date] = MappedColumn(Date, nullable=False)
    proveedorId: Mapped[int] = MappedColumn(Integer, ForeignKey("proveedores.id"), nullable=False)

    ingresos: Mapped[list["IngresosRopa"]] = relationship(back_populates="lote")
    proveedor: Mapped["Proveedores"] = relationship(back_populates="lotes")

    CAMPOS_JSON = ("id", "fecha", "proveedorId")

    @classmethod
    def from_json(cls, data: dict) -> "Lotes":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "Lotes":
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
            "fecha": self.fecha.isoformat() if self.fecha is not None else None,
            "proveedorId": self.proveedorId,
        }
