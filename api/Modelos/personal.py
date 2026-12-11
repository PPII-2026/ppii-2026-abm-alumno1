from __future__ import annotations

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, MappedColumn, relationship

from ..database import Base


class Personal(Base):
    __tablename__ = "personal"

    id: Mapped[int] = MappedColumn(Integer, primary_key=True, autoincrement=True)
    nombre: Mapped[str] = MappedColumn(String(100), nullable=False)
    apellido: Mapped[str | None] = MappedColumn(String(100), nullable=True)
    legajo: Mapped[int | None] = MappedColumn(Integer, nullable=True)

    activos: Mapped[list["PersonalRopaActiva"]] = relationship(back_populates="personal")

    CAMPOS_JSON = ("id", "nombre", "apellido", "legajo")

    @classmethod
    def from_json(cls, data: dict) -> "Personal":
        item = cls()
        item.update_from_json(data)
        return item

    def update_from_json(self, data: dict) -> "Personal":
        for campo in self.CAMPOS_JSON:
            if campo not in data or data[campo] in (None, ""):
                continue

            setattr(self, campo, data[campo])

        return self

    def to_json(self) -> dict:
        return {
            "id": self.id,
            "nombre": self.nombre,
            "apellido": self.apellido,
            "legajo": self.legajo,
        }
