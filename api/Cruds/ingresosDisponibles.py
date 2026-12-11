from flask import jsonify
from flask.views import MethodView
from sqlalchemy import func, select
from sqlalchemy.orm import joinedload

from ..database import db_session
from ..Modelos import (
    IngresosDescontinuados,
    IngresosRopa,
    Lotes,
    NumerosRopa,
    Ropa,
    Talles,
)


class IngresosDisponiblesAPI(MethodView):
    """
    Vista que informa los ingresos con su cantidad disponible.

    cantidadDisponible = cantidad - cantidad de NumerosRopa asociados al ingreso.
    """

    def get(self):
        usados_por_ingreso = dict(
            db_session.execute(
                select(NumerosRopa.ingresoRopaId, func.count(NumerosRopa.id)).group_by(
                    NumerosRopa.ingresoRopaId
                )
            ).all()
        )

        ingresos = db_session.scalars(
            select(IngresosRopa)
            .where(
                IngresosRopa.id.notin_(
                    select(IngresosDescontinuados.ingresoRopaId)
                )
            )
            .options(
                joinedload(IngresosRopa.ropa).joinedload(Ropa.categoria),
                joinedload(IngresosRopa.lote).joinedload(Lotes.proveedor),
                joinedload(IngresosRopa.talle),
            )
        ).all()

        resultado = []

        for ingreso in ingresos:
            usados = usados_por_ingreso.get(ingreso.id, 0)
            cantidad_disponible = ingreso.cantidad - usados

            if cantidad_disponible <= 0:
                continue

            data = ingreso.to_json()
            data["categoria"] = (
                ingreso.ropa.categoria.nombre
                if ingreso.ropa is not None and ingreso.ropa.categoria is not None
                else None
            )
            data["usados"] = usados
            data["cantidadDisponible"] = cantidad_disponible
            resultado.append(data)

        return jsonify(resultado)
