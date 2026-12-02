from datetime import date

from flask import jsonify
from flask.views import MethodView
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import joinedload, selectinload

from ..database import db_session
from ..Modelos import IngresosRopa, Lotes, Talles
from .crudGenerico import datos_json, respuesta_error


class IngresosRopaAPI(MethodView):
    """
    CRUD propio para IngresosRopa, que tiene relaciones
    (ropa y lote, y a través del lote el proveedor).
    """

    def _get_stmt(self):
        return (
            select(IngresosRopa)
            .options(
                joinedload(IngresosRopa.ropa),
                joinedload(IngresosRopa.lote).joinedload(Lotes.proveedor),
                joinedload(IngresosRopa.talle),
                selectinload(IngresosRopa.numeros),
            )
        )

    def get(self, id=None):
        stmt = self._get_stmt()

        if id is not None:
            item = db_session.scalar(stmt.where(IngresosRopa.id == id))

            if item is None:
                return jsonify({"error": "No encontrado"}), 404

            return jsonify(item.to_json())

        items = db_session.scalars(stmt).all()

        return jsonify([item.to_json() for item in items])

    def post(self):
        data = datos_json()

        try:
            fecha = data.get("fecha")
            if not fecha:
                raise KeyError("fecha")
            if isinstance(fecha, str):
                fecha = date.fromisoformat(fecha)

            proveedor_id = data.get("proveedorId")
            if proveedor_id in (None, ""):
                raise KeyError("proveedorId")
            proveedor_id = int(proveedor_id)

            # Formato nuevo: ingresos[] con talles[] anidados.
            # Compatibilidad: numeros[] plano o formato legado {ropaId,cantidad}.
            grupos = data.get("ingresos")
            if grupos is None:
                numeros = data.get("numeros")
                if not numeros and data.get("ropaId"):
                    numeros = [{
                        "ropaId": data.get("ropaId"),
                        "cantidad": data.get("cantidad"),
                        "talleId": data.get("talleId"),
                        "vencimiento": data.get("vencimiento"),
                        "garantia": data.get("garantia"),
                    }]
                if numeros:
                    grupos = []
                    for n in numeros:
                        grupos.append({
                            "ropaId": n.get("ropaId"),
                            "vencimiento": n.get("vencimiento"),
                            "garantia": n.get("garantia"),
                            "talles": [{
                                "talleId": n.get("talleId"),
                                "cantidad": n.get("cantidad"),
                            }],
                        })

            if not grupos:
                raise ValueError("Debe indicar al menos un ingreso")

            lote = Lotes.from_json({
                "fecha": fecha,
                "proveedorId": proveedor_id,
            })

            db_session.add(lote)
            db_session.flush()

            ingresos_creados = []

            for grupo in grupos:
                ropa_id = grupo.get("ropaId")
                if ropa_id in (None, ""):
                    raise KeyError("ropaId")
                ropa_id = int(ropa_id)

                vencimiento = grupo.get("vencimiento")
                garantia = grupo.get("garantia")
                talles = grupo.get("talles") or []

                # Compatibilidad: grupo plano sin talles[]
                if not talles and grupo.get("cantidad") not in (None, ""):
                    talles = [{
                        "talleId": grupo.get("talleId"),
                        "cantidad": grupo.get("cantidad"),
                    }]

                if not talles:
                    raise ValueError("Cada ingreso debe tener al menos un talle/cantidad")

                for t in talles:
                    cantidad = t.get("cantidad")
                    if cantidad in (None, ""):
                        raise KeyError("cantidad")

                    talle_id = t.get("talleId")
                    if talle_id in ("", None):
                        talle_id = None
                    else:
                        talle_id = int(talle_id)

                    ingreso = IngresosRopa.from_json({
                        "loteId": lote.id,
                        "ropaId": ropa_id,
                        "cantidad": int(cantidad),
                        "talleId": talle_id,
                        "vencimiento": vencimiento,
                        "garantia": garantia,
                    })
                    db_session.add(ingreso)
                    ingresos_creados.append(ingreso)

            db_session.flush()

            lote_id = lote.id
            ingresos_json = [
                {
                    "id": ingreso.id,
                    "ropaId": ingreso.ropaId,
                    "cantidad": ingreso.cantidad,
                    "talleId": ingreso.talleId,
                    "vencimiento": (
                        ingreso.vencimiento.isoformat()
                        if ingreso.vencimiento is not None
                        else None
                    ),
                    "garantia": (
                        ingreso.garantia.isoformat() if ingreso.garantia is not None else None
                    ),
                }
                for ingreso in ingresos_creados
            ]

            db_session.commit()
        except (KeyError, TypeError, ValueError, SQLAlchemyError) as exc:
            return respuesta_error(exc)

        return jsonify({
            "id": lote_id,
            "fecha": fecha.isoformat() if fecha is not None else None,
            "proveedorId": proveedor_id,
            "ingresos": ingresos_json,
        }), 201

    def patch(self, id):
        item = self._get(id)

        if item is None:
            return jsonify({"error": "No encontrado"}), 404

        data = datos_json()

        try:
            item.update_from_json(data)
            db_session.commit()
        except (KeyError, ValueError, SQLAlchemyError) as exc:
            return respuesta_error(exc)

        return jsonify(item.to_json())

    def delete(self, id):
        item = self._get(id)

        if item is None:
            return jsonify({"error": "No encontrado"}), 404

        try:
            db_session.delete(item)
            db_session.commit()
        except (KeyError, ValueError, SQLAlchemyError) as exc:
            return respuesta_error(exc)

        return "", 204

    def _get(self, id):
        return db_session.get(IngresosRopa, id)
