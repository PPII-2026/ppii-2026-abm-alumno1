from __future__ import annotations

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class Talles(Base):
    __tablename__ = "talles"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    talle: Mapped[str] = MappedColumn(String(50), nullable=False)

    ingresos: Mapped[list["IngresosRopa"]] = relationship(back_populates="talle")

    CAMPOS_JSON = ("id", "talle")

    @classmethod
    def from_json(cls, data: dict) -> "Talles":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "Talles":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] is None:
                continue

            setattr(self, campo, data[campo])

        return self

    def to_json(self) -> dict:
        return {
            "id": self.id,
            "talle": self.talle,
        }
