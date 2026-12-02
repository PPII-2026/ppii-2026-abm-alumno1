from flask import jsonify
from flask.views import MethodView
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import joinedload, selectinload

from ..database import db_session
from ..Modelos import PersonalRopaActiva, NumerosRopa, RopaDescontinuada
from .crudGenerico import datos_json, respuesta_error


class PersonalRopaActivaAPI(MethodView):
    """
    CRUD para PersonalRopaActiva, modelo con relaciones
    (IngresosRopa, Personal e Inactivas).
    """

    def _get_stmt(self):
        return (
            select(PersonalRopaActiva)
            .options(
                joinedload(PersonalRopaActiva.numeroRopa),
                joinedload(PersonalRopaActiva.personal),
            )
        )

    def get(self, id=None):
        stmt = self._get_stmt()

        if id is not None:
            item = db_session.scalar(stmt.where(PersonalRopaActiva.id == id))

            if item is None:
                return jsonify({"error": "No encontrado"}), 404

            return jsonify(item.to_json())

        items = db_session.scalars(stmt).all()

        return jsonify([item.to_json() for item in items])

    def post(self):
        data = datos_json()

        try:
            item = PersonalRopaActiva.from_json(data)

            numero = None

            if data.get("numeroRopaId"):
                numero = db_session.get(NumerosRopa, data.get("numeroRopaId"))

            if numero is None and data.get("ingresoRopaId"):
                numero = NumerosRopa.from_json({"ingresoRopaId": data.get("ingresoRopaId")})

            if numero is None:
                raise KeyError("numeroRopaId")

            # No permitir asignar ropa descontinuada.
            descontinuada = db_session.scalar(
                select(RopaDescontinuada.id).where(RopaDescontinuada.numeroRopaId == numero.id)
            )
            if descontinuada is not None:
                raise ValueError("No se puede asignar ropa descontinuada")

            db_session.add(numero)
            db_session.flush()

            item.numeroRopaId = numero.id
            db_session.add(item)
            db_session.flush()

            db_session.commit()
        except (KeyError, ValueError, SQLAlchemyError) as exc:
            return respuesta_error(exc)

        return jsonify(item.to_json()), 201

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
        return db_session.get(PersonalRopaActiva, id)