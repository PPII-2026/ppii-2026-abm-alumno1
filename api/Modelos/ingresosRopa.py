from __future__ import annotations

from datetime import date

from sqlalchemy import Date, ForeignKey, Integer
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class IngresosRopa(Base):
    __tablename__ = "ingresosRopa"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    loteId: Mapped[int] = MappedColumn(Integer, ForeignKey("lotes.id"), nullable=False)
    ropaId: Mapped[int] = MappedColumn(Integer, ForeignKey("ropa.id"), nullable=False)
    cantidad: Mapped[int] = MappedColumn(Integer, nullable=False)
    talleId: Mapped[int | None] = MappedColumn(Integer, ForeignKey("talles.id"), nullable=True)
    vencimiento: Mapped[date | None] = MappedColumn(Date, nullable=True)
    garantia: Mapped[date | None] = MappedColumn(Date, nullable=True)

    ropa: Mapped["Ropa"] = relationship(back_populates="ingresos")
    lote: Mapped["Lotes"] = relationship(back_populates="ingresos")
    talle: Mapped["Talles | None"] = relationship(back_populates="ingresos")
    numeros: Mapped[list["NumerosRopa"]] = relationship(back_populates="ingreso")

    CAMPOS_JSON = ("id", "loteId", "ropaId", "cantidad", "talleId", "vencimiento", "garantia")

    @classmethod
    def from_json(cls, data: dict) -> "IngresosRopa":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "IngresosRopa":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] in (None, ""):
                continue

            valor = data[campo]

            if campo in ("vencimiento", "garantia") and isinstance(valor, str):
                valor = date.fromisoformat(valor)

            setattr(self, campo, valor)

        return self

    def to_json(self) -> dict:
        return {
            "id": self.id,
            "fecha": (
                self.lote.fecha.isoformat()
                if self.lote is not None and self.lote.fecha is not None
                else None
            ),
            "loteId": self.loteId,
            "ropaId": self.ropaId,
            "cantidad": self.cantidad,
            "talleId": self.talleId,
            "talle": self.talle.talle if self.talle is not None else None,
            "vencimiento": self.vencimiento.isoformat() if self.vencimiento is not None else None,
            "garantia": self.garantia.isoformat() if self.garantia is not None else None,
            "ropa": self.ropa.nombre if self.ropa is not None else None,
            "proveedor": (
                self.lote.proveedor.nombre
                if self.lote is not None and self.lote.proveedor is not None
                else None
            ),
        }
