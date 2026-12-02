from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from ..database import db_session
from ..Modelos import IngresosRopa, NumerosRopa, PersonalRopaActiva, PersonalRopaDesasignada, Ropa, RopaDescontinuada


class RopaVistaAPI(MethodView):
    """
    Vista que informa sobre la ropa:
    - asignada: ropa asignada a un personal (activa en este momento).
    - noAsignada: ropa disponible para asignar (no asignada / desasignada).
    """

    def get(self):
        desasignadas = db_session.scalars(select(PersonalRopaDesasignada)).all()

        idsDesasignadas = {item.personalRopaActivaId for item in desasignadas}

        idsDescontinuadas = set(
            db_session.scalars(select(RopaDescontinuada.numeroRopaId)).all()
        )

        activas = db_session.scalars(
            select(PersonalRopaActiva).options(
                joinedload(PersonalRopaActiva.numeroRopa)
                .joinedload(NumerosRopa.ingreso)
                .joinedload(IngresosRopa.ropa)
                .joinedload(Ropa.categoria),
                joinedload(PersonalRopaActiva.numeroRopa)
                .joinedload(NumerosRopa.ingreso)
                .joinedload(IngresosRopa.talle),
                joinedload(PersonalRopaActiva.personal),
            )
        ).all()

        # Solo las activas que no fueron desasignadas son ropa asignada activa.
        asignada = [item for item in activas if item.id not in idsDesasignadas]

        asignada_json = []
        for item in asignada:
            data = item.to_json()
            ingreso = (
                item.numeroRopa.ingreso
                if item.numeroRopa is not None
                else None
            )
            ropa = ingreso.ropa if ingreso is not None else None
            data["categoria"] = (
                ropa.categoria.nombre if ropa is not None and ropa.categoria is not None else None
            )
            data["talle"] = (
                ingreso.talle.talle if ingreso is not None and ingreso.talle is not None else None
            )
            data["vencimiento"] = (
                ingreso.vencimiento.isoformat()
                if ingreso is not None and ingreso.vencimiento is not None
                else None
            )
            data["garantia"] = (
                ingreso.garantia.isoformat()
                if ingreso is not None and ingreso.garantia is not None
                else None
            )
            data["ingresoRopaId"] = ingreso.id if ingreso is not None else None
            asignada_json.append(data)

        idsAsignadas = {item.numeroRopaId for item in asignada}

        no_asignada_json = []

        numeros = db_session.scalars(
            select(NumerosRopa).options(
                joinedload(NumerosRopa.ingreso)
                .joinedload(IngresosRopa.ropa)
                .joinedload(Ropa.categoria),
                joinedload(NumerosRopa.ingreso).joinedload(IngresosRopa.talle),
            )
        ).all()

        for numero in numeros:
            if numero.id in idsAsignadas or numero.id in idsDescontinuadas:
                continue

            ingreso = numero.ingreso
            ropa_obj = ingreso.ropa if ingreso is not None else None

            no_asignada_json.append({
                "id": numero.id,
                "ingresoRopaId": numero.ingresoRopaId,
                "ropa": ropa_obj.nombre if ropa_obj is not None else None,
                "categoria": (
                    ropa_obj.categoria.nombre
                    if ropa_obj is not None and ropa_obj.categoria is not None
                    else None
                ),
                "talle": ingreso.talle.talle if ingreso is not None and ingreso.talle is not None else None,
                "vencimiento": (
                    ingreso.vencimiento.isoformat()
                    if ingreso is not None and ingreso.vencimiento is not None
                    else None
                ),
                "garantia": (
                    ingreso.garantia.isoformat()
                    if ingreso is not None and ingreso.garantia is not None
                    else None
                ),
                "numeroRopa": numero.id,
            })

        if request.args.get("tipo") == "asignada":
            return jsonify({"asignada": asignada_json})

        if request.args.get("tipo") == "noAsignada":
            return jsonify({"noAsignada": no_asignada_json})

        return jsonify({
            "asignada": asignada_json,
            "noAsignada": no_asignada_json,
        })
