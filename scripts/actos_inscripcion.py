"""Cotejo conservador de un acto con un único asiento minero y comuna del terreno."""

import re
import unicodedata

from boletin_catastro import VISTAS, coincide_inscripcion, nombre


def normalizar(valor):
    if not isinstance(valor, str):
        return ""
    base = unicodedata.normalize("NFD", valor.upper())
    return " ".join("".join(c for c in base if not unicodedata.combining(c)).split())


# Evitar confundir la carátula de la causa o el nombre del solicitante con la mina.
_DERECHO = (
    r"\b(?:CONCESION(?: MINERA)?(?: DE (?:EXPLORACION|EXPLOTACION))?"
    r"|PERTENENCIA(?: MINERA)?|PEDIMENTO(?: MINERO)?|MANIFESTACION(?: MINERA)?)"
)
_ETIQUETA = re.compile(
    rf"(?:{_DERECHO} (?:DENOMINAD[AO]|LLAMAD[AO]|DE NOMBRE)|NOMBRE DE LA {_DERECHO}:)"
)
_NOMBRE = re.compile(
    rf'(?:{_ETIQUETA.pattern}):? *(?:["“«]([A-Z0-9][A-Z0-9 ./-]{{0,59}})["”»]'
    r"|([A-Z0-9][A-Z0-9 ./-]{0,59})(?=, (?:UBICAD[AO]|SITUAD[AO]|INSCRIT[AO])\b))"
)
_SEPARADOR = re.compile(r"[, ]*")
_COMUNA = re.compile(
    r"\b(?:UBICAD[AO]S?|SITUAD[AO]S?|EMPLAZAD[AO]S?) EN (?:LA )?COMUNA "
    r"(?:Y PROVINCIA )?DE ([A-Z][A-Z -]{1,51})(?=[,.;]|$)"
)
_ENTERO = r"([0-9]{1,8}|[1-9][0-9]{0,2}(?:\.[0-9]{3}){1,2})"
_FOJA = r"\b(?:FOJAS?\b|FS\.)"
_BASE = (
    _FOJA
    + r" *"
    + _ENTERO
    + r",? *(?:BAJO EL )?(?:NUMERO|N[°ºO]\.?|NRO\.?) *"
    + _ENTERO
    + r",? "
)
_ANIO = r"((?:1\.?9|2\.?0)[0-9]{2})\b(?![/-]|[.,] *[0-9])"
_REGISTRO = (
    r"(?:DEL )?REGISTRO DE (?:DESCUBRIMIENTOS?|PROPIEDAD DE MINAS|PROPIEDAD MINERA)\b"
)
_ASIENTO = re.compile(
    _BASE + _REGISTRO + r"(?: DEL CONSERVADOR DE MINAS DE [A-Z -]{2,50}?)?,? "
    r"(?:(?:(?:CORRESPONDIENTE AL|DEL) )?ANO |CON FECHA (?:[12]?[0-9]|3[01]) DE "
    r"(?:ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE) DE )"
    + _ANIO
)
_ASIENTO_ANTES = re.compile(_BASE + r"DEL ANO " + _ANIO + " " + _REGISTRO)
_TERRITORIO = re.compile(
    r"CON (?:UNA )?SUPERFICIE DE [0-9.,]+ (?:HECTAREAS|HAS),? "
    r"(?:UBICAD[AO]|SITUAD[AO]|EMPLAZAD[AO]) EN LA REGION DE [A-Z -]{2,52}, "
    r"PROVINCIA DE [A-Z -]{2,52}, COMUNA DE ([A-Z][A-Z -]{1,51})(?=[,.;]|$)"
)
_CAMPOS = ("nombre", "comuna", "fojas", "numero", "anio")


def extraer(texto):
    """Solo sobre texto con CVE verificado. Los campos parciales son para revisión."""
    original = " ".join(unicodedata.normalize("NFC", texto.upper()).split())
    texto = normalizar(original)
    # Las etiquetas se buscan sin tildes. ArcGIS compara el nombre con UPPER exacto.
    if len(original) != len(texto):
        return {}
    nombres = list(_NOMBRE.finditer(texto))
    if len(nombres) != len(_ETIQUETA.findall(texto)):
        return {}
    claves = set()
    for m in nombres:
        inicio, fin = m.span(1 if m[1] else 2)
        claves.add(nombre(original[inicio:fin]))
    if len(claves) > 1 or None in claves:
        return {}
    datos = {}
    if claves:
        datos["nombre"] = claves.pop()
    # Exigir que la ubicación siga inmediatamente a la concesión identificada.
    lugares = set()
    territorial = False
    for m in _NOMBRE.finditer(texto):
        lugar = _COMUNA.match(texto, _SEPARADOR.match(texto, m.end()).end())
        if not lugar:
            lugar = _TERRITORIO.match(texto, _SEPARADOR.match(texto, m.end()).end())
            territorial = bool(lugar) or territorial
        if lugar:
            lugares.add(lugar[1])
    if territorial and len(lugares) == 1 and len(nombres) == 1:
        # En esta fórmula la segunda comuna suele ser el domicilio del titular.
        # Sólo aceptar una localización territorial, nunca otra ubicación explícita.
        if _COMUNA.search(texto) or len(_TERRITORIO.findall(texto)) != 1:
            return {}
        datos["comuna"] = lugares.pop()
    if lugares:
        if (
            len(lugares) > 1
            or len(re.findall(r"\bCOMUNA\b", texto)) != len(_COMUNA.findall(texto))
            or set(_COMUNA.findall(texto)) != lugares
        ):
            return {}
        datos["comuna"] = lugares.pop()

    refs = _ASIENTO.findall(texto) + _ASIENTO_ANTES.findall(texto)
    if len(refs) != len(re.findall(_FOJA, texto)):
        return {}
    asientos = {
        tuple(v.replace(".", "").lstrip("0") for v in asiento) for asiento in refs
    }
    if len(asientos) > 1:
        return {}
    if asientos:
        f, n, a = asientos.pop()
        if not f or not n:
            return {}
        datos.update(fojas=f, numero=n, anio=a)
    return datos


def cotejar(datos, filas):
    """Las filas de ambas vistas deben venir de consultas completas, sin truncar."""
    if not datos.get("nombre") or not datos.get("comuna"):
        return {"estado": "datos_insuficientes"}
    completo = all(datos.get(k) for k in _CAMPOS)
    if not completo and any(datos.get(k) for k in ("fojas", "numero", "anio")):
        return {"estado": "datos_insuficientes"}
    filas = list(filas)
    coincidencias = []
    for fila in filas:
        mismo_nombre = nombre(fila.get("NOMBRE")) == datos["nombre"]
        misma_comuna = normalizar(fila.get("COMUNA")) == datos["comuna"]
        if completo:
            if not coincide_inscripcion(fila, datos):
                continue
            if not mismo_nombre:
                return {"estado": "discordante"}
        elif not (mismo_nombre and misma_comuna):
            continue
        coincidencias.append(fila)
    if not coincidencias:
        return {"estado": "sin_coincidencia"}
    ids = {str(f.get("ID_CONCESION")) for f in coincidencias}
    if len(ids) != 1:
        return {"estado": "ambiguo"}
    clave = ids.pop()
    if not re.fullmatch(r"(?!0+$)[0-9]{1,15}", clave):
        return {"estado": "discordante"}
    if any(
        str(f.get("ID_CONCESION")) == clave and f not in coincidencias for f in filas
    ):
        return {"estado": "discordante"}
    vistas = {f.get("_vista") for f in coincidencias}
    if (not completo or vistas != {None}) and vistas != set(VISTAS):
        return {"estado": "discordante"}
    if not completo:
        for campo in ("FOJAS", "NRO_INSCRIPCION", "ANO_INSCRIPCION"):
            if len({f.get(campo) for f in coincidencias}) > 1:
                return {"estado": "discordante"}
        return {"estado": "candidato_sin_inscripcion"}
    return {"estado": "unico", "comuna": datos["comuna"], "id_concesion": clave}
