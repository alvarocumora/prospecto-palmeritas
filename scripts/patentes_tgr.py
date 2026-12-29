"""Prepara una consulta humana por rol y período sin transmitir datos a TGR."""

import argparse
import json
import re
from http.client import HTTPException

from boletin_actos import consultar, leer, ubicar

PORTAL = "https://tgr.gob.cl/patentes-mineras/"
TRAMITE = "/tramites-tgr/consulta-formularios-de-pago-por-rol/"
FORMULARIOS = "https://tgr.gob.cl" + TRAMITE
CERTIFICADO = "https://patentes-mineras.tgr.cl/patentes-mineras/search/rol"
RUTA_FORMULARIO = (
    b"/appPatentesMinerasInternetWeb/Verificacion_de_pagos/busquedaNLog.do"
)
ERRORES = (OSError, HTTPException, ValueError, TypeError, KeyError)


def ficha(rol, periodo):
    """Formato de los tres campos públicos del trámite de Tesorería."""
    if not isinstance(rol, str) or not re.fullmatch(
        r"[0-9]{5}[A-Za-z0-9]{4}-[0-9Kk]", rol
    ):
        raise ValueError("Se requiere rol minero de nueve caracteres, guion y DV")
    if type(periodo) is not int or not 1900 <= periodo <= 2099:
        raise ValueError("Se requiere un período anual entre 1900 y 2099")
    numero, dv = rol.upper().split("-")
    return {
        "rol": numero,
        "dv": dv,
        "periodo": periodo,
        "patente": "sin_verificar",
        "fuente": PORTAL,
    }


def canales():
    """Comprueba los enlaces anunciados sin entrar a las sesiones de TGR."""
    try:
        menu = leer(PORTAL)
        if not (
            b'href="' + CERTIFICADO.encode() + b'"' in menu
            and b'href="' + TRAMITE.encode() + b'"' in menu
            and RUTA_FORMULARIO in leer(FORMULARIOS)
        ):
            return {"estado": "revisar_enlaces"}
    except ERRORES:
        return {"estado": "fuente_no_disponible"}
    return {
        "estado": "consulta_humana_requerida",
        "formularios": FORMULARIOS,
        "certificado": CERTIFICADO,
        "instruccion": (
            "Ingresar rol, DV y período en Tesorería. Revisar el certificado "
            "del mismo rol y período antes de confirmar el pago."
        ),
    }


def consulta(rol, periodo):
    datos = ficha(rol, periodo)
    try:
        filas = consultar([datos["rol"]])
        cruce = ubicar(datos["rol"] + "-" + datos["dv"], filas)
    except ERRORES:
        cruce = {"estado": "catastro_no_disponible"}
    datos["catastro"] = cruce
    if cruce["estado"] == "unico":
        datos["tgr"] = canales()
    else:
        datos["tgr"] = {"estado": "revisar_catastro"}
    return datos


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rol", help="Rol nacional minero con DV, p. ej. 031020847-7")
    parser.add_argument("periodo", type=int, help="Año que se desea consultar")
    args = parser.parse_args()
    try:
        resultado = consulta(args.rol, args.periodo)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    # Éxito significa ficha preparada. La patente sigue sin verificar.
    return 0 if resultado["tgr"]["estado"] == "consulta_humana_requerida" else 1


if __name__ == "__main__":
    raise SystemExit(main())
