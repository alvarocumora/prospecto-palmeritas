"""Identificadores de revisión de un pedimento cuyo CVE ya fue validado."""
import re
import unicodedata


# Una dirección de notificación también puede mencionar comuna y región.
# La única comuna admisible es la de la descripción de los terrenos.
_TERRENO = re.compile(
    r"\bTERRENOS ABIERTOS E INCULTOS(?:,? UBICADOS EN| DE) LA COMUNA "
    r"(?:Y PROVINCIA )?DE ([A-Z][A-Z -]{0,51}), "
    r"(?:PROVINCIA DE [A-Z][A-Z -]{0,51}, )?REGION DE [A-Z][A-Z -]{0,51},"
)
_CAUSA = re.compile(
    r"\bJUZGADO: *([1-9][0-9]?)[°º] JUZGADO DE LETRAS DE ([A-Z][A-Z -]{0,51})\.? "
    r"CAUSA ROL: *(V-[1-9][0-9]{0,6}-[12][0-9]{3})\b(?![/-]|[.,] *[0-9])"
)
_ENTERO = r"([1-9][0-9]{0,7}|[1-9][0-9]{0,2}(?:\.[0-9]{3}){1,2})"
_FOJAS = re.compile(
    r"\b(?:FS\.|FOJAS) *" + _ENTERO + r" *(VTA\.?)? *N[°ºO]\.? *"
    + _ENTERO + r"\b(?![/-]|[.,] *[0-9]| +[0-9])"
)
# El Diario Oficial intercala la cabecera de página en medio del asiento.
# Reconstruir solo la frase del año, tras verificar el CVE del documento.
_CORTE = re.compile(
    r"\bREGISTRO DE DIARIO OFICIAL DE LA REPUBLICA DE CHILE NUM\. [0-9.]+ "
    r"[A-Z]+ \d+ DE [A-Z]+ DE \d{4} PAGINA \d+ DE \d+ CVE [0-9]{5,10} \| DIRECTOR: "
    r".{1,600}?PARA VERIFICAR LA AUTENTICIDAD DE UNA REPRESENTACION IMPRESA DEL MISMO, "
    r"INGRESE ESTE CODIGO EN EL SITIO WEB WWW\.DIARIOFICIAL\.CL (?=DESCUBRIMIENTOS?\b)"
)
_ANIO = re.compile(
    r"\bREGISTRO DE DESCUBRIMIENTOS?(?: DE MINAS)?(?: DEL|,)? ANO "
    r"((?:19|20)[0-9]{2}|1\.9[0-9]{2}|2\.0[0-9]{2})\b(?![/-]|[.,] *[0-9])"
)


def inscripcion(texto):
    """Devuelve un único asiento y causa concordantes, nunca el rol nacional."""
    if not isinstance(texto, str):
        return None
    base = unicodedata.normalize("NFD", texto.upper())
    s = " ".join("".join(c for c in base if not unicodedata.combining(c)).split())
    s = s.replace("–", "-").replace("—", "-")
    if not re.search(r"\bPEDIMENTO\b", s):
        return None
    lugares = _TERRENO.findall(s)
    if len(lugares) != 1 or s.count("TERRENOS ABIERTOS E INCULTOS") != 1:
        return None

    # Una causa se repite en la certificación y en la resolución, y la
    # inscripción en la cabecera y al pie. No perder una segunda mención
    # ilegible o discordante por quedarse con el primer resultado.
    causas = _CAUSA.findall(s)
    referencias = _FOJAS.findall(s)
    if (len(causas) < 2 or len(set(causas)) != 1
            or len(causas) != len(re.findall(r"\bROL\b", s))
            or len(causas) != len(re.findall(r"\bJUZGADO:", s))
            or len(referencias) < 2
            or len(referencias) != len(re.findall(r"\b(?:FOJAS\b|FS\.)", s))):
        return None
    asientos = {(f.replace(".", ""), bool(v), n.replace(".", "")) for f, v, n in referencias}
    if len(asientos) != 1:
        return None
    fojas, vuelta, numero = asientos.pop()
    juzgado, sede, causa = causas[0]
    datos = dict(comuna=lugares[0], fojas=fojas, vuelta=vuelta, numero=numero,
                 causa=causa, juzgado=juzgado, sede=sede)
    # La fecha del Diario Oficial y el año de la causa no datan el asiento.
    anios = {a.replace(".", "") for a in _ANIO.findall(_CORTE.sub("REGISTRO DE ", s))}
    if len(anios) > 1:
        return None
    if anios:
        datos["anio"] = anios.pop()
    return datos
