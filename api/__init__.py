from flask import Flask, request
from sqlalchemy import select
from sqlalchemy.orm import joinedload, selectinload

from .Cruds.crudGenerico import register_api
from .Cruds.ingresos import IngresosRopaAPI
from .Cruds.ingresosDisponibles import IngresosDisponiblesAPI
from .Cruds.personalRopaActiva import PersonalRopaActivaAPI
from .Cruds.ropaVista import RopaVistaAPI
from .database import db_session, init_db
from .Modelos import (
    Categorias,
    IngresosDescontinuados,
    IngresosRopa,
    Lotes,
    NumerosRopa,
    Personal,
    PersonalRopaDesasignada,
    PersonalRopaPropia,
    PersonalRopaPropiaDesasignada,
    Proveedores,
    Ropa,
    RopaDescontinuada,
    Talles,
)

def create_app(config=None):
    app = Flask(__name__)

    if config is not None:
        app.config.update(config)

    init_db(app)

    def _proteger_categoria(item):
        usada = db_session.scalar(select(Ropa.id).where(Ropa.categoriaId == item.id))
        if usada is not None:
            raise ValueError("No se puede eliminar la categoría porque tiene ropa asociada")

    def _proteger_talle(item):
        usado = db_session.scalar(select(IngresosRopa.id).where(IngresosRopa.talleId == item.id))
        if usado is not None:
            raise ValueError("No se puede eliminar el talle porque tiene ingresos asociados")

    # Modelos sin relaciones: se registran con el CRUD genérico.
    register_api(app, Personal, "personal")
    register_api(app, Proveedores, "proveedores")
    register_api(app, Categorias, "categorias", on_delete=_proteger_categoria)
    register_api(app, Talles, "talles", on_delete=_proteger_talle)
    register_api(app, Lotes, "lotes")
    register_api(app, NumerosRopa, "numeros-ropa")
    register_api(app, PersonalRopaDesasignada, "personal-ropa-desasignadas")
    register_api(
        app,
        PersonalRopaPropia,
        "personal-ropa-propias",
        load=[
            joinedload(PersonalRopaPropia.personal),
            joinedload(PersonalRopaPropia.ropa).joinedload(Ropa.categoria),
        ],
    )
    register_api(
        app,
        PersonalRopaPropiaDesasignada,
        "personal-ropa-propias-desasignadas",
        load=[
            joinedload(PersonalRopaPropiaDesasignada.personalRopaPropia)
            .joinedload(PersonalRopaPropia.personal),
            joinedload(PersonalRopaPropiaDesasignada.personalRopaPropia)
            .joinedload(PersonalRopaPropia.ropa)
            .joinedload(Ropa.categoria),
        ],
    )
    register_api(
        app,
        Ropa,
        "ropa",
        load=[joinedload(Ropa.categoria)],
    )
    register_api(
        app,
        RopaDescontinuada,
        "ropa-descontinuadas",
        load=[
            joinedload(RopaDescontinuada.numeroRopa)
            .joinedload(NumerosRopa.ingreso)
            .joinedload(IngresosRopa.ropa)
            .joinedload(Ropa.categoria),
            joinedload(RopaDescontinuada.numeroRopa)
            .joinedload(NumerosRopa.ingreso)
            .joinedload(IngresosRopa.talle),
        ],
    )
    register_api(
        app,
        IngresosDescontinuados,
        "ingresos-descontinuados",
        load=[
            joinedload(IngresosDescontinuados.ingreso)
            .joinedload(IngresosRopa.ropa)
            .joinedload(Ropa.categoria),
            joinedload(IngresosDescontinuados.ingreso)
            .joinedload(IngresosRopa.talle),
        ],
    )

    # IngresosRopa (modelo con relaciones: Ropa, Proveedores y PersonalRopaActiva).
    app.add_url_rule(
        "/ingresos/",
        view_func=IngresosRopaAPI.as_view("ingresos-group"),
        methods=["GET", "POST"],
    )

    app.add_url_rule(
        "/ingresos/<int:id>",
        view_func=IngresosRopaAPI.as_view("ingresos-item"),
        methods=["GET", "PATCH", "DELETE"],
    )

    # PersonalRopaActiva (modelo con relaciones: IngresosRopa, Personal e Inactivas).
    app.add_url_rule(
        "/personal-ropa-activas/",
        view_func=PersonalRopaActivaAPI.as_view("personal-ropa-activas-group"),
        methods=["GET", "POST"],
    )

    app.add_url_rule(
        "/personal-ropa-activas/<int:id>",
        view_func=PersonalRopaActivaAPI.as_view("personal-ropa-activas-item"),
        methods=["GET", "PATCH", "DELETE"],
    )

    # RopaVista (informe de ropa: asignada / desasignada / no asignada).
    app.add_url_rule(
        "/ropa-vista/",
        view_func=RopaVistaAPI.as_view("ropa-vistas"),
        methods=["GET"],
    )

    # IngresosDisponibles (ingresos con cantidad disponible).
    app.add_url_rule(
        "/ingresos-disponibles/",
        view_func=IngresosDisponiblesAPI.as_view("ingresos-disponibles"),
        methods=["GET"],
    )

    @app.before_request
    def _handle_preflight():
        if request.method == "OPTIONS":
            return "", 204

    @app.after_request
    def _activar_cors(response):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS"

        return response

    @app.teardown_appcontext
    def _cerrar_sesion(exception=None):
        db_session.remove()

        return None

    return app
